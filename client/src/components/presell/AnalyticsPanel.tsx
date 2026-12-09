import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { trpc } from "@/lib/trpc";

type Days = 7 | 30;

function formatDay(isoDate: string): string {
  const date = new Date(`${isoDate}T12:00:00`);
  return Number.isNaN(date.getTime()) ? isoDate : new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" }).format(date);
}

function percent(value: number): string {
  return `${(value * 100).toFixed(1).replace(".", ",")}%`;
}

function DaysToggle({ days, onChange }: { days: Days; onChange: (days: Days) => void }) {
  return <div className="analytics-days-toggle" role="group" aria-label="Período do analytics">
    {([7, 30] as const).map(option => <button
      key={option}
      type="button"
      aria-pressed={days === option}
      className={days === option ? "active" : ""}
      onClick={() => onChange(option)}
    >{option === 7 ? "Últimos 7 dias" : "Últimos 30 dias"}</button>)}
  </div>;
}

function DailyTable({ daily }: { daily: Array<{ date: string; views: number; clicks: number }> }) {
  const max = Math.max(1, ...daily.map(day => day.views + day.clicks));
  return <table className="analytics-table">
    <thead><tr><th>Dia</th><th>Views</th><th>Cliques</th><th>Evolução</th></tr></thead>
    <tbody>
      {daily.map(day => <tr key={day.date}>
        <td>{formatDay(day.date)}</td>
        <td>{day.views}</td>
        <td>{day.clicks}</td>
        <td><span className="analytics-bar" style={{ width: `${Math.max(2, Math.round(((day.views + day.clicks) / max) * 100))}%` }} /></td>
      </tr>)}
    </tbody>
  </table>;
}

function TopList({ title, items, empty }: { title: string; items: Array<{ elementId: string; clicks: number; clickRate: number }>; empty: string }) {
  if (items.length === 0) return <div className="analytics-top"><h4>{title}</h4><p className="muted-text">{empty}</p></div>;
  return <div className="analytics-top"><h4>{title}</h4><ol>
    {items.slice(0, 5).map(item => <li key={item.elementId}>
      <span className="analytics-top-id" title={item.elementId}>{item.elementId}</span>
      <strong>{item.clicks} {item.clicks === 1 ? "clique" : "cliques"}</strong>
      <small>{percent(item.clickRate)} das views</small>
    </li>)}
  </ol></div>;
}

/** Visão geral do analytics de todas as páginas do dono (dashboard). */
export function AnalyticsOverview() {
  const [days, setDays] = useState<Days>(30);
  const overview = trpc.presell.analytics.overview.useQuery({ days }, { refetchOnWindowFocus: false });
  const leadsCounts = trpc.presell.leads.counts.useQuery(undefined, { refetchOnWindowFocus: false });
  const data = overview.data;
  const totalLeads = (leadsCounts.data ?? []).reduce((sum, item) => sum + item.count, 0);
  return <section className="analytics-section" aria-label="Analytics das páginas">
    <div className="pages-section-heading">
      <div><h2>Analytics</h2><p>Views e cliques das suas páginas publicadas — só contagens, sem dados de visitantes.</p></div>
      <DaysToggle days={days} onChange={setDays} />
    </div>
    {overview.isLoading ? <div className="dashboard-empty"><span className="loading-spinner" />Carregando analytics…</div>
      : overview.error ? <div className="dashboard-error" role="alert"><strong>Não foi possível carregar o analytics.</strong><p>{overview.error.message}</p></div>
      : <>
        <div className="metric-grid analytics-metrics" aria-label="Totais do período">
          <article className="metric-card"><span>VIEWS NO PERÍODO</span><strong>{data?.totalViews ?? 0}</strong><small>Carregamentos da página pública</small></article>
          <article className="metric-card"><span>CLIQUES NO PERÍODO</span><strong className="metric-live">{data?.totalClicks ?? 0}</strong><small>Botões, redes e destaques</small></article>
          <article className="metric-card"><span>TAXA DE CLIQUE</span><strong>{data && data.totalViews > 0 ? percent(data.totalClicks / data.totalViews) : "—"}</strong><small>Cliques por view no período</small></article>
          <article className="metric-card"><span>LEADS CAPTURADOS</span><strong className="metric-live">{leadsCounts.isLoading ? "—" : totalLeads}</strong><small>Nome + WhatsApp enviados no total</small></article>
        </div>
        {!data?.pages.length ? <div className="dashboard-empty"><BarChart3 size={21} /><strong>Sem dados ainda</strong><p>Publique uma página e compartilhe o link: as views aparecem aqui.</p></div>
          : <table className="analytics-table analytics-pages-table">
            <thead><tr><th>Página</th><th>Status</th><th>Views</th><th>Cliques</th><th>Taxa de clique</th></tr></thead>
            <tbody>
              {data.pages.map(page => <tr key={page.pageId}>
                <td><strong>{page.name}</strong><small>/p/{page.slug}</small></td>
                <td>{page.status === "published" ? "Publicada" : "Rascunho"}</td>
                <td>{page.views}</td>
                <td>{page.clicks}</td>
                <td>{page.views > 0 ? percent(page.clickRate) : "—"}</td>
              </tr>)}
            </tbody>
          </table>}
      </>}
  </section>;
}

