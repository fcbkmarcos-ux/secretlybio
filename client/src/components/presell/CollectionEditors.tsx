import { useEffect, useState } from "react";
import { ArrowUpRight, GripVertical, ImagePlus, Link2, MessageCircle, Plus, Trash2, Zap, Phone, Mail, CalendarDays, Download, Sparkles, Globe2 } from "lucide-react";
import { SiDiscord, SiFacebook, SiInstagram, SiOnlyfans, SiPinterest, SiSnapchat, SiSpotify, SiTelegram, SiThreads, SiTiktok, SiTwitch, SiWhatsapp, SiX, SiYoutube } from "react-icons/si";
import type { IconType } from "react-icons";
import { toast } from "sonner";
import type { PresellConfig, PresellButton, PresellHighlight, PresellSocial } from "@shared/presell";
import { ColorField, Field, Group, RangeField, ReorderButtons, SelectField, Toggle } from "./EditorControls";
import { MediaPicker } from "./MediaPicker";
import { useConfirm } from "../ui/confirm-dialog";
import { duplicateId, moveItem, socialNetworkOptions, validatePublicLink, type ConfigSetter } from "./editor-utils";

type ImageRecord = { id: string; imageUrl: string; fileName: string; fileSize: number };

const socialIconMap: Record<PresellSocial["network"], IconType> = {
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
  instagram: "#e86fb8", telegram: "#48a8e7", whatsapp: "#42c97b", tiktok: "#f3f3f3",
  youtube: "#ff5454", x: "#f3f3f3", facebook: "#7caaf2", spotify: "#1db954", twitch: "#9146ff", pinterest: "#e60023", linkedin: "#0a66c2", snapchat: "#fffc00", threads: "#f3f3f3", discord: "#5865f2", onlyfans: "#00aff0", privacy: "#f59e0b", email: "#d8c8e6", website: "#d8c8e6", custom: "#d8c8e6",
};
const networkLabel = (network: PresellSocial["network"]) => socialNetworkOptions.find(option => option.value === network)?.label ?? "Link";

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

export function SocialsEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const confirm = useConfirm();
  const [dragOver, setDragOver] = useState<number | null>(null);
  const add = () => {
    if (config.socials.length >= 30) return toast.error("Limite de 30 redes por presell.");
    const item: PresellSocial = { id: duplicateId(), network: "instagram", label: "Instagram", url: "", enabled: false, color: socialColors.instagram, size: 28 };
    setConfig(current => ({ ...current, socials: [...current.socials, item] }));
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
  return <Group title="Redes sociais" description={`${config.socials.length}/30 redes`} actions={<button type="button" className="small-add" onClick={add}><Plus size={14} />Adicionar rede</button>}>
    {config.socials.length === 0 ? <div className="empty-state-inline">Adicione suas redes; destinos nunca são preenchidos automaticamente.</div> : <div className="collection-stack">{config.socials.map((social, index) => {
      const Icon = socialIconMap[social.network];
      const linkError = validatePublicLink(social.url);
      return <article key={social.id} className={`collection-card ${dragOver === index ? "drag-over" : ""}`} onDragOver={event => { event.preventDefault(); setDragOver(index); }} onDragLeave={() => setDragOver(null)} onDrop={event => { setDragOver(null); moveDrag(event, from => reorder(from, index)); }}>
        <header className="collection-card-heading"><DragHandle index={index} /><div className="social-logo-chip"><Icon size={20} /></div><strong>{social.label || networkLabel(social.network)}</strong><span className="collection-count">{index + 1}</span>
          <ReorderButtons canMoveUp={index > 0} canMoveDown={index < config.socials.length - 1} onMoveUp={() => reorder(index, index - 1)} onMoveDown={() => reorder(index, index + 1)} />
          <button type="button" className="delete-btn" aria-label="Excluir rede social" onClick={() => remove(social)}><Trash2 size={15} /></button>
        </header>
        <div className="editor-fields-grid compact-fields">
          <SelectField label="Rede e ícone oficial" value={social.network} options={socialNetworkOptions} onChange={network => update(social.id, { network, label: social.label === networkLabel(social.network) ? networkLabel(network) : social.label, color: social.color === socialColors[social.network] ? socialColors[network] : social.color })} />
          <Field label="Nome acessível" value={social.label} maxLength={240} placeholder={networkLabel(social.network)} onChange={label => update(social.id, { label })} />
          <Field label="URL" value={social.url} maxLength={2048} placeholder="https://..." onChange={url => update(social.id, { url })} help={linkError || "Links tel:, mailto: e HTTP(S) seguros são aceitos."} />
          <ColorField label="Cor do ícone" value={social.color} onChange={color => update(social.id, { color })} />
          <RangeField label="Tamanho do ícone" value={social.size} min={18} max={64} onChange={size => update(social.id, { size })} unit="px" />
        </div>
        <footer className="collection-card-footer"><Toggle label="Ativar esta rede" checked={social.enabled} onChange={enabled => update(social.id, { enabled })} /><button type="button" className="subtle-action" onClick={() => duplicate(social)}>Duplicar</button></footer>
      </article>;
    })}</div>}
  </Group>;
}

