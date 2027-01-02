import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft, ArrowUpRight, BarChart3, Check, Copy, ExternalLink, Eye, EyeOff, Globe, GripVertical, Image as ImageIcon,
  Languages, LayoutDashboard, LayoutGrid, Link2, LogOut, Minus, Monitor, Moon, MoreHorizontal, Palette, Plus, Redo2, Settings,
  ShieldCheck, Smartphone, Sun, Tablet, Trash2, Type, Undo2, Share2, User, Users, X,
} from "lucide-react";
import { toast } from "sonner";
import { useLocation, useRoute } from "wouter";
import type { inferRouterOutputs } from "@trpc/server";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { createDefaultPresellConfig, highlightTelegramHref, moveBlockToken, normalizeCollectionIds, orderedBlockTokens, type PresellConfig } from "@shared/presell";
import type { AppRouter } from "../../../server/routers";
import type { ConfigSetter } from "@/components/presell/editor-utils";
import { useTheme } from "@/contexts/ThemeContext";
import { Personalizacao } from "@/components/presell/Personalizacao";
import { PresellPageView } from "@/components/presell/PresellPageView";
import { PageAnalytics } from "@/components/presell/AnalyticsPanel";
import { LeadsPanel } from "@/components/presell/LeadsPanel";
import { AbTestEditor, LeadCaptureEditor, ProtectionEditor, SeoEditor } from "@/components/presell/ConversionEditors";
import { LanguagesEditor } from "@/components/presell/LanguagesEditor";
import { applyTranslations, type PageLang } from "@shared/i18n";
import { addBlockToConfig, blockCatalogTypes, blockTypeLabel, BlocksEditor, LinkBehaviorEditor } from "@/components/presell/BlocksEditor";
import type { InspectorGroup } from "@/components/presell/CollectionEditors";
import { ToggleControl } from "@/components/presell/EditorControls";
import { sectionTitles } from "@/components/presell/editor-utils";
import { resolvePreviewEditTarget, type PreviewEditTarget } from "@/components/presell/preview-edit-target";
import { toast as abcToast } from "sonner";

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
type SectionId = "overview" | "profile" | "content" | "appearance" | "leads" | "protection" | "settings" | "languages";
type PreviewMode = "mobile" | "tablet" | "desktop";
type SaveState = "saved" | "pending" | "saving" | "error";

const editorSections: Array<{ id: SectionId; title: string; Icon: typeof LayoutDashboard; summary: string }> = [
  { id: "overview", title: "Métricas", Icon: LayoutDashboard, summary: "Resumo e desempenho" },
  { id: "profile", title: "Perfil", Icon: User, summary: "Foto, nome, bio e redes sociais" },
  { id: "content", title: "Blocos", Icon: LayoutGrid, summary: "11 tipos de bloco, até 30 no total" },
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
        <button type="button" className="toolbar-secondary" onClick={() => window.open(publicUrl, "_blank", "noopener,noreferrer")}><ExternalLink size={15} />ABRIR MINHA PÁGINA</button>
        <button type="button" className="toolbar-secondary" onClick={() => void shareLink()}><Share2 size={15} />COMPARTILHAR</button>
        <button type="button" className="toolbar-publish" onClick={() => void copyLink()}><Copy size={15} />COPIAR LINK</button>
      </div>
    </section>
  </div>;
}

function LazyEditorSection({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="editor-module-loading" role="status"><span className="loading-spinner" />Carregando controles…</div>}>{children}</Suspense>;
}

function PreviewZoomControl({ zoom, onZoom }: { zoom: number; onZoom: (zoom: number) => void }) {
  return <label className="preview-zoom-control"><span>Zoom</span><input type="range" min={50} max={100} step={5} value={zoom} onChange={event => onZoom(Number(event.target.value))} /><output>{zoom}%</output></label>;
}

