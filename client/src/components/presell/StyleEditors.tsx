import { useRef, useState } from "react";
import { Check, GripVertical, LoaderCircle, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import type { PresellConfig } from "@shared/presell";
import { DARK_PALETTES, LIGHT_PALETTES, MODELS, NAME_FONTS, TEXT_FONTS, type PaletteRow } from "@shared/appearance-data";
import { ColorField, Field, Group, RangeField, ReorderButtons, SelectField, ToggleControl } from "./EditorControls";
import { MediaPicker } from "./MediaPicker";
import { useConfirm } from "../ui/confirm-dialog";
import { trpc } from "@/lib/trpc";
import { moveItem, sectionTitles, type ConfigSetter } from "./editor-utils";

type ImageRecord = { id: string; imageUrl: string; fileName: string; fileSize: number };

const nameFontOptions = NAME_FONTS.map(value => ({ value, label: value }));
const textFontOptions = TEXT_FONTS.map(value => ({ value, label: value }));
// Pares prontos (visual aprovado): fontes dentro das listas exatas.
const TYPE_PAIRS: Array<{name:string;nameFont:string;textFont:string;hint:string;uppercase?:boolean;weight?:number}> = [
  { name: "Clássico", nameFont: "Inter", textFont: "Inter", hint: "Neutro e legível" },
  { name: "Moderno", nameFont: "Sora", textFont: "Inter", hint: "O dos modelos de hoje" },
  { name: "Impacto", nameFont: "Bebas Neue", textFont: "Inter", hint: "Título alto e condensado", uppercase: true },
  { name: "Editorial", nameFont: "Playfair", textFont: "Lora", hint: "Serifa de revista" },
  { name: "Máquina de escrever", nameFont: "Space Mono", textFont: "Space Mono", hint: "Mono, de padaria" },
  { name: "Assinatura", nameFont: "Caveat", textFont: "Inter", hint: "Nome escrito à mão" },
  { name: "Geométrico", nameFont: "Poppins", textFont: "Poppins", hint: "Redondo e amigável", weight: 800 },
  { name: "Brutal", nameFont: "Archivo Black", textFont: "Inter", hint: "Pesado, de pôster", weight: 900 },
];
const fontStack = (font: string) => font === "Do sistema" ? "system-ui, sans-serif" : font === "Playfair" ? "'Playfair Display', Georgia, serif" : `'${font}', sans-serif`;
const PAIR_FONTS: Record<string, readonly [string, string]> = {
  classico: ["Inter", "Inter"], moderno: ["Sora", "Inter"], impacto: ["Bebas Neue", "Inter"],
  editorial: ["Playfair", "Lora"], maquina: ["Space Mono", "Space Mono"], assinatura: ["Caveat", "Inter"],
  geometrico: ["Poppins", "Poppins"], brutal: ["Archivo Black", "Inter"],
};
const HEADER_MAP: Record<string, PresellConfig["appearance"]["headerLayout"]> = {
  classico: "classic-minimal", "em-linha": "inline-minimal", capa: "cover-minimal", faixa: "band",
  retrato: "portrait", "nome-na-foto": "name-on-photo", "nome-acima": "name-above",
};
const FILL_MAP: Record<string, PresellConfig["appearance"]["buttonFill"]> = { solido: "solid", contorno: "outline", vidro: "glass" };
const BORDER_MAP: Record<string, PresellConfig["appearance"]["buttonBorderStyle"]> = { lisa: "smooth", papel: "torn", onda: "wave" };
const SHADOW_MAP: Record<string, PresellConfig["appearance"]["buttonShadowLevel"]> = { nenhuma: "none", suave: "soft", dura: "hard" };
const CORNER_MAP: Record<string, PresellConfig["appearance"]["buttonCornerRadius"]> = { reto: 0, leve: 6, arredondado: 14, suave: 22, pilula: 999 };
// 48 modelos exatos do visual aprovado, na ordem capturada.
const presets = MODELS.map(([name, bg, text, muted, accent, buttonBg, buttonText, onAccent, highlight, fill, border, shadow, corner, header, pair, gradEnd]) => {
  const [nameFont, textFont] = PAIR_FONTS[pair] ?? ["Inter", "Inter"];
  const buttonFill = FILL_MAP[fill] ?? "solid";
  const buttonCornerRadius = CORNER_MAP[corner] ?? 14;
  return {
    name, hint: name, swatches: [bg, accent, highlight] as [string, string, string],
    preview: { backgroundColor: bg, gradientEnd: gradEnd, textColor: text, buttonColor: buttonBg, accent, fill: buttonFill, border: BORDER_MAP[border] ?? "smooth", corner: buttonCornerRadius },
    settings: {
      backgroundType: "linear" as const, backgroundColor: bg, gradientStart: bg, gradientEnd: gradEnd, gradientDirection: 160,
      brightness: 0.2, accent, accent2: muted, textColor: text, secondaryTextColor: muted, buttonColor: buttonBg,
      buttonTextColor: buttonText, borderColor: muted, highlightColor: highlight,
      transparency: buttonFill === "glass" ? 0.35 : 0.08, blur: 10,
      cardStyle: buttonFill === "glass" ? "glass" as const : buttonFill === "outline" ? "outline" as const : "solid" as const,
      fontFamily: textFont as PresellConfig["appearance"]["fontFamily"],
      nameFontFamily: nameFont as PresellConfig["appearance"]["nameFontFamily"],
      headerLayout: HEADER_MAP[header] ?? "classic-minimal",
      buttonFill, buttonBorderStyle: BORDER_MAP[border] ?? "smooth",
      buttonShadowLevel: SHADOW_MAP[shadow] ?? "soft", buttonShadow: shadow !== "nenhuma",
      buttonCornerRadius,
      buttonShape: buttonFill === "outline" ? "outline" as const : buttonFill === "glass" ? "glass" as const : buttonCornerRadius === 999 ? "pill" as const : buttonCornerRadius === 0 ? "square" as const : "rounded" as const,
      buttonSize: "medium" as const, verifiedColor: highlight,
    },
  };
});

function DragHandle({ index }: { index: number }) {
  return <button type="button" draggable className="drag-handle" aria-label="Arraste para reordenar" onDragStart={event => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(index)); }}><GripVertical size={15} /></button>;
}


