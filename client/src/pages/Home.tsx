import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowUpRight, BarChart3, Copy, Eye, LayoutGrid, Link2, LogOut, Moon, MoreHorizontal,
  MousePointerClick, Settings, ShieldCheck, Sun, Trash2, TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useTheme } from "@/contexts/ThemeContext";
import { Personalizacao } from "@/components/presell/Personalizacao";

const PAGE_LIMIT = 10;

type Days = 7 | 30 | 90;

function Brand() {
  return (
    <div className="paridade-brand">
      <span className="paridade-brand-mark" aria-hidden="true">↗</span>
      <strong className="paridade-brand-name">LinkMach</strong>
    </div>
  );
}

export function LoginScreen() {
  const auth = useAuth();
  const [, setLocation] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Email ou senha inválidos.");
      setLocation("/");
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível entrar.");
    } finally {
      setSubmitting(false);
    }
  };
  return <main className="login-shell">
    <section className="login-card" aria-labelledby="login-heading">
      <Brand />
      <span className="login-kicker"><ShieldCheck size={14} /> LINKMACH · MACHBOX</span>
      <h1 id="login-heading">Seus links. Sua página. Sua caixa.</h1>
      <p>Entre com seu email e senha para criar sua página de links, salvar rascunhos e publicar seu espaço quando estiver pronto.</p>
      <form onSubmit={submit} className="login-form">
        <label className="field"><span>Email</span><input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="voce@exemplo.com" /></label>
        <label className="field"><span>Senha</span><input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} placeholder="Sua senha" /></label>
        <button type="submit" className="login-primary" disabled={submitting || auth.loading}>
          {submitting ? "Entrando…" : auth.loading ? "Verificando sessão…" : "Entrar"}
          <ArrowUpRight size={17} />
        </button>
      </form>
      {(error || auth.error) && <p role="alert" className="login-error">{error || "Não foi possível verificar sua sessão. Tente novamente."}</p>}
      <small>Seu conteúdo fica protegido e só é acessado pela sua conta. Sem conta? Crie a primeira em /api/auth/register ou com o script create-admin.</small>
    </section>
  </main>;
}

export function LoginPage() {
  const auth = useAuth();
  const [, setLocation] = useLocation();
  useEffect(() => { if (auth.isAuthenticated) setLocation("/"); }, [auth.isAuthenticated, setLocation]);
  if (auth.loading || auth.isAuthenticated) return <main className="login-shell"><div className="loading-card"><span className="loading-spinner" />{auth.loading ? "Verificando sessão segura…" : "Redirecionando ao studio…"}</div></main>;
  return <LoginScreen />;
}

function initials(name?: string | null) {
  if (!name?.trim()) return "P";
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("");
}

function greeting(now = new Date()) {
  const hour = now.getHours();
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
}

/** "Quinta-Feira, 24 De Dezembro De 2026" — cada palavra capitalizada, como na referência. */
function capitalizedDate(now = new Date()) {
  const raw = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
  return raw.replace(/(^|[\s-])(\p{L})/gu, (_match, sep: string, letter: string) => sep + letter.toLocaleUpperCase("pt-BR"));
}

function percent(value: number): string {
  return `${(value * 100).toFixed(1).replace(".", ",")}%`;
}

type DailyPoint = { date: string; views: number; clicks: number };

/** Completa os dias sem evento com zero, para a linha cobrir o período inteiro. */
function fillDaily(daily: DailyPoint[], days: Days): DailyPoint[] {
  const byDate = new Map(daily.map(day => [day.date, day]));
  const points: DailyPoint[] = [];
  const today = new Date();
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    points.push(byDate.get(key) ?? { date: key, views: 0, clicks: 0 });
  }
  return points;
}

