import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, GripVertical, ImagePlus, Link2, MessageCircle, Plus, Trash2, Zap, Phone, Mail, CalendarDays, Download, Sparkles, Globe2 } from "lucide-react";
import { SiDiscord, SiFacebook, SiInstagram, SiOnlyfans, SiPinterest, SiSnapchat, SiSpotify, SiTelegram, SiThreads, SiTiktok, SiTwitch, SiWhatsapp, SiX, SiYoutube } from "react-icons/si";
import type { IconType } from "react-icons";
import { toast } from "sonner";
import { buttonDestination, highlightTelegramHref, isTelegramUrl, transformDefaults, validateTelegramLink, type PresellConfig, type PresellButton, type PresellHighlight, type PresellSocial } from "@shared/presell";
import { BlockCardHeader, ColorField, EmojiField, Field, RangeField, ReorderButtons, SelectField, ToggleControl } from "./EditorControls";
import { MediaPicker } from "./MediaPicker";
import { VideoUploader } from "./VideoUploader";
import { MediaFraming } from "./MediaFraming";
import { DEFAULT_TRANSFORM, transformFrom, transformPatch } from "./media-transform";
import { useConfirm } from "../ui/confirm-dialog";
import { duplicateId, moveItem, socialNetworkOptions, validatePublicLink, type ConfigSetter } from "./editor-utils";


// Gaveta: card nasce fechado; bloco novo abre sozinho (fechando os outros) e a tela rola ate ele.
export function useGaveta(ids: string[], prefix: string) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (known.current === null) { known.current = new Set(ids); return; }
    const fresh = ids.filter(id => !known.current!.has(id));
    known.current = new Set(ids);
    if (fresh.length) {
      const openId = fresh[fresh.length - 1];
      setCollapsed(Object.fromEntries(ids.map(id => [id, id !== openId])));
      setTimeout(() => document.getElementById(`${prefix}-${openId}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    }
  }, [ids.join(","), prefix]);
  const concluir = (id: string) => {
    setCollapsed(c => ({ ...c, [id]: true }));
    setTimeout(() => document.getElementById(`${prefix}-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
  };
  return { collapsed, setCollapsed, concluir };
}

type ImageRecord = { id: string; imageUrl: string; fileName: string; fileSize: number };

const socialIconMap: Record<PresellSocial["network"], IconType> = {
  kwai: Zap,
  instagram: SiInstagram,
  telegram: SiTelegram,
  whatsapp: SiWhatsapp,
  tiktok: SiTiktok,
  youtube: SiYoutube,
  x: SiX,
  facebook: SiFacebook, spotify: SiSpotify, twitch: SiTwitch, pinterest: SiPinterest, linkedin: Link2, snapchat: SiSnapchat, threads: SiThreads, discord: SiDiscord, onlyfans: SiOnlyfans, privacy: Link2, email: Mail,
  website: Globe2,
  custom: Link2,
};
const socialColors: Record<PresellSocial["network"], string> = {
  kwai: "#ff6a00",
  instagram: "#e86fb8", telegram: "#48a8e7", whatsapp: "#42c97b", tiktok: "#f3f3f3",
  youtube: "#ff5454", x: "#f3f3f3", facebook: "#7caaf2", spotify: "#1db954", twitch: "#9146ff", pinterest: "#e60023", linkedin: "#0a66c2", snapchat: "#fffc00", threads: "#f3f3f3", discord: "#5865f2", onlyfans: "#00aff0", privacy: "#f59e0b", email: "#d8c8e6", website: "#d8c8e6", custom: "#d8c8e6",
};
const networkLabel = (network: PresellSocial["network"]) => network === "kwai" ? "Kwai" : network === "website" ? "Site" : socialNetworkOptions.find(option => option.value === network)?.label ?? "Link";

function moveDrag(event: React.DragEvent, action: (from: number) => void) {
  event.preventDefault();
  const from = Number(event.dataTransfer.getData("text/plain"));
  if (Number.isInteger(from)) action(from);
}

function DragHandle({ index }: { index: number }) {
  return <button type="button" draggable className="drag-handle" aria-label="Arraste para reordenar" onDragStart={event => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(index));
  }}><GripVertical size={16} /></button>;
}

// Ordem e nomes do ZIP aprovado (formulário "+ Adicionar" de redes).
const zipSocialNetworks: Array<{ value: PresellSocial["network"]; label: string }> = [
  { value: "facebook", label: "Facebook" }, { value: "instagram", label: "Instagram" },
  { value: "kwai", label: "Kwai" }, { value: "pinterest", label: "Pinterest" },
  { value: "snapchat", label: "Snapchat" }, { value: "spotify", label: "Spotify" },
  { value: "telegram", label: "Telegram" }, { value: "tiktok", label: "TikTok" },
  { value: "whatsapp", label: "WhatsApp" }, { value: "x", label: "X" },
  { value: "youtube", label: "YouTube" }, { value: "website", label: "Site" },
];

