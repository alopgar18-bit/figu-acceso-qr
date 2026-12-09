/**
 * Motor de reasignación de butacas canceladas con la lista de espera.
 * Funciones puras: la pantalla, el Excel y el servidor comparten estas reglas.
 */

export type FreeSeat = {
  zone: string;
  row: string;
  number: string;
  cancelledBy: string | null;
  releasedAt: string | null;
};

export type WaitlistCandidate = {
  participantId: string;
  name: string;
  email: string | null;
  phone: string | null;
  /** Orden de llegada a la lista de espera (cadena comparable). */
  order: string;
  /** Grabaciones anteriores en las que se quedó en lista de espera. */
  previousWaitlists: number;
  hadTicketBefore: boolean;
  cancelledBefore: boolean;
};

export type RankedCandidate = WaitlistCandidate & {
  groupKey: string;
  groupSize: number;
  groupNames: string[];
  reason: string;
  /** Aviso para revisar: nombre casi igual al de otra ficha del mismo grupo. */
  warning: string | null;
};

export type ProposalRow = {
  seat: FreeSeat;
  seatKey: string;
  candidate: RankedCandidate | null;
  /** Motivo por el que la butaca queda sin candidato. */
  emptyReason: string | null;
};

export type Proposal = {
  rows: ProposalRow[];
  /** Lista de espera completa en orden de prioridad. */
  ranked: RankedCandidate[];
  /** Quienes no reciben butaca, en orden de prioridad. */
  reserves: RankedCandidate[];
};

/** Historial de una persona en otras grabaciones del mismo evento. */
export type PersonHistory = { previousWaitlists: number; hadTicketBefore: boolean; cancelledBefore: boolean };

/** Estados que no ocupan butaca (igual que la comprobación de butaca duplicada). */
export const NON_OCCUPYING_STATUSES = ["cancelado_asistente", "cancelado_figurarte", "rechazado", "lista_espera"] as const;

/** Misma clave que `seat_physical_key` en la base: zona completa + fila + butaca. */
export function physicalSeatKey(zone?: string | null, row?: string | null, number?: string | null): string {
  const z = (zone ?? "").trim().replace(/[áéíóúÁÉÍÓÚüÜ]/g, (c) => c.normalize("NFD").charAt(0))
    .toUpperCase().replace(/\s+/g, " ");
  return `${z}|${(row ?? "").trim().toLowerCase()}|${(number ?? "").trim()}`;
}

const num = (v: string) => {
  const n = parseInt(v.replace(/\D/g, ""), 10);
  return Number.isNaN(n) ? Number.MAX_SAFE_INTEGER : n;
};

export function compareSeats(a: FreeSeat, b: FreeSeat): number {
  return a.zone.localeCompare(b.zone, "es") || num(a.row) - num(b.row) || a.row.localeCompare(b.row, "es")
    || num(a.number) - num(b.number) || a.number.localeCompare(b.number, "es");
}

/** 0: nunca ha tenido entrada · 1: ya asistió alguna vez · 2: canceló antes. */
function tier(c: WaitlistCandidate): number {
  return c.cancelledBefore ? 2 : c.hadTicketBefore ? 1 : 0;
}

function compareCandidates(a: WaitlistCandidate, b: WaitlistCandidate): number {
  return tier(a) - tier(b) || b.previousWaitlists - a.previousWaitlists
    || a.order.localeCompare(b.order) || a.participantId.localeCompare(b.participantId);
}

export function priorityReason(c: WaitlistCandidate): string {
  const n = c.previousWaitlists;
  const waits = n === 0 ? "Primera vez en lista de espera" : `${n} ${n === 1 ? "grabación" : "grabaciones"} antes en lista de espera`;
  if (c.cancelledBefore) return `${waits}; canceló una entrada anterior`;
  if (c.hadTicketBefore) return `${waits}; ya tuvo entrada en otra grabación`;
  return `${waits}; nunca ha tenido entrada`;
}

const plainName = (v: string) => v.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length] ?? 0;
}

/** Dos fichas del mismo correo con nombre casi igual pueden ser la misma persona apuntada dos veces. */
export function looksLikeSamePerson(a: string, b: string): boolean {
  const x = plainName(a);
  const y = plainName(b);
  if (!x || !y) return false;
  if (x === y || editDistance(x, y) <= 2) return true;
  const tx = x.split(" ");
  const ty = y.split(" ");
  const [short, long] = tx.length <= ty.length ? [tx, ty] : [ty, tx];
  return short.length >= 2 && short.every((t) => long.includes(t));
}