/** Analytics de uma página (detalhe no editor): totais, top itens e evolução diária. */
export function PageAnalytics({ pageId }: { pageId: string }) {
  const [days, setDays] = useState<Days>(30);
  const summary = trpc.presell.analytics.summary.useQuery({ pageId, days }, { refetchOnWindowFocus: false });
  const leads = trpc.presell.leads.list.useQuery({ pageId }, { refetchOnWindowFocus: false });
  const data = summary.data;
  const leadCount = leads.data?.length ?? 0;
  return <section className="analytics-section analytics-page" aria-label="Analytics desta página">
    <div className="pages-section-heading">
      <div><h2>Analytics desta página</h2><p>Views e cliques da versão publicada — só contagens, sem dados de visitantes.</p></div>
      <DaysToggle days={days} onChange={setDays} />
    </div>
    {summary.isLoading ? <p className="muted-text">Carregando analytics…</p>
      : summary.error ? <p role="alert" className="form-error">Não foi possível carregar o analytics: {summary.error.message}</p>
      : data && <>
        <div className="metric-grid analytics-metrics" aria-label="Totais da página no período">
          <article className="metric-card"><span>VIEWS</span><strong>{data.totalViews}</strong><small>Carregamentos da página pública</small></article>
          <article className="metric-card"><span>CLIQUES</span><strong className="metric-live">{data.totalClicks}</strong><small>Botões {data.clicksByType.button_click} · redes {data.clicksByType.social_click} · destaques {data.clicksByType.highlight_click}</small></article>
          <article className="metric-card"><span>TAXA DE CLIQUE</span><strong>{data.totalViews > 0 ? percent(data.totalClicks / data.totalViews) : "—"}</strong><small>Cliques por view no período</small></article>
          <article className="metric-card"><span>LEADS</span><strong className="metric-live">{leads.isLoading ? "—" : leadCount}</strong><small>Contatos capturados nesta página</small></article>
        </div>
        <div className="analytics-tops">
          <TopList title="Top botões" items={data.topButtons} empty="Nenhum clique em botão no período." />
          <TopList title="Top redes sociais" items={data.topSocials} empty="Nenhum clique em rede social no período." />
          <TopList title="Top destaques" items={data.topHighlights} empty="Nenhum clique em destaque no período." />
        </div>
        {(data.ab.a.views + data.ab.b.views > 0) && <div className="analytics-ab">
          <h3 className="analytics-daily-title">Teste A/B do botão principal</h3>
          <table className="analytics-table">
            <thead><tr><th>Variante</th><th>Views</th><th>Cliques</th><th>Taxa de clique</th></tr></thead>
            <tbody>
              <tr><td><strong>A</strong> <small>botão atual</small></td><td>{data.ab.a.views}</td><td>{data.ab.a.clicks}</td><td>{data.ab.a.views > 0 ? percent(data.ab.a.clickRate) : "—"}</td></tr>
              <tr><td><strong>B</strong> <small>variante de teste</small></td><td>{data.ab.b.views}</td><td>{data.ab.b.clicks}</td><td>{data.ab.b.views > 0 ? percent(data.ab.b.clickRate) : "—"}</td></tr>
            </tbody>
          </table>
          <p className="muted-text">{data.ab.b.views === 0 ? "Sem dados da variante B ainda — ative o teste A/B na seção de conversão." : data.ab.b.clickRate > data.ab.a.clickRate ? "A variante B está convertendo mais que a A." : data.ab.a.clickRate > data.ab.b.clickRate ? "A variante A está convertendo mais que a B." : "As variantes estão empatadas até agora."}</p>
        </div>}
        {data.sources.length > 0 && <div className="analytics-sources">
          <h3 className="analytics-daily-title">Origem dos visitantes</h3>
          <table className="analytics-table">
            <thead><tr><th>Origem</th><th>Eventos</th></tr></thead>
            <tbody>
              {data.sources.map(item => <tr key={item.source}><td><strong>{item.source}</strong></td><td>{item.events}</td></tr>)}
            </tbody>
          </table>
        </div>}
        <h3 className="analytics-daily-title">Evolução diária</h3>
        <DailyTable daily={data.daily} />
      </>}
  </section>;
}
