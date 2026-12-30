import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft, ArrowUpRight, BarChart3, Check, ChevronDown, ChevronUp, Copy, ExternalLink, Eye, EyeOff, Globe, LayoutDashboard,
  Link2, LogOut, Monitor, Moon, MoreHorizontal, Palette, Plus, Redo2, Settings, ShieldCheck, Smartphone, Sun, Tablet, Trash2, Undo2,
  Share2, User, Users, X,
} from "lucide-react";
import { toast } from "sonner";
import { useLocation, useRoute } from "wouter";
import type { inferRouterOutputs } from "@trpc/server";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { createDefaultPresellConfig, moveBlockToken, normalizeCollectionIds, orderedBlockTokens, type PresellConfig } from "@shared/presell";
import type { AppRouter } from "../../../server/routers";
import type { ConfigSetter } from "@/components/presell/editor-utils";
import { useTheme } from "@/contexts/ThemeContext";
import { Personalizacao } from "@/components/presell/Personalizacao";
import { PresellPageView } from "@/components/presell/PresellPageView";
import { PageAnalytics } from "@/components/presell/AnalyticsPanel";
import { LeadsPanel } from "@/components/presell/LeadsPanel";
import { AbTestEditor, LeadCaptureEditor, ProtectionEditor, SeoEditor } from "@/components/presell/ConversionEditors";
import { BlocksEditor } from "@/components/presell/BlocksEditor";

const ProfileEditor = lazy(() => import("@/components/presell/ProfileEditors").then(module => ({ default: module.ProfileEditor })));
const ProfileAdvancedFields = lazy(() => import("@/components/presell/ProfileEditors").then(module => ({ default: module.ProfileAdvancedFields })));
const PhotosEditor = lazy(() => import("@/components/presell/ProfileEditors").then(module => ({ default: module.PhotosEditor })));
const TextsEditor = lazy(() => import("@/components/presell/ProfileEditors").then(module => ({ default: module.TextsEditor })));
const SocialsEditor = lazy(() => import("@/components/presell/CollectionEditors").then(module => ({ default: module.SocialsEditor })));
const ButtonsEditor = lazy(() => import("@/components/presell/CollectionEditors").then(module => ({ default: module.ButtonsEditor })));
const HighlightsEditor = lazy(() => import("@/components/presell/CollectionEditors").then(module => ({ default: module.HighlightsEditor })));
const AppearanceEditor = lazy(() => import("@/components/presell/StyleEditors").then(module => ({ default: module.AppearanceEditor })));
const LayoutEditor = lazy(() => import("@/components/presell/StyleEditors").then(module => ({ default: module.LayoutEditor })));
const SettingsEditor = lazy(() => import("@/components/presell/SettingsEditor").then(module => ({ default: module.SettingsEditor })));
const LoginScreen = lazy(() => import("./Home").then(module => ({ default: module.LoginScreen })));

type OwnedPage = inferRouterOutputs<AppRouter>["presell"]["pages"]["get"];
type SectionId = "overview" | "profile" | "appearance" | "leads" | "protection" | "settings";
/** O que o centro (B) está editando: uma parte fixa, um bloco ou o catálogo. */
type Selection =
  | { kind: "section"; id: SectionId }
  | { kind: "button" | "highlight" | "block"; id: string }
  | { kind: "add" };
type PreviewMode = "mobile" | "tablet" | "desktop";
type SaveState = "saved" | "pending" | "saving" | "error";

const editorSections: Array<{ id: SectionId; title: string; Icon: typeof LayoutDashboard; summary: string }> = [
  { id: "overview", title: "Métricas", Icon: LayoutDashboard, summary: "Resumo e desempenho" },
  { id: "profile", title: "Perfil", Icon: User, summary: "Foto, nome, bio e redes sociais" },
  { id: "appearance", title: "Aparência", Icon: Palette, summary: "Modelos, cores, fundo, cabeçalho e botões" },
  { id: "leads", title: "Leads", Icon: Users, summary: "Captura, contatos e teste A/B" },
  { id: "settings", title: "Endereço e SEO", Icon: Globe, summary: "Endereço, QR, domínio, SEO e pixels" },
  { id: "protection", title: "Proteção", Icon: ShieldCheck, summary: "+18, senha e filtros" },
];

function deviceWidth(mode: PreviewMode) {
  return mode === "mobile" ? 390 : mode === "tablet" ? 768 : 1080;
}

function deviceHeight(mode: PreviewMode) {
  return mode === "mobile" ? 800 : mode === "tablet" ? 1024 : 800;
}

function dateText(value?: Date | string | null) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function initials(name?: string | null) {
  if (!name?.trim()) return "P";
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("");
}

function stateMessage(state: SaveState) {
  return state === "saving" ? "Salvando…" : state === "pending" ? "Alterações pendentes" : state === "error" ? "Falha ao salvar" : "Tudo salvo";
}