/** Ordena la lista de espera y agrupa a quienes se apuntaron juntos (mismo correo). */
export function rankCandidates(candidates: WaitlistCandidate[]): RankedCandidate[][] {
  const groups = new Map<string, WaitlistCandidate[]>();
  for (const c of candidates) {
    const email = (c.email ?? "").trim().toLowerCase();
    const key = email ? `correo:${email}` : `solo:${c.participantId}`;
    const g = groups.get(key) ?? [];
    g.push(c);
    groups.set(key, g);
  }
  const units: RankedCandidate[][] = [];
  for (const [groupKey, members] of groups) {
    members.sort(compareCandidates);
    const groupNames = members.map((m) => m.name);
    units.push(members.map((m) => {
      const twin = members.find((o) => o !== m && looksLikeSamePerson(o.name, m.name));
      return {
        ...m, groupKey, groupSize: members.length, groupNames, reason: priorityReason(m),
        warning: twin ? `Posible misma persona que ${twin.name}: revisar antes de dar dos butacas` : null,
      };
    }));
  }
  // El grupo entra con la prioridad de su miembro más antiguo.
  units.sort((a, b) => compareCandidates(a[0]!, b[0]!));
  return units;
}

/** Huecos de butacas seguidas dentro de la misma zona y fila. */
export function seatBlocks(seats: FreeSeat[]): FreeSeat[][] {
  const sorted = [...seats].sort(compareSeats);
  const blocks: FreeSeat[][] = [];
  for (const s of sorted) {
    const last = blocks[blocks.length - 1];
    const prev = last?.[last.length - 1];
    if (last && prev && physicalSeatKey(prev.zone, prev.row, "") === physicalSeatKey(s.zone, s.row, "")
      && num(s.number) - num(prev.number) === 1) last.push(s);
    else blocks.push([s]);
  }
  return blocks;
}