function PreviewFrame({ config, mode, zoom, onMode, onZoom, compact = false, selectedToken, onEditTarget, lang }: {
  config: PresellConfig;
  mode: PreviewMode;
  zoom: number;
  onMode?: (mode: PreviewMode) => void;
  onZoom?: (zoom: number) => void;
  compact?: boolean;
  selectedToken?: string | null;
  onEditTarget?: (target: PreviewEditTarget) => void;
  lang?: PageLang;
}) {
  const width = deviceWidth(mode);
  const height = deviceHeight(mode);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [fitZoom, setFitZoom] = useState(zoom);
  const [measured, setMeasured] = useState(!compact);
  const [contentHeight, setContentHeight] = useState(height);
  // No editor (compact) a prévia é limpa igual à Orion: a página preenche
  // a largura do painel (sem moldura de aparelho) e rola por dentro, então
  // avatar, nome, bio e botão aparecem de cara, sem corte lateral.
  // Mede antes da primeira pintura: a prévia nasce no tamanho certo,
  // igual ao estado salvo, sem pulo depois de selecionar/alternar.
  useLayoutEffect(() => {
    if (!compact) { setFitZoom(zoom); setMeasured(true); return; }
    const box = scrollRef.current;
    if (!box) return;
    const measure = () => {
      const availW = box.clientWidth;
      if (availW <= 0) return;
      const fit = Math.min(100, Math.floor(availW / width * 100));
      setFitZoom(Math.max(30, fit));
      setMeasured(true);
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
    <div ref={scrollRef} className={`preview-frame-scroll ${compact ? "compact" : ""}`}
      onClickCapture={onEditTarget ? event => {
        const target = event.target as HTMLElement;
        // Compartilhar, rodapé (Privacidade/Termos/Denunciar), modais e o
        // formulário funcionam na prévia igual à página publicada.
        if (target.closest(".pv-share, .paridade-rodape-publico, .paridade-modal-fundo, .pv-lead-form, .pv-lightbox")) return;
        // Ctrl/Cmd+clique num destaque testa o redirecionamento do
        // Telegram igual à página pública, sem perder a seleção/edição.
        if (event.ctrlKey || event.metaKey) {
          const token = target.closest("[data-block-token]")?.getAttribute("data-block-token") ?? "";
          if (token.startsWith("highlight:")) {
            const highlight = config.highlights.find(item => item.id === token.slice("highlight:".length));
            const href = highlight ? highlightTelegramHref(highlight) : null;
            if (href) {
              event.preventDefault(); event.stopPropagation();
              window.open(href, "_blank", "noopener,noreferrer");
              return;
            }
          }
        }
        // Clique na prévia é edição: nunca segue link nem abre destino.
        event.preventDefault(); event.stopPropagation();
        onEditTarget(resolvePreviewEditTarget(target));
      } : undefined}>
      <div className="preview-scale-wrap" style={{ width: `${scaledWidth}px`, minWidth: `${scaledWidth}px`, height: `${contentHeight * effectiveZoom / 100}px`, visibility: measured ? undefined : "hidden" }}>
        <div ref={contentRef} className="preview-scale-content" style={{ width: `${width}px`, transform: `scale(${effectiveZoom / 100})`, transformOrigin: "top left" }}>
          <div className={`preview-device preview-device-${mode}`}>
            {mode === "mobile" && <span className="preview-device-notch" aria-hidden="true" />}
            <PresellPageView config={config} standalone displayWidth={width} preview selectedToken={selectedToken} lang={lang} />
          </div>
        </div>
      </div>
    </div>
    {onZoom && <PreviewZoomControl zoom={zoom} onZoom={onZoom} />}
  </>;
}

function EditorOverview({ page, saveState, activeItems }: { page: OwnedPage; saveState: SaveState; activeItems: number }) {
  return <>
    <div className="editor-welcome-card"><div><span className="eyebrow">LINKMACH · SUA PÁGINA</span><h3>Construa uma página com a sua cara.</h3><p>Edite, confira a prévia e mantenha o rascunho seguro antes de publicar.</p></div><div className="welcome-mark">✦</div></div>
    <div className="editor-stat-grid"><div className="editor-stat"><span>ESTADO</span><strong className={`save-state-inline ${saveState}`}><i />{page.status === "published" ? "Publicada" : "Rascunho"}</strong><small>{page.status === "published" ? `Publicada em ${dateText(page.publishedAt)}` : "Somente você pode ver o rascunho"}</small></div><div className="editor-stat"><span>ELEMENTOS ATIVOS</span><strong>{activeItems}</strong><small>Redes, botões e destaques configurados</small></div><div className="editor-stat"><span>AUTO-SALVAMENTO</span><strong className={`save-state-inline ${saveState}`}><i />{stateMessage(saveState)}</strong><small>{`Banco da conta · atualizado em ${dateText(page.updatedAt)}`}</small></div></div>
    <PageAnalytics pageId={page.id} />
  </>;
}

type AbcSelection =
  | { kind: "profile" }
  | { kind: "token"; token: string }
  | { kind: "page"; id: "appearance" | "settings" | "protection" | "languages" }
  | { kind: "secondary"; id: "overview" | "leads" };

function AbcGroup({ title, children, open = true }: { title: string; children: ReactNode; open?: boolean }) {
  return <details className="abc-group" open={open}>
    <summary>{title}</summary>
    <div className="abc-group-body">{children}</div>
  </details>;
}

function PageEditorWorkspace({ page }: { page: OwnedPage }) {
  const [, setLocation] = useLocation();
  const auth = useAuth();
  const { theme, setMode } = useTheme();
  const confirm = useConfirm();
  const utils = trpc.useUtils();
  const [selection, setSelection] = useState<AbcSelection>({ kind: "profile" });
  const [mobileTab, setMobileTab] = useState<"a" | "b" | "c">("b");
  const [catalogOpen, setCatalogOpen] = useState(false);
  const inspectorRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const selectionKey = selection.kind === "token" ? selection.token
    : selection.kind === "profile" ? "profile"
    : selection.kind === "page" ? selection.id : selection.id;
  useEffect(() => {
    listRef.current?.querySelector(`[data-abc-key="${CSS.escape(selectionKey)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selectionKey]);
  const section: SectionId = selection.kind === "profile" ? "profile"
    : selection.kind === "token" ? "content"
    : selection.kind === "page" ? selection.id
    : selection.id;
  const setSection = (next: SectionId) => {
    if (next === "profile" || next === "content") setSelection({ kind: "profile" });
    else if (next === "overview" || next === "leads") setSelection({ kind: "secondary", id: next });
    else setSelection({ kind: "page", id: next });
  };
  const pendingFieldRef = useRef<string | null>(null);
  const selectAbc = (next: AbcSelection, field?: string) => {
    pendingFieldRef.current = field ?? null;
    setSelection(next);
    setMobileTab("b");
    if (!field) requestAnimationFrame(() => inspectorRef.current?.scrollTo({ top: 0 }));
  };
  // Clique na prévia: abre o B certo e rola/foca o campo clicado
  // (nome, bio, texto do botão, fundo...), abrindo o grupo se fechado.
  const editFromPreview = (target: PreviewEditTarget) => {
    if (target.kind === "appearance") selectAbc({ kind: "page", id: "appearance" }, target.field);
    else if (target.kind === "profile") selectAbc({ kind: "profile" }, target.field);
    else selectAbc({ kind: "token", token: target.token }, target.field);
  };
  useEffect(() => {
    const field = pendingFieldRef.current;
    if (!field) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      const root = inspectorRef.current;
      if (!root) return;
      const labels = Array.from(root.querySelectorAll("label, h3, h4, strong, summary"));
      const hit = labels.find(el => (el.textContent ?? "").trim() === field)
        ?? labels.find(el => (el.textContent ?? "").trim().startsWith(field));
      if (!hit) { if (tries > 20) { pendingFieldRef.current = null; window.clearInterval(timer); } return; }
      pendingFieldRef.current = null;
      window.clearInterval(timer);
      let node: HTMLElement | null = hit as HTMLElement;
      while (node && node !== root) {
        if (node.tagName === "DETAILS") (node as HTMLDetailsElement).open = true;
        node = node.parentElement;
      }
      hit.scrollIntoView({ block: "center", behavior: "smooth" });
      hit.classList.add("abc-field-flash");
      window.setTimeout(() => hit.classList.remove("abc-field-flash"), 1600);
      const control = (hit as HTMLElement).querySelector?.("input:not([type=file]), textarea, select")
        ?? hit.closest("label")?.querySelector("input:not([type=file]), textarea, select");
      (control as HTMLElement | null)?.focus({ preventScroll: true });
    }, 120);
    return () => window.clearInterval(timer);
  }, [selection]);
  const [config, setConfigState] = useState<PresellConfig>(() => normalizeCollectionIds(page.draftConfig));
  const configRef = useRef(config);
  const lastSavedRef = useRef(JSON.stringify(normalizeCollectionIds(page.draftConfig)));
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
  useEffect(() => {
    if (!menuOpen && !accountMenuOpen && !catalogOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setMenuOpen(false); setAccountMenuOpen(false); setCatalogOpen(false); }
    };
    const onPointer = (event: PointerEvent) => {
      if (!(event.target as HTMLElement).closest("[data-abc-menu]")) { setMenuOpen(false); setAccountMenuOpen(false); setCatalogOpen(false); }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onPointer); };
  }, [menuOpen, accountMenuOpen, catalogOpen]);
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
  const [previewLang, setPreviewLang] = useState<PageLang | null>(null);
  const basePreviewConfig = previewVersion === "published" && page.status === "published" && page.publishedConfig ? page.publishedConfig : config;
  const previewConfig = previewLang ? applyTranslations(basePreviewConfig, previewLang) : basePreviewConfig;
  const activeItems = config.socials.filter(item => item.enabled).length + config.buttons.filter(item => item.enabled && item.visible).length + config.highlights.filter(item => item.enabled && item.visible).length + (config.blocks ?? []).filter(item => item.enabled && item.visible).length;
  const sectionTitle = editorSections.find(item => item.id === section)?.title ?? "Métricas";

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

  const tokens = orderedBlockTokens(config);
  const totalBlocks = config.buttons.length + config.highlights.length + (config.blocks ?? []).length;
  const tokenInfo = (token: string) => {
    const [kind, ...rest] = token.split(":");
    const id = rest.join(":");
    if (kind === "button") {
      const item = config.buttons.find(b => b.id === id);
      return { kind, id, title: item?.title || item?.internalName || "Botão", sub: `Botão · ${item?.destinationType ?? "link"}`, enabled: item?.enabled ?? true, Icon: Link2 };
    }
    if (kind === "highlight") {
      const item = config.highlights.find(h => h.id === id);
      return { kind, id, title: item?.internalName || item?.title || "Destaque", sub: `Destaque${item?.blurred ? " · com cadeado" : ""}`, enabled: item?.enabled ?? true, Icon: ImageIcon };
    }
    const item = (config.blocks ?? []).find(b => b.id === id);
    return { kind, id, title: item?.title ? `${blockTypeLabel(item.type)} · ${item.title}` : item ? blockTypeLabel(item.type) : "Bloco", sub: item ? blockTypeLabel(item.type) : "Bloco", enabled: item?.enabled ?? true, Icon: item?.type === "text" ? Type : item?.type === "separator" ? Minus : LayoutGrid };
  };
  const toggleToken = (token: string) => {
    const info = tokenInfo(token);
    const enabled = !info.enabled;
    setConfig(c => info.kind === "button"
      ? { ...c, buttons: c.buttons.map(b => b.id === info.id ? { ...b, enabled, ...(enabled ? { visible: true } : {}) } : b) }
      : info.kind === "highlight"
        ? { ...c, highlights: c.highlights.map(h => h.id === info.id ? { ...h, enabled, ...(enabled ? { visible: true } : {}) } : h) }
        : { ...c, blocks: (c.blocks ?? []).map(b => b.id === info.id ? { ...b, enabled, ...(enabled ? { visible: true } : {}) } : b) });
  };
  const deleteToken = async (token: string) => {
    const info = tokenInfo(token);
    if (!await confirm(`Excluir “${info.title}” desta página?`, { danger: true })) return;
    setConfig(c => ({
      ...c,
      buttons: info.kind === "button" ? c.buttons.filter(b => b.id !== info.id) : c.buttons,
      highlights: info.kind === "highlight" ? c.highlights.filter(h => h.id !== info.id) : c.highlights,
      blocks: info.kind === "block" ? (c.blocks ?? []).filter(b => b.id !== info.id) : c.blocks,
      blockOrder: (c.blockOrder ?? []).filter(t => t !== token),
    }));
    if (selection.kind === "token" && selection.token === token) setSelection({ kind: "profile" });
  };
  const addFromCatalog = (type: string) => {
    if (totalBlocks >= 30) return abcToast.error("Limite de 30 blocos por página (botões + destaques + blocos).");
    const { next, token } = addBlockToConfig(config, type);
    setConfig(next);
    setCatalogOpen(false);
    selectAbc({ kind: "token", token });
  };
  const selectedToken = selection.kind === "token" ? selection.token : null;
  const inspectorHead = selection.kind === "profile"
    ? { title: config.profile.name || "Perfil", sub: "Perfil · foto, nome, bio e redes" }
    : selection.kind === "token"
      ? { title: tokenInfo(selection.token).title, sub: tokenInfo(selection.token).sub }
      : selection.kind === "page"
        ? { title: selection.id === "appearance" ? "Aparência" : selection.id === "settings" ? "Endereço e SEO" : selection.id === "languages" ? "Idiomas da página" : "Proteção", sub: "Vale para a página inteira" }
        : { title: selection.id === "overview" ? "Métricas" : "Leads", sub: selection.id === "overview" ? "Resumo e desempenho" : "Captura, contatos e teste A/B" };
  const inspectorGroups = (render: (group: InspectorGroup) => ReactNode) => <>
    <AbcGroup title="Conteúdo">{render("conteudo")}</AbcGroup>
    <AbcGroup title="Aparência">{render("aparencia")}</AbcGroup>
    <AbcGroup title="Comportamento">{render("comportamento")}</AbcGroup>
    <AbcGroup title="Avançado" open={false}>{render("avancado")}</AbcGroup>
  </>;
  const renderInspector = () => {
    if (selection.kind === "profile") return <LazyEditorSection>
      <AbcGroup title="Conteúdo">
        <ProfileEditor config={config} setConfig={setConfig} pageMeta={{ pageId: page.id, pageName: page.name, pageSlug: page.slug, customDomain: page.customDomain ?? null }} />
      </AbcGroup>
      <AbcGroup title="Aparência"><SocialsEditor config={config} setConfig={setConfig} /></AbcGroup>
      <AbcGroup title="Comportamento">
        <p className="field-help paridade-field-help">O que aparece do perfil na página. Desligar esconde sem apagar o conteúdo.</p>
        {(["avatar", "name", "handle", "subtitle", "description", "socials", "status", "helper", "footer"] as const).map(key =>
          <ToggleControl key={key} label={`Mostrar: ${sectionTitles[key]}`}
            checked={config.layout.sectionVisibility[key] && config.profile.visibility[key]}
            onChange={checked => setConfig(c => ({
              ...c,
              layout: { ...c.layout, sectionVisibility: { ...c.layout.sectionVisibility, [key]: checked } },
              profile: { ...c.profile, visibility: { ...c.profile.visibility, [key]: checked } },
            }))} />)}
      </AbcGroup>
      <AbcGroup title="Avançado" open={false}>
        <ProfileAdvancedFields config={config} setConfig={setConfig} />
        <PhotosEditor pageId={page.id} config={config} setConfig={setConfig} images={images} />
        <TextsEditor config={config} setConfig={setConfig} />
      </AbcGroup>
    </LazyEditorSection>;
    if (selection.kind === "token") {
      const info = tokenInfo(selection.token);
      if (info.kind === "button") return <LazyEditorSection>{inspectorGroups(group =>
        <ButtonsEditor pageId={page.id} images={images} config={config} setConfig={setConfig} hideAdd onlyId={info.id} group={group} />)}</LazyEditorSection>;
      if (info.kind === "highlight") return <LazyEditorSection>{inspectorGroups(group =>
        <HighlightsEditor pageId={page.id} config={config} setConfig={setConfig} images={images} hideAdd onlyId={info.id} group={group} />)}</LazyEditorSection>;
      return inspectorGroups(group => <BlocksEditor pageId={page.id} images={images} config={config} setConfig={setConfig} onlyId={info.id} group={group} />);
    }
    if (selection.kind === "page" && selection.id === "appearance") return <LazyEditorSection>
      <AbcGroup title="Aparência"><AppearanceEditor pageId={page.id} config={config} setConfig={setConfig} images={images} /></AbcGroup>
      <AbcGroup title="Comportamento"><LinkBehaviorEditor config={config} setConfig={setConfig} /></AbcGroup>
      <AbcGroup title="Avançado" open={false}><LayoutEditor config={config} setConfig={setConfig} /></AbcGroup>
    </LazyEditorSection>;
    if (selection.kind === "page" && selection.id === "settings") return <LazyEditorSection>
      <SettingsEditor pageId={page.id} pageName={page.name} pageSlug={page.slug} pageStatus={page.status} customDomain={page.customDomain ?? null} onImported={next => setConfig(next)} onReset={resetConfig} />
      <SeoEditor config={config} setConfig={setConfig} pageId={page.id} slug={page.slug} images={images} />
    </LazyEditorSection>;
    if (selection.kind === "page" && selection.id === "languages") return <LanguagesEditor pageId={page.id} config={config} setConfig={setConfig} previewLang={previewLang} onPreviewLang={setPreviewLang} />;
    if (selection.kind === "page") return <ProtectionEditor config={config} setConfig={setConfig} />;
    if (selection.id === "overview") return <EditorOverview page={page} saveState={saveState} activeItems={activeItems} />;
    return <><LeadsPanel pageId={page.id} /><LeadCaptureEditor config={config} setConfig={setConfig} /><AbTestEditor config={config} setConfig={setConfig} /></>;
  };
  const abcRow = (opts: { key: string; title: string; sub: string; Icon: typeof User; selected: boolean; onSelect: () => void; grip?: boolean; hidden?: boolean; onEye?: () => void; onDelete?: () => void; dragIndex?: number }) =>
    <div key={opts.key} data-abc-key={opts.key} role="button" tabIndex={0} aria-pressed={opts.selected}
      className={`abc-row${opts.selected ? " abc-row-selected" : ""}${opts.hidden ? " abc-row-hidden" : ""}`}
      onClick={opts.onSelect}
      onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); opts.onSelect(); } }}
      draggable={opts.dragIndex !== undefined}
      onDragStart={opts.dragIndex !== undefined ? event => event.dataTransfer.setData("text/plain", String(opts.dragIndex)) : undefined}
      onDragOver={opts.dragIndex !== undefined ? event => event.preventDefault() : undefined}
      onDrop={opts.dragIndex !== undefined ? event => {
        event.preventDefault();
        const from = Number(event.dataTransfer.getData("text/plain"));
        if (!Number.isNaN(from)) setConfig(c => ({ ...c, blockOrder: moveBlockToken(c, from, opts.dragIndex!) }));
      } : undefined}>
      <span className={`abc-grip${opts.grip ? "" : " abc-grip-fixed"}`} aria-hidden="true"><GripVertical size={15} /></span>
      <span className="abc-row-icon"><opts.Icon size={17} /></span>
      <span className="abc-row-text"><strong>{opts.title}</strong><small title={opts.sub}>{opts.sub}</small></span>
      {opts.onEye && <button type="button" className="abc-icon-btn" aria-label={opts.hidden ? `Mostrar ${opts.title} na página` : `Ocultar ${opts.title} da página`}
        title={opts.hidden ? "Mostrar na página" : "Ocultar da página"}
        onClick={event => { event.stopPropagation(); opts.onEye!(); }}>{opts.hidden ? <EyeOff size={17} /> : <Eye size={17} />}</button>}
      {opts.onDelete && <button type="button" className="abc-icon-btn abc-icon-danger" aria-label={`Excluir ${opts.title}`} title="Excluir"
        onClick={event => { event.stopPropagation(); opts.onDelete!(); }}><Trash2 size={16} /></button>}
    </div>;

  return <div className="abc-shell">
    {publishedUrl && <PublishSuccessDialog publicUrl={publishedUrl} onClose={() => setPublishedUrl(null)} />}
    <header className="paridade-topbar abc-topbar">
      <div className="paridade-topbar-greeting"><strong className="paridade-topbar-hello">{(new Date().getHours() < 12 ? "Bom dia" : new Date().getHours() < 18 ? "Boa tarde" : "Boa noite")}{auth.user?.name ? `, ${auth.user.name.split(" ")[0]}` : ""}</strong><span className="paridade-topbar-date">{new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date()).replace(/(^|[\s-])(\p{L})/gu, (_m: string, sep: string, l: string) => sep + l.toLocaleUpperCase("pt-BR"))}</span></div>
      <div className="paridade-topbar-actions">
        <button type="button" className="paridade-theme-toggle" aria-label={theme === "dark" ? "Mudar para o tema claro" : "Mudar para o tema escuro"} title={theme === "dark" ? "Tema claro" : "Tema escuro"} onClick={() => setMode(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</button>
        <span className="paridade-saved-note" aria-live="polite">{saveState === "saved" && savedAt !== null ? `Salvo às ${new Date(savedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : stateMessage(saveState)}</span>
        <div className="paridade-account" data-abc-menu>
          <button type="button" className="paridade-account-avatar" aria-haspopup="menu" aria-expanded={accountMenuOpen} aria-label="Menu da conta" onClick={() => { setMenuOpen(false); setCatalogOpen(false); setAccountMenuOpen(value => !value); }}>{initials(auth.user?.name)}<span className="paridade-account-dot" aria-hidden="true" /></button>
          {accountMenuOpen && <div className="paridade-menu paridade-account-menu" role="menu">
            <button type="button" role="menuitem" className="paridade-menu-item" disabled={page.status !== "published"} title={page.status !== "published" ? "Publique a página para ver no ar" : undefined} onClick={() => { setAccountMenuOpen(false); window.open(`/p/${page.slug}`, "_blank", "noopener,noreferrer"); }}><ArrowUpRight size={15} />Ver página pública</button>
            <button type="button" role="menuitem" className="paridade-menu-item" onClick={() => { setAccountMenuOpen(false); void logout(); }}><LogOut size={15} />Sair</button>
          </div>}
        </div>
      </div>
    </header>
    <header className="paridade-editor-head abc-page-head">
      <button type="button" className="paridade-back" aria-label="Voltar ao painel Link bio" onClick={() => void returnToDashboard()}>←</button>
      <div className="paridade-head-titles">
        <strong className="paridade-head-title">{page.name}</strong>
        <small className="paridade-head-address">/p/{page.slug} · {totalBlocks}/30 blocos</small>
      </div>
      <div className="paridade-head-actions">
        <button type="button" className="paridade-btn-ghost"
          title={page.status === "published" ? "Abrir a página pública" : "A página ainda é rascunho: abre a prévia privada"}
          onClick={() => page.status === "published" ? window.open(`/p/${page.slug}`, "_blank", "noopener,noreferrer") : openPreview()}>↗ Ver no ar</button>
        <button type="button" className="paridade-btn-primary paridade-save" onClick={() => void manualSave()}>
          {saveState !== "saved" && <i className="paridade-dirty-dot" aria-label="Alterações não salvas" />}Salvar
        </button>
        <div className="paridade-menu-wrap" data-abc-menu>
          <button type="button" className="paridade-mini-btn" aria-label="Mais ações da página" aria-expanded={menuOpen} aria-haspopup="menu" onClick={() => { setAccountMenuOpen(false); setCatalogOpen(false); setMenuOpen(v => !v); }}><MoreHorizontal size={17} /></button>
          {menuOpen && <div className="paridade-menu" role="menu">
            <button type="button" role="menuitem" disabled={!canUndo} onClick={() => { setMenuOpen(false); undo(); }}><Undo2 size={14} />Desfazer</button>
            <button type="button" role="menuitem" disabled={!canRedo} onClick={() => { setMenuOpen(false); redo(); }}><Redo2 size={14} />Refazer</button>
            <button type="button" role="menuitem" disabled={publishing || publishPage.isPending} onClick={() => { setMenuOpen(false); void publish(); }}><ArrowUpRight size={14} />{publishing ? "Publicando…" : page.status === "published" ? "Atualizar publicação" : "Publicar"}</button>
            {page.status === "published" && <button type="button" role="menuitem" disabled={publishing} onClick={() => { setMenuOpen(false); void unpublish(); }}><X size={14} />Despublicar</button>}
          </div>}
        </div>
      </div>
    </header>
    <nav className="abc-mobile-tabs" aria-label="Áreas do editor">
      {(["a", "b", "c"] as const).map(tab =>
        <button key={tab} type="button" aria-pressed={mobileTab === tab} className={mobileTab === tab ? "active" : ""}
          onClick={() => setMobileTab(tab)}>{tab === "a" ? "A · Componentes" : tab === "b" ? "B · Editar" : "C · Prévia"}</button>)}
    </nav>
    <div className="abc-grid" data-mobile-tab={mobileTab}>
      <section className="abc-col abc-col-a" aria-label="A — Componentes">
        <div className="abc-col-head"><span className="abc-letter">A</span>
          <div><h2>Componentes</h2><p>Na ordem em que aparecem na página</p></div></div>
        <div className="abc-col-body" ref={listRef}>
          <div className="abc-list-label">Na página</div>
          {abcRow({ key: "profile", title: config.profile.name || "Perfil", sub: "Perfil · foto, nome, bio e redes", Icon: User,
            selected: selection.kind === "profile", onSelect: () => selectAbc({ kind: "profile" }) })}
          {tokens.map((token, index) => {
            const info = tokenInfo(token);
            return abcRow({ key: token, title: info.title, sub: info.enabled ? info.sub : `${info.sub} · oculto`, Icon: info.Icon,
              selected: selectedToken === token, grip: true, hidden: !info.enabled, dragIndex: index,
              onSelect: () => selectAbc({ kind: "token", token }),
              onEye: () => toggleToken(token),
              onDelete: () => void deleteToken(token) });
          })}
          <div data-abc-menu>
          <button type="button" className="abc-add" aria-expanded={catalogOpen} onClick={() => { setMenuOpen(false); setAccountMenuOpen(false); setCatalogOpen(v => !v); }}>
            <Plus size={16} /> Adicionar bloco</button>
          {catalogOpen && <div className="abc-catalog">
            {blockCatalogTypes.map(type =>
              <button key={type.value} type="button" className="abc-catalog-item" onClick={() => addFromCatalog(type.value)}>
                <span aria-hidden="true">{type.icon}</span>
                <span><strong>{type.label}</strong><small>{type.description}</small></span>
              </button>)}
          </div>}
          </div>
          <div className="abc-list-label">Em toda a página</div>
          {abcRow({ key: "appearance", title: "Aparência", sub: "Paleta, fundo e botões", Icon: Palette,
            selected: selection.kind === "page" && selection.id === "appearance",
            onSelect: () => selectAbc({ kind: "page", id: "appearance" }) })}
          {abcRow({ key: "settings", title: "Endereço e SEO", sub: `/p/${page.slug}`, Icon: Globe,
            selected: selection.kind === "page" && selection.id === "settings",
            onSelect: () => selectAbc({ kind: "page", id: "settings" }) })}
          {abcRow({ key: "protection", title: "Proteção", sub: "+18, senha e filtros", Icon: ShieldCheck,
            selected: selection.kind === "page" && selection.id === "protection",
            onSelect: () => selectAbc({ kind: "page", id: "protection" }) })}
          {abcRow({ key: "languages", title: "Idiomas da página", sub: "Tradução automática", Icon: Languages,
            selected: selection.kind === "page" && selection.id === "languages",
            onSelect: () => selectAbc({ kind: "page", id: "languages" }) })}
          <div className="abc-list-label">Mais</div>
          {abcRow({ key: "overview", title: "Métricas", sub: "Visualizações e cliques", Icon: BarChart3,
            selected: selection.kind === "secondary" && selection.id === "overview",
            onSelect: () => selectAbc({ kind: "secondary", id: "overview" }) })}
          {abcRow({ key: "leads", title: "Leads", sub: "Captura e contatos", Icon: Users,
            selected: selection.kind === "secondary" && selection.id === "leads",
            onSelect: () => selectAbc({ kind: "secondary", id: "leads" }) })}
          {abcRow({ key: "personalizacao", title: "Personalização", sub: "Configurações da conta", Icon: Settings,
            selected: false,
            onSelect: () => { void (async () => { if (await saveBeforeLeaving()) setLocation("/configuracoes"); })(); } })}
          <p className="abc-hint">Arraste um bloco para mudar a ordem. O olho oculta sem excluir. Clicar num item abre as opções dele no painel B.</p>
        </div>
      </section>
      <section className="abc-col abc-col-b" aria-label="B — Inspector">
        <div className="abc-col-head"><span className="abc-letter">B</span>
          <div><h2>Inspector</h2><p>Só as opções do item selecionado</p></div></div>
        <div className="abc-col-body" ref={inspectorRef}>
          <div className="abc-inspector-head">
            <h3>{inspectorHead.title}</h3>
            <p>{inspectorHead.sub}</p>
          </div>
          {renderInspector()}
          {imagesQuery.error && <p role="alert" className="form-error">Não foi possível carregar o acervo: {imagesQuery.error.message}</p>}
        </div>
      </section>
      <section className="abc-col abc-col-c" aria-label="C — Prévia">
        <div className="abc-col-head"><span className="abc-letter">C</span>
          <div><h2>Prévia</h2><p>Clique em qualquer parte para editar</p></div></div>
        <div className="abc-preview-body">
          <PreviewFrame config={previewConfig} mode="mobile" zoom={100} compact
            selectedToken={selectedToken} lang={previewLang ?? undefined}
            onEditTarget={editFromPreview} />
        </div>
      </section>
    </div>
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
    <div className="standalone-preview-toolbar"><div className="device-switcher" role="group" aria-label="Tamanho da prévia"><button type="button" aria-pressed={mode === "mobile"} className={mode === "mobile" ? "active" : ""} onClick={() => setMode("mobile")}><Smartphone size={14} />Mobile</button><button type="button" aria-pressed={mode === "tablet"} className={mode === "tablet" ? "active" : ""} onClick={() => setMode("tablet")}><Tablet size={14} />Tablet</button><button type="button" aria-pressed={mode === "desktop"} className={mode === "desktop" ? "active" : ""} onClick={() => setMode("desktop")}><Monitor size={14} />Desktop</button></div><PreviewZoomControl zoom={zoom} onZoom={setZoom} /></div>
    <div className="standalone-preview-stage"><PreviewFrame config={config} mode={mode} zoom={zoom} /></div>
  </main>;
}
