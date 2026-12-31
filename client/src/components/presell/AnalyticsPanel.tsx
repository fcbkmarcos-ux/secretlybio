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

function TopList({ title, items, empty, labels }: { title: string; items: Array<{ elementId: string; clicks: number; clickRate: number }>; empty: string; labels?: Map<string, string> }) {
  if (items.length === 0) return <div className="analytics-top"><h4>{title}</h4><p className="muted-text">{empty}</p></div>;
  return <div className="analytics-top"><h4>{title}</h4><ol>
    {items.slice(0, 5).map(item => <li key={item.elementId}>
      <span className="analytics-top-id" title={item.elementId}>{labels?.get(item.elementId) ?? item.elementId}</span>
      <strong>{item.clicks} {item.clicks === 1 ? "clique" : "cliques"}</strong>
      <small>{percent(item.clickRate)} das views</small>
    </li>)}
  </ol></div>;
}

type TopLinkItem = { elementId: string; label: string; type: "button" | "social" | "highlight"; clicks: number; clickRate: number };

const TOP_LINK_TYPE_LABEL: Record<TopLinkItem["type"], string> = { button: "Botão", social: "Rede social", highlight: "Destaque" };

function TopLinksList({ items, empty }: { items: TopLinkItem[]; empty: string }) {
  if (items.length === 0) return <p className="muted-text">{empty}</p>;
  const max = Math.max(1, ...items.map(item => item.clicks));
  return <ol className="analytics-top-links">
    {items.slice(0, 5).map((item, index) => <li key={`${item.type}-${item.elementId}`}>
      <span className="analytics-top-rank">{index + 1}</span>
      <span className="analytics-top-link-main">
        <strong title={item.elementId}>{item.label}</strong>
        <small>{TOP_LINK_TYPE_LABEL[item.type]} · {percent(item.clickRate)} das views</small>
        <span className="analytics-bar" style={{ width: `${Math.max(2, Math.round((item.clicks / max) * 100))}%` }} />
      </span>
      <strong>{item.clicks} {item.clicks === 1 ? "clique" : "cliques"}</strong>
    </li>)}
  </ol>;
}

/** Gráfico de linha em SVG (sem biblioteca): views em azul, cliques em roxo. */
function LineChart({ daily }: { daily: Array<{ date: string; views: number; clicks: number }> }) {
  const width = 560;
  const height = 200;
  const padX = 34;
  const padTop = 12;
  const baseY = height - 28;
  const max = Math.max(1, ...daily.map(day => Math.max(day.views, day.clicks)));
  const xAt = (index: number) => padX + (daily.length <= 1 ? 0 : (index * (width - padX - 12)) / (daily.length - 1));
  const yAt = (value: number) => baseY - (value / max) * (baseY - padTop);
  const points = (key: "views" | "clicks") => daily.map((day, index) => `${xAt(index)},${yAt(day[key])}`).join(" ");
  const labelEvery = Math.max(1, Math.ceil(daily.length / 6));
  return <div>
    <svg className="analytics-line-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Gráfico de views e cliques por dia. Máximo de ${max} por dia.`}>
      {[0, 0.5, 1].map(fraction => <g key={fraction}>
        <line x1={padX} x2={width - 12} y1={yAt(max * fraction)} y2={yAt(max * fraction)} stroke="#262626" strokeWidth="1" />
        <text x={padX - 6} y={yAt(max * fraction) + 4} textAnchor="end" fontSize="10" fill="#a1a1aa">{Math.round(max * fraction)}</text>
      </g>)}
      <polyline points={points("views")} fill="none" stroke="#7c5cff" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <polyline points={points("clicks")} fill="none" stroke="#22c55e" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {daily.map((day, index) => <g key={day.date}>
        <circle cx={xAt(index)} cy={yAt(day.views)} r="3.5" fill="#7c5cff" />
        <circle cx={xAt(index)} cy={yAt(day.clicks)} r="3.5" fill="#22c55e" />
        {index % labelEvery === 0 && <text x={xAt(index)} y={height - 8} textAnchor="middle" fontSize="10" fill="#a1a1aa">{formatDay(day.date)}</text>}
      </g>)}
    </svg>
    <div className="analytics-legend">
      <span><i style={{ background: "#7c5cff" }} />Visitas</span>
      <span><i style={{ background: "#22c55e" }} />Cliques</span>
    </div>
  </div>;
}

// Paleta sólida LinkMach: esmeralda + escala de grafite (sem cor por categoria).
const TRAFFIC_COLORS: Record<string, string> = { social: "#00c389", direct: "#d4d4d8", search: "#737373", other: "#404040" };
const TRAFFIC_LABELS: Record<string, string> = { social: "Redes sociais", direct: "Direto", search: "Busca", other: "Outros" };
const DEVICE_LABELS: Record<string, string> = { mobile: "Mobile", desktop: "Desktop", tablet: "Tablet", bot: "Robôs", unknown: "Desconhecido" };