/** updatedAt pode chegar como Date (superjson) ou string: nunca chame .getTime() direto. */
function toTime(value: Date | string): number {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function Loading({ message }: { message: string }) {
  return <main className="login-shell"><div className="loading-card"><span className="loading-spinner" />{message}</div></main>;
}

function PublishSuccessDialog({ publicUrl, onClose }: { publicUrl: string; onClose: () => void }) {
  // Sem PUBLIC_SITE_ORIGIN configurado o servidor devolve só o caminho
  // relativo (/p/slug): avisar em vez de apresentar o caminho como URL.
  const isRelativePath = publicUrl.startsWith("/");
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.success("Link copiado para a área de transferência.");
    } catch {
      toast.error("Não foi possível copiar automaticamente. Selecione o link e copie manualmente.");
    }
  };
  const shareLink = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Minha página LinkMach", url: publicUrl });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copyLink();
  };
  return <div className="dialog-backdrop" role="presentation">
    <section className="create-dialog publish-success-dialog" role="dialog" aria-modal="true" aria-labelledby="publish-success-title">
      <button type="button" className="dialog-close" aria-label="Fechar confirmação" onClick={onClose}>×</button>
      <div className="dialog-icon"><Check size={22} /></div>
      <p className="eyebrow">PUBLICAÇÃO CONCLUÍDA</p>
      <h2 id="publish-success-title">Sua página LinkMach foi publicada com sucesso!</h2>
      <p>Compartilhe este endereço no Instagram, WhatsApp ou onde quiser. Ele continuará igual nas próximas atualizações.</p>
      {isRelativePath && <p role="note" className="form-error">Domínio público (PUBLIC_SITE_ORIGIN) não configurado: isto é só o caminho da página, não uma URL completa. Configure o domínio HTTPS real (veja o README) antes de compartilhar.</p>}
      <div className="publish-link-box"><code>{publicUrl}</code><button type="button" aria-label="Copiar link público" title="Copiar link" onClick={() => void copyLink()}><Copy size={16} /></button></div>
      <div className="pv-share-sheet" style={{position:"static",boxShadow:"none",margin:"12px 0"}} role="menu" aria-label="Compartilhar">
        {[["WhatsApp",`https://wa.me/?text=${encodeURIComponent(publicUrl)}`],["Telegram",`https://t.me/share/url?url=${encodeURIComponent(publicUrl)}`],["X",`https://twitter.com/intent/tweet?url=${encodeURIComponent(publicUrl)}`],["Facebook",`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(publicUrl)}`]].map(([label,href])=><a key={label} role="menuitem" href={href} target="_blank" rel="noopener noreferrer">{label}</a>)}
      </div>
      <div className="publish-dialog-actions">
        <button type="button" className="toolbar-secondary" onClick={() => window.open(publicUrl, "_blank", "noopener,noreferrer")}><ExternalLink size={15} />ABRIR MINHA SECRET LY</button>
        <button type="button" className="toolbar-secondary" onClick={() => void shareLink()}><Share2 size={15} />COMPARTILHAR</button>
        <button type="button" className="toolbar-publish" onClick={() => void copyLink()}><Copy size={15} />COPIAR LINK</button>
      </div>
    </section>
  </div>;
}

function LazyEditorSection({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="editor-module-loading" role="status"><span className="loading-spinner" />Carregando controles…</div>}>{children}</Suspense>;
}