export function SocialsEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const confirm = useConfirm();
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formNetwork, setFormNetwork] = useState<PresellSocial["network"]>("facebook");
  const [formUrl, setFormUrl] = useState("");
  const add = () => {
    if (config.socials.length >= 30) return toast.error("Limite de 30 redes por presell.");
    const label = zipSocialNetworks.find(n => n.value === formNetwork)?.label ?? "Link";
    const item: PresellSocial = { id: duplicateId(), network: formNetwork, label, url: formUrl.trim(), enabled: true, color: socialColors[formNetwork], size: 28 };
    setConfig(current => ({ ...current, socials: [...current.socials, item] }));
    setFormUrl(""); setFormOpen(false);
  };
  const update = (id: string, patch: Partial<PresellSocial>) => setConfig(current => ({ ...current, socials: current.socials.map(item => item.id === id ? { ...item, ...patch } : item) }));
  const reorder = (from: number, to: number) => setConfig(current => ({ ...current, socials: moveItem(current.socials, from, to) }));
  const duplicate = (social: PresellSocial) => {
    if (config.socials.length >= 30) return toast.error("Limite de 30 redes por presell.");
    setConfig(current => ({ ...current, socials: [...current.socials, { ...social, id: duplicateId(), label: `${social.label} (cópia)`, enabled: false }] }));
  };
  const remove = async (social: PresellSocial) => {
    if (!await confirm(`Excluir o link “${social.label || networkLabel(social.network)}” desta presell?`, { danger: true })) return;
    setConfig(current => ({ ...current, socials: current.socials.filter(item => item.id !== social.id) }));
  };
  return <section className="paridade-socials">
    <div className="paridade-section-head">
      <div><h3>Redes sociais</h3><p>Os ícones logo abaixo do seu nome.</p></div>
      <button type="button" className="paridade-btn-soft" aria-expanded={formOpen} onClick={() => setFormOpen(v => !v)}>+ Adicionar</button>
    </div>
    {formOpen && <div className="paridade-social-form">
      <select aria-label="Rede social" value={formNetwork} onChange={event => setFormNetwork(event.target.value as PresellSocial["network"])}>
        {zipSocialNetworks.map(n => <option key={n.value} value={n.value}>{n.label}</option>)}
      </select>
      <input aria-label="Endereço da rede social" value={formUrl} placeholder="https://…" maxLength={2048} onChange={event => setFormUrl(event.target.value)} />
      <button type="button" className="paridade-btn-primary" onClick={add}>Adicionar</button>
      <button type="button" className="paridade-btn-ghost" onClick={() => setFormOpen(false)}>Cancelar</button>
    </div>}
    {config.socials.length === 0
      ? <p className="paridade-empty">Nenhuma rede ainda. Elas viram os ícones redondos embaixo da sua bio.</p>
      : <div className="collection-stack">{config.socials.map((social, index) => {
      const Icon = socialIconMap[social.network];
      const linkError = validatePublicLink(social.url);
      return <article key={social.id} className={`collection-card ${dragOver === index ? "drag-over" : ""}`} onDragOver={event => { event.preventDefault(); setDragOver(index); }} onDragLeave={() => setDragOver(null)} onDrop={event => { setDragOver(null); moveDrag(event, from => reorder(from, index)); }}>
        <header className="collection-card-heading"><DragHandle index={index} /><div className="social-logo-chip"><Icon size={20} /></div><strong>{social.label || networkLabel(social.network)}</strong><span className="collection-count">{index + 1}</span>
          <ReorderButtons canMoveUp={index > 0} canMoveDown={index < config.socials.length - 1} onMoveUp={() => reorder(index, index - 1)} onMoveDown={() => reorder(index, index + 1)} />
          <button type="button" className="delete-btn" aria-label="Excluir rede social" onClick={() => remove(social)}><Trash2 size={15} /></button>
        </header>
        <div className="editor-fields-grid compact-fields">
          <SelectField label="Rede e ícone oficial" value={social.network} options={[...zipSocialNetworks, ...socialNetworkOptions.filter(o => !zipSocialNetworks.some(z => z.value === o.value))]} onChange={network => update(social.id, { network, label: social.label === networkLabel(social.network) ? networkLabel(network) : social.label, color: social.color === socialColors[social.network] ? socialColors[network] : social.color })} />
          <Field label="Nome acessível" value={social.label} maxLength={240} placeholder={networkLabel(social.network)} onChange={label => update(social.id, { label })} />
          <Field label="URL" value={social.url} maxLength={2048} placeholder="https://..." onChange={url => update(social.id, { url })} help={linkError || "Links tel:, mailto: e HTTP(S) seguros são aceitos."} />
          <ColorField label="Cor do ícone" value={social.color} onChange={color => update(social.id, { color })} />
          <RangeField label="Tamanho do ícone" value={social.size} min={18} max={64} onChange={size => update(social.id, { size })} unit="px" />
        </div>
        <footer className="collection-card-footer"><ToggleControl label="Ativar esta rede" checked={social.enabled} onChange={enabled => update(social.id, { enabled })} /><button type="button" className="subtle-action" onClick={() => duplicate(social)}>Duplicar</button></footer>
      </article>;
    })}</div>}
  </section>;
}

export const createDefaultButton = (appearance: PresellConfig["appearance"]): PresellButton => {
  return {
    id: duplicateId(),
    internalName: "Novo botão",
    title: "Novo botão",
    description: "",
    url: "", destinationType: "link", telegramUsername: "", emailAddress: "", phoneNumber: "", copyText: "", robotUsername: "", whatsappNumber: "", whatsappMessage: "", checkoutUrl: "", visibleFrom: "any", audience: "all", showFrom: "", showUntil: "",
    icon: "arrow", iconMode: "library", iconNetwork: "telegram", iconUrl: "", layout: "line", imageUrl: "", ...transformDefaults("image"), ...transformDefaults("iconImage"),
    iconPosition: "left", cardBlur: 0,
    enabled: true,
    visible: true,
    openInNewTab: true,
    inheritGlobalBackground: true, featured: false, autoClick: false, autoClickSeconds: 5,
    style: {
      backgroundType: "gradient",
      backgroundColor: appearance.buttonColor,
      gradientStart: appearance.accent,
      gradientEnd: appearance.accent2,
      textColor: appearance.buttonTextColor,
      width: "full",
      height: 46,
      fontSize: 13,
      fontWeight: 700,
      borderRadius: 10,
      borderColor: appearance.borderColor,
      borderWidth: 1,
      shadow: 16,
      glow: 12,
      animation: "none",
      marginTop: 0,
      marginBottom: 0,
    },
  };
};

const buttonIconOptions = [
  { value: "none", label: "Sem ícone" }, { value: "arrow", label: "Seta externa" },
  { value: "link", label: "Link" }, { value: "message", label: "Mensagem" },
  { value: "phone", label: "Telefone" }, { value: "mail", label: "E-mail" },
  { value: "calendar", label: "Calendário" }, { value: "download", label: "Download" },
  { value: "sparkles", label: "Brilho" },
] as const;
const buttonIcons = { arrow: ArrowUpRight, link: Link2, message: MessageCircle, phone: Phone, mail: Mail, calendar: CalendarDays, download: Download, sparkles: Sparkles };

const buttonNetworkIcons = [
  { value: "facebook", label: "Facebook", Icon: SiFacebook, color: "#1877f2" },
  { value: "instagram", label: "Instagram", Icon: SiInstagram, color: "#e4405f" },
  { value: "kwai", label: "Kwai", Icon: Zap, color: "#ff6a00" },
  { value: "pinterest", label: "Pinterest", Icon: SiPinterest, color: "#e60023" },
  { value: "snapchat", label: "Snapchat", Icon: SiSnapchat, color: "#e8d800" },
  { value: "spotify", label: "Spotify", Icon: SiSpotify, color: "#1db954" },
  { value: "telegram", label: "Telegram", Icon: SiTelegram, color: "#229ed9" },
  { value: "tiktok", label: "TikTok", Icon: SiTiktok, color: "#111111" },
  { value: "whatsapp", label: "WhatsApp", Icon: SiWhatsapp, color: "#25d366" },
  { value: "x", label: "X", Icon: SiX, color: "#111111" },
  { value: "youtube", label: "YouTube", Icon: SiYoutube, color: "#ff0000" },
] as const;

const destinationOptions: Array<{ value: PresellButton["destinationType"]; label: string; Icon: IconType }> = [
  { value: "link", label: "Link", Icon: Link2 },
  { value: "whatsapp", label: "WhatsApp", Icon: SiWhatsapp },
  { value: "telegram", label: "Telegram", Icon: SiTelegram },
  { value: "email", label: "E-mail", Icon: Mail },
  { value: "phone", label: "Telefone", Icon: Phone },
  { value: "copy", label: "Copiar texto", Icon: Link2 },
];

export type InspectorGroup = "conteudo" | "aparencia" | "comportamento" | "avancado";

/**
 * Trocar o destino do botão nunca apaga o endereço já digitado: cada
 * destino guarda seu campo e, ao trocar, o valor é derivado do campo
 * anterior quando o novo está vazio (Link t.me/x → Telegram @x e volta).
 */
