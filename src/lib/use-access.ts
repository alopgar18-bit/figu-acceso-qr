import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { APPROVED_LIKE } from "./participant-constants";
import { sortSessionsUpcomingFirst } from "@/lib/session-sort";
import { fetchAllPaged } from "./paged-fetch";

const PENDING_STATUSES = ["solicitud_recibida", "pendiente_revision", "lista_espera"] as const;

export function useAssignedSessions() {
  return useQuery({
    queryKey: ["access", "assigned-sessions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("event_sessions")
        .select("*, events(id, name, status, location_name)")
        .order("starts_at", { ascending: true });
      if (error) throw error;
      return sortSessionsUpcomingFirst(data);
    },
  });
}

export function useSessionDashboard(sessionId: string | undefined) {
  return useQuery({
    queryKey: ["access", "dashboard", sessionId],
    enabled: !!sessionId,
    refetchInterval: 8000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const [session, confirmadosParts, pendingCount, okCheckins, incidents, last] = await Promise.all([
        supabase.from("event_sessions").select("id, name, capacity, starts_at, event_id, allow_companions").eq("id", sessionId!).single(),
        // Solo quienes tienen plaza, leídos por páginas: una sesión grande supera
        // las 1000 filas por petición y el recuento quedaba truncado.
        fetchAllPaged<{ id: string; status: string; companions_count: number | null }>((from, to) =>
          supabase
            .from("event_participants")
            .select("id, status, companions_count")
            .eq("session_id", sessionId!)
            .in("status", APPROVED_LIKE)
            .order("id", { ascending: true })
            .range(from, to),
        ),
        // Pendientes: se cuentan en la base, sin traer las filas.
        supabase
          .from("event_participants")
          .select("id", { count: "exact", head: true })
          .eq("session_id", sessionId!)
          .in("status", [...PENDING_STATUSES]),
        fetchAllPaged<{ id: string; participant_id: string; companions_validated: number | null }>((from, to) =>
          supabase
            .from("checkins")
            .select("id, participant_id, companions_validated")
            .eq("session_id", sessionId!)
            .eq("result", "ok")
            .order("id", { ascending: true })
            .range(from, to),
        ),
        supabase.from("incidents").select("id, title, severity, status, created_at, category, walk_in_companions, participant_id").eq("session_id", sessionId!).order("created_at", { ascending: false }),
        supabase
          .from("checkins")
          .select("id, checked_in_at, result, participant_id, event_participants(people(first_name, last_name))")
          .eq("session_id", sessionId!)
          .order("checked_in_at", { ascending: false })
          .limit(10),
      ]);

      if (session.error) throw session.error;
      if (pendingCount.error) throw pendingCount.error;

      // "Confirmados" = personas con plaza asegurada (mismo criterio que el informe):
      // titulares + acompañantes, que es lo que cuenta contra el aforo.
      const personasConPlaza = confirmadosParts.reduce(
        (sum, p) => sum + 1 + (p.companions_count ?? 0),
        0,
      );
      // "Pendientes" = solicitudes aún sin decisión (no aprobadas ni rechazadas).
      const pendientes = pendingCount.count ?? 0;
      const totalPersonsCheckedIn = okCheckins.reduce(
        (sum, c) => sum + 1 + (c.companions_validated ?? 0),
        0,
      );

      const allIncidents = incidents.data ?? [];
      // Entradas registradas vía incidencia (walk-in o resolución manual sin escaneo previo).
      // Se cuentan solo las incidencias de categoría "entrada" que NO están ya vinculadas a un check-in existente.
      const checkedInParticipantIds = new Set(
        okCheckins.map((c) => c.participant_id).filter(Boolean),
      );
      const incidentEntries = allIncidents.filter(
        (i) => i.category === "entrada" && !(i.participant_id && checkedInParticipantIds.has(i.participant_id)),
      );
      const incidentPersons = incidentEntries.reduce(
        (sum, i) => sum + 1 + (i.walk_in_companions ?? 0),
        0,
      );
      const totalDentro = totalPersonsCheckedIn + incidentPersons;

      return {
        session: session.data,
        capacity: session.data?.capacity ?? 0,
        confirmados: personasConPlaza,
        pendientes,
        checkins: okCheckins.length,
        totalPersonsCheckedIn: totalDentro,
        checkinsPersons: totalPersonsCheckedIn,
        incidentEntries: incidentEntries.length,
        incidentPersons,
        incidents: allIncidents.slice(0, 10),
        incidentsAll: allIncidents,
        lastCheckins: last.data ?? [],
        occupancyPct: session.data?.capacity ? Math.round((totalDentro / session.data.capacity) * 100) : 0,
      };
    },
  });
}

export function useSessionIncidents(sessionId?: string) {
  return useQuery({
    queryKey: ["access", "incidents", sessionId],
    enabled: !!sessionId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("incidents")
        .select("*, event_participants(id, people(first_name, last_name))")
        .eq("session_id", sessionId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useAllIncidents() {
  return useQuery({
    queryKey: ["incidents", "all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("incidents")
        .select("*, events(id, name), event_sessions(id, name, starts_at), event_participants(id, people(id, first_name, last_name, dni))")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });
}