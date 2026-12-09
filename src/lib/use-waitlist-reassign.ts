import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  assembleReassignInput, buildProposal, NON_OCCUPYING_STATUSES,
  type PersonHistory, type Proposal,
} from "./waitlist-reassign";

type PersonName = { first_name: string | null; last_name: string | null };
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

/** Historial en otras grabaciones del mismo evento, calculado en la base en una sola consulta. */
async function fetchHistory(sessionId: string): Promise<Map<string, PersonHistory>> {
  const { data, error } = await supabase.rpc("waitlist_reassign_history", { _session: sessionId });
  if (error) throw new Error(error.message);
  const out = new Map<string, PersonHistory>();
  for (const r of (data ?? []) as Array<{ id: string; waits: number; had: boolean; cancelled: boolean }>) {
    out.set(r.id, { previousWaitlists: Number(r.waits) || 0, hadTicketBefore: !!r.had, cancelledBefore: !!r.cancelled });
  }
  return out;
}

async function fetchSessionState(sessionId: string) {
  const { data: session, error: sErr } = await supabase
    .from("event_sessions")
    .select("id, name, capacity, event_id, events(name)")
    .eq("id", sessionId)
    .single();
  if (sErr || !session) throw new Error(sErr?.message ?? "Sesión no encontrada");

  const nonOccupying = `(${NON_OCCUPYING_STATUSES.join(",")})`;
  const active: Array<{ id: string; seat_zone: string | null; seat_row: string | null; seat_number: string | null; companions_count: number | null }> = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("event_participants")
      .select("id, seat_zone, seat_row, seat_number, companions_count")
      .eq("session_id", sessionId)
      .not("status", "in", nonOccupying)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    active.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const companionSeats: Array<{ seat_zone: string | null; seat_row: string | null; seat_number: string | null }> = [];
  const activeIds = active.map((p) => p.id);
  for (let i = 0; i < activeIds.length; i += 200) {
    const { data, error } = await supabase
      .from("companions")
      .select("seat_zone, seat_row, seat_number")
      .in("participant_id", activeIds.slice(i, i + 200))
      .not("seat_number", "is", null);
    if (error) throw new Error(error.message);
    companionSeats.push(...(data ?? []));
  }
  const { data: released, error: rErr } = await supabase
    .from("released_seats")
    .select("seat_zone, seat_row, seat_number, holder_name, released_at")
    .eq("session_id", sessionId)
    .eq("released_reason", "cancelado_asistente")
    .limit(5000);
  if (rErr) throw new Error(rErr.message);

  type WaitRow = {
    id: string; created_at: string; import_batch_id: string | null;
    people: (PersonName & { email: string | null; phone: string | null }) | Array<PersonName & { email: string | null; phone: string | null }> | null;
  };
  const waitRows: WaitRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("event_participants")
      .select("id, created_at, import_batch_id, people(first_name, last_name, email, phone)")
      .eq("session_id", sessionId)
      .eq("status", "lista_espera")
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    waitRows.push(...((data ?? []) as WaitRow[]));
    if (!data || data.length < 1000) break;
  }
  // Orden de llegada: fecha del lote y fila del Excel con el que entró en la lista.
  const batchIds = [...new Set(waitRows.map((w) => w.import_batch_id).filter((b): b is string => !!b))];
  const batchAt = new Map<string, string>();
  const rowNumber = new Map<string, number>();
  if (batchIds.length > 0) {
    const { data: batches } = await supabase.from("import_batches").select("id, created_at").in("id", batchIds);
    for (const b of batches ?? []) batchAt.set(b.id, b.created_at);
    for (const batchId of batchIds) {
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("import_row_results")
          .select("participant_id, row_number")
          .eq("batch_id", batchId)
          .not("participant_id", "is", null)
          .order("row_number")
          .range(from, from + 999);
        if (error) break;
        for (const r of data ?? []) {
          if (r.participant_id && !rowNumber.has(r.participant_id)) rowNumber.set(r.participant_id, r.row_number);
        }
        if (!data || data.length < 1000) break;
      }
    }
  }
  return {
    session: { id: session.id, name: session.name, capacity: session.capacity ?? 0, eventId: session.event_id, eventName: one(session.events)?.name ?? "" },
    released: released ?? [],
    active,
    companionSeats,
    waitlist: waitRows.map((w) => {
      const person = one(w.people);
      return {
        id: w.id, first_name: person?.first_name ?? null, last_name: person?.last_name ?? null,
        email: person?.email ?? null, phone: person?.phone ?? null, created_at: w.created_at,
        batch_at: w.import_batch_id ? batchAt.get(w.import_batch_id) ?? null : null,
        row_number: rowNumber.get(w.id) ?? null,
      };
    }),
  };
}

export type ReassignData = {
  session: { id: string; name: string; capacity: number; eventId: string; eventName: string };
  proposal: Proposal;
  capacityLeft: number;
  activeHeadcount: number;
  waitlistTotal: number;
  loadedAt: number;
};

/** Butacas libres por cancelación del invitado y propuesta con la lista de espera actual. */
export function useWaitlistReassign(sessionId: string, enabled: boolean) {
  const state = useQuery({
    queryKey: ["waitlist-reassign-state", sessionId],
    enabled,
    staleTime: 0,
    gcTime: 0,
    queryFn: () => fetchSessionState(sessionId),
  });
  const history = useQuery({
    queryKey: ["waitlist-reassign-history", sessionId],
    enabled,
    staleTime: 0,
    gcTime: 0,
    queryFn: () => fetchHistory(sessionId),
  });

  let data: ReassignData | null = null;
  if (state.data && history.data) {
    const input = assembleReassignInput({
      capacity: state.data.session.capacity,
      released: state.data.released,
      active: state.data.active,
      companionSeats: state.data.companionSeats,
      waitlist: state.data.waitlist,
      history: history.data,
    });
    data = {
      session: state.data.session,
      proposal: buildProposal(input),
      capacityLeft: input.capacityLeft,
      activeHeadcount: input.activeHeadcount,
      waitlistTotal: input.candidates.length,
      loadedAt: Math.max(state.dataUpdatedAt, history.dataUpdatedAt),
    };
  }
  return {
    data,
    isLoading: state.isLoading || history.isLoading || (enabled && !data && !state.error && !history.error),
    isFetching: state.isFetching || history.isFetching,
    error: (state.error ?? history.error) as Error | null,
    refetch: async () => { await Promise.all([state.refetch(), history.refetch()]); },
  };
}