function TrafficChart({ daily }: { daily: DailyPoint[] }) {
  // Medidas do molde: 900x210, PAD 34, eixo Y 0/metade/máximo (mínimo 2),
  // sem pontos nem rótulos no eixo X.
  const width = 900;
  const height = 210;
  const pad = 34;
  const max = Math.max(2, ...daily.map(day => Math.max(day.views, day.clicks)));
  const xAt = (index: number) => pad + (daily.length <= 1 ? 0 : (index * (width - pad * 2)) / (daily.length - 1));
  const yAt = (value: number) => height - 24 - (value / max) * (height - 56);
  const points = (key: "views" | "clicks") => daily.map((day, index) => `${xAt(index).toFixed(1)},${yAt(day[key]).toFixed(1)}`).join(" ");
  return (
    <svg className="paridade-traffic-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Gráfico de tráfego do período. Máximo de ${max} por dia.`}>
      {[0, 0.5, 1].map(fraction => (
        <g key={fraction}>
          <line className="paridade-traffic-gridline" x1={pad} x2={width - pad} y1={yAt(max * fraction)} y2={yAt(max * fraction)} />
          <text className="paridade-traffic-axis-label" x={6} y={yAt(max * fraction) + 4}>{Math.round(max * fraction)}</text>
        </g>
      ))}
      <polyline className="paridade-traffic-line paridade-traffic-line--visitas" points={points("views")} fill="none" />
      <polyline className="paridade-traffic-line paridade-traffic-line--cliques" points={points("clicks")} fill="none" />
    </svg>
  );
}

