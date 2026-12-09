import { Download, Users } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";

function dateLabel(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(date);
}

/** Lista de clientes/leads capturados na página pública, com exportação CSV. */
export function LeadsPanel({ pageId }: { pageId: string }) {
  const leadsQuery = trpc.presell.leads.list.useQuery({ pageId }, { refetchOnWindowFocus: false });
  const exportCsv = trpc.presell.leads.exportCsv.useQuery({ pageId }, { enabled: false });
  const leads = leadsQuery.data ?? [];

  const downloadCsv = async () => {
    try {
      const result = await exportCsv.refetch();
      if (!result.data) throw new Error("Exportação vazia.");
      const blob = new Blob([result.data], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `leads-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("Leads exportados em CSV.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível exportar os leads.");
    }
  };

  return <section className="analytics-section" aria-label="Leads capturados">
    <div className="pages-section-heading">
      <div><h2>Leads capturados</h2><p>Quem deixou nome e WhatsApp na página pública — só o que o visitante digitou.</p></div>
      <button type="button" className="studio-secondary" disabled={!leads.length || exportCsv.isFetching} onClick={() => void downloadCsv()}><Download size={15} />Exportar CSV</button>
    </div>
    {leadsQuery.isLoading ? <p className="muted-text">Carregando leads…</p>
      : leadsQuery.error ? <p role="alert" className="form-error">Não foi possível carregar os leads: {leadsQuery.error.message}</p>
      : leads.length === 0 ? <div className="dashboard-empty"><Users size={21} /><strong>Nenhum lead ainda</strong><p>Ative a captura na seção de conversão e publique a página: os contatos aparecem aqui.</p></div>
      : <table className="analytics-table">
        <thead><tr><th>Nome</th><th>WhatsApp</th><th>Data</th></tr></thead>
        <tbody>
          {leads.map(lead => <tr key={lead.id}>
            <td><strong>{lead.name}</strong></td>
            <td>{lead.whatsapp}</td>
            <td>{dateLabel(lead.createdAt)}</td>
          </tr>)}
        </tbody>
      </table>}
  </section>;
}
