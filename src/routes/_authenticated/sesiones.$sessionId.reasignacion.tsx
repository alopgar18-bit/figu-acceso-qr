import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ArrowLeft, CheckCircle2, FileSpreadsheet, Loader2, RefreshCw, Send, UserRoundPen, X } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { DangerousActionDialog } from "@/components/dangerous-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useWaitlistReassign } from "@/lib/use-waitlist-reassign";
import { applyReassignment } from "@/lib/waitlist-reassign.functions";
import { exportReassignProposalExcel } from "@/lib/waitlist-reassign-export";
import { groupLabel, type ProposalRow, type RankedCandidate } from "@/lib/waitlist-reassign";

export const Route = createFileRoute("/_authenticated/sesiones/$sessionId/reasignacion")({
  head: () => ({ meta: [{ title: "Reasignar butacas canceladas · FIGURARTE" }, { name: "robots", content: "noindex" }] }),
  component: ReasignacionPage,
});

const APPLY_CHUNK = 15;
const seatText = (r: ProposalRow) => `${r.seat.zone} · Fila ${r.seat.row} · Butaca ${r.seat.number}`;

function ReasignacionPage() {
  const { sessionId } = Route.useParams();
  const navigate = useNavigate();
  const { hasAnyRole, rolesLoading } = useAuth();
  const allowed = hasAnyRole(["superadmin", "admin_figurarte", "coordinador"]);
  const { data, isLoading, isFetching, error, refetch } = useWaitlistReassign(sessionId, allowed);
  const apply = useServerFn(applyReassignment);

  // Butaca → persona propuesta (null = dejar vacía). Se reinicia con cada recálculo.
  const [assignment, setAssignment] = useState<Record<string, string | null>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pickerSeat, setPickerSeat] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [applying, setApplying] = useState<{ done: number; total: number } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [appliedIds, setAppliedIds] = useState<string[]>([]);
  const [rejected, setRejected] = useState<Array<{ name: string; seat: string; reason: string }>>([]);

  const loadedAt = data?.loadedAt;
  useEffect(() => {
    if (!data) return;
    const next: Record<string, string | null> = {};
    const sel = new Set<string>();
    for (const r of data.proposal.rows) {
      next[r.seatKey] = r.candidate?.participantId ?? null;
      if (r.candidate) sel.add(r.seatKey);
    }
    setAssignment(next);
    setSelected(sel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedAt]);

  const byId = useMemo(
    () => new Map((data?.proposal.ranked ?? []).map((c) => [c.participantId, c])),
    [data],
  );
  const rows: ProposalRow[] = useMemo(
    () => (data?.proposal.rows ?? []).map((r) => {
      const id = r.seatKey in assignment ? assignment[r.seatKey] ?? null : r.candidate?.participantId ?? null;
      const candidate = id ? byId.get(id) ?? null : null;
      return { ...r, candidate, emptyReason: candidate ? null : id === null && r.candidate ? "Se deja vacía" : r.emptyReason ?? "Se deja vacía" };
    }),
    [data, assignment, byId],
  );
  const seatOfPerson = useMemo(() => {
    const m = new Map<string, ProposalRow>();
    for (const r of rows) if (r.candidate) m.set(r.candidate.participantId, r);
    return m;
  }, [rows]);
  const reserves = useMemo(
    () => (data?.proposal.ranked ?? []).filter((c) => !seatOfPerson.has(c.participantId)),
    [data, seatOfPerson],
  );
  const toApply = rows.filter((r) => r.candidate && selected.has(r.seatKey));
  const withCandidate = rows.filter((r) => r.candidate);
  const allSelected = withCandidate.length > 0 && toApply.length === withCandidate.length;

  const toggle = (key: string, on: boolean) => setSelected((prev) => {
    const next = new Set(prev);
    if (on) next.add(key); else next.delete(key);
    return next;
  });

  const choose = (seatKey: string, person: RankedCandidate) => {
    setAssignment((prev) => {
      const next = { ...prev };
      const replaced = prev[seatKey] ?? null;
      // Si la persona elegida ya tenía otra butaca propuesta, se intercambian.
      const other = Object.keys(prev).find((k) => prev[k] === person.participantId);
      if (other && other !== seatKey) next[other] = replaced;
      next[seatKey] = person.participantId;
      return next;
    });
    toggle(seatKey, true);
    if (person.groupSize > 1) toast.info(`${person.name} se apuntó en ${groupLabel(person).toLowerCase()}: comprueba que su grupo queda junto.`);
    setPickerSeat(null);
    setSearch("");
  };

  const runApply = async () => {
    const items = toApply.map((r) => ({
      participant_id: r.candidate!.participantId, zone: r.seat.zone, row: r.seat.row, number: r.seat.number,
    }));
    const done: string[] = [];
    const bad: Array<{ name: string; seat: string; reason: string }> = [];
    setApplying({ done: 0, total: items.length });
    try {
      for (let i = 0; i < items.length; i += APPLY_CHUNK) {
        const res = await apply({ data: { session_id: sessionId, items: items.slice(i, i + APPLY_CHUNK) } });
        done.push(...res.applied.map((a) => a.participant_id));
        bad.push(...res.rejected.map((r) => ({ name: byId.get(r.participant_id)?.name ?? "", seat: r.seat, reason: r.reason })));
        setApplying({ done: Math.min(i + APPLY_CHUNK, items.length), total: items.length });
      }
      if (done.length > 0) toast.success(`${done.length} ${done.length === 1 ? "entrada creada" : "entradas creadas"} con butaca y QR`);
      if (bad.length > 0) toast.warning(`${bad.length} no se han podido aplicar: revisa el detalle`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo aplicar la reasignación");
    } finally {
      setAppliedIds((prev) => [...new Set([...prev, ...done])]);
      setRejected(bad);
      setApplying(null);
      await refetch();
    }
  };

  const sendTickets = () => {
    if (!data || appliedIds.length === 0) return;
    const key = `bulk-send-${Date.now()}`;
    try {
      sessionStorage.setItem(key, JSON.stringify(appliedIds));
    } catch {
      toast.error("No se pudo preparar la selección para el envío.");
      return;
    }
    navigate({ to: "/comunicaciones/envio", search: { selection_key: key, event_id: data.session.eventId, session_id: sessionId } });
  };

  const exportExcel = async () => {
    if (!data) return;
    setExporting(true);
    try {
      await exportReassignProposalExcel({
        sessionId, sessionName: data.session.name, eventName: data.session.eventName, rows, reserves,
      });
      toast.success("Propuesta exportada");
    } catch {
      toast.error("Error generando el Excel de la propuesta");
    } finally {
      setExporting(false);
    }
  };

  const pickerRow = pickerSeat ? rows.find((r) => r.seatKey === pickerSeat) ?? null : null;
  const pickerList = useMemo(() => {
    const q = search.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const all = data?.proposal.ranked ?? [];
    const hit = q
      ? all.filter((c) => `${c.name} ${c.email ?? ""} ${c.phone ?? ""}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(q))
      : all.filter((c) => !seatOfPerson.has(c.participantId));
    return hit.slice(0, 40);
  }, [search, data, seatOfPerson]);

  const back = (
    <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
      {data ? (
        <Link to="/eventos/$eventId/sesiones/$sessionId" params={{ eventId: data.session.eventId, sessionId }}>
          <ArrowLeft className="h-4 w-4 mr-1" />Volver a la sesión
        </Link>
      ) : (
        <Link to="/sesiones"><ArrowLeft className="h-4 w-4 mr-1" />Sesiones</Link>
      )}
    </Button>
  );

  if (!rolesLoading && !allowed) {
    return (
      <div>
        {back}
        <PageHeader title="Reasignar canceladas" description="Solo administración y coordinación pueden reasignar butacas." />
      </div>
    );
  }

  return (
    <div>
      {back}
      <PageHeader
        eyebrow={data ? `${data.session.eventName} · ${data.session.name}` : "Sesión"}
        title="Reasignar canceladas"
        description="Butacas que han quedado libres porque el invitado canceló, con una propuesta de la lista de espera. Nada cambia hasta que pulses «Dar entrada»."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching || !!applying}>
              <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? "animate-spin" : ""}`} />Recalcular propuesta
            </Button>
            <Button variant="outline" size="sm" onClick={exportExcel} disabled={!data || rows.length === 0 || exporting}>
              <FileSpreadsheet className="h-4 w-4 mr-2" />Exportar propuesta (Excel)
            </Button>
          </>
        }
      />

      {error ? (
        <div className="border border-destructive/50 p-6 space-y-3">
          <p className="text-sm">No se han podido cargar las butacas libres: {error.message}</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>Reintentar</Button>
        </div>
      ) : isLoading || !data ? (
        <div className="flex items-center gap-3 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Calculando la propuesta con el historial de la lista de espera…
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat label="Butacas libres" value={rows.length} />
            <Stat label="Con persona propuesta" value={withCandidate.length} />
            <Stat label="En lista de espera" value={data.waitlistTotal} />
            <Stat label="Plazas hasta el aforo" value={data.capacityLeft} />
          </div>

          {appliedIds.length > 0 && (
            <Card className="border-primary/40">
              <CardContent className="p-4 grid grid-cols-[minmax(0,1fr)] sm:flex sm:items-center sm:justify-between gap-3">
                <div className="flex items-start gap-2 min-w-0">
                  <CheckCircle2 className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                  <p className="text-sm min-w-0">
                    <span className="font-semibold">{appliedIds.length} {appliedIds.length === 1 ? "entrada creada" : "entradas creadas"}</span> con butaca y QR en esta visita. Todavía no se ha enviado nada.
                  </p>
                </div>
                <Button onClick={sendTickets} className="shrink-0">
                  <Send className="h-4 w-4 mr-2" />Enviar entradas a estas personas
                </Button>
              </CardContent>
            </Card>
          )}

          {rejected.length > 0 && (
            <Card className="border-destructive/40">
              <CardHeader className="pb-2"><CardTitle className="text-base">No aplicadas ({rejected.length})</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                {rejected.map((r, i) => (
                  <p key={i}><span className="font-medium">{r.name}</span> · {r.seat}: {r.reason}</p>
                ))}
              </CardContent>
            </Card>
          )}

          {rows.length === 0 ? (
            <div className="border p-8 text-center text-sm text-muted-foreground">
              No hay butacas libres por cancelación del invitado en esta sesión.
            </div>
          ) : (
            <Card>
              <CardHeader className="pb-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <CardTitle className="text-base min-w-0">Propuesta</CardTitle>
                  <label className="flex items-center gap-2 text-sm shrink-0 cursor-pointer">
                    <Checkbox
                      checked={allSelected}
                      onCheckedChange={(v) => setSelected(v === true ? new Set(withCandidate.map((r) => r.seatKey)) : new Set())}
                    />
                    Seleccionar todas
                  </label>
                </div>
              </CardHeader>
              <CardContent className="p-0 divide-y">
                {rows.map((r) => (
                  <div key={r.seatKey} className="p-4 grid grid-cols-[auto_minmax(0,1fr)] gap-3" data-testid="reassign-row">
                    <Checkbox
                      className="mt-1"
                      aria-label={`Seleccionar ${seatText(r)}`}
                      disabled={!r.candidate}
                      checked={!!r.candidate && selected.has(r.seatKey)}
                      onCheckedChange={(v) => toggle(r.seatKey, v === true)}
                    />
                    <div className="min-w-0 space-y-1.5">
                      <div className="font-semibold text-sm break-words">{seatText(r)}</div>
                      <div className="text-xs text-muted-foreground break-words">Canceló: {r.seat.cancelledBy || "—"}</div>
                      {r.candidate ? (
                        <div className="text-sm space-y-1">
                          <div className="break-words">
                            <span className="text-muted-foreground">Propuesto: </span>
                            <span className="font-medium">{r.candidate.name}</span>
                          </div>
                          <div className="text-xs text-muted-foreground break-words">{r.candidate.reason}</div>
                          <div className="flex flex-wrap gap-1.5">
                            <Badge variant="secondary" className="font-normal whitespace-normal text-left">{groupLabel(r.candidate)}</Badge>
                            {r.candidate.warning && (
                              <Badge variant="outline" className="font-normal whitespace-normal text-left border-amber-500 text-amber-700 dark:text-amber-400">
                                <AlertTriangle className="h-3 w-3 mr-1 shrink-0" />{r.candidate.warning}
                              </Badge>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="text-sm text-muted-foreground">{r.emptyReason}</div>
                      )}
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button variant="outline" size="sm" onClick={() => { setPickerSeat(r.seatKey); setSearch(""); }}>
                          <UserRoundPen className="h-4 w-4 mr-1.5" />{r.candidate ? "Cambiar persona" : "Elegir persona"}
                        </Button>
                        {r.candidate && (
                          <Button variant="ghost" size="sm" onClick={() => { setAssignment((p) => ({ ...p, [r.seatKey]: null })); toggle(r.seatKey, false); }}>
                            <X className="h-4 w-4 mr-1.5" />Dejar vacía
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {rows.length > 0 && (
            <div className="sticky bottom-0 z-10 -mx-4 px-4 py-3 bg-background/95 border-t backdrop-blur-sm grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <p className="text-sm text-muted-foreground min-w-0">
                {applying ? `Aplicando ${applying.done} de ${applying.total}…` : `${toApply.length} de ${rows.length} butacas seleccionadas`}
              </p>
              <Button onClick={() => setConfirmOpen(true)} disabled={toApply.length === 0 || !!applying || isFetching} className="shrink-0">
                {applying && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Dar entrada a {toApply.length}
              </Button>
            </div>
          )}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Reservas</CardTitle>
              <p className="text-xs text-muted-foreground">Siguientes personas en orden, para cubrir nuevas cancelaciones.</p>
            </CardHeader>
            <CardContent className="p-0 divide-y">
              {reserves.slice(0, 30).map((c, i) => (
                <div key={c.participantId} className="px-4 py-2.5 grid grid-cols-[auto_minmax(0,1fr)] gap-3 text-sm">
                  <span className="text-muted-foreground tabular-nums w-6">{i + 1}</span>
                  <div className="min-w-0">
                    <div className="font-medium break-words">{c.name}</div>
                    <div className="text-xs text-muted-foreground break-words">{c.reason} · {groupLabel(c)}</div>
                  </div>
                </div>
              ))}
              {reserves.length === 0 && <p className="p-4 text-sm text-muted-foreground">No queda nadie en lista de espera.</p>}
            </CardContent>
          </Card>
        </div>
      )}

      <DangerousActionDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`¿Dar entrada a ${toApply.length} ${toApply.length === 1 ? "persona" : "personas"}?`}
        description={
          <>
            <p>Pasarán de lista de espera a tener entrada con su butaca y su QR. No se envía ninguna comunicación: podrás enviarles la entrada al terminar.</p>
            <p>Las entradas y butacas que ya existen no se modifican.</p>
          </>
        }
        affectedCount={toApply.length}
        confirmWord="APLICAR"
        destructiveLabel="Dar entrada"
        loading={!!applying}
        onConfirm={runApply}
      />

      <Dialog open={!!pickerRow} onOpenChange={(o) => { if (!o) setPickerSeat(null); }}>
        <DialogContent className="max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Elegir persona</DialogTitle>
            <DialogDescription>{pickerRow ? seatText(pickerRow) : ""}</DialogDescription>
          </DialogHeader>
          <Input
            placeholder="Buscar por nombre, correo o teléfono"
            aria-label="Buscar en la lista de espera"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="overflow-y-auto divide-y border min-h-0">
            {pickerList.map((c) => {
              const current = seatOfPerson.get(c.participantId);
              return (
                <button
                  key={c.participantId}
                  type="button"
                  className="w-full text-left px-3 py-2.5 hover:bg-muted focus-visible:bg-muted outline-hidden"
                  onClick={() => pickerSeat && choose(pickerSeat, c)}
                >
                  <div className="text-sm font-medium break-words">{c.name}</div>
                  <div className="text-xs text-muted-foreground break-words">{c.reason} · {groupLabel(c)}</div>
                  {current && <div className="text-xs text-primary break-words">Ya propuesto en {seatText(current)}: se intercambian</div>}
                  {c.warning && <div className="text-xs text-amber-700 dark:text-amber-400 break-words">{c.warning}</div>}
                </button>
              );
            })}
            {pickerList.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nadie coincide en la lista de espera.</p>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="border p-3">
      <div className="text-2xl font-black tabular-nums">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}