export default function Home() {
  const auth = useAuth();
  const confirm = useConfirm();
  const { theme, setMode } = useTheme();
  const [pathname, setLocation] = useLocation();
  const view = pathname === "/configuracoes" ? "personalizacao" : "dashboard";
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [days, setDays] = useState<Days>(30);
  const [pageFilter, setPageFilter] = useState<string>("all");
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const utils = trpc.useUtils();
  const pagesQuery = trpc.presell.pages.list.useQuery(undefined, { enabled: auth.isAuthenticated, refetchOnWindowFocus: false });
  const pages = useMemo(() => pagesQuery.data ?? [], [pagesQuery.data]);

  // N blocos de cada linha: a lista não traz a contagem, então lê a config de cada página (máx. 10).
  const pageDetails = trpc.useQueries(t => pages.map(page => t.presell.pages.get(
    { pageId: page.id },
    { enabled: auth.isAuthenticated, refetchOnWindowFocus: false, staleTime: 60_000 },
  )));
  const blockCountById = useMemo(() => {
    const map = new Map<string, number>();
    pages.forEach((page, index) => {
      const config = pageDetails[index]?.data?.draftConfig;
      // Itens de conteúdo da página: blocos + botões + destaques (páginas antigas têm botões fora da lista de blocos).
      if (config) map.set(page.id, (config.blocks?.length ?? 0) + (config.buttons?.length ?? 0) + (config.highlights?.length ?? 0));
    });
    return map;
  }, [pages, pageDetails]);

  // O servidor hoje aceita 7 ou 30 dias; 90 é enviado como está e volta erro até o servidor aceitar.
  const overview = trpc.presell.analytics.overview.useQuery(
    { days: days as 7 | 30 },
    { enabled: auth.isAuthenticated && pageFilter === "all", refetchOnWindowFocus: false },
  );
  const summary = trpc.presell.analytics.summary.useQuery(
    { pageId: pageFilter, days: days as 7 | 30 },
    { enabled: auth.isAuthenticated && pageFilter !== "all", refetchOnWindowFocus: false },
  );

  const createPage = trpc.presell.pages.create.useMutation();
  const [duplicateTarget, setDuplicateTarget] = useState<{ id: string; name: string } | null>(null);
  const [duplicateCopyAnalytics, setDuplicateCopyAnalytics] = useState(false);
  const duplicatePage = trpc.presell.pages.duplicate.useMutation({
    onSuccess: async page => {
      await utils.presell.pages.list.invalidate();
      toast.success(duplicateCopyAnalytics ? "Cópia criada com os dados de analytics." : "Cópia independente criada como rascunho, com analytics zerado.");
      setDuplicateTarget(null);
      setDuplicateCopyAnalytics(false);
      setLocation(`/editor/${page.id}`);
    },
    onError: error => toast.error(error.message),
  });
  const deletePage = trpc.presell.pages.delete.useMutation({
    onSuccess: async () => {
      await utils.presell.pages.list.invalidate();
      toast.success("Presell e histórico excluídos. Arquivos físicos ficam no armazenamento local.");
    },
    onError: error => toast.error(error.message),
  });

  useEffect(() => {
    if (!openMenu) return;
    const close = () => setOpenMenu(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [openMenu]);

  if (auth.loading) return <main className="login-shell"><div className="loading-card"><span className="loading-spinner" />Verificando sessão segura…</div></main>;
  if (!auth.isAuthenticated) return <LoginScreen />;

  const publishedCount = pages.filter(page => page.status === "published").length;
  const firstPublished = pages.find(page => page.status === "published");
  const atLimit = pages.length >= PAGE_LIMIT;
  const firstName = (auth.user?.name?.trim().split(/\s+/)[0]) || auth.user?.email?.split("@")[0] || "";

  const lastSavedAt = pages.reduce<number | null>((latest, page) => {
    const time = page.updatedAt ? new Date(page.updatedAt).getTime() : NaN;
    return Number.isNaN(time) ? latest : latest === null ? time : Math.max(latest, time);
  }, null);
  const analytics = pageFilter === "all" ? overview : summary;
  const totalViews = analytics.data?.totalViews ?? 0;
  const totalClicks = analytics.data?.totalClicks ?? 0;
  const daily = fillDaily(analytics.data?.daily ?? [], days);

  const openCreate = () => {
    if (atLimit) return toast.error(`Você já tem ${PAGE_LIMIT} páginas, o limite da conta.`);
    setShowCreate(true);
  };

  const create = async () => {
    const name = newName.trim();
    if (!name) return toast.error("Dê um nome à sua nova página.");
    if (atLimit) return toast.error(`Você já tem ${PAGE_LIMIT} páginas, o limite da conta.`);
    const slug = newSlug.trim();
    // Endereço ocupado: completa com um número (-2, -3, …), como diz a ajuda do modal.
    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        const page = await createPage.mutateAsync({
          name,
          slug: slug ? (attempt === 0 ? slug : `${slug}-${attempt + 1}`) : undefined,
        });
        await utils.presell.pages.list.invalidate();
        toast.success("Página criada. Agora é só montar.");
        setShowCreate(false);
        setNewName(""); setNewSlug("");
        setLocation(`/editor/${page.id}`);
        return;
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (!slug || !message.includes("já está em uso")) {
          toast.error(message || "Não foi possível criar a página.");
          return;
        }
      }
    }
    toast.error("Esse endereço e as variações com número já estão em uso. Tente outro.");
  };

  const signOut = async () => {
    try { await auth.logout(); setLocation("/login"); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível encerrar a sessão."); }
  };

  const toggleMenu = (id: string) => (event: React.MouseEvent) => {
    event.stopPropagation();
    setOpenMenu(current => (current === id ? null : id));
  };

  return (
    <div className="paridade-shell">
      <aside className="paridade-sidebar">
        <Brand />
        <nav className="paridade-sidebar-nav" aria-label="Navegação do LinkMach">
          <span className="paridade-sidebar-section">PRESELL</span>
          <button
            type="button"
            className={`paridade-sidebar-item${view === "dashboard" ? " paridade-sidebar-item--active" : ""}`}
            aria-current={view === "dashboard" ? "page" : undefined}
            onClick={() => setLocation("/")}
          >
            <Link2 size={17} /><span>Link bio</span>
          </button>
          <button
            type="button"
            className="paridade-sidebar-item"
            title={pages.length === 0 ? "Crie uma página para abrir o editor" : undefined}
            onClick={() => { if (pages[0]) setLocation(`/editor/${pages[0].id}`); else openCreate(); }}
          >
            <LayoutGrid size={17} /><span>Editor</span>
          </button>
          <div className="paridade-side-card" aria-label="Métricas do período selecionado">
            <div className="paridade-side-card-title"><BarChart3 size={18} /><span>Métricas</span></div>
            <div className="paridade-side-metrics">
              <div><b>{analytics.isLoading || analytics.error ? "—" : totalViews}</b><span>Visualizações</span></div>
              <div><b>{analytics.isLoading || analytics.error ? "—" : totalClicks}</b><span>Cliques</span></div>
            </div>
          </div>
          <span className="paridade-sidebar-section">CONFIGURAÇÕES</span>
          <button
            type="button"
            className={`paridade-sidebar-item${view === "personalizacao" ? " paridade-sidebar-item--active" : ""}`}
            aria-current={view === "personalizacao" ? "page" : undefined}
            onClick={() => setLocation("/configuracoes")}
          >
            <Settings size={17} /><span>Personalização</span>
          </button>
        </nav>
      </aside>

      <main className="paridade-main">
        <header className="paridade-topbar">
          <div className="paridade-topbar-greeting">
            <strong className="paridade-topbar-hello">{greeting()}{firstName ? `, ${firstName}` : ""}</strong>
            <span className="paridade-topbar-date">{capitalizedDate()}</span>
          </div>
          <div className="paridade-topbar-actions">
            <button
              type="button"
              className="paridade-theme-toggle"
              aria-label={theme === "dark" ? "Mudar para o tema claro" : "Mudar para o tema escuro"}
              title={theme === "dark" ? "Tema claro" : "Tema escuro"}
              onClick={() => setMode(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            {lastSavedAt !== null && <span className="paridade-saved-note">Salvo às {new Date(lastSavedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>}
            <div className="paridade-account">
              <button
                type="button"
                className="paridade-account-avatar"
                aria-haspopup="menu"
                aria-expanded={openMenu === "account"}
                aria-label="Menu da conta"
                onClick={toggleMenu("account")}
              >
                {initials(auth.user?.name)}
                <span className="paridade-account-dot" aria-hidden="true" />
              </button>
              {openMenu === "account" && (
                <div className="paridade-menu paridade-account-menu" role="menu" onClick={event => event.stopPropagation()}>
                  <button
                    type="button"
                    role="menuitem"
                    className="paridade-menu-item"
                    disabled={!firstPublished}
                    title={firstPublished ? undefined : "Nenhuma página publicada ainda"}
                    onClick={() => { setOpenMenu(null); if (firstPublished) window.open(`/p/${firstPublished.slug}`, "_blank", "noopener,noreferrer"); }}
                  >
                    <ArrowUpRight size={15} />Ver página pública
                  </button>
                  <button type="button" role="menuitem" className="paridade-menu-item" onClick={() => { setOpenMenu(null); void signOut(); }}>
                    <LogOut size={15} />Sair
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {view === "personalizacao" ? (
          <div className="paridade-content">
            <Personalizacao variant="page" />
          </div>
        ) : (
          <div className="paridade-content">
            <div className="paridade-dashboard-heading">
              <div className="paridade-dashboard-heading-text">
                <h1 className="paridade-dashboard-title">Link bio</h1>
                <p className="paridade-dashboard-subtitle">Uma página só sua, com seus links e seus destaques.</p>
              </div>
              <div className="paridade-dashboard-actions">
                <select
                  className="paridade-select"
                  aria-label="Filtrar por página"
                  value={pageFilter}
                  onChange={event => setPageFilter(event.target.value)}
                >
                  <option value="all">Todas as páginas</option>
                  {pages.map(page => <option key={page.id} value={page.id}>{page.name}</option>)}
                </select>
                <select
                  className="paridade-select"
                  aria-label="Período"
                  value={days}
                  onChange={event => setDays(Number(event.target.value) as Days)}
                >
                  <option value={7}>7 dias</option>
                  <option value={30}>30 dias</option>
                  <option value={90}>90 dias</option>
                </select>
                <button type="button" className="paridade-create-button" disabled={atLimit} title={atLimit ? `Limite de ${PAGE_LIMIT} páginas atingido` : undefined} onClick={openCreate}>
                  + Criar página ({pages.length}/{PAGE_LIMIT})
                </button>
              </div>
            </div>

            {analytics.error ? (
              <div className="paridade-error" role="alert">
                <strong>Não foi possível carregar o analytics.</strong>
                <p>{analytics.error.message}</p>
                <button type="button" className="paridade-secondary-button" onClick={() => void analytics.refetch()}>Tentar novamente</button>
              </div>
            ) : (
              <>
                <div className="paridade-metric-grid" aria-label="Totais do período">
                  <article className="paridade-metric-card">
                    <span className="paridade-metric-icon" aria-hidden="true"><Eye size={18} /></span>
                    <span className="paridade-metric-label">VISUALIZAÇÕES</span>
                    <div className="paridade-metric-value-row">
                      <strong className="paridade-metric-value">{analytics.isLoading ? "—" : totalViews}</strong>
                      <span className="paridade-metric-badge">novo</span>
                    </div>
                    <small className="paridade-metric-sub">{totalViews === 0 ? "0 pessoas diferentes" : "pessoas diferentes sem medição"}</small>
                  </article>
                  <article className="paridade-metric-card">
                    <span className="paridade-metric-icon" aria-hidden="true"><MousePointerClick size={18} /></span>
                    <span className="paridade-metric-label">CLIQUES</span>
                    <div className="paridade-metric-value-row">
                      <strong className="paridade-metric-value">{analytics.isLoading ? "—" : totalClicks}</strong>
                      <span className="paridade-metric-badge paridade-metric-badge--up">↑ {percent(totalViews > 0 ? totalClicks / totalViews : 0)}</span>
                    </div>
                    <small className="paridade-metric-sub">em botões e destaques</small>
                  </article>
                  <article className="paridade-metric-card">
                    <span className="paridade-metric-icon" aria-hidden="true"><TrendingUp size={18} /></span>
                    <span className="paridade-metric-label">CONVERSÃO</span>
                    <div className="paridade-metric-value-row">
                      <strong className="paridade-metric-value">{analytics.isLoading ? "—" : percent(totalViews > 0 ? totalClicks / totalViews : 0)}</strong>
                      <span className="paridade-metric-badge">novo</span>
                    </div>
                    <small className="paridade-metric-sub">de cada 100 que chegam</small>
                  </article>
                  <article className="paridade-metric-card">
                    <span className="paridade-metric-icon" aria-hidden="true"><LayoutGrid size={18} /></span>
                    <span className="paridade-metric-label">PÁGINAS</span>
                    <div className="paridade-metric-value-row">
                      <strong className="paridade-metric-value">{pagesQuery.isLoading ? "—" : pages.length}</strong>
                      <span className="paridade-metric-badge">novo</span>
                    </div>
                    <small className="paridade-metric-sub">{publishedCount} no ar</small>
                  </article>
                </div>

                <section className="paridade-traffic-card" aria-label="Tráfego das páginas">
                  <div className="paridade-traffic-header">
                    <h2 className="paridade-traffic-title">Tráfego das páginas</h2>
                    <div className="paridade-traffic-legend">
                      <span className="paridade-traffic-legend-item"><i className="paridade-traffic-legend-dot paridade-traffic-legend-dot--visitas" />Visitas</span>
                      <span className="paridade-traffic-legend-item"><i className="paridade-traffic-legend-dot paridade-traffic-legend-dot--cliques" />Cliques</span>
                    </div>
                  </div>
                  <TrafficChart daily={daily} />
                </section>
              </>
            )}

            <section className="paridade-pages" aria-label="Páginas">
              <div className="paridade-pages-header">
                <h2 className="paridade-pages-title">Páginas</h2>
                <span className="paridade-pages-count">{pages.length} de {PAGE_LIMIT} páginas</span>
                <button type="button" className="paridade-create-button paridade-pages-create" disabled={atLimit} title={atLimit ? `Limite de ${PAGE_LIMIT} páginas atingido` : undefined} onClick={openCreate}>
                  + Criar página
                </button>
              </div>

              {pagesQuery.isLoading ? (
                <div className="paridade-empty"><span className="loading-spinner" />Carregando as páginas da sua conta…</div>
              ) : pagesQuery.error ? (
                <div className="paridade-error" role="alert">
                  <strong>Não foi possível abrir suas páginas.</strong>
                  <p>{pagesQuery.error.message}</p>
                  <button type="button" className="paridade-secondary-button" onClick={() => void pagesQuery.refetch()}>Tentar novamente</button>
                </div>
              ) : pages.length === 0 ? (
                <div className="paridade-empty">
                  <strong>Seu LinkMach começa com uma página</strong>
                  <p>Crie sua página de links e monte do seu jeito.</p>
                  <button type="button" className="paridade-create-button" onClick={openCreate}>+ Criar página</button>
                </div>
              ) : (
                <div className="paridade-page-list">
                  {pages.map(page => {
                    const blockCount = blockCountById.get(page.id);
                    const menuId = `page-${page.id}`;
                    const rowBusy = (duplicatePage.isPending && duplicatePage.variables?.pageId === page.id)
                      || (deletePage.isPending && deletePage.variables?.pageId === page.id);
                    return (
                      <article className="paridade-page-row" key={page.id}>
                        <span className="paridade-page-avatar" aria-hidden="true">{initials(page.name)}</span>
                        <div className="paridade-page-main">
                          <strong className="paridade-page-name">
                            {page.name}
                            {page.status === "draft" && <span className="paridade-page-status">Rascunho</span>}
                          </strong>
                          <small className="paridade-page-meta">/p/{page.slug} · {blockCount === undefined ? "—" : blockCount} {blockCount === 1 ? "bloco" : "blocos"}</small>
                        </div>
                        <div className="paridade-page-actions">
                          <button type="button" className="paridade-page-open" onClick={() => setLocation(`/editor/${page.id}`)}>Abrir no editor</button>
                          <button
                            type="button"
                            className="paridade-page-live"
                            disabled={page.status !== "published"}
                            title={page.status !== "published" ? "Publique a página para ver no ar" : undefined}
                            onClick={() => window.open(`/p/${page.slug}`, "_blank", "noopener,noreferrer")}
                          >
                            ↗ Ver no ar
                          </button>
                          <div className="paridade-page-menu-wrap">
                            <button
                              type="button"
                              className="paridade-page-menu-button"
                              aria-haspopup="menu"
                              aria-expanded={openMenu === menuId}
                              aria-label={`Mais ações de ${page.name}`}
                              disabled={rowBusy}
                              onClick={toggleMenu(menuId)}
                            >
                              <MoreHorizontal size={16} />
                            </button>
                            {openMenu === menuId && (
                              <div className="paridade-menu paridade-page-menu" role="menu" onClick={event => event.stopPropagation()}>
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="paridade-menu-item"
                                  disabled={page.status !== "published"}
                                  onClick={async () => {
                                    setOpenMenu(null);
                                    try { await navigator.clipboard.writeText(`${window.location.origin}/p/${page.slug}`); toast.success("URL pública copiada."); }
                                    catch { toast.error("Não foi possível copiar automaticamente."); }
                                  }}
                                >
                                  <Copy size={15} />Copiar URL pública
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="paridade-menu-item"
                                  disabled={atLimit}
                                  title={atLimit ? `Limite de ${PAGE_LIMIT} páginas atingido` : undefined}
                                  onClick={() => { setOpenMenu(null); setDuplicateTarget({ id: page.id, name: page.name }); }}
                                >
                                  <Copy size={15} />Duplicar
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="paridade-menu-item paridade-menu-item--danger"
                                  onClick={async () => {
                                    setOpenMenu(null);
                                    if (await confirm(`Excluir “${page.name}” e todo o histórico desta presell?\n\nA versão pública deixará de responder. Objetos de imagem permanecem no armazenamento local.`, { danger: true })) {
                                      deletePage.mutate({ pageId: page.id });
                                    }
                                  }}
                                >
                                  <Trash2 size={15} />Excluir
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {duplicateTarget && <div className="dialog-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setDuplicateTarget(null); }}><section className="create-dialog" role="dialog" aria-modal="true" aria-labelledby="duplicate-title"><button type="button" className="dialog-close" aria-label="Fechar" onClick={() => setDuplicateTarget(null)}>×</button><div className="dialog-icon"><Copy size={19} /></div><p className="eyebrow">DUPLICAR PRESELL</p><h2 id="duplicate-title">Copiar “{duplicateTarget.name}”?</h2><p>A cópia nasce como rascunho, independente da original. Os leads nunca são copiados.</p><label className="toggle-field"><div><strong>Levar os dados de analytics junto</strong><small>Desligado, a cópia começa com analytics zerado.</small></div><button type="button" role="switch" aria-checked={duplicateCopyAnalytics} aria-label="Levar os dados de analytics junto" className={`toggle ${duplicateCopyAnalytics ? "on" : ""}`} onClick={() => setDuplicateCopyAnalytics(value => !value)}><i /></button></label><div className="dialog-actions"><button type="button" className="studio-secondary" onClick={() => setDuplicateTarget(null)}>Cancelar</button><button type="button" className="studio-primary" disabled={duplicatePage.isPending} onClick={() => duplicatePage.mutate({ pageId: duplicateTarget.id, copyAnalytics: duplicateCopyAnalytics })}>{duplicatePage.isPending ? "Copiando…" : "Criar cópia"}<ArrowUpRight size={15} /></button></div></section></div>}

      {showCreate && (
        <div className="paridade-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowCreate(false); }}>
          <section className="paridade-modal" role="dialog" aria-modal="true" aria-labelledby="paridade-create-title">
            <h2 id="paridade-create-title" className="paridade-modal-title">Criar página</h2>
            <label className="paridade-field">
              <span className="paridade-field-label">Nome da página</span>
              <input
                className="paridade-field-input"
                autoFocus
                value={newName}
                maxLength={160}
                onChange={event => setNewName(event.target.value)}
                onKeyDown={event => { if (event.key === "Enter") void create(); }}
                placeholder="Ex: minha página"
              />
            </label>
            <label className="paridade-field">
              <span className="paridade-field-label">Endereço</span>
              <span className="paridade-slug-field">
                <span className="paridade-slug-prefix">{window.location.host}/p/</span>
                <input
                  className="paridade-slug-input"
                  value={newSlug}
                  maxLength={120}
                  onChange={event => setNewSlug(event.target.value)}
                  onKeyDown={event => { if (event.key === "Enter") void create(); }}
                  placeholder="minha-pagina"
                />
              </span>
            </label>
            <p className="paridade-modal-help">O endereço precisa ser único. Se já existir, a gente completa com um número.</p>
            <div className="paridade-modal-actions">
              <button type="button" className="paridade-secondary-button" onClick={() => setShowCreate(false)}>Cancelar</button>
              <button type="button" className="paridade-primary-button" disabled={createPage.isPending || !newName.trim()} onClick={() => void create()}>
                {createPage.isPending ? "Criando…" : "Criar página"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