/** Donut em SVG: cada origem é um arco do círculo, com legenda e %. */
function DonutChart({ items }: { items: Array<{ key: string; events: number; percent: number }> }) {
  const total = items.reduce((sum, item) => sum + item.events, 0);
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return <div className="analytics-donut-wrap">
    <svg className="analytics-donut" viewBox="0 0 160 160" role="img" aria-label={`Origens de tráfego. Total de ${total} eventos.`}>
      <circle cx="80" cy="80" r={radius} fill="none" stroke="#262626" strokeWidth="22" />
      {items.filter(item => item.events > 0).map(item => {
        const length = item.percent * circumference;
        const el = <circle key={item.key} cx="80" cy="80" r={radius} fill="none" stroke={TRAFFIC_COLORS[item.key] ?? "#a1a1aa"} strokeWidth="22" strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offset} transform="rotate(-90 80 80)" />;
        offset += length;
        return el;
      })}
      <text x="80" y="76" textAnchor="middle" fontSize="20" fontWeight="700" fill="#fafafa">{total}</text>
      <text x="80" y="94" textAnchor="middle" fontSize="10" fill="#a1a1aa">eventos</text>
    </svg>
    <ul className="analytics-donut-legend">
      {items.map(item => <li key={item.key}>
        <span><i style={{ background: TRAFFIC_COLORS[item.key] ?? "#a1a1aa" }} />{TRAFFIC_LABELS[item.key] ?? item.key}</span>
        <strong>{`${item.events} · ${percent(item.percent)}`}</strong>
      </li>)}
    </ul>
  </div>;
}

function DeviceBars({ items }: { items: Array<{ key: string; events: number; percent: number }> }) {
  const shown = items.filter(item => item.events > 0);
  if (shown.length === 0) return <p className="muted-text">Sem eventos no período.</p>;
  return <div className="analytics-device-bars">
    {shown.map(item => <div className="analytics-device-row" key={item.key}>
      <span>{DEVICE_LABELS[item.key] ?? item.key}</span>
      <span className="analytics-device-track"><span className="analytics-device-fill" style={{ width: `${Math.max(2, Math.round(item.percent * 100))}%` }} /></span>
      <strong>{`${item.events} · ${percent(item.percent)}`}</strong>
    </div>)}
  </div>;
}