export const createDefaultButton = (appearance: PresellConfig["appearance"]): PresellButton => {
  return {
    id: duplicateId(),
    internalName: "Novo botão",
    title: "Novo botão",
    description: "",
    url: "", destinationType: "link", telegramUsername: "", emailAddress: "", phoneNumber: "", copyText: "", robotUsername: "", whatsappNumber: "", whatsappMessage: "", checkoutUrl: "", visibleFrom: "any", showFrom: "", showUntil: "",
    icon: "arrow", iconMode: "library", iconNetwork: "telegram", iconUrl: "", layout: "line", imageUrl: "",
    iconPosition: "left",
    enabled: true,
    visible: true,
    openInNewTab: true,
    inheritGlobalBackground: true, featured: false, autoClick: false, autoClickSeconds: 5,
    style: {
      backgroundType: "gradient",
      backgroundColor: appearance.buttonColor,
      gradientStart: appearance.accent,
      gradientEnd: appearance.accent2,
      textColor: "#21132c",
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

const emojiChoices = ["🔥","✨","💬","👉","🎁","⭐","❤️","🚀","👀","💎"];
function EmojiField({ label, value, maxLength, placeholder, help, onChange }: { label: string; value: string; maxLength: number; placeholder?: string; help?: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  return <label className="field emoji-field"><span>{label}</span><div className="emoji-input"><input value={value} maxLength={maxLength} placeholder={placeholder} onChange={e => onChange(e.target.value)} /><button type="button" aria-label={`Adicionar emoji em ${label}`} aria-expanded={open} onClick={() => setOpen(v => !v)}>☺</button></div>
  {open && <div className="emoji-picker">{emojiChoices.map(emoji => <button type="button" key={emoji} aria-label={`Inserir ${emoji}`} onClick={() => { onChange((value + emoji).slice(0, maxLength)); setOpen(false); }}>{emoji}</button>)}</div>}
  {help && <small className="field-help">{help}</small>}</label>;
}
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

export function ButtonsEditor({ config, setConfig, hideAdd = false }: { config: PresellConfig; setConfig: ConfigSetter; hideAdd?: boolean }) {
  const confirm = useConfirm();
  const [dragOver, setDragOver] = useState<number | null>(null);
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
  };
  const remove = async (item: PresellButton) => {
    if (!await confirm(`Excluir o botão “${item.internalName || item.title || "sem nome"}” desta presell?`, { danger: true })) return;
    setConfig(current => ({ ...current, buttons: current.buttons.filter(button => button.id !== item.id) }));
  };
  return <Group title="Botões de ação" description={`${config.buttons.length}/50 botões`} actions={hideAdd ? undefined : <button type="button" className="small-add" onClick={add}><Plus size={14} />Novo botão</button>}>
    {config.buttons.length === 0 ? <div className="empty-state-inline">Não há botão nesta presell. Adicione apenas destinos que você configurou.</div> : <div className="collection-stack">{config.buttons.map((item, index) => {
      const linkError = validatePublicLink(item.url);
      const Icon = item.icon === "none" ? null : buttonIcons[item.icon];
      return <article key={item.id} className={`collection-card ${dragOver === index ? "drag-over" : ""}`} onDragOver={event => { event.preventDefault(); setDragOver(index); }} onDragLeave={() => setDragOver(null)} onDrop={event => { setDragOver(null); moveDrag(event, from => reorder(from, index)); }}>
        <header className="collection-card-heading"><DragHandle index={index} /><div className="social-logo-chip"><Zap size={17} /></div><strong>{item.internalName || item.title || "Novo botão"}</strong><span className="collection-count">{index + 1}</span>
          <ReorderButtons canMoveUp={index > 0} canMoveDown={index < config.buttons.length - 1} onMoveUp={() => reorder(index, index - 1)} onMoveDown={() => reorder(index, index + 1)} />
          <button type="button" className="delete-btn" aria-label="Excluir botão" onClick={() => remove(item)}><Trash2 size={15} /></button>
        </header>
        <div className="editor-fields-grid compact-fields">
          <Field label="Nome interno" value={item.internalName} maxLength={240} placeholder="Ex.: Ação principal" onChange={internalName => update(item.id, { internalName })} />
          <EmojiField label="Texto" value={item.title} maxLength={60} placeholder="Ex.: Fale comigo" onChange={title => update(item.id, { title, internalName: item.internalName === "Novo botão" ? title : item.internalName })} />
          <EmojiField label="Descrição" value={item.description} maxLength={80} placeholder="Opcional" help="A segunda linha, menorzinha. Opcional." onChange={description => update(item.id, { description })} />
          <SelectField label="Destino" value={item.destinationType} options={[{ value: "link", label: "Link" }, { value: "whatsapp", label: "WhatsApp" }, { value: "telegram", label: "Telegram" }, { value: "email", label: "E-mail" }, { value: "phone", label: "Telefone" }, { value: "copy", label: "Copiar texto" }, ...(item.destinationType === "robot" || item.destinationType === "checkout" ? [{ value: item.destinationType, label: "Destino antigo (troque por um acima)" }] : [])]} onChange={destinationType => update(item.id, { destinationType })} />
          {item.destinationType === "link" && <Field label="Endereço" value={item.url} maxLength={2048} placeholder="https://..." onChange={url => update(item.id, { url })} help={linkError || "Destino não preenchido automaticamente."} />}
          {(item.destinationType === "robot" || item.destinationType === "checkout") && <p className="field-help">Este botão veio de uma versão antiga. O link salvo continua abrindo; escolha um destino acima para atualizar.</p>}
          {item.destinationType === "telegram" && <Field label="@ do Telegram" value={item.telegramUsername} maxLength={80} placeholder="@seu_canal" onChange={telegramUsername => update(item.id, { telegramUsername })} help="Abre direto no Telegram (t.me)." />}
          {item.destinationType === "whatsapp" && <><Field label="Número do WhatsApp" value={item.whatsappNumber} maxLength={32} placeholder="5511999999999" onChange={whatsappNumber => update(item.id, { whatsappNumber })} /><Field label="Mensagem já escrita (opcional)" value={item.whatsappMessage} maxLength={500} placeholder="Ex.: Oi! Vim pelo seu link e quero saber mais." onChange={whatsappMessage => update(item.id, { whatsappMessage })} help="Abre a conversa com esse texto pronto para a pessoa enviar." /></>}
          {item.destinationType === "email" && <Field label="E-mail" value={item.emailAddress} maxLength={160} placeholder="voce@exemplo.com" onChange={emailAddress => update(item.id, { emailAddress })} />}
          {item.destinationType === "phone" && <Field label="Telefone" value={item.phoneNumber} maxLength={32} placeholder="+55 11 99999-9999" onChange={phoneNumber => update(item.id, { phoneNumber })} />}
          {item.destinationType === "copy" && <Field label="Texto para copiar" value={item.copyText} maxLength={500} placeholder="Ex.: cupom ou chave" onChange={copyText => update(item.id, { copyText })} help="Ao tocar, o texto é copiado." />}
          <SelectField label="Mostrar só para quem vem de" value={item.visibleFrom} options={[{ value: "any", label: "Qualquer lugar" }, { value: "instagram", label: "Instagram" }, { value: "tiktok", label: "TikTok" }, { value: "google", label: "Google" }, { value: "whatsapp", label: "WhatsApp" }, { value: "telegram", label: "Telegram" }, { value: "direct", label: "Direto/sem origem" }]} onChange={visibleFrom => update(item.id, { visibleFrom })} />
          <Field label="Mostrar a partir de" type="datetime-local" value={item.showFrom} onChange={showFrom => update(item.id, { showFrom })} />
          <Field label="Mostrar até" type="datetime-local" value={item.showUntil} onChange={showUntil => update(item.id, { showUntil })} />
          <div className="button-icon-section">
            <span className="button-section-label">Ícone</span>
            <div className="segmented-control" role="group" aria-label="Modo do ícone">
              <button type="button" className={item.iconMode === "none" ? "selected" : ""} onClick={() => update(item.id, { iconMode: "none" })}>⊘ Sem ícone</button>
              <button type="button" className={item.iconMode === "library" ? "selected" : ""} onClick={() => update(item.id, { iconMode: "library" })}>▦ Escolher</button>
              <button type="button" className={item.iconMode === "url" ? "selected" : ""} onClick={() => update(item.id, { iconMode: "url" })}>🔗 Por URL</button>
            </div>
            {item.iconMode === "library" && <div className="button-network-icons" role="group" aria-label="Ícones de redes">
              {buttonNetworkIcons.map(({ value, label, Icon: NetIcon, color }) => <button type="button" key={value} aria-label={label} title={label} aria-pressed={item.iconNetwork === value} className={item.iconNetwork === value ? "selected" : ""} style={{ background: color }} onClick={() => update(item.id, { iconNetwork: value, iconPosition: "left" })}><NetIcon size={19} color="#fff" />{item.iconNetwork === value && <i>✓</i>}</button>)}
            </div>}
            {item.iconMode === "url" && <Field label="URL da imagem do ícone" value={item.iconUrl} maxLength={2048} placeholder="https://..." onChange={iconUrl => update(item.id, { iconUrl, iconPosition: "left" })} />}
          </div>
          <div className="button-layout-section">
            <span className="button-section-label">▦ Layout e movimento</span>
            <div className="button-layout-cards" role="group" aria-label="Layout do botão">
              {[{ value: "line", label: "Linha", hint: "O botão de sempre", art: "line" }, { value: "card", label: "Card com foto", hint: "Foto grande em cima", art: "card" }, { value: "half", label: "Metade", hint: "Dois por linha", art: "half" }].map(option => <button type="button" key={option.value} aria-pressed={item.layout === option.value} className={item.layout === option.value ? "selected" : ""} onClick={() => update(item.id, { layout: option.value as PresellButton["layout"] })}><span className={`layout-art layout-art-${option.art}`} aria-hidden="true"><i /><i /></span><strong>{option.label}</strong><small>{option.hint}</small></button>)}
            </div>
            {item.layout === "card" && <Field label="URL da foto do card" value={item.imageUrl} maxLength={2048} placeholder="https://..." onChange={imageUrl => update(item.id, { imageUrl })} help="Foto grande em cima do texto." />}
            <SelectField label="Animação" value={item.style.animation} options={[{ value: "none", label: "Nenhuma" }, { value: "pulse", label: "Pulsar" }, { value: "heartbeat", label: "Batida de coração" }, { value: "jump", label: "Pular" }, { value: "shake", label: "Tremer" }, { value: "bounce", label: "Balançar" }, { value: "glowPulse", label: "Brilho pulsando" }, { value: "shine", label: "Brilho passando" }]} onChange={animation => updateStyle(item.id, { animation })} />
            <Toggle label="Destaque (mascara o estilo global)" checked={item.featured} onChange={featured => update(item.id, { featured })} />
            <Toggle label="Clique automático" checked={item.autoClick} onChange={autoClick => update(item.id, { autoClick })} />
            {item.autoClick && <RangeField label="Contador do clique automático" value={item.autoClickSeconds} min={1} max={60} unit="s" onChange={autoClickSeconds => update(item.id, { autoClickSeconds })} />}
            <small className="field-help">Um movimento que chama o olho, com pausa entre uma vez e outra.</small>
          </div>
          <SelectField label="Abertura do link" value={item.openInNewTab ? "new" : "same"} options={[{ value: "new", label: "Nova aba" }, { value: "same", label: "Mesma aba" }]} onChange={value => update(item.id, { openInNewTab: value === "new" })} />
          <SelectField label="Largura" value={item.style.width} options={[{ value: "full", label: "100%" }, { value: "auto", label: "Automática" }]} onChange={width => updateStyle(item.id, { width })} />
        </div>
        <details className="style-details"><summary>Estilo individual deste botão</summary>
          <div className="editor-fields-grid compact-fields">
            <Toggle label="Herdar cor global dos botões" checked={item.inheritGlobalBackground} onChange={inheritGlobalBackground => update(item.id, { inheritGlobalBackground })} />
            {!item.inheritGlobalBackground && <>
              <SelectField label="Fundo" value={item.style.backgroundType} options={[{ value: "solid", label: "Cor sólida" }, { value: "gradient", label: "Gradiente" }]} onChange={backgroundType => updateStyle(item.id, { backgroundType })} />
              <ColorField label="Cor de fundo" value={item.style.backgroundColor} onChange={backgroundColor => updateStyle(item.id, { backgroundColor })} />
              <ColorField label="Gradiente: início" value={item.style.gradientStart} onChange={gradientStart => updateStyle(item.id, { gradientStart })} />
              <ColorField label="Gradiente: fim" value={item.style.gradientEnd} onChange={gradientEnd => updateStyle(item.id, { gradientEnd })} />
            </>}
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
        <footer className="collection-card-footer"><Toggle label="Ativo" checked={item.enabled} onChange={enabled => update(item.id, { enabled, ...(enabled ? { visible: true } : {}) })} /><button type="button" className="subtle-action" onClick={() => duplicate(item)}>Duplicar</button>
          {/* Um só interruptor de exibição: antes "Ativo" e "Visível" eram
              dois controles para o mesmo efeito (a página pública exige os
              dois). Ativar o botão agora também o deixa visível; o campo
              `visible` continua no schema por compatibilidade. */}
          <span className="button-preview-chip" style={{ color: item.style.textColor, background: item.inheritGlobalBackground ? config.appearance.buttonColor : item.style.backgroundType === "gradient" ? `linear-gradient(110deg, ${item.style.gradientStart}, ${item.style.gradientEnd})` : item.style.backgroundColor, borderRadius: `${item.style.borderRadius}px` }}>{Icon && <Icon size={14} />} {item.title || "Prévia do título"}</span>
        </footer>
      </article>;
    })}</div>}
  </Group>;
}

const ratioDimensions: Record<Exclude<PresellHighlight["aspectRatio"], "auto" | "custom">, [number, number]> = { "1:1": [1000, 1000], "4:5": [1000, 1250], "3:4": [900, 1200], "9:16": [900, 1600], "2:3": [800, 1200], "4:3": [1200, 900], "3:2": [1200, 800], "16:9": [1600, 900] };

export const createDefaultHighlight = (config: PresellConfig): PresellHighlight => ({
  id: duplicateId(), internalName: `Destaque ${config.highlights.length + 1}`, title: "", category: "", description: "", imageUrl: "", destination: "", label: "", enabled: false, visible: true,
  imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false, imageFlipY: false, imageFitMode: "fill", customAspectRatio: 1.5, inheritGlobalBorderColor: true, width: 360, height: 240, aspectRatio: config.layout.highlightAspect, shape: "card", borderColor: config.appearance.highlightColor, borderWidth: 1, borderRadius: 10, shadow: 16,
  overlayColor: "#100d16", overlayOpacity: 0.75, textAlignment: "left", textPosition: "bottom",
});
export function HighlightsEditor({ pageId, config, setConfig, images, hideAdd = false }: { pageId: string; config: PresellConfig; setConfig: ConfigSetter; images: ImageRecord[]; hideAdd?: boolean }) {
  const confirm = useConfirm();
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(config.highlights[0]?.id ?? null);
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
  };
  const remove = async (item: PresellHighlight) => {
    if (!await confirm(`Excluir o destaque “${item.internalName || item.title || "sem nome"}”?`, { danger: true })) return;
    setConfig(current => ({ ...current, highlights: current.highlights.filter(highlight => highlight.id !== item.id) }));
    if (selectedId === item.id) setSelectedId(current => current === item.id ? config.highlights.find(highlight => highlight.id !== item.id)?.id ?? null : current);
  };
  return <Group title="Destaques" description={`${config.highlights.length}/40 destaques`} actions={hideAdd ? undefined : <button type="button" className="small-add" onClick={add}><Plus size={14} />Novo destaque</button>}>
    {config.highlights.length === 0 ? <div className="empty-state-inline">Adicione os trabalhos que queira mostrar; um cartão sem destino não será um link clicável.</div> : <>
      <div className="highlights-minimap" aria-label="Mapa visual dos destaques">
        <div className="highlights-minimap-heading"><strong>Mapa dos destaques</strong><span>{config.highlights.length}/40</span></div>
        <div className="highlights-minimap-grid">
          {config.highlights.map((item, index) => <button type="button" key={item.id} className={selectedId === item.id ? "selected" : ""} aria-label={`Editar ${item.internalName || item.title || `Destaque ${index + 1}`}`} aria-pressed={selectedId === item.id} onClick={() => setSelectedId(item.id)}>
            {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : <span className="highlights-minimap-empty"><ImagePlus size={14} /></span>}
            <small>{item.internalName || item.title || `Destaque ${index + 1}`}</small><i>{index + 1}</i>
          </button>)}
          {!hideAdd && <button type="button" className="highlights-minimap-add" onClick={add}><Plus size={16} /><small>Novo</small></button>}
        </div>
      </div>
      <div className="collection-stack">{config.highlights.map((item, index) => {
      const linkError = validatePublicLink(item.destination);
      const effectiveAspect = item.aspectRatio === "auto" ? config.layout.highlightAspect : item.aspectRatio;
      const [width, height] = item.shape === "square" ? [1000, 1000] : effectiveAspect === "custom" ? [1200, Math.round(1200 / item.customAspectRatio)] : ratioDimensions[effectiveAspect];
      return <article key={item.id} className={`collection-card ${dragOver === index ? "drag-over" : ""} ${selectedId === item.id ? "selected-collection-card" : ""}`} onClick={() => setSelectedId(item.id)} onDragOver={event => { event.preventDefault(); setDragOver(index); }} onDragLeave={() => setDragOver(null)} onDrop={event => { setDragOver(null); moveDrag(event, from => reorder(from, index)); }}>
        <header className="collection-card-heading"><DragHandle index={index} /><img className="highlight-thumbnail" src={item.imageUrl || undefined} alt="" loading="lazy" width={44} height={36} /><strong>{item.internalName || item.title || "Novo destaque"}</strong><span className="collection-count">{index + 1}</span>
          <ReorderButtons canMoveUp={index > 0} canMoveDown={index < config.highlights.length - 1} onMoveUp={() => reorder(index, index - 1)} onMoveDown={() => reorder(index, index + 1)} />
          <button type="button" className="delete-btn" aria-label="Excluir destaque" onClick={event => { event.stopPropagation(); remove(item); }}><Trash2 size={15} /></button>
        </header>
        <div className="editor-fields-grid compact-fields">
          <Field label="Nome interno" value={item.internalName} maxLength={240} onChange={internalName => update(item.id, { internalName })} />
          <Field label="Título público" value={item.title} maxLength={240} onChange={title => update(item.id, { title })} />
          <Field label="Categoria" value={item.category} maxLength={240} onChange={category => update(item.id, { category })} />
          <Field label="Texto de identificação" value={item.label} maxLength={240} onChange={label => update(item.id, { label })} />
          <Field label="Descrição" value={item.description} maxLength={4000} multiline onChange={description => update(item.id, { description })} />
          <Field label="URL de destino" value={item.destination} maxLength={2048} placeholder="Opcional: https://..." onChange={destination => update(item.id, { destination })} help={linkError || "Sem URL, o cartão não executará ação nem terá href vazio."} />
        </div>
        <MediaPicker pageId={pageId} label="Imagem do destaque" currentUrl={item.imageUrl} images={images} targetWidth={width} targetHeight={height} imagePositionX={item.imagePositionX} imagePositionY={item.imagePositionY} imageZoom={item.imageZoom} imageRotation={item.imageRotation} imageFlipX={item.imageFlipX} imageFlipY={item.imageFlipY} imageFitMode={item.imageFitMode} onTransformChange={patch => update(item.id, patch)} onSelect={imageUrl => update(item.id, { imageUrl, imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false, imageFlipY: false })} onSelectExisting={imageUrl => update(item.id, { imageUrl, imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false, imageFlipY: false })} onRemoveImage={image => setConfig(current => ({
          ...current,
          profile: { ...current.profile, avatar: { ...current.profile.avatar, url: current.profile.avatar.url === image.imageUrl ? "" : current.profile.avatar.url } },
          highlights: current.highlights.map(highlight => highlight.imageUrl === image.imageUrl ? { ...highlight, imageUrl: "" } : highlight),
          appearance: { ...current.appearance, backgroundImageUrl: current.appearance.backgroundImageUrl === image.imageUrl ? "" : current.appearance.backgroundImageUrl },
        }))} />
        <details className="style-details"><summary>Formato, imagem, overlay e textos</summary>
          <div className="editor-fields-grid compact-fields">
            <SelectField label="Formato" value={item.shape} options={[{ value: "card", label: "Cartão" }, { value: "wide", label: "Largo" }, { value: "square", label: "Quadrado" }]} onChange={shape => update(item.id, { shape })} />
            {item.shape === "square" ? <p className="field-help">Proporção fixa: 1:1.</p> : <><SelectField label="Proporção" value={item.aspectRatio} options={[{ value: "1:1", label: "1:1 · Quadrado" }, { value: "4:5", label: "4:5 · Retrato" }, { value: "3:4", label: "3:4 · Retrato" }, { value: "9:16", label: "9:16 · Stories" }, { value: "2:3", label: "2:3 · Vertical" }, { value: "4:3", label: "4:3 · Paisagem" }, { value: "3:2", label: "3:2" }, { value: "16:9", label: "16:9 · Paisagem" }, { value: "custom", label: "Personalizado" }, { value: "auto", label: "Usar layout" }]} onChange={aspectRatio => update(item.id, { aspectRatio })} />{item.aspectRatio === "custom" && <RangeField label="Proporção personalizada" value={item.customAspectRatio} min={0.25} max={4} step={0.01} onChange={customAspectRatio => update(item.id, { customAspectRatio })} unit=":1" />}</>}
            <Toggle label="Herdar cor global dos destaques" checked={item.inheritGlobalBorderColor} onChange={inheritGlobalBorderColor => update(item.id, { inheritGlobalBorderColor })} />
            {!item.inheritGlobalBorderColor && <ColorField label="Cor da borda" value={item.borderColor} onChange={borderColor => update(item.id, { borderColor })} />}
            <ColorField label="Overlay" value={item.overlayColor} onChange={overlayColor => update(item.id, { overlayColor })} />
            <RangeField label="Largura máxima" value={item.width} min={80} max={800} onChange={width => update(item.id, { width })} unit="px" />
            {item.shape === "square" ? <p className="field-help">A altura acompanha a largura no formato quadrado.</p> : <RangeField label="Altura mínima" value={item.height} min={80} max={1000} onChange={height => update(item.id, { height })} unit="px" />}
            <RangeField label="Borda" value={item.borderWidth} min={0} max={8} onChange={borderWidth => update(item.id, { borderWidth })} unit="px" />
            <RangeField label="Arredondamento" value={item.borderRadius} min={0} max={48} onChange={borderRadius => update(item.id, { borderRadius })} unit="px" />
            <RangeField label="Sombra" value={item.shadow} min={0} max={40} onChange={shadow => update(item.id, { shadow })} unit="px" />
            <RangeField label="Opacidade do overlay" value={item.overlayOpacity} min={0} max={1} step={0.05} onChange={overlayOpacity => update(item.id, { overlayOpacity })} />
            {/*
              Posição da imagem: o stage do MediaPicker acima já permite
              arrastar/zoom — os sliders repetidos foram removidos.
            */}
            <SelectField label="Alinhamento do texto" value={item.textAlignment} options={[{ value: "left", label: "Esquerda" }, { value: "center", label: "Centro" }, { value: "right", label: "Direita" }]} onChange={textAlignment => update(item.id, { textAlignment })} />
            <SelectField label="Posição do texto" value={item.textPosition} options={[{ value: "top", label: "Topo" }, { value: "center", label: "Centro" }, { value: "bottom", label: "Base" }]} onChange={textPosition => update(item.id, { textPosition })} />
          </div>
        </details>
        <footer className="collection-card-footer"><Toggle label="Ativo" checked={item.enabled} onChange={enabled => update(item.id, { enabled, ...(enabled ? { visible: true } : {}) })} /><button type="button" className="subtle-action" onClick={() => duplicate(item)}>Duplicar</button></footer>
        {/* Um só interruptor de exibição: "Ativo" e "Visível" duplicavam o
            mesmo efeito (a página pública exige os dois). Ativar o destaque
            agora também o deixa visível; `visible` segue no schema. */}
      </article>;
    })}</div></>}
  </Group>;
}