/** Miniatura de cabeçalho do molde: página 54×64, linhas cinzas discretas. */
function HeaderMini({ variant, selected }: { variant: string; selected: boolean }) {
  const el = selected ? "var(--paridade-accent,#6d4dff)" : "var(--molde-mini-el,#4b4b58)";
  const el2 = selected ? "rgba(109,77,255,.20)" : "var(--molde-mini-el2,#33333d)";
  const photo = <i style={{ display: "block", width: 16, height: 16, borderRadius: "50%", background: el, flex: "none" }} />;
  const name = <i style={{ display: "block", width: 30, height: 4, borderRadius: 99, background: selected ? "#a78bfa" : el, flex: "none" }} />;
  const bio = <i style={{ display: "block", width: 22, height: 3, borderRadius: 99, background: el, opacity: 0.65, flex: "none" }} />;
  const btn = <i style={{ display: "block", width: 40, height: 8, borderRadius: 3, background: el2, border: `1px solid ${el}`, flex: "none" }} />;
  const tall = (w: number, h: number) => <i style={{ display: "block", width: w, height: h, borderRadius: 5, background: el, flex: "none", position: "relative" }} />;
  const inner = variant === "header-inline-minimal"
    ? <><span style={{ display: "flex", gap: 5, alignItems: "center", width: "100%", padding: "0 2px" }}>{photo}<span style={{ display: "flex", flexDirection: "column", gap: 3 }}>{name}{bio}</span></span>{btn}{btn}</>
    : variant === "header-cover-minimal"
    ? <><i style={{ display: "block", width: "calc(100% + 10px)", height: 22, margin: "-6px -5px 2px", background: el, flex: "none" }} />{name}{bio}{btn}</>
    : variant === "header-band"
    ? <><i style={{ display: "block", width: "calc(100% + 10px)", height: 15, margin: "-6px -5px 0", background: el, flex: "none" }} /><span style={{ marginTop: -9, border: "2px solid var(--molde-mini-bg,#101014)", borderRadius: "50%", display: "block" }}>{photo}</span>{name}{btn}</>
    : variant === "header-portrait"
    ? <>{tall(24, 30)}{name}{btn}</>
    : variant === "header-name-on-photo"
    ? <><span style={{ display: "block", width: 34, height: 40, borderRadius: 5, background: el, position: "relative", flex: "none" }}>
        <i style={{ position: "absolute", left: "50%", bottom: 9, transform: "translateX(-50%)", width: 30, height: 4, borderRadius: 99, background: "#fff", opacity: 0.9 }} />
        <i style={{ position: "absolute", left: "50%", bottom: 4, transform: "translateX(-50%)", width: 22, height: 3, borderRadius: 99, background: "#fff", opacity: 0.65 }} />
      </span>{btn}</>
    : variant === "header-name-above"
    ? <>{name}{bio}{photo}{btn}</>
    : <>{photo}{name}{bio}{btn}{btn}</>;
  return <span className={`molde-head-mini ${variant}`} aria-hidden="true"
    style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, width: 54, height: 64, margin: "0 auto 7px", padding: "6px 5px", border: `1.5px solid ${selected ? "var(--paridade-accent,#6d4dff)" : "var(--orion-line)"}`, borderRadius: 8, background: selected ? "var(--orion-purple-soft)" : "var(--molde-mini-bg,#101014)", overflow: "hidden", boxSizing: "border-box" }}>
    {inner}
  </span>;
}

function ButtonOptionGroup<T extends string | number>({ title, value, options, onChange, columns = 3, span }: {
  title: string; value: T;
  options: Array<{ value: T; label: string; hint?: string; previewClass: string }>;
  onChange: (value: T) => void;
  columns?: number;
  span?: boolean;
}) {
  return <fieldset className="button-option-group molde-opt-group" style={span ? { gridColumn: "1 / -1" } : undefined}>
    <legend style={{ color: "var(--orion-ink)", fontSize: 13.5, fontWeight: 700, marginBottom: 10 }}>{title}</legend>
    <div className="button-option-grid molde-opt-grid" style={{ display: "grid", gridTemplateColumns: `repeat(${columns},minmax(0,1fr))`, gap: columns >= 5 ? 10 : 9 }}>
      {options.map(option => {
        const selected = value === option.value;
        const isHeader = option.previewClass.startsWith("header-");
        return <button key={String(option.value)} type="button"
          className={`button-option-card molde-opt ${isHeader ? "molde-head-opt" : ""} ${selected ? "selected paridade-selecionado" : ""}`}
          aria-pressed={selected} onClick={() => onChange(option.value)}
          style={{ minHeight: 0, padding: isHeader ? "9px 6px 8px" : "12px 8px", borderRadius: 12, background: selected ? "var(--orion-purple-soft)" : "transparent", border: `1.5px solid ${selected ? "var(--paridade-accent,#6d4dff)" : "var(--orion-line)"}`, boxShadow: selected ? "inset 0 0 0 1px var(--paridade-accent,#6d4dff)" : "none", color: selected ? "var(--orion-purple-dark)" : "var(--orion-ink)" }}>
          {isHeader
            ? <HeaderMini variant={option.previewClass} selected={selected} />
            : <span className={`button-option-preview molde-opt-art ${option.previewClass}`} aria-hidden="true"><i /></span>}
          <strong style={{ fontSize: isHeader ? 12.5 : 13 }}>{option.label}</strong>
          {option.hint && <small style={{ color: selected ? "var(--orion-purple-dark)" : "var(--orion-muted)", fontSize: 11 }}>{option.hint}</small>}
        </button>;
      })}
    </div>
  </fieldset>;
}


const VIDEO_MAX_BYTES = 50 * 1024 * 1024;

/** Fundo em vídeo: upload MP4/WebM até 50 MB direto ao Cloudinary (assinado
 * pelo servidor), miniatura, trocar/excluir e link como alternativa discreta. */
