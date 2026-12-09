import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireRole } from "./role-guards";
import { assembleReassignInput, physicalSeatKey, NON_OCCUPYING_STATUSES } from "./waitlist-reassign";

function genToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const applySchema = z.object({
  session_id: z.string().uuid(),
  items: z.array(z.object({
    participant_id: z.string().uuid(),
    zone: z.string().max(200),
    row: z.string().min(1).max(50),
    number: z.string().min(1).max(50),
  })).min(1).max(25),
});

export type ReassignApplyResult = {
  applied: Array<{ participant_id: string; seat: string }>;
  rejected: Array<{ participant_id: string; seat: string; reason: string }>;
};

/**
 * Da entrada a personas de la lista de espera en butacas canceladas por el invitado.
 * Vuelve a comprobar cada fila: la persona sigue en lista de espera, la butaca
 * sigue libre y no se supera el aforo. No envía comunicaciones.
 */
export const applyReassignment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => applySchema.parse(d))
  .handler(async ({ data, context }): Promise<ReassignApplyResult> => {
    const { supabase, userId } = context;
    await requireRole(supabase, userId, ["superadmin", "admin_figurarte", "coordinador"]);

    const { data: session, error: sErr } = await supabase
      .from("event_sessions")
      .select("id, event_id, capacity, starts_at")
      .eq("id", data.session_id)
      .single();
    if (sErr || !session) throw new Error("Sesión no encontrada");

    const nonOccupying = `(${NON_OCCUPYING_STATUSES.join(",")})`;
    const active: Array<{ id: string; seat_zone: string | null; seat_row: string | null; seat_number: string | null; companions_count: number | null }> = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error } = await supabase
        .from("event_participants")
        .select("id, seat_zone, seat_row, seat_number, companions_count")
        .eq("session_id", session.id)
        .not("status", "in", nonOccupying)
        .order("id")
        .range(from, from + 999);
      if (error) throw new Error(`No se pudo leer la ocupación: ${error.message}`);
      active.push(...(page ?? []));
      if (!page || page.length < 1000) break;
    }
    const companionSeats: Array<{ seat_zone: string | null; seat_row: string | null; seat_number: string | null }> = [];
    const activeIds = active.map((p) => p.id);
    for (let i = 0; i < activeIds.length; i += 200) {
      const { data: comps, error } = await supabase
        .from("companions")
        .select("seat_zone, seat_row, seat_number")
        .in("participant_id", activeIds.slice(i, i + 200))
        .not("seat_number", "is", null);
      if (error) throw new Error(`No se pudo leer la ocupación: ${error.message}`);
      companionSeats.push(...(comps ?? []));
    }
    const { data: released, error: rErr } = await supabase
      .from("released_seats")
      .select("seat_zone, seat_row, seat_number, holder_name, released_at")
      .eq("session_id", session.id)
      .eq("released_reason", "cancelado_asistente")
      .limit(5000);
    if (rErr) throw new Error(`No se pudieron leer las butacas libres: ${rErr.message}`);

    const state = assembleReassignInput({
      capacity: session.capacity ?? 0, released: released ?? [], active, companionSeats,
      waitlist: [], history: new Map(),
    });
    const freeKeys = new Set(state.freeSeats.map((s) => physicalSeatKey(s.zone, s.row, s.number)));
    let capacityLeft = state.capacityLeft;

    const ids = data.items.map((i) => i.participant_id);
    const { data: parts, error: pErr } = await supabase
      .from("event_participants")
      .select("id, status, session_id, companions_count")
      .in("id", ids);
    if (pErr) throw new Error(`No se pudo leer la lista de espera: ${pErr.message}`);
    const byId = new Map((parts ?? []).map((p) => [p.id, p]));

    const result: ReassignApplyResult = { applied: [], rejected: [] };
    const seenPeople = new Set<string>();
    for (const item of data.items) {
      const seat = `${item.zone.trim()} · fila ${item.row.trim()} · butaca ${item.number.trim()}`;
      const key = physicalSeatKey(item.zone, item.row, item.number);
      const reject = (reason: string) => result.rejected.push({ participant_id: item.participant_id, seat, reason });
      const p = byId.get(item.participant_id);
      if (!p || p.session_id !== session.id) { reject("La ficha no pertenece a esta sesión"); continue; }
      if (seenPeople.has(p.id)) { reject("La misma persona aparece dos veces en la selección"); continue; }
      seenPeople.add(p.id);
      if (p.status !== "lista_espera") { reject("Ya no está en lista de espera"); continue; }
      if (!freeKeys.has(key)) { reject("La butaca ya no está libre"); continue; }
      const places = 1 + Math.max(0, p.companions_count ?? 0);
      if (places > capacityLeft) { reject("Aforo de la sesión completo"); continue; }

      const { data: updated, error: uErr } = await supabase
        .from("event_participants")
        .update({
          status: "aceptado_pendiente_envio",
          seat_zone: item.zone.trim(), seat_row: item.row.trim(), seat_number: item.number.trim(),
          approved_at: new Date().toISOString(), approved_by: userId,
        })
        .eq("id", p.id)
        .eq("status", "lista_espera")
        .select("id");
      if (uErr) { reject(uErr.code === "23505" ? "La butaca ya está ocupada por otra persona" : uErr.message); continue; }
      if (!updated || updated.length === 0) { reject("Ya no está en lista de espera"); continue; }
      freeKeys.delete(key);
      capacityLeft -= places;
      result.applied.push({ participant_id: p.id, seat });
    }

    // QR para quien no tenga ya una entrada activa.
    const appliedIds = result.applied.map((a) => a.participant_id);
    if (appliedIds.length > 0) {
      const { data: existing } = await supabase
        .from("tickets")
        .select("participant_id")
        .in("participant_id", appliedIds)
        .eq("revoked", false)
        .is("companion_id", null);
      const have = new Set((existing ?? []).map((t) => t.participant_id));
      const rows = appliedIds.filter((id) => !have.has(id)).map((id) => {
        const token = genToken();
        return {
          event_id: session.event_id, session_id: session.id, participant_id: id, qr_token: token,
          qr_payload: { kind: "grupo", token, event_id: session.event_id, session_id: session.id, participant_id: id },
        };
      });
      if (rows.length > 0) {
        const { error: tErr } = await supabase.from("tickets").insert(rows);
        if (tErr) throw new Error(`Butacas asignadas, pero no se pudieron crear los QR: ${tErr.message}. Usa «Generar QR» en Solicitudes.`);
      }
      await supabase.rpc("log_audit", {
        _action: "waitlist.reassign.apply",
        _entity_type: "session",
        _entity_id: session.id,
        _event_id: session.event_id,
        _session_id: session.id,
        _changes: { applied: result.applied, rejected: result.rejected.length },
      });
    }
    return result;
  });
