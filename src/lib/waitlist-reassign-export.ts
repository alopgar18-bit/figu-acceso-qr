import * as XLSX from "xlsx";
import JSZip from "jszip";
import { supabase } from "@/integrations/supabase/client";
import { buildReassignSheets, type ProposalRow, type RankedCandidate } from "./waitlist-reassign";

const FROZEN_HEADER =
  '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>';

/** Descarga la propuesta que hay en pantalla (con los cambios manuales). No modifica nada. */
export async function exportReassignProposalExcel(opts: {
  sessionId: string;
  sessionName: string;
  eventName: string;
  rows: ProposalRow[];
  reserves: RankedCandidate[];
}): Promise<number> {
  const sheets = buildReassignSheets({
    eventName: opts.eventName, sessionName: opts.sessionName, generatedAt: new Date(),
    rows: opts.rows, reserves: opts.reserves,
  });
  const wb = XLSX.utils.book_new();
  const add = (name: string, aoa: (string | number)[][], cols: number[]) => {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = cols.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add("Propuesta", sheets.propuesta, [24, 8, 8, 30, 32, 14, 34, 44, 12, 12, 60, 60]);
  add("Reservas", sheets.reservas, [8, 32, 14, 34, 44, 12, 12, 60, 60]);
  add("Resumen", sheets.resumen, [44, 100]);

  // La versión comunitaria de XLSX no escribe paneles inmovilizados: se añaden al archivo generado.
  const zip = await JSZip.loadAsync(XLSX.write(wb, { bookType: "xlsx", type: "array" }));
  for (const path of ["xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]) {
    const file = zip.file(path);
    if (!file) continue;
    const xml = await file.async("string");
    zip.file(path, /<sheetViews>/.test(xml)
      ? xml.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, FROZEN_HEADER)
      : xml.replace(/(<sheetData)/, `${FROZEN_HEADER}$1`));
  }
  const blob = await zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const slug = opts.sessionName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sesion";
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `propuesta-reasignacion-${slug}-${Date.now()}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  const { data: userData } = await supabase.auth.getUser();
  const { error: auditError } = await supabase.from("audit_logs").insert({
    action: "report.export.waitlist_reassign.xlsx",
    entity_type: "session",
    entity_id: opts.sessionId,
    session_id: opts.sessionId,
    actor_id: userData.user?.id ?? null,
    actor_email: userData.user?.email ?? null,
    changes: { format: "xlsx", row_count: opts.rows.length },
  });
  if (auditError) console.warn("No se pudo registrar la exportación", auditError);
  return opts.rows.length;
}