function PreviewFrame({ config, mode, zoom, onMode, onZoom, compact = false }: {
  config: PresellConfig;
  mode: PreviewMode;
  zoom: number;
  onMode?: (mode: PreviewMode) => void;
  onZoom?: (zoom: number) => void;
  compact?: boolean;
}) {
  const width = deviceWidth(mode);
  const height = deviceHeight(mode);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [fitZoom, setFitZoom] = useState(zoom);
  const [contentHeight, setContentHeight] = useState(height);
  // No editor (compact) a prévia é limpa igual à Orion: a página preenche
  // a largura do painel (sem moldura de aparelho) e rola por dentro, então
  // avatar, nome, bio e botão aparecem de cara, sem corte lateral.
  useEffect(() => {
    if (!compact) { setFitZoom(zoom); return; }
    const box = scrollRef.current;
    if (!box) return;
    const measure = () => {
      const availW = box.clientWidth;
      if (availW <= 0) return;
      const fit = Math.min(100, Math.floor(availW / width * 100));
      setFitZoom(Math.max(30, fit));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [compact, zoom, width, height]);
  useEffect(() => {
    const node = contentRef.current;
    if (!node) return;
    const measure = () => setContentHeight(Math.max(height, node.offsetHeight));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [height, config]);
  const effectiveZoom = compact ? fitZoom : zoom;
  const scaledWidth = width * effectiveZoom / 100;
  return <>
    {onMode && <div className="device-switcher" role="group" aria-label="Tamanho da prévia">
      <button type="button" aria-pressed={mode === "mobile"} className={mode === "mobile" ? "active" : ""} onClick={() => onMode("mobile")}><Smartphone size={14} />Mobile</button>
      <button type="button" aria-pressed={mode === "tablet"} className={mode === "tablet" ? "active" : ""} onClick={() => onMode("tablet")}><Tablet size={14} />Tablet</button>
      <button type="button" aria-pressed={mode === "desktop"} className={mode === "desktop" ? "active" : ""} onClick={() => onMode("desktop")}><Monitor size={14} />Desktop</button>
    </div>}
    <div ref={scrollRef} className={`preview-frame-scroll ${compact ? "compact" : ""}`}>
      <div className="preview-scale-wrap" style={{ width: `${scaledWidth}px`, minWidth: `${scaledWidth}px`, height: `${contentHeight * effectiveZoom / 100}px` }}>
        <div ref={contentRef} className="preview-scale-content" style={{ width: `${width}px`, transform: `scale(${effectiveZoom / 100})`, transformOrigin: "top left" }}>
          <div className={`preview-device preview-device-${mode}`}>
            {mode === "mobile" && <span className="preview-device-notch" aria-hidden="true" />}
            <PresellPageView config={config} standalone displayWidth={width} preview />
          </div>
        </div>
      </div>
    </div>
    {onZoom && <label className="preview-zoom-control"><span>Zoom</span><input type="range" min={50} max={100} step={5} value={zoom} onChange={event => onZoom(Number(event.target.value))} /><output>{zoom}%</output></label>}
  </>;
}

function EditorOverview({ page, saveState, activeItems }: { page: OwnedPage; saveState: SaveState; activeItems: number }) {
  return <>
    <div className="editor-welcome-card"><div><span className="eyebrow">SECRET LY INDIVIDUAL</span><h3>Construa uma página com a sua cara.</h3><p>Edite, confira a prévia e mantenha o rascunho seguro antes de publicar.</p></div><div className="welcome-mark">✦</div></div>
    <div className="editor-stat-grid"><div className="editor-stat"><span>ESTADO</span><strong className={`save-state-inline ${saveState}`}><i />{page.status === "published" ? "Publicada" : "Rascunho"}</strong><small>{page.status === "published" ? `Publicada em ${dateText(page.publishedAt)}` : "Somente você pode ver o rascunho"}</small></div><div className="editor-stat"><span>ELEMENTOS ATIVOS</span><strong>{activeItems}</strong><small>Redes, botões e destaques configurados</small></div><div className="editor-stat"><span>AUTO-SALVAMENTO</span><strong className={`save-state-inline ${saveState}`}><i />{stateMessage(saveState)}</strong><small>Banco da conta · atualizado em {dateText(page.updatedAt)}</small></div></div>
    <PageAnalytics pageId={page.id} />
  </>;
}

function PageEditorWorkspace({ page }: { page: OwnedPage }) {
  const [, setLocation] = useLocation();
  const auth = useAuth();
  const { theme, setMode } = useTheme();
  const confirm = useConfirm();
  const utils = trpc.useUtils();
  const [selection, setSelection] = useState<Selection>({ kind: "section", id: "profile" });
  const section: SectionId | null = selection.kind === "section" ? selection.id : null;
  const setSection = (id: SectionId) => setSelection({ kind: "section", id });
  const [config, setConfigState] = useState<PresellConfig>(page.draftConfig);
  const configRef = useRef(config);
  const lastSavedRef = useRef(JSON.stringify(page.draftConfig));
  const serverUpdatedAtRef = useRef(page.updatedAt);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const timelineRef = useRef<{ past: PresellConfig[]; future: PresellConfig[] }>({ past: [], future: [] });
  // Versão do histórico como estado: canUndo/canRedo eram lidos de um ref
  // durante o render e só se atualizavam "por acidente" quando outro estado
  // forçava re-render. O bump abaixo garante o re-render a cada mudança.
  const [timelineVersion, setTimelineVersion] = useState(0);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [previewVersion, setPreviewVersion] = useState<"draft" | "published">("draft");
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(() => {
    const time = toTime(page.updatedAt);
    return time > 0 ? time : null;
  });
  const [publishing, setPublishing] = useState(false);
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null);
  const saveDraft = trpc.presell.pages.saveDraft.useMutation();
  const publishPage = trpc.presell.pages.publish.useMutation();
  const unpublishPage = trpc.presell.pages.unpublish.useMutation();
  const imagesQuery = trpc.presell.images.list.useQuery({ pageId: page.id }, { staleTime: 10_000, refetchOnWindowFocus: false });
  // timelineVersion é lido aqui de propósito: ele força o re-render quando
  // o ref muda, então a leitura do ref abaixo está sempre atualizada.
  const canUndo = timelineVersion >= 0 && timelineRef.current.past.length > 0;
  const canRedo = timelineVersion >= 0 && timelineRef.current.future.length > 0;
  const images = imagesQuery.data ?? [];
  const previewConfig = previewVersion === "published" && page.status === "published" && page.publishedConfig ? page.publishedConfig : config;
  const activeItems = config.socials.filter(item => item.enabled).length + config.buttons.filter(item => item.enabled && item.visible).length + config.highlights.filter(item => item.enabled && item.visible).length + (config.blocks ?? []).filter(item => item.enabled && item.visible).length;
  const sectionTitle = selection.kind === "add" ? "Adicionar bloco"
    : selection.kind === "button" ? "Botão" : selection.kind === "highlight" ? "Destaque" : selection.kind === "block" ? "Bloco"
    : editorSections.find(item => item.id === section)?.title ?? "Perfil";
  // Lista da lateral (A): blocos na ordem da página, com estado de cada um.
  const blockTokens = orderedBlockTokens(config);
  const totalBlocks = blockTokens.length;
  const destinationLabel: Record<string, string> = { link: "Link", whatsapp: "WhatsApp", telegram: "Telegram", email: "E-mail", phone: "Telefone", copy: "Copiar texto" };
  const blockTypeLabel: Record<string, string> = { previews: "Prévias", text: "Texto", separator: "Separador", presence: "Presença", countdown: "Contagem regressiva", coupon: "Cupom", testimonials: "Depoimentos", faq: "Perguntas frequentes", spacer: "Espaço" };
  const blockRows = blockTokens.map((token, index) => {
    const [kind, ...rest] = token.split(":"); const id = rest.join(":");
    if (kind === "button") { const b = config.buttons.find(x => x.id === id);
      return b && { token, index, kind: "button" as const, id, icon: "🔗", name: b.title || b.internalName || "Botão", sub: `Botão · ${destinationLabel[b.destinationType] ?? "Link"}`, shown: b.enabled && b.visible }; }
    if (kind === "highlight") { const h = config.highlights.find(x => x.id === id);
      return h && { token, index, kind: "highlight" as const, id, icon: "🎁", name: h.title || h.internalName || "Destaque", sub: h.blurred ? "Destaque · com cadeado" : "Destaque", shown: h.enabled && h.visible }; }
    const b = (config.blocks ?? []).find(x => x.id === id);
    return b && { token, index, kind: "block" as const, id, icon: "▦", name: b.title || blockTypeLabel[b.type] || "Bloco", sub: blockTypeLabel[b.type] || "Bloco", shown: b.enabled && b.visible };
  }).filter((row): row is NonNullable<typeof row> => Boolean(row));
  const toggleBlockShown = (row: (typeof blockRows)[number]) => {
    const patch = { enabled: !row.shown, visible: !row.shown };
    if (row.kind === "button") setConfig(c => ({ ...c, buttons: c.buttons.map(x => x.id === row.id ? { ...x, ...patch } : x) }));
    else if (row.kind === "highlight") setConfig(c => ({ ...c, highlights: c.highlights.map(x => x.id === row.id ? { ...x, ...patch } : x) }));
    else setConfig(c => ({ ...c, blocks: (c.blocks ?? []).map(x => x.id === row.id ? { ...x, ...patch } : x) }));
  };
  const deleteBlock = async (row: (typeof blockRows)[number]) => {
    if (!await confirm(`Excluir “${row.name}” desta página?`, { danger: true })) return;
    if (row.kind === "button") setConfig(c => ({ ...c, buttons: c.buttons.filter(x => x.id !== row.id) }));
    else if (row.kind === "highlight") setConfig(c => ({ ...c, highlights: c.highlights.filter(x => x.id !== row.id) }));
    else setConfig(c => ({ ...c, blocks: (c.blocks ?? []).filter(x => x.id !== row.id) }));
    if (selection.kind !== "section" && selection.kind !== "add" && selection.id === row.id) setSection("profile");
  };
  const moveBlock = (index: number, to: number) => setConfig(c => ({ ...c, blockOrder: moveBlockToken(c, index, to) }));
  // Bloco selecionado que sumiu (excluir/desfazer): volta pro perfil.
  const selectionAlive = selection.kind === "section" || selection.kind === "add" || blockRows.some(row => row.kind === selection.kind && row.id === selection.id);
  const view: Selection = selectionAlive ? selection : { kind: "section", id: "profile" };

  useEffect(() => { configRef.current = config; }, [config]);

  useEffect(() => {
    const incomingTime = toTime(page.updatedAt);
    if (incomingTime === toTime(serverUpdatedAtRef.current)) return;
    const next = normalizeCollectionIds(page.draftConfig);
    serverUpdatedAtRef.current = page.updatedAt;
    configRef.current = next;
    lastSavedRef.current = JSON.stringify(next);
    setConfigState(next);
    setPreviewVersion("draft");
    setSaveState("saved");
  }, [page.updatedAt, page.draftConfig]);

  useEffect(() => {
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (JSON.stringify(configRef.current) === lastSavedRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, []);

  const setConfig: ConfigSetter = useCallback(action => {
    const before = configRef.current;
    const next = normalizeCollectionIds(typeof action === "function" ? action(before) : action);
    if (JSON.stringify(before) === JSON.stringify(next)) return;
    timelineRef.current.past.push(before);
    if (timelineRef.current.past.length > 50) timelineRef.current.past.shift();
    timelineRef.current.future = [];
    configRef.current = next;
    setTimelineVersion(version => version + 1);
    setConfigState(next);
    // Any local edit, including deleting a highlight or unlinking its image,
    // must immediately be visible in the draft preview rather than the last
    // published snapshot.
    setPreviewVersion("draft");
  }, []);

  const queueSave = useCallback((snapshot: PresellConfig, recordHistory: boolean) => {
    const run = async () => {
      const savedPage = await saveDraft.mutateAsync({ pageId: page.id, config: snapshot, recordHistory, expectedUpdatedAt: serverUpdatedAtRef.current });
      serverUpdatedAtRef.current = savedPage.updatedAt;
      setSavedAt(toTime(savedPage.updatedAt) || Date.now());
      lastSavedRef.current = JSON.stringify(savedPage.draftConfig);
      utils.presell.pages.get.setData({ pageId: page.id }, savedPage);
      void utils.presell.pages.list.invalidate();
      return savedPage;
    };
    const pending = saveQueueRef.current.then(run, run);
    saveQueueRef.current = pending.then(() => undefined, () => undefined);
    return pending;
  }, [page.id, saveDraft, utils]);

  const persist = useCallback(async (snapshot: PresellConfig, recordHistory = false) => {
    const serialized = JSON.stringify(snapshot);
    if (serialized === lastSavedRef.current && !recordHistory) {
      if (serialized === JSON.stringify(configRef.current)) setSaveState("saved");
      return;
    }
    setSaveState("saving");
    try {
      await queueSave(snapshot, recordHistory);
      if (JSON.stringify(configRef.current) === serialized) setSaveState("saved");
      else setSaveState("pending");
    } catch (error) {
      if (JSON.stringify(configRef.current) === serialized) setSaveState("error");
      toast.error(error instanceof Error ? `Não foi possível salvar: ${error.message}` : "Não foi possível salvar a presell.");
      throw error;
    }
  }, [queueSave]);

  useEffect(() => {
    const serialized = JSON.stringify(config);
    if (serialized === lastSavedRef.current) return;
    setSaveState("pending");
    const timer = window.setTimeout(() => { void persist(config, false).catch(() => undefined); }, 700);
    return () => window.clearTimeout(timer);
  }, [config, persist]);

  useEffect(() => {
    const retryPendingSave = () => {
      if (!navigator.onLine) return;
      const current = configRef.current;
      if (JSON.stringify(current) !== lastSavedRef.current) void persist(current, false).catch(() => undefined);
    };
    window.addEventListener("online", retryPendingSave);
    window.addEventListener("focus", retryPendingSave);
    return () => {
      window.removeEventListener("online", retryPendingSave);
      window.removeEventListener("focus", retryPendingSave);
    };
  }, [persist]);

  const manualSave = useCallback(async () => {
    const serialized = JSON.stringify(configRef.current);
    try {
      await persist(configRef.current, true);
      if (JSON.stringify(configRef.current) === serialized) {
        setSaveState("saved");
        toast.success("Rascunho salvo e versionado no banco.");
        await utils.presell.pages.history.invalidate({ pageId: page.id });
      }
    } catch { /* The persistence handler reports an actionable error. */ }
  }, [persist, utils, page.id]);

  const undo = useCallback(() => {
    const previous = timelineRef.current.past.pop();
    if (!previous) return;
    timelineRef.current.future.unshift(configRef.current);
    // Undo/redo passam pela mesma normalização do setConfig: sem isso, um
    // snapshot antigo com ids duplicados voltava sem normalizar.
    const normalized = normalizeCollectionIds(previous);
    configRef.current = normalized;
    setTimelineVersion(version => version + 1);
    setConfigState(normalized);
    setPreviewVersion("draft");
  }, []);
  const redo = useCallback(() => {
    const next = timelineRef.current.future.shift();
    if (!next) return;
    timelineRef.current.past.push(configRef.current);
    const normalized = normalizeCollectionIds(next);
    configRef.current = normalized;
    setTimelineVersion(version => version + 1);
    setConfigState(normalized);
    setPreviewVersion("draft");
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const target = event.target as HTMLElement | null;
      const editingField = target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (event.key.toLowerCase() === "s") { event.preventDefault(); void manualSave(); }
      if (!editingField && event.key.toLowerCase() === "z") { event.preventDefault(); event.shiftKey ? redo() : undo(); }
      if (!editingField && event.key.toLowerCase() === "y") { event.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // undo/redo/manualSave são useCallback estáveis: o listener é registrado
    // uma vez, e não a cada render (antes este useEffect não tinha array de
    // dependências e re-registrava o listener em todo render).
  }, [manualSave, undo, redo]);

  const refreshPage = async () => {
    const nextPage = await utils.presell.pages.get.fetch({ pageId: page.id });
    serverUpdatedAtRef.current = nextPage.updatedAt;
    utils.presell.pages.get.setData({ pageId: page.id }, nextPage);
    void utils.presell.pages.list.invalidate();
    return nextPage;
  };

  const publish = async () => {
    if (!await confirm(`Publicar “${page.name}” em /p/${page.slug}?\n\nVisitantes sem login poderão ver a configuração pública atual. Você ainda poderá editar o rascunho sem mudar a publicação até publicar novamente.`)) return;
    setPublishing(true);
    try {
      await persist(configRef.current, true);
      const publishedPage = await publishPage.mutateAsync({ pageId: page.id, expectedUpdatedAt: serverUpdatedAtRef.current });
      await refreshPage();
      await utils.presell.pages.history.invalidate({ pageId: page.id });
      setPreviewVersion("published");
      setPublishedUrl(publishedPage.publicUrl);
      toast.success("Presell publicada.", { description: publishedPage.publicUrl });
    } catch (error) { toast.error(error instanceof Error ? `A publicação não foi concluída: ${error.message}` : "Não foi possível publicar."); }
    finally { setPublishing(false); }
  };
  const unpublish = async () => {
    if (!await confirm(`Despublicar “${page.name}”? A URL /p/${page.slug} passará a responder como não encontrada; o rascunho continuará salvo.`, { danger: true })) return;
    setPublishing(true);
    try {
      await unpublishPage.mutateAsync({ pageId: page.id });
      await refreshPage();
      await utils.presell.pages.history.invalidate({ pageId: page.id });
      setPreviewVersion("draft");
      toast.success("Página despublicada. O rascunho permanece disponível na sua conta.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível despublicar."); }
    finally { setPublishing(false); }
  };

  const saveBeforeLeaving = async () => {
    const current = configRef.current;
    if (JSON.stringify(current) === lastSavedRef.current) return true;
    if (!await confirm("Há alterações ainda não confirmadas pelo servidor. Salvar agora antes de sair?")) return false;
    try {
      await persist(current, false);
      return true;
    } catch {
      return false;
    }
  };
  const returnToDashboard = async () => {
    if (await saveBeforeLeaving()) setLocation("/");
  };

  const resetConfig = async () => {
    if (!await confirm("Redefinir todos os textos, estilos e conteúdos do rascunho para o padrão? A publicação atual e as versões do histórico serão preservadas.", { danger: true })) return;
    setConfig(createDefaultPresellConfig());
    setSection("profile");
  };

  const openPreview = () => {
    // Sem "noopener": com ele o Chrome devolve null e o código acha que o
    // pop-up foi bloqueado, deixando só uma aba about:blank vazia. A prévia
    // é same-origin (/preview), então manter a referência é seguro — é o
    // nosso próprio site.
    const previewWindow = window.open("about:blank", "_blank");
    if (!previewWindow) {
      toast.error("O navegador bloqueou a prévia. Permita pop-ups para esta página e tente novamente.");
      return;
    }
    previewWindow.document.title = "LinkMach · salvando prévia";
    void persist(configRef.current, false).then(() => {
      previewWindow.location.href = `/preview?pageId=${encodeURIComponent(page.id)}&version=${previewVersion}`;
    }).catch(() => {
      previewWindow.close();
    });
  };
  const logout = async () => {
    if (!(await saveBeforeLeaving())) return;
    try { await auth.logout(); setLocation("/login"); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível encerrar a sessão."); }
  };

  return <div className="studio-layout editor-studio-layout">
    {publishedUrl && <PublishSuccessDialog publicUrl={publishedUrl} onClose={() => setPublishedUrl(null)} />}
    <aside className="paridade-sidebar">
      <a className="paridade-brand" href="/" aria-label="Voltar às minhas páginas" onClick={event => { event.preventDefault(); void returnToDashboard(); }}><span className="paridade-brand-mark">↗</span><span className="paridade-brand-name">LinkMach</span></a>
      <nav className="paridade-sidebar-nav paridade-parts" aria-label="Partes da página">
        <button type="button" className="paridade-sidebar-item" onClick={() => void returnToDashboard()}><Link2 size={16} /><span>Link bio</span></button>
        <div className="paridade-sidebar-section">O perfil</div>
        <button type="button" className={`paridade-sidebar-item ${view.kind === "section" && view.id === "profile" ? "paridade-sidebar-item--active" : ""}`}
          aria-current={view.kind === "section" && view.id === "profile" ? "page" : undefined} onClick={() => setSection("profile")}>
          <User size={16} /><span>Foto e nome</span></button>
        <div className="paridade-sidebar-section">Os blocos da página ({totalBlocks} de 30)</div>
        {blockRows.length === 0 && <p className="paridade-parts-empty">Nenhum bloco ainda.</p>}
        {blockRows.map(row => {
          const active = view.kind === row.kind && view.id === row.id;
          return <div key={row.token} className={`paridade-part-row ${active ? "active" : ""} ${row.shown ? "" : "hidden-block"}`}>
            <button type="button" className="paridade-part-main" aria-current={active ? "page" : undefined}
              onClick={() => setSelection({ kind: row.kind, id: row.id })}>
              <span className="paridade-part-icon" aria-hidden="true">{row.icon}</span>
              <span className="paridade-part-text"><strong>{row.name}</strong><small>{row.sub}</small></span>
            </button>
            <span className="paridade-part-actions">
              <button type="button" aria-label={`Mover ${row.name} para cima`} disabled={row.index === 0} onClick={() => moveBlock(row.index, row.index - 1)}><ChevronUp size={13} /></button>
              <button type="button" aria-label={`Mover ${row.name} para baixo`} disabled={row.index === blockRows.length - 1} onClick={() => moveBlock(row.index, row.index + 1)}><ChevronDown size={13} /></button>
              <button type="button" aria-label={row.shown ? `Ocultar ${row.name}` : `Mostrar ${row.name}`} aria-pressed={row.shown} onClick={() => toggleBlockShown(row)}>{row.shown ? <Eye size={14} /> : <EyeOff size={14} />}</button>
              <button type="button" aria-label={`Excluir ${row.name}`} onClick={() => void deleteBlock(row)}><Trash2 size={14} /></button>
            </span>
          </div>;
        })}
        <button type="button" className={`paridade-part-add ${view.kind === "add" ? "active" : ""}`} onClick={() => setSelection({ kind: "add" })}><Plus size={15} />Adicionar bloco</button>
        <div className="paridade-sidebar-section">Em toda a página</div>
        {editorSections.filter(item => ["appearance", "settings", "protection"].includes(item.id)).map(item =>
          <button type="button" key={item.id} className={`paridade-sidebar-item ${view.kind === "section" && view.id === item.id ? "paridade-sidebar-item--active" : ""}`}
            aria-current={view.kind === "section" && view.id === item.id ? "page" : undefined} onClick={() => setSection(item.id)}>
            <item.Icon size={16} /><span>{item.title}</span></button>)}
      </nav>
    </aside>

    <main className="studio-main editor-main paridade-editor-main">
      <header className="paridade-topbar">
        <div className="paridade-topbar-greeting"><strong className="paridade-topbar-hello">{(new Date().getHours() < 12 ? "Bom dia" : new Date().getHours() < 18 ? "Boa tarde" : "Boa noite")}{auth.user?.name ? `, ${auth.user.name.split(" ")[0]}` : ""}</strong><span className="paridade-topbar-date">{new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date()).replace(/(^|[\s-])(\p{L})/gu, (_m: string, sep: string, l: string) => sep + l.toLocaleUpperCase("pt-BR"))}</span></div>
        <div className="paridade-topbar-actions">
          <button type="button" className="paridade-theme-toggle" aria-label={theme === "dark" ? "Mudar para o tema claro" : "Mudar para o tema escuro"} title={theme === "dark" ? "Tema claro" : "Tema escuro"} onClick={() => setMode(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</button>
          <span className="paridade-saved-note" aria-live="polite">{saveState === "saved" && savedAt !== null ? `Salvo às ${new Date(savedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : stateMessage(saveState)}</span>
          <div className="paridade-account">
            <button type="button" className="paridade-account-avatar" aria-haspopup="menu" aria-expanded={accountMenuOpen} aria-label="Menu da conta" onClick={() => setAccountMenuOpen(value => !value)}>{initials(auth.user?.name)}<span className="paridade-account-dot" aria-hidden="true" /></button>
            {accountMenuOpen && <div className="paridade-menu paridade-account-menu" role="menu">
              <button type="button" role="menuitem" className="paridade-menu-item" disabled={page.status !== "published"} title={page.status !== "published" ? "Publique a página para ver no ar" : undefined} onClick={() => { setAccountMenuOpen(false); window.open(`/p/${page.slug}`, "_blank", "noopener,noreferrer"); }}><ArrowUpRight size={15} />Ver página pública</button>
              <button type="button" role="menuitem" className="paridade-menu-item" onClick={() => { setAccountMenuOpen(false); void logout(); }}><LogOut size={15} />Sair</button>
            </div>}
          </div>
        </div>
      </header>
      <div className="editor-workspace with-preview paridade-workspace">
        <section className="editor-pane paridade-editor-col" aria-label={`Editor: ${sectionTitle}`}>
          <header className="paridade-editor-head">
            <button type="button" className="paridade-back" aria-label="Voltar ao painel Link bio" onClick={() => void returnToDashboard()}>←</button>
            <div className="paridade-head-titles">
              <strong className="paridade-head-title">{page.name}</strong>
              <small className="paridade-head-address">/p/{page.slug}</small>
            </div>
            <div className="paridade-head-actions">
              <button type="button" className="paridade-btn-ghost"
                title={page.status === "published" ? "Abrir a página pública" : "A página ainda é rascunho: abre a prévia privada"}
                onClick={() => page.status === "published" ? window.open(`/p/${page.slug}`, "_blank", "noopener,noreferrer") : openPreview()}>↗ Ver no ar</button>
              <button type="button" className="paridade-btn-primary paridade-save" onClick={() => void manualSave()}>
                {saveState !== "saved" && <i className="paridade-dirty-dot" aria-label="Alterações não salvas" />}Salvar
              </button>
              <div className="paridade-menu-wrap">
                <button type="button" className="paridade-mini-btn" aria-label="Mais ações da página" aria-expanded={menuOpen} aria-haspopup="menu" onClick={() => setMenuOpen(v => !v)}><MoreHorizontal size={17} /></button>
                {menuOpen && <div className="paridade-menu" role="menu">
                  <button type="button" role="menuitem" disabled={!canUndo} onClick={() => { setMenuOpen(false); undo(); }}><Undo2 size={14} />Desfazer</button>
                  <button type="button" role="menuitem" disabled={!canRedo} onClick={() => { setMenuOpen(false); redo(); }}><Redo2 size={14} />Refazer</button>
                  <button type="button" role="menuitem" disabled={publishing || publishPage.isPending} onClick={() => { setMenuOpen(false); void publish(); }}><ArrowUpRight size={14} />{publishing ? "Publicando…" : page.status === "published" ? "Atualizar publicação" : "Publicar"}</button>
                  {page.status === "published" && <button type="button" role="menuitem" disabled={publishing} onClick={() => { setMenuOpen(false); void unpublish(); }}><X size={14} />Despublicar</button>}
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setSection("overview"); }}><BarChart3 size={14} />Métricas</button>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setSection("leads"); }}><Users size={14} />Leads</button>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); void (async () => { if (await saveBeforeLeaving()) setLocation("/configuracoes"); })(); }}><Settings size={14} />Personalização</button>
                </div>}
              </div>
            </div>
          </header>

          <div className="editor-section-content paridade-section-content">
            {view.kind === "section" && view.id === "overview" && <EditorOverview page={page} saveState={saveState} activeItems={activeItems} />}
            {view.kind === "section" && view.id === "profile" && <LazyEditorSection>
              <ProfileEditor config={config} setConfig={setConfig} pageMeta={{ pageId: page.id, pageName: page.name, pageSlug: page.slug, customDomain: page.customDomain ?? null }} />
              <SocialsEditor config={config} setConfig={setConfig} />
              <details className="advanced-details paridade-advanced"><summary>Mais do perfil (avançado)</summary>
                <ProfileAdvancedFields config={config} setConfig={setConfig} />
                <PhotosEditor pageId={page.id} config={config} setConfig={setConfig} images={images} />
                <TextsEditor config={config} setConfig={setConfig} />
              </details>
            </LazyEditorSection>}
            {view.kind === "add" && <BlocksEditor config={config} setConfig={setConfig} catalog
              onAdded={token => { const [kind, ...rest] = token.split(":"); setSelection({ kind: kind as "button" | "highlight" | "block", id: rest.join(":") }); }} />}
            {view.kind === "button" && <LazyEditorSection><ButtonsEditor config={config} setConfig={setConfig} hideAdd onlyId={view.id} /></LazyEditorSection>}
            {view.kind === "highlight" && <LazyEditorSection><HighlightsEditor pageId={page.id} config={config} setConfig={setConfig} images={images} hideAdd onlyId={view.id} /></LazyEditorSection>}
            {view.kind === "block" && <BlocksEditor config={config} setConfig={setConfig} onlyId={view.id} />}
            {view.kind === "section" && view.id === "appearance" && <LazyEditorSection><AppearanceEditor pageId={page.id} config={config} setConfig={setConfig} images={images} /><details className="advanced-details"><summary>Ordem e medidas da página (avançado)</summary><LayoutEditor config={config} setConfig={setConfig} /></details></LazyEditorSection>}
            {view.kind === "section" && view.id === "leads" && <><LeadsPanel pageId={page.id} /><LeadCaptureEditor config={config} setConfig={setConfig} /><AbTestEditor config={config} setConfig={setConfig} /></>}
            {view.kind === "section" && view.id === "protection" && <ProtectionEditor config={config} setConfig={setConfig} />}
            {view.kind === "section" && view.id === "settings" && <LazyEditorSection><SettingsEditor pageId={page.id} pageName={page.name} pageSlug={page.slug} pageStatus={page.status} customDomain={page.customDomain ?? null} onImported={next => setConfig(next)} onReset={resetConfig} /><SeoEditor config={config} setConfig={setConfig} pageId={page.id} slug={page.slug} /></LazyEditorSection>}
          </div>
          {imagesQuery.error && <p role="alert" className="form-error">Não foi possível carregar o acervo: {imagesQuery.error.message}</p>}
        </section>

        <aside className="live-preview-pane paridade-preview" aria-label="Prévia ao vivo">
          <div className="preview-browser-bar paridade-preview-bar">
            <span className="paridade-preview-dots" aria-hidden="true"><i /><i /><i /></span>
            <em>PREVIEW DA PÁGINA</em>
            <button type="button" className="paridade-mini-btn" aria-label="Abrir página pública" title="Abrir página pública"
              onClick={() => page.status === "published" ? window.open(`/p/${page.slug}`, "_blank", "noopener,noreferrer") : openPreview()}>◎</button>
          </div>
          <PreviewFrame config={previewConfig} mode="mobile" zoom={100} compact />
        </aside>
      </div>
    </main>
  </div>;
}

export default function PresellEditor() {
  const auth = useAuth();
  const [, params] = useRoute("/editor/:pageId");
  const pageId = params?.pageId ?? "";
  const pageQuery = trpc.presell.pages.get.useQuery({ pageId }, { enabled: Boolean(pageId && auth.isAuthenticated), retry: false });
  if (auth.loading) return <Loading message="Verificando sessão segura…" />;
  if (!auth.isAuthenticated) return <LoginScreen />;
  if (!pageId) return <main className="login-shell"><section className="login-card"><h1>Selecione uma presell</h1><a className="login-primary" href="/">Voltar ao painel</a></section></main>;
  if (pageQuery.isLoading) return <Loading message="Carregando a presell da sua conta…" />;
  if (pageQuery.error || !pageQuery.data) return <main className="login-shell"><section className="login-card"><p className="eyebrow">NÃO DISPONÍVEL</p><h1>Presell não encontrada</h1><p>{pageQuery.error?.message || "Esta página não existe ou você não tem acesso."}</p><a className="login-primary" href="/">Voltar às minhas páginas</a></section></main>;
  return <PageEditorWorkspace key={pageQuery.data.id} page={pageQuery.data} />;
}

export function StandalonePreview() {
  const auth = useAuth();
  const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const pageId = params.get("pageId") ?? "";
  const requestedVersion = params.get("version") === "published" ? "published" : "draft";
  const [, setLocation] = useLocation();
  const [mode, setMode] = useState<PreviewMode>("mobile");
  const [zoom, setZoom] = useState(90);
  const pageQuery = trpc.presell.pages.get.useQuery({ pageId }, { enabled: Boolean(pageId && auth.isAuthenticated), retry: false });
  if (auth.loading) return <Loading message="Verificando sessão segura…" />;
  if (!auth.isAuthenticated) return <LoginScreen />;
  if (!pageId) return <main className="login-shell"><section className="login-card"><h1>Escolha uma presell para pré-visualizar</h1><p>A prévia administrativa mostra apenas conteúdo da sua conta.</p><button type="button" className="login-primary" onClick={() => setLocation("/")}>Voltar ao painel<ArrowLeft size={16} /></button></section></main>;
  if (pageQuery.isLoading) return <Loading message="Carregando a prévia…" />;
  if (pageQuery.error || !pageQuery.data) return <main className="login-shell"><section className="login-card"><h1>Prévia indisponível</h1><p>{pageQuery.error?.message || "Esta presell não existe ou você não tem acesso."}</p><a className="login-primary" href="/">Voltar ao painel</a></section></main>;
  const page = pageQuery.data;
  const published = requestedVersion === "published" && page.status === "published" ? page.publishedConfig : null;
  const config = published ?? page.draftConfig;
  const versionLabel = published ? "Versão publicada" : "Prévia privada do rascunho";
  return <main className="standalone-studio-preview">
    <header className="standalone-preview-bar"><button type="button" className="back-to-list" onClick={() => setLocation(`/editor/${page.id}`)}><ArrowLeft size={15} />Voltar ao editor</button><div><strong>{page.name}</strong><span>{versionLabel}</span></div>{page.status === "published" && <a href={`/p/${page.slug}`} target="_blank" rel="noopener noreferrer" className="toolbar-secondary">Abrir página pública<ArrowUpRight size={14} /></a>}</header>
    <div className="standalone-preview-toolbar"><div className="device-switcher" role="group" aria-label="Tamanho da prévia"><button type="button" aria-pressed={mode === "mobile"} className={mode === "mobile" ? "active" : ""} onClick={() => setMode("mobile")}><Smartphone size={14} />Mobile</button><button type="button" aria-pressed={mode === "tablet"} className={mode === "tablet" ? "active" : ""} onClick={() => setMode("tablet")}><Tablet size={14} />Tablet</button><button type="button" aria-pressed={mode === "desktop"} className={mode === "desktop" ? "active" : ""} onClick={() => setMode("desktop")}><Monitor size={14} />Desktop</button></div><label className="preview-zoom-control"><span>Zoom</span><input type="range" min={50} max={100} step={5} value={zoom} onChange={event => setZoom(Number(event.target.value))} /><output>{zoom}%</output></label></div>
    <div className="standalone-preview-stage"><PreviewFrame config={config} mode={mode} zoom={zoom} /></div>
  </main>;
}