function BackgroundVideoUploader({ pageId, currentUrl, onChange }: { pageId: string; currentUrl: string; onChange: (url: string) => void }) {
  const signUpload = trpc.presell.videos.signUpload.useMutation();
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const send = async (file?: File) => {
    setError("");
    if (!file) return;
    if (!["video/mp4", "video/webm"].includes(file.type)) { setError("Escolha um vídeo MP4 (ou WebM)."); return; }
    if (file.size > VIDEO_MAX_BYTES) { setError(`O vídeo tem ${(file.size / 1024 / 1024).toFixed(1)} MB. O limite é 50 MB — use um MP4 curto e leve.`); return; }
    try {
      setProgress(0);
      const signed = await signUpload.mutateAsync({ pageId, fileName: file.name, mimeType: file.type as "video/mp4" | "video/webm", fileSize: file.size });
      const form = new FormData();
      form.append("file", file);
      form.append("api_key", signed.apiKey);
      form.append("timestamp", signed.timestamp);
      form.append("folder", signed.folder);
      form.append("public_id", signed.publicId);
      form.append("signature", signed.signature);
      const url = await new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `https://api.cloudinary.com/v1_1/${signed.cloudName}/video/upload`);
        xhr.upload.onprogress = event => { if (event.lengthComputable) setProgress(Math.round(event.loaded / event.total * 100)); };
        xhr.onload = () => {
          try {
            const result = JSON.parse(xhr.responseText) as { secure_url?: string; error?: { message?: string } };
            if (xhr.status >= 200 && xhr.status < 300 && result.secure_url) resolve(result.secure_url);
            else reject(new Error(result.error?.message ? `O armazenamento recusou o vídeo: ${result.error.message}` : "Não foi possível enviar o vídeo. Tente novamente."));
          } catch { reject(new Error("Não foi possível enviar o vídeo. Tente novamente.")); }
        };
        xhr.onerror = () => reject(new Error("Falha de rede ao enviar o vídeo. Confira a conexão e tente de novo."));
        xhr.send(form);
      });
      onChange(url);
      toast.success("Vídeo de fundo enviado.");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Não foi possível enviar o vídeo.";
      setError(message); toast.error(message);
    } finally { setProgress(null); }
  };
  return <div className="fundo-video">
    <strong>Vídeo do fundo</strong>
    {currentUrl && <video className="fundo-video-preview" src={currentUrl} autoPlay muted loop playsInline preload="metadata" aria-label="Prévia do vídeo do fundo" />}
    <div className="fundo-video-acoes">
      <label className="small-add media-file-label">
        {progress !== null ? <LoaderCircle size={14} className="spin" /> : <Upload size={14} />}
        {progress !== null ? `Enviando... ${progress}%` : currentUrl ? "Trocar o vídeo" : "Enviar vídeo"}
        <input aria-label="Enviar vídeo do fundo" type="file" accept="video/mp4,video/webm,.mp4,.webm" disabled={progress !== null}
          onChange={event => { void send(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      </label>
      {currentUrl && <button type="button" className="fundo-video-excluir" aria-label="Excluir vídeo do fundo" disabled={progress !== null} onClick={() => onChange("")}><Trash2 size={14} /></button>}
    </div>
    <p className="field-help">MP4 curto e leve, até 50 MB. Ele toca sem som e se repete.</p>
    {error && <p role="alert" className="form-error">{error}</p>}
    <details className="paridade-avancado molde-avancado"><summary>Usar link em vez de enviar</summary>
      <Field label="Link do vídeo (MP4/WebM)" value={currentUrl} maxLength={2048} placeholder="https://.../fundo.mp4"
        onChange={onChange} help="Toca mudo, em loop, atrás do conteúdo." />
    </details>
  </div>;
}

export function AppearanceEditor({ pageId, config, setConfig, images }: { pageId: string; config: PresellConfig; setConfig: ConfigSetter; images: ImageRecord[] }) {
  const confirm = useConfirm();
  const [tab, setTab] = useState<"models" | "colors" | "header" | "buttons">("models");
  const modelCarousel = useRef<HTMLDivElement>(null);
  const [paletteTab, setPaletteTab] = useState<"dark" | "light">("dark");
  const paletteCarousel = useRef<HTMLDivElement>(null);
  const appearance = config.appearance;
  const update = <K extends keyof PresellConfig["appearance"]>(key: K, value: PresellConfig["appearance"][K]) => setConfig(current => ({ ...current, appearance: { ...current.appearance, [key]: value } }));
  const applyPreset = async (preset: typeof presets[number]) => {
    if (!await confirm(`Aplicar o modelo ${preset.name}?\n\nA aparência atual (cores, fontes, botões, cabeçalho e fundo) é trocada pela do modelo. Seu perfil e seus blocos continuam como estão. Nada vai ao ar até você salvar.`, { confirmLabel: "Aplicar" })) return;
    setConfig(current => ({ ...current, appearance: { ...current.appearance, ...preset.settings, modelName: preset.name } }));
    toast.success(`Tema ${preset.name} aplicado.`);
  };

  const applyPalette = ([, name, backgroundColor, textColor, secondaryTextColor, accent, buttonColor, , buttonTextColor, highlightColor]: PaletteRow) =>
    setConfig(current => ({ ...current, appearance: { ...current.appearance, modelName: `Paleta ${name}`,
      backgroundType: "solid", backgroundColor, gradientStart: backgroundColor, gradientEnd: backgroundColor,
      textColor, secondaryTextColor, accent, accent2: secondaryTextColor, buttonColor,
      buttonTextColor, borderColor: secondaryTextColor, highlightColor } }));
  const visibleModels = presets;
  return <>
    <div className="molde-subabas" role="tablist" aria-label="Aparência"
      style={{ display: "flex", gap: 4, padding: 4, border: "1px solid var(--orion-line)", borderRadius: 12, marginBottom: 16, overflowX: "auto" }}>
      {([["models", "Modelos"], ["colors", "Cores e fundo"], ["header", "Cabeçalho e texto"], ["buttons", "Botões"]] as const).map(([id, label]) =>
        <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}
          style={{ flex: 1, padding: "8px 6px", borderRadius: 9, border: `1px solid ${tab === id ? "var(--paridade-accent,#6d4dff)" : "transparent"}`, background: tab === id ? "var(--orion-purple-soft)" : "transparent", boxShadow: tab === id ? "inset 0 0 0 1px var(--paridade-accent,#6d4dff)" : "none", color: tab === id ? "var(--orion-purple-dark)" : "var(--orion-muted)", fontWeight: 700, fontSize: 12.5, whiteSpace: "nowrap", cursor: "pointer" }}>{label}</button>)}
    </div>
    {tab === "models" && <Group title="Modelos" description="48 pontos de partida completos: cores, fontes, botões, cabeçalho e fundo. Seu perfil e seus blocos não mudam."
      actions={<button type="button" className="paridade-proximos molde-proximos" onClick={() => modelCarousel.current?.scrollBy({ left: modelCarousel.current.clientWidth * 0.9, behavior: "smooth" })}>Próximos ›</button>}>
      <div className="molde-carrossel-wrap" style={{ overflowX: "auto", scrollbarWidth: "none", containerType: "inline-size" }}>
        <div className="molde-model-grid" ref={modelCarousel}
          style={{ display: "grid", gridAutoFlow: "column", gridTemplateRows: "repeat(2,auto)", gridAutoColumns: "calc((100cqw - 68px) / 5)", gap: 10, width: "max-content", minWidth: "100%", paddingBottom: 8, scrollSnapType: "x mandatory" }}>{visibleModels.map(preset => <button key={preset.name} type="button" className={`model-card molde-model-card ${appearance.modelName === preset.name ? "selected" : ""}`} style={{ scrollSnapAlign: "start", minWidth: 0, borderRadius: 11, border: `1.5px solid ${appearance.modelName === preset.name ? "var(--paridade-accent,#6d4dff)" : "var(--orion-line)"}`, boxShadow: appearance.modelName === preset.name ? "0 0 0 1px var(--paridade-accent,#6d4dff)" : "none" }} aria-label={`Aplicar o modelo ${preset.name}`} aria-pressed={appearance.modelName === preset.name} onClick={() => applyPreset(preset)}>
          <span className="model-mini molde-model-thumb" style={{height:138,padding:"13px 10px 10px",gap:5,background:`linear-gradient(180deg, ${preset.preview.backgroundColor}, ${preset.preview.gradientEnd})`}} aria-hidden="true">
            <i className="model-avatar" style={{borderColor:preset.preview.textColor}} />
            <i className="model-name-line" style={{backgroundColor:preset.preview.textColor}} />
            <i className="model-bio-line" style={{backgroundColor:preset.preview.accent}} />
            {[0,1,2].map(i=><i key={i} className={`model-button model-${preset.preview.border}`} style={{borderRadius:preset.preview.corner,backgroundColor:preset.preview.fill==="outline"?"transparent":preset.preview.buttonColor,border:`2px solid ${preset.preview.fill==="outline"?preset.preview.accent:preset.preview.buttonColor}`,opacity:preset.preview.fill==="glass"?.75:1}}><b style={{backgroundColor:preset.preview.fill==="outline"?preset.preview.accent:"#111827"}} /></i>)}
          </span>
          <span className="model-card-name molde-model-name" style={{padding:"8px 10px",fontSize:12.5,minHeight:0,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{preset.name}{appearance.modelName===preset.name && <Check size={15}/>}</span>
        </button>)}</div>
      </div>
    </Group>}
    {tab === "colors" && <Group title="Paleta" description="A base de cores da página. O que você ajustar em Ajuste fino fica por cima dela.">
      <div className="molde-carousel-head" style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 12 }}>
        <div className="palette-tabs molde-pal-tabs" role="tablist" aria-label="Paletas" style={{ display: "flex", gap: 8, margin: 0, flex: 1 }}>
          <button type="button" role="tab" aria-selected={paletteTab === "dark"} className={paletteTab === "dark" ? "active" : ""} onClick={() => setPaletteTab("dark")}>Escuras ({DARK_PALETTES.length})</button>
          <button type="button" role="tab" aria-selected={paletteTab === "light"} className={paletteTab === "light" ? "active" : ""} onClick={() => setPaletteTab("light")}>Claras ({LIGHT_PALETTES.length})</button>
        </div>
        <button type="button" className="paridade-proximos molde-proximos" onClick={() => paletteCarousel.current?.scrollBy({ left: paletteCarousel.current.clientWidth * 0.9, behavior: "smooth" })}>Próximos ›</button>
      </div>
      <div className="molde-carrossel-wrap" style={{ overflowX: "auto", scrollbarWidth: "none", containerType: "inline-size" }}>
        <div className="molde-pal-grid" ref={paletteCarousel}
          style={{ display: "grid", gridAutoFlow: "column", gridTemplateRows: "repeat(2,auto)", gridAutoColumns: "calc((100cqw - 68px) / 5)", gap: 10, width: "max-content", minWidth: "100%", paddingBottom: 8, scrollSnapType: "x mandatory" }}>
          {(paletteTab === "dark" ? DARK_PALETTES : LIGHT_PALETTES).map(row => {
            const [, name, bg, text, muted, , , bar] = row;
            const selected = appearance.modelName === `Paleta ${name}`;
            return <button key={name} type="button" className={`palette-card molde-pal-card ${paletteTab === "light" ? "light" : ""} ${selected ? "selected" : ""}`}
              aria-pressed={selected} onClick={() => applyPalette(row)}
              style={{ scrollSnapAlign: "start", minWidth: 0, minHeight: 94, display: "flex", flexDirection: "column", gap: 5, padding: "11px 11px 0", overflow: "hidden", borderRadius: 12, backgroundColor: bg, ["--molde-pal-bg" as string]: bg, border: `1.5px solid ${selected ? "var(--paridade-accent,#6d4dff)" : "var(--orion-line)"}`, boxShadow: selected ? "0 0 0 1px var(--paridade-accent,#6d4dff)" : "none", textAlign: "left", cursor: "pointer" }}>
              <span aria-hidden="true" style={{ display: "block", width: "44%", height: 6, borderRadius: 99, backgroundColor: text, opacity: 0.85 }} />
              <span aria-hidden="true" style={{ display: "block", width: "34%", height: 6, borderRadius: 99, backgroundColor: muted, opacity: 0.85 }} />
              <span aria-hidden="true" style={{ display: "block", height: 13, borderRadius: 99, border: `1.5px solid ${paletteTab === "light" ? "rgba(0,0,0,.25)" : "rgba(255,255,255,.28)"}`, marginTop: 13 }} />
              <span aria-hidden="true" style={{ display: "block", height: 9, borderRadius: 99, backgroundColor: bar }} />
              <strong style={{ marginTop: "auto", padding: "6px 0 8px", fontSize: 12, color: text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textDecoration: selected ? "underline" : "none", textUnderlineOffset: 3 }}>{name}{selected && " ✓"}</strong>
            </button>;
          })}
        </div>
      </div>
      <p className="field-help paridade-nota-contraste">O contraste entre texto e fundo é conferido em cada paleta: abaixo de 4,5:1 muita gente não consegue ler.</p>
    </Group>}
    {tab === "colors" && <><Group title="Ajuste fino das cores" description="Opcional. O que você não mexer segue a paleta escolhida.">
      <div className="editor-fields-grid paridade-ajuste-fino">
        <ColorField label="Texto" value={appearance.textColor} onChange={textColor => update("textColor", textColor)} />
        <ColorField label="Texto apagado" value={appearance.secondaryTextColor} onChange={secondaryTextColor => update("secondaryTextColor", secondaryTextColor)} />
        <ColorField label="Destaque" value={appearance.accent} onChange={accent => update("accent", accent)} />
        <ColorField label="Fundo do botão" value={appearance.buttonColor} onChange={buttonColor => update("buttonColor", buttonColor)} />
        <ColorField label="Texto do botão" value={appearance.buttonTextColor} onChange={buttonTextColor => update("buttonTextColor", buttonTextColor)} />
        <ColorField label="Sobre o destaque" value={appearance.accent2} onChange={accent2 => update("accent2", accent2)} />
        <ColorField label="Selo de verificado" value={appearance.verifiedColor} onChange={verifiedColor => update("verifiedColor", verifiedColor)} />
      </div>
      <div className="paridade-fundo">
        <h4>Fundo da página</h4>
        <p>Uma cor, degradê, foto ou vídeo atrás de tudo.</p>
        <div className="paridade-opcoes-fundo" role="group" aria-label="Fundo da página">
          {([["solid", "Uma cor"], ["linear", "Degradê"], ["image", "Foto"], ["video", "Vídeo"]] as const).map(([value, label]) =>
            <button key={value} type="button" aria-pressed={appearance.backgroundType === value || (value === "linear" && appearance.backgroundType === "radial")}
              className={`paridade-opcao ${appearance.backgroundType === value || (value === "linear" && appearance.backgroundType === "radial") ? "selected paridade-selecionado" : ""}`}
              onClick={() => update("backgroundType", value)}>{label}</button>)}
        </div>
        <div className="editor-fields-grid">
          {appearance.backgroundType === "solid" && <ColorField label="Cor do fundo" value={appearance.backgroundColor} onChange={backgroundColor => update("backgroundColor", backgroundColor)} />}
          {(appearance.backgroundType === "linear" || appearance.backgroundType === "radial") && <>
            <ColorField label="De" value={appearance.gradientStart} onChange={gradientStart => update("gradientStart", gradientStart)} />
            <ColorField label="Para" value={appearance.gradientEnd} onChange={gradientEnd => update("gradientEnd", gradientEnd)} />
            {appearance.backgroundType === "linear" && <RangeField label="Inclinação" value={appearance.gradientDirection} min={0} max={360} onChange={gradientDirection => update("gradientDirection", gradientDirection)} unit="°" />}
          </>}
        </div>
        <details className="paridade-avancado molde-avancado"><summary>Avançado</summary>
          <div className="editor-fields-grid">
            <ColorField label="Cor de fundo" value={appearance.backgroundColor} onChange={backgroundColor => update("backgroundColor", backgroundColor)} />
            <ColorField label="Cor de borda" value={appearance.borderColor} onChange={borderColor => update("borderColor", borderColor)} />
            <ColorField label="Cor global dos destaques" value={appearance.highlightColor} onChange={highlightColor => update("highlightColor", highlightColor)} />
          </div>
          <p className="field-help">A cor global é aplicada aos botões e às bordas de destaque com herança ativada; os demais mantêm suas cores individuais.</p>
        </details>
      </div>
      {appearance.backgroundType === "image" && <>
        <MediaPicker
          pageId={pageId}
          label="Foto do fundo"
          currentUrl={appearance.backgroundImageUrl}
          images={images}
          targetWidth={1600}
          targetHeight={1100}
          imagePositionX={appearance.backgroundImagePositionX}
          imagePositionY={appearance.backgroundImagePositionY}
          imageZoom={appearance.backgroundImageZoom}
          imageRotation={appearance.backgroundImageRotation}
          imageFlipX={appearance.backgroundImageFlipX}
          imageFlipY={appearance.backgroundImageFlipY}
          imageFitMode={appearance.backgroundImageFitMode}
          onTransformChange={patch => setConfig(current => ({
            ...current,
            appearance: {
              ...current.appearance,
              backgroundImagePositionX: patch.imagePositionX ?? current.appearance.backgroundImagePositionX,
              backgroundImagePositionY: patch.imagePositionY ?? current.appearance.backgroundImagePositionY,
              backgroundImageZoom: patch.imageZoom ?? current.appearance.backgroundImageZoom,
              backgroundImageRotation: patch.imageRotation ?? current.appearance.backgroundImageRotation,
              backgroundImageFlipX: patch.imageFlipX ?? current.appearance.backgroundImageFlipX,
              backgroundImageFlipY: patch.imageFlipY ?? current.appearance.backgroundImageFlipY,
              backgroundImageFitMode: patch.imageFitMode ?? current.appearance.backgroundImageFitMode,
            },
          }))}
          onSelect={backgroundImageUrl => setConfig(current => ({ ...current, appearance: { ...current.appearance, backgroundImageUrl, backgroundImagePositionX: 50, backgroundImagePositionY: 50, backgroundImageZoom: 1, backgroundImageRotation: 0, backgroundImageFlipX: false, backgroundImageFlipY: false, backgroundImageFitMode: "fill" } }))}
          onSelectExisting={backgroundImageUrl => setConfig(current => ({ ...current, appearance: { ...current.appearance, backgroundImageUrl, backgroundImagePositionX: 50, backgroundImagePositionY: 50, backgroundImageZoom: 1, backgroundImageRotation: 0, backgroundImageFlipX: false, backgroundImageFlipY: false, backgroundImageFitMode: "fill" } }))}
        />
        <RangeField label="Desfoque" value={appearance.backgroundBlur} min={0} max={40} onChange={backgroundBlur => update("backgroundBlur", backgroundBlur)} unit="px" />
        <RangeField label="Escurecer" value={appearance.backgroundDarken} min={0} max={100} onChange={backgroundDarken => update("backgroundDarken", backgroundDarken)} unit="%" />
      </>}
      {appearance.backgroundType === "video" && <>
        <BackgroundVideoUploader pageId={pageId} currentUrl={appearance.backgroundVideoUrl} onChange={backgroundVideoUrl => update("backgroundVideoUrl", backgroundVideoUrl)} />
        <RangeField label="Desfoque" value={appearance.backgroundBlur} min={0} max={40} onChange={backgroundBlur => update("backgroundBlur", backgroundBlur)} unit="px" />
        <RangeField label="Escurecer" value={appearance.backgroundDarken} min={0} max={100} onChange={backgroundDarken => update("backgroundDarken", backgroundDarken)} unit="%" />
      </>}
    </Group>
    <details className="paridade-avancado molde-avancado"><summary>Avançado — efeitos e superfícies</summary><Group title="Efeitos e superfícies" description="Ajustes leves que mantêm o texto legível em qualquer tema.">
      <div className="editor-fields-grid">
        <SelectField label="Estilo dos painéis" value={appearance.cardStyle} options={[{ value: "glass", label: "Vidro suave" }, { value: "solid", label: "Sólido" }, { value: "outline", label: "Contorno" }]} onChange={cardStyle => update("cardStyle", cardStyle)} />
        <RangeField label="Brilho de fundo" value={appearance.glow} min={0} max={60} onChange={glow => update("glow", glow)} unit="px" />
        <RangeField label="Sombra" value={appearance.shadow} min={0} max={60} onChange={shadow => update("shadow", shadow)} unit="px" />
        <RangeField label="Transparência dos painéis" value={appearance.transparency} min={0} max={1} step={0.01} onChange={transparency => update("transparency", transparency)} />
        <RangeField label="Desfoque do brilho" value={appearance.blur} min={0} max={40} onChange={blur => update("blur", blur)} unit="px" />
        <RangeField label="Brilho de borda" value={appearance.borderGlow} min={0} max={40} onChange={borderGlow => update("borderGlow", borderGlow)} unit="px" />
        <RangeField label="Opacidade do pano de fundo" value={appearance.opacity} min={0.25} max={1} step={0.01} onChange={opacity => update("opacity", opacity)} />
        <ToggleControl label="Transições suaves" checked={appearance.transitions} onChange={transitions => update("transitions", transitions)} />
      </div>
      <p className="field-help">A opacidade e a transparência são aplicadas às superfícies de fundo, sem reduzir a leitura do texto.</p>
    </Group></details>
    </>}
    {tab === "header" && <Group title="Cabeçalho" description="Onde a foto, o nome e as redes ficam no topo da página.">
      <div className="molde-head-layout">
        <ButtonOptionGroup title="Layout" columns={4} value={appearance.headerLayout} options={[
          { value: "classic-minimal", label: "Clássico", hint: "Foto e nome no centro", previewClass: "header-classic-minimal" },
          { value: "inline-minimal", label: "Em linha", hint: "Foto à esquerda, nome ao lado", previewClass: "header-inline-minimal" },
          { value: "cover-minimal", label: "Capa", hint: "Foto grande no topo", previewClass: "header-cover-minimal" },
          { value: "band", label: "Faixa", hint: "Faixa atrás da foto", previewClass: "header-band" },
          { value: "portrait", label: "Retrato", hint: "Foto alta e grande", previewClass: "header-portrait" },
          { value: "name-on-photo", label: "Nome na foto", hint: "Nome sobre a foto", previewClass: "header-name-on-photo" },
          { value: "name-above", label: "Nome acima", hint: "Nome antes da foto", previewClass: "header-name-above" },
        ]} onChange={headerLayout => update("headerLayout", headerLayout)} />
        <details className="paridade-avancado molde-avancado"><summary>Avançado — formato da foto</summary><ButtonOptionGroup title="Formato da foto" value={config.profile.avatar.shape} options={[
          { value: "circle", label: "Círculo", previewClass: "photo-circle" },
          { value: "square", label: "Quadrado", previewClass: "photo-square" },
          { value: "oval", label: "Oval", previewClass: "photo-oval" },
          { value: "arch", label: "Arco", previewClass: "photo-arch" },
          { value: "ring", label: "Anel", previewClass: "photo-ring" },
          { value: "portrait", label: "Retrato", previewClass: "photo-portrait" },
        ]} onChange={shape => setConfig(c => ({ ...c, profile: { ...c.profile, avatar: { ...c.profile.avatar, shape } } }))} /></details>
      </div>
      <div className="typography-block">
        <h4>Tipografia</h4>
        <p>A fonte do nome e a do texto.</p>
        <h5>Pares prontos</h5>
        <p>Cada um é a fonte do nome e a do texto. O visitante baixa só as que você escolher.</p>
        <div className="type-pairs molde-font-grid" style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 9 }}>
          {TYPE_PAIRS.map(pair => {
            const selected = appearance.nameFontFamily === pair.nameFont && appearance.fontFamily === pair.textFont;
            return <button key={pair.name} type="button" className={`type-pair-card molde-font-card ${selected ? "selected" : ""}`} aria-pressed={selected}
              style={{ padding: "11px 12px", borderRadius: 12, background: selected ? "var(--orion-purple-soft)" : "transparent", border: `1.5px solid ${selected ? "var(--paridade-accent,#6d4dff)" : "var(--orion-line)"}`, boxShadow: selected ? "inset 0 0 0 1px var(--paridade-accent,#6d4dff)" : "none", color: "var(--orion-ink)" }}
              onClick={() => setConfig(c => ({ ...c, appearance: { ...c.appearance, nameFontFamily: pair.nameFont as PresellConfig["appearance"]["nameFontFamily"], fontFamily: pair.textFont as PresellConfig["appearance"]["fontFamily"] } }))}>
              {selected && <Check className="type-pair-check" size={16} aria-label="Selecionado" />}
              <span className="type-pair-name" style={{ fontFamily: fontStack(pair.nameFont), fontWeight: pair.weight ?? 700, textTransform: pair.uppercase ? "uppercase" : undefined }}>Seu nome aqui</span>
              <span className="type-pair-text" style={{ fontFamily: fontStack(pair.textFont) }}>O texto da sua página</span>
              <strong>{pair.name}</strong><small>{pair.hint}</small>
            </button>;
          })}
        </div>
      </div>
      <div className="editor-fields-grid">
        <SelectField label="Fonte do nome" value={(NAME_FONTS as readonly string[]).includes(appearance.nameFontFamily) ? appearance.nameFontFamily : "Do sistema"} options={nameFontOptions} onChange={nameFontFamily => update("nameFontFamily", nameFontFamily)} />
        <SelectField label="Fonte do texto" value={(TEXT_FONTS as readonly string[]).includes(appearance.fontFamily) ? appearance.fontFamily : "Do sistema"} options={textFontOptions} onChange={fontFamily => update("fontFamily", fontFamily)} />
        <SelectField label="Tamanho do nome" value={appearance.nameFontSize} options={[
          { value: "small", label: "Pequeno" }, { value: "medium", label: "Médio" }, { value: "large", label: "Grande" },
        ]} onChange={nameFontSize => update("nameFontSize", nameFontSize)} />
        <ColorField label="Cor do nome" value={config.textStyles.name.color} onChange={color => setConfig(c => ({ ...c, textStyles: { ...c.textStyles, name: { ...c.textStyles.name, color } } }))} />
        <ToggleControl label="Nome em caixa alta" checked={appearance.nameUppercase} onChange={nameUppercase => update("nameUppercase", nameUppercase)} help="Combina com as fontes condensadas, como Bebas e Oswald" />
      </div>
      <details className="paridade-avancado molde-avancado"><summary>Avançado</summary><div className="editor-fields-grid">
        {(appearance.headerLayout === "cover" || appearance.headerLayout === "cover-minimal" || appearance.headerLayout === "band") && <Field label="Foto de capa (URL HTTPS)" value={appearance.coverUrl} maxLength={2048} placeholder="https://.../capa.jpg" onChange={coverUrl => update("coverUrl", coverUrl)} />}
        <RangeField label="Tamanho da foto de perfil" value={config.profile.avatar.size} min={48} max={220}
          onChange={size => setConfig(c => ({ ...c, profile: { ...c.profile, avatar: { ...c.profile.avatar, size } } }))} unit="px" />
        <SelectField label="Tamanho do texto" value={appearance.textFontSize} options={[
          { value: "small", label: "Pequeno" }, { value: "medium", label: "Médio" }, { value: "large", label: "Grande" },
        ]} onChange={textFontSize => update("textFontSize", textFontSize)} />
        <ToggleControl label="Nome em negrito" checked={appearance.nameBold} onChange={nameBold => update("nameBold", nameBold)} />
        <ToggleControl label="Selo de verificado ao lado do nome" checked={config.profile.showVerified}
          onChange={showVerified => setConfig(c => ({ ...c, profile: { ...c.profile, showVerified } }))} />
        <ToggleControl label="Rodapé LinkMach · MachBox" checked={appearance.showMachBoxSeal} onChange={showMachBoxSeal => update("showMachBoxSeal", showMachBoxSeal)} />
      </div><p className="field-help">Mostrar nome, bio e redes fica em Layout → Visibilidade das seções.</p></details>
    </Group>}
    {tab === "buttons" && <Group title="Botões" description="O estilo de todos os botões da página. Cada botão ainda tem layout e animação próprios.">
      <div className="molde-botoes-grid" style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: "4px 18px" }}>
        <ButtonOptionGroup title="Preenchimento" value={appearance.buttonFill} options={[
          { value: "solid", label: "Sólido", previewClass: "fill-solid" },
          { value: "outline", label: "Contorno", previewClass: "fill-outline" },
          { value: "glass", label: "Vidro", hint: "transparente", previewClass: "fill-glass" },
        ]} onChange={buttonFill => setConfig(current => ({ ...current, appearance: { ...current.appearance, buttonFill, buttonShape: buttonFill === "outline" ? "outline" : buttonFill === "glass" ? "glass" : current.appearance.buttonCornerRadius === 999 ? "pill" : current.appearance.buttonCornerRadius === 0 ? "square" : "rounded" } }))} />
        <ButtonOptionGroup title="Borda" value={appearance.buttonBorderStyle} options={[
          { value: "smooth", label: "Lisa", previewClass: "border-smooth" },
          { value: "torn", label: "Papel rasgado", previewClass: "border-torn" },
          { value: "wave", label: "Onda", previewClass: "border-wave" },
        ]} onChange={buttonBorderStyle => update("buttonBorderStyle", buttonBorderStyle)} />
        <ButtonOptionGroup title="Sombra" value={appearance.buttonShadowLevel} options={[
          { value: "none", label: "Nenhuma", previewClass: "shadow-none" },
          { value: "soft", label: "Suave", previewClass: "shadow-soft" },
          { value: "hard", label: "Dura", previewClass: "shadow-hard" },
        ]} onChange={buttonShadowLevel => setConfig(current => ({ ...current, appearance: { ...current.appearance, buttonShadowLevel, buttonShadow: buttonShadowLevel !== "none", buttonShape: buttonShadowLevel === "hard" ? "shadow" : current.appearance.buttonShape === "shadow" ? "rounded" : current.appearance.buttonShape } }))} />
        <ButtonOptionGroup title="Tamanho" value={appearance.buttonSize} options={[
          { value: "small", label: "Baixo", previewClass: "size-low" },
          { value: "medium", label: "Médio", previewClass: "size-medium" },
          { value: "large", label: "Alto", previewClass: "size-high" },
        ]} onChange={buttonSize => update("buttonSize", buttonSize)} />
        <ButtonOptionGroup title="Cantos" columns={5} span value={appearance.buttonCornerRadius} options={[
          { value: 0, label: "Reto", hint: "0px", previewClass: "corner-0" },
          { value: 6, label: "Leve", hint: "6px", previewClass: "corner-6" },
          { value: 14, label: "Arredondado", hint: "14px", previewClass: "corner-14" },
          { value: 22, label: "Suave", hint: "22px", previewClass: "corner-22" },
          { value: 999, label: "Pílula", hint: "999px", previewClass: "corner-999" },
        ]} onChange={buttonCornerRadius => setConfig(current => ({ ...current, appearance: { ...current.appearance, buttonCornerRadius, buttonShape: current.appearance.buttonFill !== "solid" ? current.appearance.buttonShape : buttonCornerRadius === 999 ? "pill" : buttonCornerRadius === 0 ? "square" : "rounded" } }))} />
        <ButtonOptionGroup title="Texto do botão" span value={appearance.buttonTextAlign} options={[
          { value: "auto", label: "Automático", hint: "à esquerda com ícone", previewClass: "text-auto" },
          { value: "left", label: "Esquerda", hint: "sempre à esquerda", previewClass: "text-left" },
          { value: "center", label: "Centro", hint: "sempre no meio", previewClass: "text-center" },
          { value: "right", label: "Direita", hint: "sempre à direita", previewClass: "text-right" },
        ]} onChange={buttonTextAlign => update("buttonTextAlign", buttonTextAlign)} />
      </div>
      <div className="editor-fields-grid">
        <div className="paridade-entrada"><span>Entrada dos blocos</span><div className="paridade-opcoes-entrada" role="group" aria-label="Entrada dos blocos">
          {([["rise", "Subir"], ["none", "Nenhuma"], ["down", "Descer"], ["left", "Da esquerda"], ["right", "Da direita"], ["pop", "Surgir"], ["grow", "Crescer"]] as const).map(([value, label]) =>
            <button key={label} type="button" aria-pressed={appearance.blockEntry === value}
              className={`paridade-opcao ${appearance.blockEntry === value ? "selected paridade-selecionado" : ""}`}
              onClick={() => update("blockEntry", value)}>{label}</button>)}
        </div></div>
        <ColorField label="Cor da sombra" value={appearance.buttonShadowColor} onChange={buttonShadowColor => update("buttonShadowColor", buttonShadowColor)} />
        <ToggleControl label="Texto em caixa alta" checked={appearance.buttonUppercase} onChange={buttonUppercase => update("buttonUppercase", buttonUppercase)} />
        <ToggleControl label="Brilho nos botões" checked={appearance.buttonShine} onChange={buttonShine => update("buttonShine", buttonShine)} help="Um halo na cor de destaque em volta de cada botão" />
      </div>
      <details className="paridade-avancado molde-avancado"><summary>Avançado</summary><div className="editor-fields-grid">
        <SelectField label="Largura" value={appearance.buttonWidth} options={[
          { value: "full", label: "Total" }, { value: "auto", label: "Ajustada ao texto" },
        ]} onChange={buttonWidth => update("buttonWidth", buttonWidth)} />
        <SelectField label="Espaçamento entre blocos" value={appearance.blockSpacing} options={[
          { value: "compact", label: "Compacto" }, { value: "normal", label: "Normal" }, { value: "wide", label: "Amplo" },
        ]} onChange={blockSpacing => update("blockSpacing", blockSpacing)} />
        <ToggleControl label="Seta no botão" checked={appearance.buttonArrow} onChange={buttonArrow => update("buttonArrow", buttonArrow)} />
      </div></details>
    </Group>}
    {/* "Restaurar tema padrão" foi removido: aplicar o preset Midnight Blue
        acima faz exatamente isso, sem um segundo botão para a mesma ação. */}
  </>;
}