export function destinationSwitchPatch(item: PresellButton, next: PresellButton["destinationType"]): Partial<PresellButton> {
  const patch: Partial<PresellButton> = { destinationType: next };
  const url = item.url.trim();
  if (next === "telegram" && !item.telegramUsername.trim()) {
    const m = /^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/(@?[A-Za-z0-9_]{3,64})/i.exec(url);
    if (m) patch.telegramUsername = m[1].startsWith("@") ? m[1] : `@${m[1]}`;
  }
  if (next === "whatsapp" && !item.whatsappNumber.trim()) {
    const m = /(?:wa\.me\/|api\.whatsapp\.com\/send\?phone=)(\d{8,15})/i.exec(url);
    if (m) patch.whatsappNumber = m[1];
  }
  if (next === "email" && !item.emailAddress.trim() && url.toLowerCase().startsWith("mailto:")) {
    patch.emailAddress = url.slice(7).split("?")[0];
  }
  if (next === "phone" && !item.phoneNumber.trim() && url.toLowerCase().startsWith("tel:")) {
    patch.phoneNumber = url.slice(4);
  }
  if (next === "link" && !url) {
    if (item.telegramUsername.trim()) patch.url = `https://t.me/${item.telegramUsername.trim().replace(/^@/, "")}`;
    else if (item.whatsappNumber.replace(/\D/g, "").length >= 8) patch.url = `https://wa.me/${item.whatsappNumber.replace(/\D/g, "")}`;
    else if (item.emailAddress.trim()) patch.url = `mailto:${item.emailAddress.trim()}`;
    else if (item.phoneNumber.trim()) patch.url = `tel:${item.phoneNumber.trim()}`;
  }
  return patch;
}
export function ButtonsEditor({ pageId, images = [], config, setConfig, hideAdd = false, onlyId, group }: { pageId?: string; images?: ImageRecord[]; config: PresellConfig; setConfig: ConfigSetter; hideAdd?: boolean; onlyId?: string; group?: InspectorGroup }) {
  const show = (g: InspectorGroup) => !group || group === g;
  const confirm = useConfirm();
  const [dragOver, setDragOver] = useState<number | null>(null);
  const { collapsed, setCollapsed, concluir } = useGaveta(config.buttons.map(b => b.id), "botao-card");
  const [scheduleOn, setScheduleOn] = useState<Record<string, boolean>>({});
  const add = () => {
    if (config.buttons.length >= 50) return toast.error("Limite de 50 botões por presell.");
    setConfig(current => ({ ...current, buttons: [...current.buttons, createDefaultButton(current.appearance)] }));
  };
  const update = (id: string, patch: Partial<PresellButton>) => setConfig(current => ({ ...current, buttons: current.buttons.map(item => item.id === id ? { ...item, ...patch } : item) }));
  const updateStyle = (id: string, patch: Partial<PresellButton["style"]>) => setConfig(current => ({ ...current, buttons: current.buttons.map(item => item.id === id ? { ...item, style: { ...item.style, ...patch } } : item) }));
  const reorder = (from: number, to: number) => setConfig(current => ({ ...current, buttons: moveItem(current.buttons, from, to) }));
  const duplicate = (item: PresellButton) => {
    if (config.buttons.length >= 50) return toast.error("Limite de 50 botões por presell.");
    setConfig(current => ({ ...current, buttons: [...current.buttons, { ...structuredClone(item), id: duplicateId(), internalName: `${item.internalName} (cópia)`, enabled: false }] }));
    toast.info("Cópia criada desativada. Ligue o interruptor dela pra aparecer na página.");
  };
  const remove = async (item: PresellButton) => {
    if (!await confirm(`Excluir o botão “${item.internalName || item.title || "sem nome"}” desta presell?`, { danger: true })) return;
    setConfig(current => ({ ...current, buttons: current.buttons.filter(button => button.id !== item.id) }));
  };
  return <section className="paridade-buttons">
    {!hideAdd && <div className="paridade-section-head"><div><h3>Botões de ação</h3><p>{config.buttons.length}/50 botões</p></div>
      <button type="button" className="paridade-btn-soft" onClick={add}>+ Novo botão</button></div>}
    {config.buttons.length === 0 ? <p className="paridade-empty">Não há botão nesta presell. Adicione apenas destinos que você configurou.</p>
    : <div className="collection-stack">{config.buttons.filter(item => !onlyId || item.id === onlyId).map(item => { const index = config.buttons.indexOf(item);
      const linkError = validatePublicLink(item.url);
      const expanded = onlyId ? true : !(collapsed[item.id] ?? true);
      const scheduling = scheduleOn[item.id] ?? Boolean(item.showFrom || item.showUntil);
      const ownColor = !item.inheritGlobalBackground;
      return <article key={item.id} id={`botao-card-${item.id}`} className={`collection-card paridade-block-card ${dragOver === index ? "drag-over" : ""}`} onDragOver={event => { event.preventDefault(); setDragOver(index); }} onDragLeave={() => setDragOver(null)} onDrop={event => { setDragOver(null); moveDrag(event, from => reorder(from, index)); }}>
        {!onlyId && <BlockCardHeader index={index} title={item.title || item.internalName || "Novo botão"} expanded={expanded} enabled={item.enabled}
          onToggleExpand={() => setCollapsed(c => ({ ...c, [item.id]: expanded }))}
          onToggleEnabled={enabled => update(item.id, { enabled, ...(enabled ? { visible: true } : {}) })}
          onDelete={() => void remove(item)} />}
        {expanded && <div className="paridade-block-body">
          {show("conteudo") && <>
          <EmojiField label="Texto do botão" value={item.title} maxLength={80} showCount placeholder="Ex.: Fale comigo"
            onChange={title => update(item.id, { title, internalName: item.internalName === "Novo botão" ? title : item.internalName })} />
          <div className="paridade-field-group">
            <span className="paridade-field-label">Destino</span>
            <div className="paridade-dest-grid" role="group" aria-label="Destino do botão">
              {destinationOptions.map(({ value, label, Icon: DestIcon }) =>
                <button type="button" key={value} aria-pressed={item.destinationType === value}
                  className={`paridade-dest ${item.destinationType === value ? "active" : ""}`}
                  onClick={() => update(item.id, destinationSwitchPatch(item, value))}><DestIcon size={20} /><span>{label}</span></button>)}
            </div>
            {(item.destinationType === "robot" || item.destinationType === "checkout") &&
              <p className="field-help paridade-field-help">Este botão veio de uma versão antiga. O link salvo continua abrindo; escolha um destino acima para atualizar.</p>}
          </div>
          {item.destinationType === "link" && <Field label="Endereço" value={item.url} maxLength={2048} placeholder="https://exemplo.com" onChange={url => update(item.id, { url })} help={linkError || undefined} />}
          {item.destinationType === "telegram" && <Field label="@ do Telegram" value={item.telegramUsername} maxLength={80} placeholder="@seu_canal" onChange={telegramUsername => update(item.id, { telegramUsername })} help="Abre direto no Telegram (t.me)." />}
          {item.destinationType === "whatsapp" && <><Field label="Número do WhatsApp" value={item.whatsappNumber} maxLength={32} placeholder="5511999999999" onChange={whatsappNumber => update(item.id, { whatsappNumber })} /><Field label="Mensagem já escrita (opcional)" value={item.whatsappMessage} maxLength={500} placeholder="Ex.: Oi! Vim pelo seu link e quero saber mais." onChange={whatsappMessage => update(item.id, { whatsappMessage })} help="Abre a conversa com esse texto pronto para a pessoa enviar." /></>}
          {item.destinationType === "email" && <Field label="E-mail" value={item.emailAddress} maxLength={160} placeholder="voce@exemplo.com" onChange={emailAddress => update(item.id, { emailAddress })} />}
          {item.destinationType === "phone" && <Field label="Telefone" value={item.phoneNumber} maxLength={32} placeholder="+55 11 99999-9999" onChange={phoneNumber => update(item.id, { phoneNumber })} />}
          {item.destinationType === "copy" && <Field label="Texto para copiar" value={item.copyText} maxLength={500} placeholder="Ex.: cupom ou chave" onChange={copyText => update(item.id, { copyText })} help="Ao tocar, o texto é copiado." />}
          {!(item.destinationType === "copy" ? item.copyText.trim() : buttonDestination(item).trim()) &&
            <p className="field-help paridade-field-help" role="alert">⚠️ Sem destino: este botão não aparece na página até você preencher para onde ele leva.</p>}
          <EmojiField label="Texto de apoio (opcional)" value={item.description} maxLength={60} showCount
            help="A segunda linha, menorzinha." onChange={description => update(item.id, { description })} />
          <div className="paridade-field-group">
            <span className="paridade-field-label">Ícone</span>
            <div className="paridade-segmented" role="group" aria-label="Modo do ícone">
              <button type="button" aria-pressed={item.iconMode === "none"} className={item.iconMode === "none" ? "active" : ""} onClick={() => update(item.id, { iconMode: "none" })}>⊘ Sem ícone</button>
              <button type="button" aria-pressed={item.iconMode === "library"} className={item.iconMode === "library" ? "active" : ""} onClick={() => update(item.id, { iconMode: "library" })}>▦ Escolher</button>
              <button type="button" aria-pressed={item.iconMode === "url"} className={item.iconMode === "url" ? "active" : ""} onClick={() => update(item.id, { iconMode: "url" })}>🔗 Por URL</button>
            </div>
            {item.iconMode === "library" && <div className="paridade-icon-grid" role="group" aria-label="Ícones de redes">
              {buttonNetworkIcons.map(({ value, label, Icon: NetIcon, color }) =>
                <button type="button" key={value} aria-label={`Ícone ${label}`} title={label} aria-pressed={item.iconNetwork === value}
                  className={`paridade-icon-pick ${item.iconNetwork === value ? "active" : ""}`} style={{ background: color }}
                  onClick={() => update(item.id, { iconNetwork: value, iconPosition: "left" })}>{value === "kwai" ? "Kw" : <NetIcon size={19} color="#fff" />}</button>)}
            </div>}
            {item.iconMode === "url" && (pageId
              ? <><MediaPicker pageId={pageId} label="Imagem do ícone" currentUrl={item.iconUrl} images={images} targetWidth={400} targetHeight={400}
                  {...transformFrom(item, "iconImage")}
                  onTransformChange={patch => update(item.id, transformPatch("iconImage", patch) as Partial<PresellButton>)}
                  onSelect={iconUrl => update(item.id, { iconUrl, iconPosition: "left", ...transformDefaults("iconImage") })}
                  onSelectExisting={iconUrl => update(item.id, { iconUrl, iconPosition: "left", ...transformDefaults("iconImage") })} />
                <details className="paridade-avancado molde-avancado"><summary>Usar link em vez de enviar</summary>
                  <Field label="URL da imagem do ícone" value={item.iconUrl} maxLength={2048} placeholder="https://..." onChange={iconUrl => update(item.id, { iconUrl, iconPosition: "left" })} />
                </details></>
              : <Field label="URL da imagem do ícone" value={item.iconUrl} maxLength={2048} placeholder="https://..." onChange={iconUrl => update(item.id, { iconUrl, iconPosition: "left" })} />)}
          </div>
          </>}
          {show("aparencia") && <>
          <div className="paridade-field-group">
            <span className="paridade-field-label">▦ Layout e movimento</span>
            <div className="paridade-layout-grid" role="group" aria-label="Layout do botão">
              {[{ value: "line", label: "Linha", hint: "O botão de sempre", art: "line" }, { value: "card", label: "Card com foto", hint: "Foto grande em cima", art: "card" }, { value: "half", label: "Metade", hint: "Dois por linha", art: "half" }].map(option =>
                <button type="button" key={option.value} aria-pressed={item.layout === option.value}
                  className={`paridade-layout-card ${item.layout === option.value ? "active" : ""}`}
                  onClick={() => update(item.id, { layout: option.value as PresellButton["layout"] })}>
                  <span className={`layout-art layout-art-${option.art}`} aria-hidden="true"><i /><i /></span>
                  <strong>{option.label}</strong><small>{option.hint}</small></button>)}
            </div>
            {item.layout === "card" && <RangeField label="Borrar a foto" value={item.cardBlur ?? 0} min={0} max={100} step={5} unit="%" onChange={cardBlur => update(item.id, { cardBlur })} />}
            {item.layout === "card" && (pageId
              ? <><MediaPicker pageId={pageId} label="Foto do card" currentUrl={item.imageUrl} images={images} targetWidth={900} targetHeight={600}
                  {...transformFrom(item, "image")}
                  onTransformChange={patch => update(item.id, patch)}
                  onSelect={imageUrl => update(item.id, { imageUrl, ...transformDefaults("image") })}
                  onSelectExisting={imageUrl => update(item.id, { imageUrl, ...transformDefaults("image") })} />
                <details className="paridade-avancado molde-avancado"><summary>Usar link em vez de enviar</summary>
                  <Field label="URL da foto do card" value={item.imageUrl} maxLength={2048} placeholder="https://..." onChange={imageUrl => update(item.id, { imageUrl })} help="Foto grande em cima do texto." />
                </details></>
              : <Field label="URL da foto do card" value={item.imageUrl} maxLength={2048} placeholder="https://..." onChange={imageUrl => update(item.id, { imageUrl })} help="Foto grande em cima do texto." />)}
            {item.layout === "card" && !item.imageUrl.trim() &&
              <p className="field-help paridade-field-help" role="alert">⚠️ Envie uma foto: sem foto, o card mostra só a área vazia em cima do texto.</p>}
            <SelectField label="Animação" value={item.style.animation} options={[{ value: "none", label: "Nenhuma" }, { value: "pulse", label: "Pulsar" }, { value: "heartbeat", label: "Batida de coração" }, { value: "jump", label: "Pular" }, { value: "shake", label: "Tremer" }, { value: "bounce", label: "Balançar" }, { value: "glowPulse", label: "Brilho pulsando" }, { value: "shine", label: "Brilho passando" }]} onChange={animation => updateStyle(item.id, { animation })} />
            <small className="field-help paridade-field-help">Um movimento que chama o olho, com pausa entre uma vez e outra</small>
          </div>
          <div className="paridade-field-group">
            <span className="paridade-field-label">🎨 Cor do botão</span>
            <div className="paridade-segmented" role="group" aria-label="Cor do botão">
              <button type="button" aria-pressed={!ownColor && !item.featured} className={!ownColor && !item.featured ? "active" : ""}
                onClick={() => update(item.id, { inheritGlobalBackground: true, featured: false })}>Cor da página (todos)</button>
              <button type="button" aria-pressed={ownColor} className={ownColor ? "active" : ""}
                onClick={() => update(item.id, { inheritGlobalBackground: false, featured: false })}>Cor só deste botão</button>
              <button type="button" aria-pressed={item.featured} className={item.featured ? "active" : ""}
                onClick={() => update(item.id, { featured: true })}>Em destaque (cor do tema)</button>
            </div>
            {!ownColor && !item.featured && <>
              <div className="editor-fields-grid compact-fields">
                <ColorField label="Fundo atual (todos)" value={config.appearance.buttonColor} disabled onChange={() => {}} />
                <ColorField label="Texto atual (todos)" value={config.appearance.buttonTextColor} disabled onChange={() => {}} />
              </div>
              <p className="field-help paridade-field-help">Pra mudar a cor de todos os botões, vai em Aparência → Botões.</p>
            </>}
            {(ownColor || item.featured) && <div className="editor-fields-grid compact-fields">
              <SelectField label="Fundo" value={item.style.backgroundType} options={[{ value: "solid", label: "Cor sólida" }, { value: "gradient", label: "Gradiente" }]} onChange={backgroundType => updateStyle(item.id, { backgroundType })} />
              <ColorField label="Cor de fundo" value={item.style.backgroundColor} onChange={backgroundColor => updateStyle(item.id, { backgroundColor })} />
              <ColorField label="Gradiente: início" value={item.style.gradientStart} onChange={gradientStart => updateStyle(item.id, { gradientStart })} />
              <ColorField label="Gradiente: fim" value={item.style.gradientEnd} onChange={gradientEnd => updateStyle(item.id, { gradientEnd })} />
            </div>}
          </div>
          </>}
          {show("comportamento") && <>
          <ToggleControl variant="card" label="Clique automático"
            help="A página abre este botão sozinha. Vale um por página: se mais de um estiver ligado, só o primeiro abre."
            checked={item.autoClick} onChange={autoClick => update(item.id, { autoClick })}>
            {item.autoClick && <RangeField label="Contador do clique automático" value={item.autoClickSeconds} min={1} max={60} unit="s" onChange={autoClickSeconds => update(item.id, { autoClickSeconds })} />}
          </ToggleControl>
          <div className="paridade-field-group">
            <SelectField label="Mostrar só para..." value={item.audience} options={[
              { value: "all", label: "Todo mundo vê" },
              { value: "botPassed", label: "Só quem passou no filtro de robô" },
            ]} onChange={audience => update(item.id, { audience })} />
            <small className="field-help paridade-field-help">Na página pública, quem não passou na verificação de robô não vê este botão. Na prévia ele aparece com um aviso.</small>
          </div>
          <ToggleControl variant="card" label="Agendar exibição"
            help="Fora do período, o botão some da página pública. Na prévia ele aparece com um aviso."
            checked={scheduling}
            onChange={on => { setScheduleOn(c => ({ ...c, [item.id]: on })); if (!on) update(item.id, { showFrom: "", showUntil: "" }); }}>
            {scheduling && <div className="paridade-two-cols">
              <Field label="Mostrar a partir de" type="datetime-local" value={item.showFrom} onChange={showFrom => update(item.id, { showFrom })} />
              <Field label="Mostrar até" type="datetime-local" value={item.showUntil} onChange={showUntil => update(item.id, { showUntil })} />
            </div>}
          </ToggleControl>
          </>}
          {show("avancado") && <>
          <details className="advanced-details paridade-advanced" open={Boolean(group)}>
            <summary>Mais opções deste botão (avançado)</summary>
            <div className="editor-fields-grid compact-fields">
              <Field label="Nome interno" value={item.internalName} maxLength={240} placeholder="Ex.: Ação principal" onChange={internalName => update(item.id, { internalName })} />
              <SelectField label="Mostrar só para quem vem de" value={item.visibleFrom} options={[{ value: "any", label: "Qualquer lugar" }, { value: "instagram", label: "Instagram" }, { value: "tiktok", label: "TikTok" }, { value: "google", label: "Google" }, { value: "whatsapp", label: "WhatsApp" }, { value: "telegram", label: "Telegram" }, { value: "direct", label: "Direto/sem origem" }]} onChange={visibleFrom => update(item.id, { visibleFrom })} />
              <SelectField label="Abertura do link" value={item.openInNewTab ? "new" : "same"} options={[{ value: "new", label: "Nova aba" }, { value: "same", label: "Mesma aba" }]} onChange={value => update(item.id, { openInNewTab: value === "new" })} />
              <SelectField label="Largura" value={item.style.width} options={[{ value: "full", label: "100%" }, { value: "auto", label: "Automática" }]} onChange={width => updateStyle(item.id, { width })} />
              <SelectField label="Ícone genérico" value={item.icon} options={buttonIconOptions} onChange={icon => update(item.id, { icon })} />
              <ColorField label="Cor do texto" value={item.style.textColor} onChange={textColor => updateStyle(item.id, { textColor })} />
              <ColorField label="Cor da borda" value={item.style.borderColor} onChange={borderColor => updateStyle(item.id, { borderColor })} />
              <RangeField label="Altura" value={item.style.height} min={32} max={96} onChange={height => updateStyle(item.id, { height })} unit="px" />
              <RangeField label="Tamanho da fonte" value={item.style.fontSize} min={8} max={28} onChange={fontSize => updateStyle(item.id, { fontSize })} unit="px" />
              <RangeField label="Peso da fonte" value={item.style.fontWeight} min={300} max={900} step={100} onChange={fontWeight => updateStyle(item.id, { fontWeight })} />
              <RangeField label="Arredondamento" value={item.style.borderRadius} min={0} max={48} onChange={borderRadius => updateStyle(item.id, { borderRadius })} unit="px" />
              <RangeField label="Espessura da borda" value={item.style.borderWidth} min={0} max={8} onChange={borderWidth => updateStyle(item.id, { borderWidth })} unit="px" />
              <RangeField label="Sombra" value={item.style.shadow} min={0} max={40} onChange={shadow => updateStyle(item.id, { shadow })} unit="px" />
              <RangeField label="Brilho" value={item.style.glow} min={0} max={40} onChange={glow => updateStyle(item.id, { glow })} unit="px" />
              <RangeField label="Margem superior" value={item.style.marginTop} min={0} max={80} onChange={marginTop => updateStyle(item.id, { marginTop })} unit="px" />
              <RangeField label="Margem inferior" value={item.style.marginBottom} min={0} max={80} onChange={marginBottom => updateStyle(item.id, { marginBottom })} unit="px" />
            </div>
          </details>
          <footer className="collection-card-footer" style={{ marginTop: 12 }}>
            <button type="button" className="subtle-action" onClick={() => duplicate(item)}>Duplicar botão</button>
            {!onlyId && <button type="button" className="paridade-btn-primary" onClick={() => concluir(item.id)}>Concluir este botão</button>}
          </footer>
          </>}
        </div>}
      </article>;
    })}</div>}
  </section>;
}