export function buildProposal(input: {
  freeSeats: FreeSeat[];
  candidates: WaitlistCandidate[];
  /** Plazas que quedan hasta el aforo de la sesión. */
  capacityLeft: number;
}): Proposal {
  // Una butaca, una persona: se descartan butacas repetidas.
  const seen = new Set<string>();
  const seats = input.freeSeats.filter((s) => {
    const k = physicalSeatKey(s.zone, s.row, s.number);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const units = rankCandidates(input.candidates);
  const blocks = seatBlocks(seats);
  const assigned = new Map<string, RankedCandidate>();
  let left = Math.max(0, input.capacityLeft);

  for (const unit of units) {
    if (left <= 0 || blocks.length === 0) break;
    const size = unit.length;
    if (size > left) continue;
    // Hueco más ajustado: los grupos no se parten y las butacas sueltas van a quien va solo.
    let best = -1;
    for (let i = 0; i < blocks.length; i++) {
      const len = blocks[i]!.length;
      if (len >= size && (best === -1 || len < blocks[best]!.length)) best = i;
    }
    if (best === -1) continue;
    const taken = blocks[best]!.splice(0, size);
    if (blocks[best]!.length === 0) blocks.splice(best, 1);
    taken.forEach((seat, i) => assigned.set(physicalSeatKey(seat.zone, seat.row, seat.number), unit[i]!));
    left -= size;
  }

  const ranked = units.flat();
  const used = new Set([...assigned.values()].map((c) => c.participantId));
  const rows = [...seats].sort(compareSeats).map((seat) => {
    const seatKey = physicalSeatKey(seat.zone, seat.row, seat.number);
    const candidate = assigned.get(seatKey) ?? null;
    return {
      seat, seatKey, candidate,
      emptyReason: candidate ? null : left <= 0 ? "Aforo de la sesión completo" : "Sin candidato en lista de espera para este hueco",
    };
  });
  return { rows, ranked, reserves: ranked.filter((c) => !used.has(c.participantId)) };
}

export function groupLabel(c: RankedCandidate): string {
  if (c.groupSize <= 1) return "Va solo/a";
  const others = c.groupNames.filter((n) => n !== c.name);
  return `Grupo de ${c.groupSize} con ${others.join(", ")}`;
}

export const REASSIGN_CRITERIA = [
  "1. Primero quien más grabaciones lleva en lista de espera sin haber tenido nunca entrada.",
  "2. Después quien ha esperado otras veces pero ya tuvo entrada en alguna grabación.",
  "3. Al final quienes cancelaron su entrada en grabaciones anteriores.",
  "4. A igualdad, el orden de llegada a la lista de espera.",
  "5. Quienes se apuntaron juntos (mismo correo) van en butacas seguidas de la misma fila y no se separan.",
  "6. Las butacas sueltas se dan a quien se apuntó solo.",
  "7. Una butaca, una persona, y nunca por encima del aforo.",
];

/** Contenido del Excel de propuesta (hojas Propuesta, Reservas y Resumen). */
export function buildReassignSheets(opts: {
  eventName: string;
  sessionName: string;
  generatedAt: Date;
  rows: ProposalRow[];
  reserves: RankedCandidate[];
  reservesLimit?: number;
}) {
  const propuesta: (string | number)[][] = [
    ["Zona", "Fila", "Butaca", "Canceló", "Persona propuesta", "Teléfono", "Correo", "Con quién viene", "Veces en lista de espera", "Ha tenido entrada antes", "Motivo", "Revisar"],
    ...opts.rows.map((r) => [
      r.seat.zone, r.seat.row, r.seat.number, r.seat.cancelledBy ?? "",
      r.candidate?.name ?? "(sin asignar)", r.candidate?.phone ?? "", r.candidate?.email ?? "",
      r.candidate ? groupLabel(r.candidate) : "",
      r.candidate ? r.candidate.previousWaitlists : "",
      r.candidate ? (r.candidate.hadTicketBefore ? "Sí" : "No") : "",
      r.candidate?.reason ?? r.emptyReason ?? "",
      r.candidate?.warning ?? "",
    ]),
  ];
  const reservas: (string | number)[][] = [
    ["Orden", "Persona", "Teléfono", "Correo", "Con quién viene", "Veces en lista de espera", "Ha tenido entrada antes", "Motivo", "Revisar"],
    ...opts.reserves.slice(0, opts.reservesLimit ?? 30).map((c, i) => [
      i + 1, c.name, c.phone ?? "", c.email ?? "", groupLabel(c), c.previousWaitlists, c.hadTicketBefore ? "Sí" : "No", c.reason, c.warning ?? "",
    ]),
  ];
  const withCandidate = opts.rows.filter((r) => r.candidate).length;
  const resumen: (string | number)[][] = [
    ["Evento", opts.eventName],
    ["Sesión", opts.sessionName],
    ["Generado", opts.generatedAt.toLocaleString("es-ES", { timeZone: "Europe/Madrid" })],
    ["Butacas libres por cancelación del invitado", opts.rows.length],
    ["Butacas con persona propuesta", withCandidate],
    ["Butacas sin asignar", opts.rows.length - withCandidate],
    ["Propuestas marcadas para revisar", opts.rows.filter((r) => r.candidate?.warning).length],
    ["Personas en lista de espera sin butaca", opts.reserves.length],
    ["Nota", "Propuesta para revisar. No se ha cambiado nada hasta que se aplique desde la pantalla."],
    ["", ""],
    ["Criterios", ""],
    ...REASSIGN_CRITERIA.map((c) => ["", c]),
  ];
  return { propuesta, reservas, resumen };
}

/** Datos en bruto de la sesión, tal como se leen de la base. */
export type ReassignRawData = {
  capacity: number;
  /** Butacas liberadas por cancelación del propio invitado. */
  released: Array<{ seat_zone: string | null; seat_row: string | null; seat_number: string | null; holder_name: string | null; released_at: string | null }>;
  /** Fichas que ocupan plaza en la sesión (todo salvo canceladas, rechazadas y lista de espera). */
  active: Array<{ seat_zone: string | null; seat_row: string | null; seat_number: string | null; companions_count: number | null }>;
  companionSeats: Array<{ seat_zone: string | null; seat_row: string | null; seat_number: string | null }>;
  waitlist: Array<{
    id: string; first_name: string | null; last_name: string | null; email: string | null; phone: string | null;
    created_at: string; batch_at: string | null; row_number: number | null;
  }>;
  /** Historial por ficha de lista de espera (lo calcula `waitlist_reassign_history` en la base). */
  history: Map<string, PersonHistory>;
};

/** Convierte los datos de la sesión en butacas libres, candidatos y plazas restantes. */
export function assembleReassignInput(raw: ReassignRawData): {
  freeSeats: FreeSeat[]; candidates: WaitlistCandidate[]; capacityLeft: number; activeHeadcount: number;
} {
  const occupied = new Set<string>();
  let activeHeadcount = 0;
  for (const p of raw.active) {
    activeHeadcount += 1 + Math.max(0, p.companions_count ?? 0);
    if (p.seat_row && p.seat_number) occupied.add(physicalSeatKey(p.seat_zone, p.seat_row, p.seat_number));
  }
  for (const c of raw.companionSeats) {
    if (c.seat_row && c.seat_number) occupied.add(physicalSeatKey(c.seat_zone, c.seat_row, c.seat_number));
  }
  // Una butaca puede liberarse varias veces: se usa la cancelación más reciente.
  const latest = new Map<string, FreeSeat>();
  for (const r of raw.released) {
    if (!r.seat_row?.trim() || !r.seat_number?.trim()) continue;
    const key = physicalSeatKey(r.seat_zone, r.seat_row, r.seat_number);
    if (occupied.has(key)) continue;
    const prev = latest.get(key);
    if (prev && (prev.releasedAt ?? "") >= (r.released_at ?? "")) continue;
    latest.set(key, {
      zone: (r.seat_zone ?? "").trim(), row: r.seat_row.trim(), number: r.seat_number.trim(),
      cancelledBy: r.holder_name, releasedAt: r.released_at,
    });
  }
  const candidates = raw.waitlist.map((w) => {
    const h = raw.history.get(w.id);
    return {
      participantId: w.id,
      name: [w.first_name, w.last_name].filter(Boolean).join(" ").trim(),
      email: w.email, phone: w.phone,
      order: w.batch_at && w.row_number != null
        ? `${w.batch_at}|${String(w.row_number).padStart(7, "0")}`
        : `${w.created_at}|`,
      previousWaitlists: h?.previousWaitlists ?? 0,
      hadTicketBefore: h?.hadTicketBefore ?? false,
      cancelledBefore: h?.cancelledBefore ?? false,
    };
  });
  return {
    freeSeats: [...latest.values()].sort(compareSeats),
    candidates,
    capacityLeft: Math.max(0, raw.capacity - activeHeadcount),
    activeHeadcount,
  };
}