export function LayoutEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const layoutPresets: Array<{ name: string; hint: string; values: Pick<PresellConfig["layout"], "sectionOrder" | "maxWidth" | "margin" | "padding" | "spacingVertical" | "spacingHorizontal" | "alignment" | "buttonPosition" | "highlightColumns" | "highlightAspect"> }> = [
    { name: "Bio vertical", hint: "Perfil compacto e centralizado", values: { sectionOrder: ["status", "avatar", "name", "handle", "subtitle", "description", "socials", "buttons", "helper", "highlights", "blocks", "footer"], maxWidth: 520, margin: 0, padding: 24, spacingVertical: 14, spacingHorizontal: 14, alignment: "center", buttonPosition: "center", highlightColumns: 2, highlightAspect: "1:1" } },
    { name: "Portfólio", hint: "Destaques antes das ações", values: { sectionOrder: ["status", "avatar", "name", "handle", "subtitle", "description", "highlights", "blocks", "socials", "buttons", "helper", "footer"], maxWidth: 960, margin: 18, padding: 32, spacingVertical: 22, spacingHorizontal: 18, alignment: "left", buttonPosition: "left", highlightColumns: 3, highlightAspect: "3:2" } },
    { name: "Editorial", hint: "Mais espaço e ritmo vertical", values: { sectionOrder: ["avatar", "name", "subtitle", "status", "description", "socials", "highlights", "blocks", "buttons", "helper", "handle", "footer"], maxWidth: 760, margin: 22, padding: 40, spacingVertical: 28, spacingHorizontal: 22, alignment: "center", buttonPosition: "center", highlightColumns: 2, highlightAspect: "4:3" } },
  ];
  const [dragOver, setDragOver] = useState<number | null>(null);
  const confirm = useConfirm();
  const layout = config.layout;
  const update = <K extends keyof PresellConfig["layout"]>(key: K, value: PresellConfig["layout"][K]) => setConfig(current => ({ ...current, layout: { ...current.layout, [key]: value } }));
  const reorder = (from: number, to: number) => setConfig(current => ({ ...current, layout: { ...current.layout, sectionOrder: moveItem(current.layout.sectionOrder, from, to) } }));
  const applyPreset = async (preset: typeof layoutPresets[number]) => {
    if (!await confirm(`Aplicar o layout “${preset.name}”? Conteúdo, imagens e escolhas de visibilidade serão preservados.`)) return;
    setConfig(current => ({ ...current, layout: { ...current.layout, ...preset.values } }));
    toast.success(`Layout ${preset.name} aplicado.`);
  };
  const visibilityKeys = Object.keys(layout.sectionVisibility) as Array<keyof PresellConfig["layout"]["sectionVisibility"]>;
  /*
    Visibilidade unificada: a página pública só mostra a seção quando a
    visibilidade de Layout E a de Perfil estão ligadas, e antes havia dois
    conjuntos de interruptores para o mesmo efeito (Perfil + Layout). O
    controle único aqui lê a visibilidade efetiva (AND dos dois) e escreve
    nos dois campos, então páginas antigas escondidas por um dos lados
    voltam a aparecer ao ligar o interruptor. O schema não muda.
  */
  const isSectionEffectivelyVisible = (key: keyof PresellConfig["layout"]["sectionVisibility"]) =>
    layout.sectionVisibility[key] && config.profile.visibility[key];
  const setSectionVisible = (key: keyof PresellConfig["layout"]["sectionVisibility"], checked: boolean) =>
    setConfig(current => ({
      ...current,
      layout: { ...current.layout, sectionVisibility: { ...current.layout.sectionVisibility, [key]: checked } },
      profile: { ...current.profile, visibility: { ...current.profile.visibility, [key]: checked } },
    }));
  return <>
    <Group title="Layouts prontos" description="Escolha uma estrutura inicial e ajuste qualquer parâmetro depois; nenhum conteúdo é apagado.">
      <div className="layout-presets">{layoutPresets.map(preset => <button key={preset.name} type="button" className="layout-preset" onClick={() => applyPreset(preset)}><strong>{preset.name}</strong><small>{preset.hint}</small></button>)}</div>
    </Group>
    <Group title="Posicionamento da página" description="Ajuste o espaço horizontal/vertical e o posicionamento do conteúdo.">
      <div className="editor-fields-grid">
        <RangeField label="Largura máxima" value={layout.maxWidth} min={240} max={1200} onChange={maxWidth => update("maxWidth", maxWidth)} unit="px" />
        <RangeField label="Margem da página" value={layout.margin} min={0} max={120} onChange={margin => update("margin", margin)} unit="px" />
        <RangeField label="Recuo interno" value={layout.padding} min={0} max={96} onChange={padding => update("padding", padding)} unit="px" />
        <RangeField label="Espaço vertical" value={layout.spacingVertical} min={0} max={96} onChange={spacingVertical => update("spacingVertical", spacingVertical)} unit="px" />
        <RangeField label="Espaço horizontal" value={layout.spacingHorizontal} min={0} max={48} onChange={spacingHorizontal => update("spacingHorizontal", spacingHorizontal)} unit="px" />
        <SelectField label="Alinhamento geral" value={layout.alignment} options={[{ value: "left", label: "Esquerda" }, { value: "center", label: "Centro" }, { value: "right", label: "Direita" }]} onChange={alignment => update("alignment", alignment)} />
        <SelectField label="Posição dos botões" value={layout.buttonPosition} options={[{ value: "left", label: "Esquerda" }, { value: "center", label: "Centro" }, { value: "right", label: "Direita" }]} onChange={buttonPosition => update("buttonPosition", buttonPosition)} />
        <RangeField label="Colunas de destaques" value={layout.highlightColumns} min={1} max={4} onChange={highlightColumns => update("highlightColumns", highlightColumns)} />
        <SelectField label="Proporção padrão dos destaques" value={layout.highlightAspect} options={[{ value: "1:1", label: "Quadrado · 1:1" }, { value: "4:5", label: "Retrato · 4:5" }, { value: "3:4", label: "Retrato · 3:4" }, { value: "9:16", label: "Stories · 9:16" }, { value: "2:3", label: "Vertical · 2:3" }, { value: "4:3", label: "Paisagem · 4:3" }, { value: "3:2", label: "3:2" }, { value: "16:9", label: "Panorâmico · 16:9" }]} onChange={highlightAspect => update("highlightAspect", highlightAspect)} />
      </div>
    </Group>
    <Group title="Visibilidade das seções" description="Mostre ou esconda seções sem apagar o conteúdo.">
      <div className="visibility-grid">{visibilityKeys.map(key => <ToggleControl key={key} label={sectionTitles[key]} checked={isSectionEffectivelyVisible(key)} onChange={checked => setSectionVisible(key, checked)} />)}</div>
    </Group>
    <Group title="Ordem e posição" description="Arraste o controle de pegada ou use as setas para mover seções. A ordem aparece também na prévia.">
      <div className="section-order-list">{layout.sectionOrder.map((key, index) => <div key={`${key}-${index}`} className={`section-order-row ${dragOver === index ? "drag-over" : ""}`} onDragOver={event => { event.preventDefault(); setDragOver(index); }} onDragLeave={() => setDragOver(null)} onDrop={event => { event.preventDefault(); setDragOver(null); const from = Number(event.dataTransfer.getData("text/plain")); if (Number.isInteger(from)) reorder(from, index); }}>
        <DragHandle index={index} /><span>{index + 1}</span><strong>{sectionTitles[key]}</strong><span className={isSectionEffectivelyVisible(key) ? "order-visible" : "order-hidden"}>{isSectionEffectivelyVisible(key) ? "Visível" : "Oculta"}</span><ReorderButtons canMoveUp={index > 0} canMoveDown={index < layout.sectionOrder.length - 1} onMoveUp={() => reorder(index, index - 1)} onMoveDown={() => reorder(index, index + 1)} />
      </div>)}</div>
    </Group>
  </>;
}