const ratioDimensions: Record<Exclude<PresellHighlight["aspectRatio"], "auto" | "custom">, [number, number]> = { "1:1": [1000, 1000], "4:5": [1000, 1250], "3:4": [900, 1200], "9:16": [900, 1600], "2:3": [800, 1200], "4:3": [1200, 900], "3:2": [1200, 800], "16:9": [1600, 900] };

export const createDefaultHighlight = (config: PresellConfig): PresellHighlight => ({
  id: duplicateId(), internalName: `Destaque ${config.highlights.length + 1}`, title: "", category: "", description: "", imageUrl: "", destination: "", label: "", enabled: false, visible: true,
  imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false, imageFlipY: false, imageFitMode: "fill", customAspectRatio: 1.5, inheritGlobalBorderColor: true, width: 360, height: 240, aspectRatio: config.layout.highlightAspect, shape: "card", borderColor: config.appearance.highlightColor, borderWidth: 1, borderRadius: 10, shadow: 16,
  overlayColor: "#100d16", overlayOpacity: 0.75, textAlignment: "left", textPosition: "bottom", blurred: false, lockText: "Conteúdo bloqueado", autoPlay: true, gallery: [], galleryTransforms: [], videoUrl: "", ...transformDefaults("video"), cardHeight: 480, blurIntensity: 70, autoPlayInterval: 5, telegramRedirectEnabled: true, telegramOpenInNewTab: true,
});
export function HighlightsEditor({ pageId, config, setConfig, images, hideAdd = false, indexOffset = 0, onlyId, group }: { pageId: string; config: PresellConfig; setConfig: ConfigSetter; images: ImageRecord[]; hideAdd?: boolean; indexOffset?: number; onlyId?: string; group?: InspectorGroup }) {
  const show = (g: InspectorGroup) => !group || group === g;
  const confirm = useConfirm();
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(config.highlights[0]?.id ?? null);
  const [gallerySel, setGallerySel] = useState<Record<string, number>>({});
  const { collapsed, setCollapsed, concluir } = useGaveta(config.highlights.map(h => h.id), "destaque-card");
  useEffect(() => {
    setSelectedId(current => current && config.highlights.some(item => item.id === current) ? current : config.highlights[0]?.id ?? null);
  }, [config.highlights]);
  const add = () => {
    if (config.highlights.length >= 40) return toast.error("Limite de 40 destaques por presell.");
    const item = createDefaultHighlight(config);
    setConfig(current => ({ ...current, highlights: [...current.highlights, item] }));
    setSelectedId(item.id);
  };
  const update = (id: string, patch: Partial<PresellHighlight>) => setConfig(current => ({ ...current, highlights: current.highlights.map(item => item.id === id ? { ...item, ...patch } : item) }));
  const reorder = (from: number, to: number) => setConfig(current => ({ ...current, highlights: moveItem(current.highlights, from, to) }));
  const duplicate = (item: PresellHighlight) => {
    if (config.highlights.length >= 40) return toast.error("Limite de 40 destaques por presell.");
    setConfig(current => ({ ...current, highlights: [...current.highlights, { ...structuredClone(item), id: duplicateId(), internalName: `${item.internalName} (cópia)`, enabled: false }] }));
    toast.info("Cópia criada desativada. Ligue o interruptor dela pra aparecer na página.");
  };
  const remove = async (item: PresellHighlight) => {
    if (!await confirm(`Excluir o destaque “${item.internalName || item.title || "sem nome"}”?`, { danger: true })) return;
    setConfig(current => ({ ...current, highlights: current.highlights.filter(highlight => highlight.id !== item.id) }));
    if (selectedId === item.id) setSelectedId(current => current === item.id ? config.highlights.find(highlight => highlight.id !== item.id)?.id ?? null : current);
  };
  return <section className="paridade-highlights">
    {!hideAdd && <div className="paridade-section-head"><div><h3>Destaques</h3><p>{config.highlights.length}/40 destaques</p></div>
      <button type="button" className="paridade-btn-soft" onClick={add}>+ Novo destaque</button></div>}
    {config.highlights.length === 0 ? (hideAdd ? null : <p className="paridade-empty">Adicione os trabalhos que queira mostrar; um cartão sem destino não será um link clicável.</p>) : <>
      {!onlyId && <details className="advanced-details paridade-advanced"><summary>Mapa visual dos destaques (avançado)</summary>
      <div className="highlights-minimap" aria-label="Mapa visual dos destaques">
        <div className="highlights-minimap-heading"><strong>Mapa dos destaques</strong><span>{config.highlights.length}/40</span></div>
        <div className="highlights-minimap-grid">
          {config.highlights.map((item, index) => <button type="button" key={item.id} className={selectedId === item.id ? "selected" : ""} aria-label={`Editar ${item.internalName || item.title || `Destaque ${index + 1}`}`} aria-pressed={selectedId === item.id} onClick={() => setSelectedId(item.id)}>
            {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : <span className="highlights-minimap-empty"><ImagePlus size={14} /></span>}
            <small>{item.internalName || item.title || `Destaque ${index + 1}`}</small><i>{index + 1}</i>
          </button>)}
          {!hideAdd && <button type="button" className="highlights-minimap-add" onClick={add}><Plus size={16} /><small>Novo</small></button>}
        </div>
      </div></details>}
      <div className="collection-stack">{config.highlights.filter(item => !onlyId || item.id === onlyId).map(item => { const index = config.highlights.indexOf(item);
      const linkError = validatePublicLink(item.destination);
      const effectiveAspect = item.aspectRatio === "auto" ? config.layout.highlightAspect : item.aspectRatio;
      const [width, height] = item.shape === "square" ? [1000, 1000] : effectiveAspect === "custom" ? [1200, Math.round(1200 / item.customAspectRatio)] : ratioDimensions[effectiveAspect];
      return <article key={item.id} id={`destaque-card-${item.id}`} className={`collection-card ${dragOver === index ? "drag-over" : ""} ${selectedId === item.id ? "selected-collection-card" : ""}`} onClick={() => setSelectedId(item.id)} onDragOver={event => { event.preventDefault(); setDragOver(index); }} onDragLeave={() => setDragOver(null)} onDrop={event => { setDragOver(null); moveDrag(event, from => reorder(from, index)); }}>
        {!onlyId && <BlockCardHeader index={indexOffset + index} title={`Destaques 🎁${item.title ? ` · ${item.title}` : ""}`} expanded={!(collapsed[item.id] ?? true)} enabled={item.enabled}
          onToggleExpand={() => setCollapsed(c => ({ ...c, [item.id]: !(collapsed[item.id] ?? true) }))}
          onToggleEnabled={enabled => update(item.id, { enabled, ...(enabled ? { visible: true } : {}) })}
          onDelete={() => void remove(item)} />}
        {(onlyId || !(collapsed[item.id] ?? true)) && <>
        {show("conteudo") && <>
        <div className="editor-fields-grid compact-fields">
          <Field label="Nome interno" value={item.internalName} maxLength={240} onChange={internalName => update(item.id, { internalName })} />
          <Field label="Título público" value={item.title} maxLength={240} onChange={title => update(item.id, { title })} />
          <Field label="Categoria" value={item.category} maxLength={240} onChange={category => update(item.id, { category })} />
          <Field label="Texto de identificação" value={item.label} maxLength={240} onChange={label => update(item.id, { label })} />
          <Field label="Descrição" value={item.description} maxLength={4000} multiline onChange={description => update(item.id, { description })} />
          <Field label="Link do Telegram" value={item.destination} maxLength={2048} placeholder="https://t.me/+..." onChange={destination => update(item.id, { destination })} help={(item.telegramRedirectEnabled ?? isTelegramUrl(item.destination)) ? (validateTelegramLink(item.destination) || "Clicando em qualquer parte do destaque, a pessoa vai direto pra esse grupo.") : (linkError || "Redirecionamento desligado: o clique não leva ao Telegram.")} />
        </div>
        <ToggleControl variant="card" label="Redirecionar para o Telegram" help="O destaque inteiro vira um clique só: imagem, título e texto levam direto ao grupo, sem página no meio."
          checked={item.telegramRedirectEnabled ?? isTelegramUrl(item.destination)} onChange={telegramRedirectEnabled => update(item.id, { telegramRedirectEnabled })}>
          {(item.telegramRedirectEnabled ?? isTelegramUrl(item.destination)) && <>
            <ToggleControl label="Abrir o grupo em nova aba" checked={item.telegramOpenInNewTab ?? true}
              onChange={telegramOpenInNewTab => update(item.id, { telegramOpenInNewTab })} />
            <button type="button" className="paridade-btn-soft" disabled={!highlightTelegramHref(item)}
              onClick={() => { const href = highlightTelegramHref(item); if (href) window.open(href, "_blank", "noopener,noreferrer"); }}>
              Testar link do Telegram</button>
            <p className="field-help">Na prévia, clique normal edita; Ctrl+clique (ou Cmd+clique) no destaque testa o link.</p>
          </>}
        </ToggleControl>
        </>}
        {show("aparencia") && <>
        <RangeField label="Altura do destaque" value={item.cardHeight ?? 480} min={160} max={900} step={10} unit="px"
          onChange={cardHeight => update(item.id, { cardHeight })} />
        <p className="field-help paridade-field-help">Controla a altura do card na página: menor pra caber mais coisa embaixo, maior pra foto aparecer grande.</p>
        <ToggleControl variant="card" label="Ofuscar imagem (borrar)" help="A foto fica borrada com Toque para ver por cima. Clicando, a pessoa vai direto para o Link do Telegram, sem abrir a imagem."
          checked={item.blurred} onChange={blurred => update(item.id, { blurred })} />
        {item.blurred && <ToggleControl variant="card" label="Sombra sobre a foto" help="Escurece embaixo da foto pra legenda ler melhor. Desligado, a foto fica limpa, sem overlay."
          checked={item.overlayOpacity > 0} onChange={on => update(item.id, { overlayOpacity: on ? 0.75 : 0 })}>
          {item.overlayOpacity > 0 && <RangeField label="Intensidade da sombra" value={Math.round(item.overlayOpacity * 100)} min={5} max={100} step={5} unit="%"
            onChange={v => update(item.id, { overlayOpacity: v / 100 })} />}
        </ToggleControl>}
        {item.blurred && <SelectField label="Texto do cadeado" value={item.lockText} options={[{ value: "Conteúdo bloqueado", label: "Conteúdo bloqueado" }, { value: "Conteúdo exclusivo", label: "Conteúdo exclusivo" }, { value: "Só para assinantes", label: "Só para assinantes" }, { value: "Prévia bloqueada", label: "Prévia bloqueada" }, { value: "", label: "Sem texto (só o cadeado)" }]} onChange={lockText => update(item.id, { lockText })} />}
        {item.blurred && <RangeField label="Intensidade do borrão" value={item.blurIntensity ?? 70} min={0} max={100} step={5} unit="%"
          onChange={blurIntensity => update(item.id, { blurIntensity })} />}
        {item.blurred && <Field label="Texto do cadeado personalizado (opcional)" maxLength={60}
          value={["Conteúdo bloqueado", "Conteúdo exclusivo", "Só para assinantes", "Prévia bloqueada", ""].includes(item.lockText) ? "" : item.lockText}
          placeholder="Ex.: clica aqui e veja tudo 🔥"
          help="Se escrever aqui, vale este texto em vez da opção acima."
          onChange={lockText => update(item.id, { lockText })} />}
        </>}
        {show("comportamento") && <>
        <ToggleControl variant="card" label="Passar sozinho" help="Troca de foto sozinho, usando a imagem principal e as fotos extras abaixo."
          checked={item.autoPlay} onChange={autoPlay => update(item.id, { autoPlay })}>
          {item.autoPlay && <RangeField label="Intervalo entre fotos" value={item.autoPlayInterval ?? 5} min={2} max={15} unit="s"
            onChange={autoPlayInterval => update(item.id, { autoPlayInterval })} />}
        </ToggleControl>
        </>}
        {show("conteudo") && <>
        <VideoUploader pageId={pageId} title="Vídeo do destaque (opcional)" currentUrl={item.videoUrl}
          transform={transformFrom(item, "video")} targetWidth={width} targetHeight={height}
          onTransformChange={patch => update(item.id, transformPatch("video", patch) as Partial<PresellHighlight>)}
          onChange={videoUrl => update(item.id, { videoUrl, ...(videoUrl ? {} : transformDefaults("video")) })}
          help="MP4 curto e leve, até 50 MB. Com vídeo, ele toca sozinho, mudo e em loop no lugar da foto — e borra junto se o ofuscar estiver ligado."
          successToast="Vídeo do destaque enviado."
          linkLabel="Link do vídeo (MP4/WebM)" linkPlaceholder="https://.../video.mp4"
          linkHelp="Link direto de um MP4. Toca mudo, em loop, no lugar da foto." />
        <MediaPicker pageId={pageId} label="Enviar mais fotos (carrossel)" currentUrl="" images={images} targetWidth={width} targetHeight={height}
          onSelect={url => { if (!item.gallery.includes(url)) update(item.id, { gallery: [...item.gallery, url].slice(0, 20), galleryTransforms: [...(item.galleryTransforms ?? []), { ...DEFAULT_TRANSFORM }].slice(0, 20) }); }}
          onSelectExisting={url => { if (!item.gallery.includes(url)) update(item.id, { gallery: [...item.gallery, url].slice(0, 20), galleryTransforms: [...(item.galleryTransforms ?? []), { ...DEFAULT_TRANSFORM }].slice(0, 20) }); }} />
        {item.gallery.length > 0 && <>
          <p className="field-help">Toque numa foto do carrossel para enquadrar ela com o mesmo sistema preciso.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
          {item.gallery.map((url, galleryIndex) => <span key={`${url}-${galleryIndex}`} style={{ position: "relative" }}>
            <button type="button" aria-label={`Enquadrar foto ${galleryIndex + 1} do carrossel`} aria-pressed={(gallerySel[item.id] ?? 0) === galleryIndex}
              onClick={() => setGallerySel(current => ({ ...current, [item.id]: galleryIndex }))}
              style={{ padding: 0, border: (gallerySel[item.id] ?? 0) === galleryIndex ? "2px solid var(--paridade-accent,#10b981)" : "2px solid transparent", borderRadius: 10, background: "none", cursor: "pointer" }}>
              <img src={url} alt="" style={{ width: 54, height: 54, objectFit: "cover", borderRadius: 8, display: "block" }} />
            </button>
            <button type="button" aria-label="Remover foto do carrossel" onClick={() => update(item.id, {
              gallery: item.gallery.filter((_, i) => i !== galleryIndex),
              galleryTransforms: (item.galleryTransforms ?? []).filter((_, i) => i !== galleryIndex),
            })}
              style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: "50%", border: 0, background: "#000c", color: "#fff", cursor: "pointer" }}>✕</button>
          </span>)}
          </div>
          {item.gallery[Math.min(gallerySel[item.id] ?? 0, item.gallery.length - 1)] && (() => {
            const galleryIndex = Math.min(gallerySel[item.id] ?? 0, item.gallery.length - 1);
            return <MediaFraming url={item.gallery[galleryIndex]} label={`Foto ${galleryIndex + 1} do carrossel`}
              targetWidth={width} targetHeight={height}
              transform={item.galleryTransforms?.[galleryIndex] ?? DEFAULT_TRANSFORM}
              onTransformChange={patch => {
                const transforms = item.gallery.map((_, i) => item.galleryTransforms?.[i] ?? { ...DEFAULT_TRANSFORM });
                transforms[galleryIndex] = { ...transforms[galleryIndex], ...patch };
                update(item.id, { galleryTransforms: transforms });
              }} />;
          })()}
        </>}
        <MediaPicker pageId={pageId} label="Imagem do destaque" currentUrl={item.imageUrl} images={images} targetWidth={width} targetHeight={height} imagePositionX={item.imagePositionX} imagePositionY={item.imagePositionY} imageZoom={item.imageZoom} imageRotation={item.imageRotation} imageFlipX={item.imageFlipX} imageFlipY={item.imageFlipY} imageFitMode={item.imageFitMode} onTransformChange={patch => update(item.id, patch)} onSelect={imageUrl => update(item.id, { imageUrl, imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false, imageFlipY: false })} onSelectExisting={imageUrl => update(item.id, { imageUrl, imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false, imageFlipY: false })} onRemoveImage={image => setConfig(current => ({
          ...current,
          profile: { ...current.profile, avatar: { ...current.profile.avatar, url: current.profile.avatar.url === image.imageUrl ? "" : current.profile.avatar.url } },
          highlights: current.highlights.map(highlight => highlight.imageUrl === image.imageUrl ? { ...highlight, imageUrl: "" } : highlight),
          appearance: { ...current.appearance, backgroundImageUrl: current.appearance.backgroundImageUrl === image.imageUrl ? "" : current.appearance.backgroundImageUrl },
        }))} />
        </>}
        {show("avancado") && <>
        <details className="style-details" open={Boolean(group)}><summary>Formato, imagem e textos</summary>
          <div className="editor-fields-grid compact-fields">
            <SelectField label="Formato" value={item.shape} options={[{ value: "card", label: "Cartão (altura escolhida)" }, { value: "wide", label: "Largo (16:9)" }, { value: "square", label: "Quadrado (1:1)" }]} onChange={shape => update(item.id, { shape })} help={item.shape === "card" ? undefined : "Neste formato a proporção manda: a altura do destaque não se aplica."} />
            {item.shape === "square" ? <p className="field-help">Proporção fixa: 1:1.</p> : <><SelectField label="Proporção" value={item.aspectRatio} options={[{ value: "1:1", label: "1:1 · Quadrado" }, { value: "4:5", label: "4:5 · Retrato" }, { value: "3:4", label: "3:4 · Retrato" }, { value: "9:16", label: "9:16 · Stories" }, { value: "2:3", label: "2:3 · Vertical" }, { value: "4:3", label: "4:3 · Paisagem" }, { value: "3:2", label: "3:2" }, { value: "16:9", label: "16:9 · Paisagem" }, { value: "custom", label: "Personalizado" }, { value: "auto", label: "Usar layout" }]} onChange={aspectRatio => update(item.id, { aspectRatio })} />{item.aspectRatio === "custom" && <RangeField label="Proporção personalizada" value={item.customAspectRatio} min={0.25} max={4} step={0.01} onChange={customAspectRatio => update(item.id, { customAspectRatio })} unit=":1" />}</>}
            <ToggleControl label="Herdar cor global dos destaques" checked={item.inheritGlobalBorderColor} onChange={inheritGlobalBorderColor => update(item.id, { inheritGlobalBorderColor })} />
            {!item.inheritGlobalBorderColor && <ColorField label="Cor da borda" value={item.borderColor} onChange={borderColor => update(item.id, { borderColor })} />}
            <RangeField label="Largura máxima" value={item.width} min={80} max={800} onChange={width => update(item.id, { width })} unit="px" />
            <RangeField label="Borda" value={item.borderWidth} min={0} max={8} onChange={borderWidth => update(item.id, { borderWidth })} unit="px" />
            <RangeField label="Arredondamento" value={item.borderRadius} min={0} max={48} onChange={borderRadius => update(item.id, { borderRadius })} unit="px" />
            <RangeField label="Sombra" value={item.shadow} min={0} max={40} onChange={shadow => update(item.id, { shadow })} unit="px" />
            {/*
              Posição da imagem: o stage do MediaPicker acima já permite
              arrastar/zoom — os sliders repetidos foram removidos.
            */}
            <SelectField label="Alinhamento do texto" value={item.textAlignment} options={[{ value: "left", label: "Esquerda" }, { value: "center", label: "Centro" }, { value: "right", label: "Direita" }]} onChange={textAlignment => update(item.id, { textAlignment })} />
            <SelectField label="Posição do texto" value={item.textPosition} options={[{ value: "top", label: "Topo" }, { value: "center", label: "Centro" }, { value: "bottom", label: "Base" }]} onChange={textPosition => update(item.id, { textPosition })} />
          </div>
        </details>
        <footer className="collection-card-footer"><button type="button" className="subtle-action" onClick={() => duplicate(item)}>Duplicar destaque</button>{!onlyId && <button type="button" className="paridade-btn-primary" onClick={() => concluir(item.id)}>Concluir este destaque</button>}</footer>
        </>}
        </>}
      </article>;
    })}</div></>}
  </section>;
}
