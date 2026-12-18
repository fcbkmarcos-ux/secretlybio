import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownRight, ArrowUpRight, Copy, ExternalLink, FilePlus2, LayoutDashboard,
  LogOut, Pencil, Plus, Search, ShieldCheck, Sparkles, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { PRESELL_TEMPLATES, type PresellTemplateId } from "@shared/presell";
import { AnalyticsOverview } from "@/components/presell/AnalyticsPanel";

type PageStatus = "draft" | "published";

function Brand() {
  return <div className="studio-brand"><div className="brand-mark brand-mark--li">Li</div><div><strong>Link<em>Mach</em></strong><small>MACHBOX · MACH 1</small></div></div>;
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

function dateLabel(value: Date | string | null | undefined) {
  if (!value) return "Ainda não";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function Status({ status }: { status: PageStatus }) {
  return <span className={`status-pill ${status}`}><i />{status === "published" ? "Publicada" : "Rascunho"}</span>;
}

export default function Home() {
  const auth = useAuth();
  const confirm = useConfirm();
  const [, setLocation] = useLocation();
  const [query, setQuery] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const utils = trpc.useUtils();
  const pagesQuery = trpc.presell.pages.list.useQuery(undefined, { enabled: auth.isAuthenticated, refetchOnWindowFocus: false });
  const storageQuery = trpc.presell.storage.status.useQuery(undefined, { enabled: auth.isAuthenticated, refetchOnWindowFocus: false });
  const [createTemplate, setCreateTemplate] = useState<PresellTemplateId | "blank">("blank");
  const createPage = trpc.presell.pages.create.useMutation({
    onSuccess: async page => {
      await utils.presell.pages.list.invalidate();
      toast.success("Presell criada e salva no banco.");
      setShowCreate(false);
      setNewName("");
      setCreateTemplate("blank");
      setLocation(`/editor/${page.id}`);
    },
    onError: error => toast.error(error.message),
  });
  const createFromTemplate = trpc.presell.pages.createFromTemplate.useMutation({
    onSuccess: async page => {
      await utils.presell.pages.list.invalidate();
      toast.success("Presell criada a partir do modelo.");
      setShowCreate(false);
      setNewName("");
      setCreateTemplate("blank");
      setLocation(`/editor/${page.id}`);
    },
    onError: error => toast.error(error.message),
  });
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
  const pages = pagesQuery.data ?? [];
  // Duplicate/delete em andamento desabilitam só a linha clicada, não todas:
  // cada mutação expõe a pageId que a disparou em `variables`.
  const isRowBusy = (pageId: string) =>
    (duplicatePage.isPending && duplicatePage.variables?.pageId === pageId) ||
    (deletePage.isPending && deletePage.variables?.pageId === pageId);
  const filteredPages = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("pt-BR");
    return term ? pages.filter(page => `${page.name} ${page.slug}`.toLocaleLowerCase("pt-BR").includes(term)) : pages;
  }, [pages, query]);
  const publishedCount = pages.filter(page => page.status === "published").length;
  const draftCount = pages.length - publishedCount;
  const lastUpdated = pages.reduce<Date | string | null>((latest, page) => !latest || new Date(page.updatedAt).getTime() > new Date(latest).getTime() ? page.updatedAt : latest, null);
  const lastPublished = pages.reduce<Date | string | null>((latest, page) => page.publishedAt && (!latest || new Date(page.publishedAt).getTime() > new Date(latest).getTime()) ? page.publishedAt : latest, null);
  const storageLabel = storageQuery.isLoading ? "—" : storageQuery.error ? "Não verificado" : storageQuery.data?.configured ? "Configurado" : "Ausente";

  if (auth.loading) return <main className="login-shell"><div className="loading-card"><span className="loading-spinner" />Verificando sessão segura…</div></main>;
  if (!auth.isAuthenticated) return <LoginScreen />;

  const create = () => {
    if (!newName.trim()) return toast.error("Dê um nome à sua nova presell.");
    if (createTemplate === "blank") createPage.mutate({ name: newName.trim() });
    else createFromTemplate.mutate({ name: newName.trim(), template: createTemplate });
  };
  const creating = createPage.isPending || createFromTemplate.isPending;
  const signOut = async () => {
    try { await auth.logout(); setLocation("/login"); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível encerrar a sessão."); }
  };

  return <div className="studio-layout">
    <aside className="studio-sidebar">
      <Brand />
      <div className="studio-space-label">WORKSPACE</div>
      <div className="studio-account"><div className="account-avatar">{initials(auth.user?.name)}</div><span><strong>{auth.user?.name || "Sua conta"}</strong><small>{auth.user?.email || "Workspace pessoal"}</small></span></div>
      <nav className="studio-nav" aria-label="Navegação do workspace">
        <a className="active" href="/" aria-current="page"><LayoutDashboard size={17} />Visão geral</a>
        <a href="#my-pages"><FilePlus2 size={17} />Minhas presells <span>{pagesQuery.data === undefined ? "—" : pages.length}</span></a>
      </nav>
      <div className="studio-sidebar-bottom"><p><Sparkles size={15} />Páginas suas, configuração independente.</p><button type="button" onClick={() => void signOut()}><LogOut size={16} />Sair da conta</button></div>
    </aside>

    <main className="studio-main">
      <header className="studio-topbar">
        <div className="crumb"><span>Workspace</span><b>/</b><strong>Visão geral</strong></div>
        <div className="studio-top-actions"><span className="secure-label"><ShieldCheck size={14} />Sessão segura</span><button type="button" className="studio-primary" onClick={() => setShowCreate(true)}><Plus size={16} />Nova presell</button></div>
      </header>

      <div className="dashboard-content">
        <div className="dashboard-title-row"><div><p className="eyebrow">LINKMACH · MACHBOX</p><h1>Minhas presells</h1><p className="dashboard-subtitle">Crie, organize e publique páginas independentes da sua conta.</p></div><div className="dashboard-user-mark"><span>{initials(auth.user?.name)}</span><strong>{auth.user?.name || "Sua conta"}</strong></div></div>

        <section className="metric-grid" aria-label="Resumo das presells">
          <article className="metric-card"><span>TOTAL DE PÁGINAS</span><strong>{pagesQuery.isLoading || pagesQuery.error ? "—" : pages.length}</strong><small>Presells independentes</small></article>
          <article className="metric-card"><span>PUBLICADAS</span><strong className="metric-live">{pagesQuery.isLoading || pagesQuery.error ? "—" : publishedCount}</strong><small>Visíveis na URL pública</small></article>
          <article className="metric-card"><span>RASCUNHOS</span><strong>{pagesQuery.isLoading || pagesQuery.error ? "—" : draftCount}</strong><small>Privados até você publicar</small></article>
          <article className="metric-card"><span>ÚLTIMA ALTERAÇÃO</span><strong className="metric-date">{pagesQuery.isLoading || pagesQuery.error ? "—" : dateLabel(lastUpdated)}</strong><small>Dados salvos no banco</small></article>
          <article className="metric-card"><span>ÚLTIMA PUBLICAÇÃO</span><strong className="metric-date">{pagesQuery.isLoading || pagesQuery.error ? "—" : dateLabel(lastPublished)}</strong><small>Última versão colocada no ar</small></article>
          <article className="metric-card"><span>ARMAZENAMENTO {storageQuery.data?.provider === "Cloudinary" ? "CLOUDINARY" : "LOCAL"}</span><strong className="metric-date">{storageLabel}</strong><small>{storageQuery.data?.configured ? storageQuery.data?.provider === "Cloudinary" ? "Armazenamento Cloudinary ativo." : "Armazenamento local ativo." : storageQuery.error ? "Estado do serviço não verificado." : "Armazenamento local indisponível."}</small></article>
        </section>

        <AnalyticsOverview />

        <section id="my-pages" className="pages-section">
          <div className="pages-section-heading"><div><h2>Suas páginas</h2><p>Edite rascunhos sem alterar uma publicação ativa.</p></div><button type="button" className="studio-secondary" onClick={() => void pagesQuery.refetch()} disabled={pagesQuery.isFetching}><ArrowDownRight size={15} />Atualizar lista</button></div>
          <div className="pages-toolbar"><label className="page-search"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar por nome ou endereço" aria-label="Buscar presells" /></label><span>{pagesQuery.isLoading ? "Carregando…" : pagesQuery.error ? "—" : `${filteredPages.length} ${filteredPages.length === 1 ? "página" : "páginas"}`}</span></div>
          {pagesQuery.isLoading ? <div className="dashboard-empty"><span className="loading-spinner" />Carregando as páginas da sua conta…</div> : pagesQuery.error ? <div className="dashboard-error" role="alert"><strong>Não foi possível abrir suas presells.</strong><p>{pagesQuery.error.message}</p><button type="button" className="studio-secondary" onClick={() => void pagesQuery.refetch()}>Tentar novamente</button></div> : filteredPages.length === 0 ? <div className="dashboard-empty"><div className="empty-sparkle"><FilePlus2 size={21} /></div><strong>{query ? "Nenhum resultado" : "Seu studio começa com uma página"}</strong><p>{query ? "Ajuste a busca ou remova o filtro." : "Crie uma presell e personalize perfil, links, projetos e identidade visual."}</p>{!query && <button type="button" className="studio-primary" onClick={() => setShowCreate(true)}><Plus size={16} />Criar primeira presell</button>}</div> : <div className="page-list">
            {filteredPages.map(page => <article className="managed-page-row" key={page.id}>
              <div className="managed-page-mark"><span>✦</span></div>
              <div className="managed-page-main"><div className="managed-page-name"><h3>{page.name}</h3><Status status={page.status} /></div><p><span>/p/{page.slug}</span><i />Atualizada {dateLabel(page.updatedAt)}</p>{page.publishedAt && <small>Última publicação: {dateLabel(page.publishedAt)}</small>}</div>
              <div className="managed-page-actions"><button type="button" className="row-action-primary" onClick={() => setLocation(`/editor/${page.id}`)}><Pencil size={15} />Editar</button><button type="button" className="row-icon-action" title="Copiar URL pública" aria-label={`Copiar a URL pública de ${page.name}`} disabled={page.status !== "published"} onClick={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/p/${page.slug}`); toast.success("URL pública copiada."); } catch { toast.error("Não foi possível copiar automaticamente."); } }}><Copy size={15} /></button><button type="button" className="row-icon-action" title="Abrir página pública" aria-label={`Abrir a presell pública ${page.name}`} disabled={page.status !== "published"} onClick={() => window.open(`/p/${page.slug}`, "_blank", "noopener,noreferrer")}><ExternalLink size={15} /></button><button type="button" className="row-icon-action" title="Criar cópia independente" aria-label={`Duplicar ${page.name}`} disabled={isRowBusy(page.id)} onClick={() => setDuplicateTarget({ id: page.id, name: page.name })}><Copy size={15} /></button><button type="button" className="row-icon-action danger" title="Excluir presell" aria-label={`Excluir ${page.name}`} disabled={isRowBusy(page.id)} onClick={async () => { if (await confirm(`Excluir “${page.name}” e todo o histórico desta presell?\n\nA versão pública deixará de responder. Objetos de imagem permanecem no armazenamento local.`, { danger: true })) deletePage.mutate({ pageId: page.id }); }}><Trash2 size={15} /></button></div>
            </article>)}
          </div>}
        </section>

        <div className="dashboard-footnote"><ShieldCheck size={15} /><span>Seus rascunhos pertencem à sua conta. Só páginas publicadas ficam visíveis sem login.</span></div>
      </div>
    </main>

    {duplicateTarget && <div className="dialog-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setDuplicateTarget(null); }}><section className="create-dialog" role="dialog" aria-modal="true" aria-labelledby="duplicate-title"><button type="button" className="dialog-close" aria-label="Fechar" onClick={() => setDuplicateTarget(null)}>×</button><div className="dialog-icon"><Copy size={19} /></div><p className="eyebrow">DUPLICAR PRESELL</p><h2 id="duplicate-title">Copiar “{duplicateTarget.name}”?</h2><p>A cópia nasce como rascunho, independente da original. Os leads nunca são copiados.</p><label className="toggle-field"><div><strong>Levar os dados de analytics junto</strong><small>Desligado, a cópia começa com analytics zerado.</small></div><button type="button" role="switch" aria-checked={duplicateCopyAnalytics} aria-label="Levar os dados de analytics junto" className={`toggle ${duplicateCopyAnalytics ? "on" : ""}`} onClick={() => setDuplicateCopyAnalytics(value => !value)}><i /></button></label><div className="dialog-actions"><button type="button" className="studio-secondary" onClick={() => setDuplicateTarget(null)}>Cancelar</button><button type="button" className="studio-primary" disabled={duplicatePage.isPending} onClick={() => duplicatePage.mutate({ pageId: duplicateTarget.id, copyAnalytics: duplicateCopyAnalytics })}>{duplicatePage.isPending ? "Copiando…" : "Criar cópia"}<ArrowUpRight size={15} /></button></div></section></div>}

    {showCreate && <div className="dialog-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowCreate(false); }}><section className="create-dialog" role="dialog" aria-modal="true" aria-labelledby="create-page-title"><button type="button" className="dialog-close" aria-label="Fechar" onClick={() => setShowCreate(false)}>×</button><div className="dialog-icon"><Plus size={19} /></div><p className="eyebrow">NOVA PÁGINA</p><h2 id="create-page-title">Dê nome à sua presell</h2><p>Ela começa como rascunho privado. O endereço pode ser ajustado antes de publicar.</p><label className="field"><span>Nome interno</span><input autoFocus value={newName} maxLength={160} onChange={event => setNewName(event.target.value)} onKeyDown={event => { if (event.key === "Enter") create(); }} placeholder="Ex.: Portfólio de design" /></label><div className="dialog-actions"><button type="button" className="studio-secondary" onClick={() => setShowCreate(false)}>Cancelar</button><button type="button" className="studio-primary" disabled={createPage.isPending || !newName.trim()} onClick={create}>{createPage.isPending ? "Criando…" : "Criar rascunho"}<ArrowUpRight size={15} /></button></div></section></div>}
  </div>;
}
