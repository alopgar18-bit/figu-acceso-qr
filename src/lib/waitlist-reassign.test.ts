import { describe, expect, it } from "vitest";
import {
  assembleReassignInput, buildProposal, looksLikeSamePerson, physicalSeatKey,
  type FreeSeat, type WaitlistCandidate,
} from "./waitlist-reassign";

const seat = (zone: string, row: string, number: string): FreeSeat => ({ zone, row, number, cancelledBy: null, releasedAt: null });
const cand = (id: string, over: Partial<WaitlistCandidate> = {}): WaitlistCandidate => ({
  participantId: id, name: id, email: null, phone: null, order: id,
  previousWaitlists: 0, hadTicketBefore: false, cancelledBefore: false, ...over,
});
const who = (p: ReturnType<typeof buildProposal>) => p.rows.map((r) => r.candidate?.participantId ?? null);

describe("reasignación de canceladas con lista de espera", () => {
  it("da prioridad a quien más veces ha esperado sin haber tenido nunca entrada", () => {
    const p = buildProposal({
      freeSeats: [seat("PATIO", "1", "5")],
      candidates: [cand("nuevo"), cand("espero2", { previousWaitlists: 2 }), cand("espero6", { previousWaitlists: 6 })],
      capacityLeft: 10,
    });
    expect(who(p)).toEqual(["espero6"]);
    expect(p.reserves.map((c) => c.participantId)).toEqual(["espero2", "nuevo"]);
  });

  it("pone después a quien ya tuvo entrada y al final a quien canceló antes", () => {
    const p = buildProposal({
      freeSeats: [seat("PATIO", "1", "1"), seat("PATIO", "3", "1"), seat("PATIO", "5", "1")],
      candidates: [
        cand("cancelo", { previousWaitlists: 9, cancelledBefore: true }),
        cand("asistio", { previousWaitlists: 8, hadTicketBefore: true }),
        cand("nunca"),
      ],
      capacityLeft: 10,
    });
    expect(who(p)).toEqual(["nunca", "asistio", "cancelo"]);
  });

  it("a igualdad respeta el orden de llegada a la lista", () => {
    const p = buildProposal({
      freeSeats: [seat("PATIO", "1", "1")],
      candidates: [cand("b", { order: "0002" }), cand("a", { order: "0001" })],
      capacityLeft: 10,
    });
    expect(who(p)).toEqual(["a"]);
  });

  it("sienta junto al grupo del mismo correo y deja la butaca suelta a quien va solo", () => {
    const p = buildProposal({
      freeSeats: [seat("PATIO", "2", "9"), seat("PATIO", "4", "14"), seat("PATIO", "4", "15")],
      candidates: [
        cand("solo", { previousWaitlists: 5 }),
        cand("g1", { email: "Familia@correo.es", previousWaitlists: 3 }),
        cand("g2", { email: "familia@correo.es " }),
      ],
      capacityLeft: 10,
    });
    expect(who(p)).toEqual(["solo", "g1", "g2"]);
  });

  it("no parte un grupo: si no hay hueco de su tamaño pasa el siguiente y queda en reservas", () => {
    const p = buildProposal({
      freeSeats: [seat("PATIO", "4", "14"), seat("PATIO", "4", "15")],
      candidates: [
        cand("t1", { email: "trio@correo.es", previousWaitlists: 7 }),
        cand("t2", { email: "trio@correo.es" }),
        cand("t3", { email: "trio@correo.es" }),
        cand("p1", { email: "par@correo.es" }),
        cand("p2", { email: "par@correo.es" }),
      ],
      capacityLeft: 10,
    });
    expect(who(p)).toEqual(["p1", "p2"]);
    expect(p.reserves.map((c) => c.participantId)).toEqual(["t1", "t2", "t3"]);
  });

  it("butacas no seguidas o de filas distintas no forman hueco de grupo", () => {
    const p = buildProposal({
      freeSeats: [seat("PATIO", "4", "14"), seat("PATIO", "4", "16"), seat("PATIO", "5", "15")],
      candidates: [cand("p1", { email: "par@correo.es" }), cand("p2", { email: "par@correo.es" })],
      capacityLeft: 10,
    });
    expect(who(p)).toEqual([null, null, null]);
  });

  it("nunca propone por encima del aforo", () => {
    const p = buildProposal({
      freeSeats: [seat("PATIO", "1", "1"), seat("PATIO", "3", "1"), seat("PATIO", "5", "1")],
      candidates: [cand("a"), cand("b"), cand("c")],
      capacityLeft: 2,
    });
    expect(who(p).filter(Boolean)).toHaveLength(2);
    expect(p.rows[2]?.emptyReason).toBe("Aforo de la sesión completo");
  });

  it("una butaca repetida solo se ofrece una vez", () => {
    const p = buildProposal({
      freeSeats: [seat("Patio  de butacas", "A", "7"), seat("PATIO DE BUTACAS", "a", "7 ")],
      candidates: [cand("a"), cand("b")],
      capacityLeft: 10,
    });
    expect(p.rows).toHaveLength(1);
  });

  it("distingue zonas completas y normaliza como la base", () => {
    expect(physicalSeatKey(' Anfiteatro  "B"', "3", "10")).toBe('ANFITEATRO "B"|3|10');
    expect(physicalSeatKey("Palco Proscénio", "A", " 2")).toBe("PALCO PROSCENIO|a|2");
    expect(physicalSeatKey("PALCO 1", "1", "1")).not.toBe(physicalSeatKey("PALCO 2", "1", "1"));
  });

  it("avisa cuando dos fichas del mismo correo parecen la misma persona", () => {
    expect(looksLikeSamePerson("Concepción Solís garrido", "Concepción Solis garrifo")).toBe(true);
    expect(looksLikeSamePerson("Jorge Martínez Vázquez", "Jorge Martínez")).toBe(true);
    expect(looksLikeSamePerson("Manolo Rodríguez Hernández", "Francisca Moreno Solís")).toBe(false);
    const p = buildProposal({
      freeSeats: [seat("PATIO", "4", "14"), seat("PATIO", "4", "15")],
      candidates: [cand("a", { name: "Ana Ruiz Gil", email: "a@x.es" }), cand("b", { name: "Ana Ruiz", email: "a@x.es" })],
      capacityLeft: 10,
    });
    expect(p.rows.every((r) => r.candidate?.warning)).toBe(true);
  });

  it("solo ofrece butacas canceladas que siguen libres y descuenta el aforo ocupado", () => {
    const input = assembleReassignInput({
      capacity: 5,
      released: [
        { seat_zone: "PATIO", seat_row: "1", seat_number: "1", holder_name: "Ana", released_at: "2026-12-08T10:00:00Z" },
        { seat_zone: "PATIO", seat_row: "1", seat_number: "1", holder_name: "Luis", released_at: "2026-12-09T10:00:00Z" },
        { seat_zone: "Patio", seat_row: "1", seat_number: "2", holder_name: "Eva", released_at: "2026-12-08T10:00:00Z" },
        { seat_zone: "PATIO", seat_row: "1", seat_number: "3", holder_name: "Sol", released_at: "2026-12-08T10:00:00Z" },
      ],
      active: [
        { seat_zone: "PATIO", seat_row: "1", seat_number: "2", companions_count: 1 },
        { seat_zone: "PATIO", seat_row: "9", seat_number: "9", companions_count: 0 },
      ],
      companionSeats: [{ seat_zone: "patio", seat_row: "1", seat_number: "3" }],
      waitlist: [{ id: "w1", first_name: "Rosa", last_name: "Gil", email: null, phone: null, created_at: "2026-12-08", batch_at: "2026-12-08", row_number: 4 }],
      history: new Map([["w1", { previousWaitlists: 3, hadTicketBefore: false, cancelledBefore: false }]]),
    });
    expect(input.freeSeats.map((s) => `${s.number}:${s.cancelledBy}`)).toEqual(["1:Luis"]);
    expect(input.capacityLeft).toBe(2);
    expect(input.candidates[0]).toMatchObject({ name: "Rosa Gil", previousWaitlists: 3 });
  });
});
