import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Trash2, CheckCircle2, ClipboardCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { SessionForm } from "@/components/session-form";
import { useEvent, useSession, useDeleteSession } from "@/lib/use-events";
import { promoteAssignedSeatsToQR } from "@/lib/seats.functions";
import { auditSessionSeats, exportSeatAuditExcel } from "@/lib/seat-audit-export";

export const Route = createFileRoute("/_authenticated/eventos/$eventId/sesiones/$sessionId")({
  component: Page,
});

function Page() {
  const { eventId, sessionId } = Route.useParams();
  const navigate = useNavigate();
  const { data: event } = useEvent(eventId);
  const { data: session, isLoading, error, refetch } = useSession(sessionId);
  const del = useDeleteSession();

  const onDelete = async () => {
    try {
      await del.mutateAsync(sessionId);
      toast.success("Sesión eliminada");
      navigate({ to: "/eventos/$eventId", params: { eventId } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo eliminar");
    }
  };

  return (
    <div>
      <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
        <Link to="/eventos/$eventId" params={{ eventId }}>
          <ArrowLeft className="h-4 w-4 mr-1" />Volver al evento
        </Link>
      </Button>
      <PageHeader
        eyebrow={event?.name ?? "Sesión"}
        title={session?.name ?? "Cargando…"}
        description="Edita los datos operativos de la sesión."
        actions={
          <div className="flex gap-2">
            <Button asChild variant="outline">
              <Link to="/sesiones/$sessionId/plano" params={{ sessionId }}>
                Ver plano
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/sesiones/$sessionId/reasignacion" params={{ sessionId }}>
                Reasignar canceladas
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link
                to="/informes/$eventId"
                params={{ eventId }}
                search={{ session_id: sessionId }}
              >
                Ver informe
              </Link>
            </Button>
            <PromoteSeatsButton sessionId={sessionId} />
            <SeatAuditButton sessionId={sessionId} sessionName={session?.name} />
            <Button asChild>
              <Link
                to="/comunicaciones/envio"
                search={{ event_id: eventId, session_id: sessionId }}
              >
                Enviar invitaciones
              </Link>
            </Button>
            <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" className="text-destructive hover:text-destructive">
                <Trash2 className="h-4 w-4 mr-2" />Eliminar
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Eliminar esta sesión?</AlertDialogTitle>
                <AlertDialogDescription>
                  Esta acción no se puede deshacer. Se eliminarán también los participantes asociados si las reglas lo permiten.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={onDelete} className="bg-destructive text-destructive-foreground">Eliminar</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
            </AlertDialog>
          </div>
        }
      />
      {error ? (
        <div className="border border-destructive/50 bg-background p-6 space-y-3">
          <p className="font-medium">No se pudo cargar la sesión</p>
          <p className="text-sm text-muted-foreground">{error instanceof Error ? error.message : "Error de carga"}</p>
          <Button variant="outline" onClick={() => void refetch()}>Reintentar</Button>
        </div>
      ) : isLoading || !event || !session ? (
        <Skeleton className="h-96" />
      ) : (
        <SessionForm event={event} session={session} />
      )}
    </div>
  );
}

function PromoteSeatsButton({ sessionId }: { sessionId: string }) {
  const qc = useQueryClient();
  const runFn = useServerFn(promoteAssignedSeatsToQR);
  const mut = useMutation({
    mutationFn: () => runFn({ data: { session_id: sessionId } }),
    onSuccess: (r) => {
      toast.success(
        `Promovidos: ${r.promoted} · QR emitidos: ${r.ticketsCreated} · ya con entrada: ${r.alreadyOk} · cancelados omitidos: ${r.skippedCancelled} (total con butaca: ${r.totalWithSeat})`,
      );
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
      qc.invalidateQueries({ queryKey: ["session-light", sessionId] });
    },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Button onClick={() => mut.mutate()} disabled={mut.isPending} variant="default">
      {mut.isPending ? (
        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
      ) : (
        <CheckCircle2 className="h-4 w-4 mr-2" />
      )}
      Pasar a QR los que tengan butaca
    </Button>
  );
}
function SeatAuditButton({ sessionId, sessionName }: { sessionId: string; sessionName?: string }) {
  const mut = useMutation({
    mutationFn: async () => {
      const rows = await auditSessionSeats(sessionId);
      const problemas = rows.filter((r) => r.problema).length;
      exportSeatAuditExcel(rows, sessionName);
      return { total: rows.length, problemas };
    },
    onSuccess: (r) =>
      r.problemas === 0
        ? toast.success(`Todo correcto: ${r.total} aceptados con butaca, email y teléfono válidos.`)
        : toast.warning(`${r.problemas} de ${r.total} necesitan revisión. Excel descargado.`),
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Button variant="outline" onClick={() => mut.mutate()} disabled={mut.isPending}>
      {mut.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <ClipboardCheck className="h-4 w-4 mr-2" />}
      Revisar butacas
    </Button>
  );
}