/** Visão geral do analytics de todas as páginas do dono (dashboard). */
export function AnalyticsOverview({ pageCount = 0, onCreate }: { pageCount?: number; onCreate?: () => void }) {
  const [days, setDays] = useState<Days>(30);
  const overview = trpc.presell.analytics.overview.useQuery({ days }, { refetchOnWindowFocus: false });
  const leadsCounts = trpc.presell.leads.counts.useQuery(undefined, { refetchOnWindowFocus: false });
  const data = overview.data;
  const totalLeads = (leadsCounts.data ?? []).reduce((sum, item) => sum + item.count, 0);
  return <section className="analytics-section" aria-label="Analytics das páginas">
    <div className="pages-section-heading orion-dash-heading">
      <div><h2>Link bio</h2><p>Visualizações e cliques das suas páginas — só contagens, sem dados de visitantes.</p></div>
      <div className="orion-dash-actions"><DaysToggle days={days} onChange={setDays} />{onCreate && <button type="button" className="studio-primary" onClick={onCreate}>+ Criar página ({pageCount}/10)</button>}</div>
    </div>
    {overview.isLoading ? <div className="dashboard-empty"><span className="loading-spinner" />Carregando analytics…</div>
      : overview.error ? <div className="dashboard-error" role="alert"><strong>Não foi possível carregar o analytics.</strong><p>{overview.error.message}</p></div>
      : <>
        <div className="metric-grid analytics-metrics orion-dash-cards" aria-label="Totais do período">
          <article className="metric-card"><span>👁 VISUALIZAÇÕES</span><strong>{data?.totalViews ?? 0}</strong><small>Últimos {days} dias</small></article>
          <article className="metric-card"><span>🖱 CLIQUES</span><strong className="metric-live">{data?.totalClicks ?? 0}</strong><small>Botões, redes e destaques</small></article>
          <article className="metric-card"><span>🎯 CONVERSÃO (CTR)</span><strong>{data && data.totalViews > 0 ? percent(data.totalClicks / data.totalViews) : "0,0%"}</strong><small>{data && data.totalViews > 0 ? "Cliques por visualização" : "Sem visualizações no período ainda"}</small></article>
          <article className="metric-card"><span>🔗 PÁGINAS</span><strong>{pageCount}</strong><small>{leadsCounts.isLoading ? "—" : totalLeads} leads capturados</small></article>
        </div>
        <div className="analytics-card orion-traffic"><h3>Tráfego do período</h3><p className="muted-text">Visitas × cliques por dia.</p>{data?.daily?.length ? <LineChart daily={data.daily} /> : <p className="muted-text">Sem dados ainda.</p>}</div>
        <p className="analytics-note">Localização não coletada por privacidade: sem IP, não há país ou cidade — só origem (UTM/referrer) e dispositivo.</p>
        {data?.topLinks && data.topLinks.length > 0 && <div className="analytics-card analytics-overview-top">
          <h3>Top Links — todas as páginas</h3>
          <TopLinksList items={data.topLinks} empty="Nenhum clique no período." />
        </div>}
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
  const topOrigin = data?.sources[0]?.source ?? (data?.trafficSources[0]?.events ? TRAFFIC_LABELS[data.trafficSources[0].key] : undefined);
  const topOriginEvents = data?.sources[0]?.events ?? data?.trafficSources[0]?.events ?? 0;
  const labelMap = new Map((data?.topLinks ?? []).map(link => [`${link.type}:${link.elementId}`, link.label]));
  return <section className="analytics-section analytics-page" aria-label="Analytics desta página">
    <div className="pages-section-heading">
      <div><h2>Analytics desta página</h2><p>Views e cliques da versão publicada — só contagens, sem dados de visitantes.</p></div>
      <DaysToggle days={days} onChange={setDays} />
    </div>
    {summary.isLoading ? <p className="muted-text">Carregando analytics…</p>
      : summary.error ? <p role="alert" className="form-error">Não foi possível carregar o analytics: {summary.error.message}</p>
      : data && <>
        <div className="analytics-hero" aria-label="Totais da página no período">
          <article className="analytics-hero-card hero-views"><span>Total de Views</span><strong>{data.totalViews}</strong><small>Carregamentos da página pública</small></article>
          <article className="analytics-hero-card hero-clicks"><span>Total de Cliques</span><strong>{data.totalClicks}</strong><small>{`Botões ${data.clicksByType.button_click} · redes ${data.clicksByType.social_click} · destaques ${data.clicksByType.highlight_click}`}</small></article>
          <article className="analytics-hero-card hero-ctr"><span>Taxa de Clique (CTR)</span><strong>{data.totalViews > 0 ? percent(data.clickRate) : "0,0%"}</strong><small>{data.totalViews > 0 ? "Cliques por view no período" : "Sem views no período ainda"}</small></article>
          <article className="analytics-hero-card hero-origin"><span>Top Origem</span><strong>{topOrigin ?? "—"}</strong><small>{topOrigin ? `${topOriginEvents} ${topOriginEvents === 1 ? "evento" : "eventos"} no período` : "Sem eventos no período"}</small></article>
        </div>
        <p className="analytics-note">Localização não coletada por privacidade: sem IP, não há país ou cidade — a origem acima é a UTM/referrer com mais eventos, não um lugar.</p>
        <div className="analytics-chart-grid">
          <div className="analytics-card">
            <h3>Desempenho de cliques</h3>
            <p className="muted-text">Views e cliques por dia no período.</p>
            <LineChart daily={data.daily} />
          </div>
          <div className="analytics-card">
            <h3>Top Links</h3>
            <p className="muted-text">Os links mais clicados, com nome e tipo.</p>
            <TopLinksList items={data.topLinks} empty="Nenhum clique no período." />
          </div>
        </div>
        <div className="analytics-chart-grid">
          <div className="analytics-card">
            <h3>Origens de tráfego</h3>
            <p className="muted-text">De onde vieram os eventos: redes sociais, direto, busca ou outros.</p>
            <DonutChart items={data.trafficSources} />
          </div>
          <div className="analytics-card">
            <h3>Dispositivos</h3>
            <p className="muted-text">Categoria do aparelho — sem modelo nem dados brutos.</p>
            <DeviceBars items={data.devices} />
          </div>
        </div>
        <p className="analytics-note">Leads capturados nesta página no período: <strong>{leads.isLoading ? "—" : leadCount}</strong></p>
        <div className="analytics-tops">
          <TopList title="Top botões" items={data.topButtons} empty="Nenhum clique em botão no período." labels={new Map([...labelMap].filter(([k]) => k.startsWith("button:")).map(([k,v]) => [k.slice(7), v]))} />
          <TopList title="Top redes sociais" items={data.topSocials} empty="Nenhum clique em rede social no período." labels={new Map([...labelMap].filter(([k]) => k.startsWith("social:")).map(([k,v]) => [k.slice(7), v]))} />
          <TopList title="Top destaques" items={data.topHighlights} empty="Nenhum clique em destaque no período." labels={new Map([...labelMap].filter(([k]) => k.startsWith("highlight:")).map(([k,v]) => [k.slice(10), v]))} />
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
