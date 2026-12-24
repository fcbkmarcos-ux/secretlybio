import { useRef, useState } from "react";
import { Check, ChevronRight, GripVertical } from "lucide-react";
import { toast } from "sonner";
import type { PresellConfig } from "@shared/presell";
import { ColorField, Field, Group, RangeField, ReorderButtons, SelectField, Toggle } from "./EditorControls";
import { MediaPicker } from "./MediaPicker";
import { useConfirm } from "../ui/confirm-dialog";
import { moveItem, sectionTitles, type ConfigSetter } from "./editor-utils";

type ImageRecord = { id: string; imageUrl: string; fileName: string; fileSize: number };

const FONT_OPTIONS = ["DM Sans","Manrope","Inter","Poppins","Montserrat","Roboto","Open Sans","Lato","Playfair Display","Merriweather","Bebas Neue","Oswald","Raleway","Nunito","Work Sans","Space Grotesk","Archivo","Sora","Outfit","Plus Jakarta Sans","Fraunces","Libre Baskerville","Dancing Script","Space Mono","system-ui","serif"] as const;
const fontOptions = FONT_OPTIONS.map(value => ({ value, label: value === "system-ui" ? "Do sistema · sem serifa" : value === "serif" ? "Serifada do sistema" : value }));
// Pares prontos de tipografia (print Orion): nome, fonte do nome, fonte do texto, descrição.
const TYPE_PAIRS: Array<{name:string;nameFont:typeof FONT_OPTIONS[number];textFont:typeof FONT_OPTIONS[number];hint:string;uppercase?:boolean;weight?:number}> = [
  { name: "Clássico", nameFont: "system-ui", textFont: "system-ui", hint: "Neutro e legível, sem erro" },
  { name: "Moderno", nameFont: "Poppins", textFont: "Inter", hint: "O dos modelos de hoje" },
  { name: "Impacto", nameFont: "Bebas Neue", textFont: "Inter", hint: "Título alto e condensado", uppercase: true },
  { name: "Editorial", nameFont: "Playfair Display", textFont: "Merriweather", hint: "Serifa de revista, elegante" },
  { name: "Máquina de escrever", nameFont: "Space Mono", textFont: "Space Mono", hint: "Mono, de padaria antiga" },
  { name: "Assinatura", nameFont: "Dancing Script", textFont: "Inter", hint: "Nome escrito à mão" },
  { name: "Geométrico", nameFont: "Nunito", textFont: "Nunito", hint: "Redondo e amigável", weight: 800 },
  { name: "Brutal", nameFont: "Archivo", textFont: "Inter", hint: "Pesado, de pôster", weight: 900 },
];
const fontStack = (font: string) => font === "system-ui" ? "system-ui, sans-serif" : font === "serif" ? "Georgia, serif" : `'${font}', sans-serif`;

// 48 modelos (mesma grade da referência): nome, fundo, destaque, complementar, texto, botão, borda.
const MODEL_ROWS: Array<[string,string,string,string,string,string,string]> = [
["Branco puro", "#ffffff", "#111111", "#525252", "#111111", "#111111", "#e5e5e5"],
["Preto total", "#000000", "#ffffff", "#a3a3a3", "#ffffff", "#ffffff", "#262626"],
["Cinza grafite", "#18181b", "#a1a1aa", "#e4e4e7", "#fafafa", "#27272a", "#3f3f46"],
["Azul marinho", "#0a1628", "#38bdf8", "#818cf8", "#f0f9ff", "#0369a1", "#1e3a5f"],
["Verde floresta", "#0b1f14", "#34d399", "#a3e635", "#ecfdf5", "#047857", "#14532d"],
["Vinho", "#220a12", "#f43f5e", "#fb7185", "#fff1f2", "#be123c", "#4c0519"],
["Marrom café", "#1c1008", "#d97706", "#fbbf24", "#fffbeb", "#92400e", "#451a03"],
["Roxo profundo", "#170b2e", "#a78bfa", "#e879f9", "#f5f3ff", "#7c3aed", "#3b0764"],
["Rosa choque", "#2b0a1e", "#ec4899", "#f9a8d4", "#fdf2f8", "#db2777", "#500724"],
["Laranja vibrante", "#241005", "#f97316", "#facc15", "#fff7ed", "#ea580c", "#431407"],
["Amarelo sol", "#221a02", "#eab308", "#fde047", "#fefce8", "#ca8a04", "#422006"],
["Verde limão", "#162106", "#84cc16", "#bef264", "#f7fee7", "#65a30d", "#365314"],
["Ciano elétrico", "#04202b", "#06b6d4", "#67e8f9", "#ecfeff", "#0891b2", "#164e63"],
["Vermelho cereja", "#26060a", "#ef4444", "#fca5a5", "#fef2f2", "#dc2626", "#450a0a"],
["Bege areia", "#f5efe4", "#b45309", "#d97706", "#292524", "#92400e", "#e7ddd0"],
["Lilás suave", "#f3efff", "#8b5cf6", "#c4b5fd", "#2e1065", "#7c3aed", "#ddd6fe"],
["Azul céu", "#e8f4ff", "#0284c7", "#38bdf8", "#082f49", "#0284c7", "#bae6fd"],
["Verde menta", "#e6fff4", "#059669", "#34d399", "#022c22", "#059669", "#a7f3d0"],
["Pêssego", "#fff1e6", "#ea580c", "#fdba74", "#431407", "#ea580c", "#fed7aa"],
["Lavanda", "#efeaff", "#7c3aed", "#a78bfa", "#2e1065", "#7c3aed", "#ddd6fe"],
["Coral", "#fff0ec", "#f43f5e", "#fb923c", "#4c0519", "#e11d48", "#fecdd3"],
["Turquesa", "#e0fffa", "#0d9488", "#2dd4bf", "#042f2e", "#0d9488", "#99f6e4"],
["Dourado", "#1a1402", "#d4af37", "#f5d76e", "#fefce8", "#b8860b", "#713f12"],
["Prata", "#17191c", "#c0c6ce", "#e5e7eb", "#f9fafb", "#4b5563", "#374151"],
["Neon noturno", "#050510", "#00f5d4", "#f15bb5", "#ffffff", "#7209b7", "#2b2d5c"],
["Pôr do sol", "#2b0f1e", "#ff7b54", "#ffd166", "#fff7ed", "#e63946", "#5c1a2e"],
["Oceano", "#041e2e", "#00b4d8", "#90e0ef", "#f0faff", "#0077b6", "#0a3d5c"],
["Galáxia", "#0d0221", "#7b2ff7", "#f107a3", "#f5f0ff", "#5a189a", "#2a0a4a"],
["Fogo", "#1a0500", "#ff5400", "#ffbd00", "#fff7ed", "#d00000", "#4a1000"],
["Gelo", "#eaf6ff", "#38bdf8", "#a5f3fc", "#082f49", "#0284c7", "#bae6fd"],
["Floresta", "#0a1f0e", "#4ade80", "#facc15", "#f0fdf4", "#166534", "#14532d"],
["Candy", "#ffeef8", "#ec4899", "#a78bfa", "#500724", "#db2777", "#fbcfe8"],
["Retrô", "#f4e8d8", "#c7512c", "#2a9d8f", "#264653", "#c7512c", "#e0d0b8"],
["Pastel", "#fdf6ec", "#f9a8d4", "#93c5fd", "#374151", "#f472b6", "#fde68a"],
["Monocromo", "#111111", "#ffffff", "#737373", "#fafafa", "#262626", "#404040"],
["Arco-íris", "#160b2e", "#ff595e", "#ffca3a", "#ffffff", "#6a4c93", "#3b2a5d"],
["Meia-noite", "#050914", "#60a5fa", "#c084fc", "#eff6ff", "#1d4ed8", "#1e293b"],
["Amanhecer", "#fff4e0", "#f59e0b", "#f472b6", "#451a03", "#d97706", "#fde68a"],
["Esmeralda", "#022c22", "#10b981", "#6ee7b7", "#ecfdf5", "#059669", "#064e3b"],
["Rubi", "#2b0208", "#e11d48", "#fb7185", "#fff1f2", "#be123c", "#4c0519"],
["Safira", "#020b2b", "#2563eb", "#93c5fd", "#eff6ff", "#1d4ed8", "#172554"],
["Âmbar", "#241a02", "#f59e0b", "#fcd34d", "#fffbeb", "#d97706", "#451a03"],
["Quartzo rosa", "#fdf0f3", "#e11d63", "#f9a8d4", "#500724", "#db2777", "#fbcfe8"],
["Obsidiana", "#0a0a0f", "#8b5cf6", "#22d3ee", "#f5f3ff", "#1f1f2e", "#2e2e3e"],
["Mármore", "#f7f7f5", "#78716c", "#d6d3d1", "#1c1917", "#44403c", "#e7e5e4"],
["Madeira", "#201409", "#b07d4f", "#d9a05b", "#fef3c7", "#7c4a21", "#451a03"],
["Metal", "#14171a", "#9aa7b1", "#e2e8f0", "#f8fafc", "#334155", "#2f3a44"],
["Vidro fosco", "#101820", "#7dd3fc", "#c4b5fd", "#f8fafc", "#1e293b", "#334155"]
];
const MODEL_NAMES = ["Padaria","Pôr do sol","Maré","Estúdio","Bar","Palco","Brechó","Piscina","Cósmico","Algodão-doce","Barbearia","Academia","Salão","Clínica","Imobiliária","Advocacia","Restaurante","Delivery","Loja","Moda","Beleza","Música","Podcast","Igreja","Escola","Curso","Coach","Fotografia","Casamento","Pet","Oficina","Viagem","Hotel","Café","Vinho","Cerveja","Burger","Pizza","Sushi","Açaí","Doces","Florista","Joias","Relógios","Tênis","Games","Tech","Finanças"];
const MODEL_OVERRIDES: Record<string,[string,string,string,string,string,string]> = {
"Padaria":["#f7f7f5","#1d4ed8","#93c5fd","#111827","#ffffff","#1d4ed8"],
"Pôr do sol":["#f97316","#ffffff","#fde68a","#ffffff","#ffffff","#ea580c"],
"Maré":["#0e7490","#ffffff","#fdba74","#ffffff","#fff7ed","#f97316"],
"Estúdio":["#111827","#e5e7eb","#9ca3af","#f9fafb","#374151","#4b5563"],
"Bar":["#3b2416","#f59e0b","#fde68a","#fffbeb","#ffffff","#92400e"],
"Palco":["#7f1d1d","#ffffff","#fca5a5","#ffffff","#dc2626","#991b1b"],
"Brechó":["#92400e","#fef3c7","#fde68a","#fffbeb","#fef3c7","#78350f"],
"Piscina":["#06b6d4","#ffffff","#a5f3fc","#ffffff","#ffffff","#0891b2"],
"Cósmico":["#2e1065","#c4b5fd","#f0abfc","#ffffff","#4c1d95","#a78bfa"],
"Algodão-doce":["#f9a8d4","#ffffff","#bfdbfe","#ffffff","#ffffff","#93c5fd"],
};
const HEADER_LAYOUTS = ["classic-minimal","inline-minimal","cover-minimal","band","portrait","name-on-photo","name-above"] as const;
const BUTTON_STYLES = [
 {fill:"outline",border:"smooth",shadow:"none",corner:14,shape:"outline"},
 {fill:"solid",border:"smooth",shadow:"soft",corner:999,shape:"pill"},
 {fill:"solid",border:"torn",shadow:"soft",corner:6,shape:"rounded"},
 {fill:"solid",border:"smooth",shadow:"none",corner:6,shape:"rounded"},
 {fill:"glass",border:"smooth",shadow:"soft",corner:22,shape:"glass"},
 {fill:"solid",border:"smooth",shadow:"hard",corner:14,shape:"shadow"},
 {fill:"solid",border:"torn",shadow:"none",corner:0,shape:"square"},
 {fill:"solid",border:"wave",shadow:"soft",corner:22,shape:"rounded"},
] as const;
const presets = MODEL_ROWS.map((row,index) => {
  const name = MODEL_NAMES[index];
  const [backgroundColor, accent, accent2, textColor, buttonColor, borderColor] = MODEL_OVERRIDES[name] ?? row.slice(1);
  const pair = TYPE_PAIRS[index % TYPE_PAIRS.length];
  const btn = BUTTON_STYLES[index % BUTTON_STYLES.length];
  return {
  name, hint: name, swatches: [backgroundColor, accent, accent2] as [string,string,string],
  preview: { backgroundColor, gradientEnd: borderColor, textColor, buttonColor, accent, fill: btn.fill, border: btn.border, corner: btn.corner },
  settings: { backgroundType: "linear" as const, backgroundColor, gradientStart: backgroundColor, gradientEnd: borderColor,
    gradientDirection: 160, brightness: 0.2, accent, accent2, textColor, buttonColor, borderColor,
    highlightColor: accent2, transparency: btn.fill==="glass"?0.35:0.08, blur: 10, cardStyle: btn.fill==="glass"?"glass" as const:btn.fill==="outline"?"outline" as const:"solid" as const,
    fontFamily: pair.textFont, nameFontFamily: pair.nameFont, headerLayout: HEADER_LAYOUTS[index % HEADER_LAYOUTS.length],
    buttonFill: btn.fill, buttonBorderStyle: btn.border, buttonShadowLevel: btn.shadow, buttonShadow: btn.shadow!=="none",
    buttonCornerRadius: btn.corner, buttonShape: btn.shape, buttonSize: index%3===0?"large" as const:"medium" as const,
    buttonTextColor: buttonColor==="#ffffff"?"#111827":"#ffffff", secondaryTextColor: accent2 },
  };
});


// Paletas prontas (cores amostradas do print Orion): nome, fundo, nome, bio, botão, barra interna.
type PaletteRow = [string,string,string,string,string,string];
const DARK_PALETTES: PaletteRow[] = [
["Meia-noite","#0b0b0f","#f5f5f7","#83838b","#ffffff","#17171f"],["Vinho","#1a0714","#fdf2f8","#b187a1","#ec4899","#2b0f22"],
["Oceano","#06121f","#eff8ff","#7fa6c9","#3b82f6","#0e2136"],["Âmbar","#140f04","#fffbeb","#b8a06a","#f59e0b","#241b0a"],
["Grafite","#16181d","#f3f4f6","#8b9099","#e5e7eb","#22252c"],["Violeta","#120b1f","#f5f3ff","#a78bca","#a855f7","#1e1233"],
["Rosa","#170a10","#fff1f2","#c48a9b","#f43f5e","#26111c"],["Esmeralda","#04140f","#ecfdf5","#6fae97","#10b981","#0b221a"],
["Preto e branco","#000000","#ffffff","#8a8a8a","#ffffff","#141414"],["Floresta","#0b1a12","#f0fdf4","#7fb08c","#4ade80","#13291d"],
["Safira","#020b2b","#eff6ff","#7d9cc9","#2563eb","#0b1a3d"],["Rubi","#1c050c","#fff1f2","#c47d8d","#e11d48","#2b0a14"],
["Neon noturno","#050510","#ffffff","#67c7bd","#f15bb5","#111126"],["Café","#170d06","#fffbeb","#b89a6a","#d97706","#26180b"]];
const LIGHT_PALETTES: PaletteRow[] = [
["Branco puro","#ffffff","#111111","#8a8a8a","#111111","#f0f0f0"],["Bege areia","#f5efe4","#292524","#9a8b7a","#92400e","#e9dfcd"],
["Lilás suave","#f3efff","#2e1065","#9b8ac9","#7c3aed","#e3d9ff"],["Azul céu","#e8f4ff","#082f49","#6f9fc4","#0284c7","#cfe8ff"],
["Verde menta","#e6fff4","#022c22","#5da88f","#059669","#c8f5e2"],["Pêssego","#fff1e6","#431407","#c48a6a","#ea580c","#ffe0c7"],
["Lavanda","#efeaff","#2e1065","#9b8ac9","#7c3aed","#ddd0ff"],["Coral","#fff0ec","#4c0519","#c47d8d","#e11d48","#ffd9d2"],
["Turquesa","#e0fffa","#042f2e","#5da8a0","#0d9488","#bff5ec"],["Pastel","#fdf6ec","#374151","#b89a8a","#f472b6","#f5e6d3"],
["Gelo","#eaf6ff","#082f49","#6f9fc4","#0284c7","#d3ecff"]];

function DragHandle({ index }: { index: number }) {
  return <button type="button" draggable className="drag-handle" aria-label="Arraste para reordenar" onDragStart={event => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(index)); }}><GripVertical size={15} /></button>;
}


function ButtonOptionGroup<T extends string | number>({ title, value, options, onChange }: {
  title: string; value: T;
  options: Array<{ value: T; label: string; hint?: string; previewClass: string }>;
  onChange: (value: T) => void;
}) {
  return <fieldset className="button-option-group">
    <legend>{title}</legend>
    <div className="button-option-grid">
      {options.map(option => <button key={String(option.value)} type="button"
        className={`button-option-card ${value === option.value ? "selected" : ""}`}
        aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
        {option.previewClass.startsWith("header-")
          ? <span className={`header-mini ${option.previewClass}`} aria-hidden="true"><i className="hm-cover" /><i className="hm-avatar" /><i className="hm-name" /><i className="hm-bio" /><i className="hm-button" /></span>
          : <span className={`button-option-preview ${option.previewClass}`} aria-hidden="true"><i /></span>}
        <strong>{option.label}</strong>{option.hint && <small>{option.hint}</small>}
      </button>)}
    </div>
  </fieldset>;
}

export function AppearanceEditor({ pageId, config, setConfig, images }: { pageId: string; config: PresellConfig; setConfig: ConfigSetter; images: ImageRecord[] }) {
  const confirm = useConfirm();
  const [tab, setTab] = useState<"models" | "colors" | "header" | "buttons">("models");
  const [search, setSearch] = useState("");
  const [paletteTab, setPaletteTab] = useState<"dark" | "light">("dark");
  const paletteCarousel = useRef<HTMLDivElement>(null);
  const appearance = config.appearance;
  const update = <K extends keyof PresellConfig["appearance"]>(key: K, value: PresellConfig["appearance"][K]) => setConfig(current => ({ ...current, appearance: { ...current.appearance, [key]: value } }));
  const applyPreset = async (preset: typeof presets[number]) => {
    if (!await confirm(`Aplicar o modelo ${preset.name}? A aparência atual (cores, fontes, botões, cabeçalho e fundo) é trocada pela do modelo. Seu perfil e seus blocos continuam como estão. Nada vai ao ar até você salvar.`)) return;
    setConfig(current => ({ ...current, appearance: { ...current.appearance, ...preset.settings, modelName: preset.name } }));
    toast.success(`Tema ${preset.name} aplicado.`);
  };

  const applyPalette = ([name, backgroundColor, textColor, secondaryTextColor, buttonColor]: PaletteRow) =>
    setConfig(current => ({ ...current, appearance: { ...current.appearance, modelName: `Paleta ${name}`,
      backgroundType: "solid", backgroundColor, gradientStart: backgroundColor, gradientEnd: backgroundColor,
      textColor, secondaryTextColor, accent: buttonColor, accent2: secondaryTextColor, buttonColor,
      buttonTextColor: buttonColor === "#ffffff" ? "#111111" : "#ffffff", borderColor: secondaryTextColor, highlightColor: buttonColor } }));
  const visibleModels = presets.filter(m => m.name.toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <div className="appearance-tabs" role="tablist" aria-label="Aparência">
      {([["models", "Modelos"], ["colors", "Cores e fundo"], ["header", "Cabeçalho e texto"], ["buttons", "Botões"]] as const).map(([id, label]) =>
        <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>{label}</button>)}
    </div>
    {tab === "models" && <Group title="Modelos" description="48 pontos de partida completos: cores, fontes, botões, cabeçalho e fundo. Seu perfil e seus blocos não mudam.">
      <Field label="Buscar modelo" value={search} maxLength={80} placeholder="Buscar modelo..." onChange={setSearch} />
      <div className="model-grid-wrap">
        <div className="model-grid">{visibleModels.map(preset => <button key={preset.name} type="button" className={`model-card ${appearance.modelName === preset.name ? "selected" : ""}`} aria-pressed={appearance.modelName === preset.name} onClick={() => applyPreset(preset)}>
          <span className="model-mini" style={{background:`linear-gradient(180deg, ${preset.preview.backgroundColor}, ${preset.preview.gradientEnd})`}} aria-hidden="true">
            <i className="model-avatar" style={{borderColor:preset.preview.textColor}} />
            <i className="model-name-line" style={{backgroundColor:preset.preview.textColor}} />
            <i className="model-bio-line" style={{backgroundColor:preset.preview.accent}} />
            {[0,1,2].map(i=><i key={i} className={`model-button model-${preset.preview.border}`} style={{borderRadius:preset.preview.corner,backgroundColor:preset.preview.fill==="outline"?"transparent":preset.preview.buttonColor,border:`2px solid ${preset.preview.fill==="outline"?preset.preview.accent:preset.preview.buttonColor}`,opacity:preset.preview.fill==="glass"?.75:1}}><b style={{backgroundColor:preset.preview.fill==="outline"?preset.preview.accent:"#111827"}} /></i>)}
          </span>
          <span className="model-card-name">{preset.name}{appearance.modelName===preset.name && <Check size={15}/>}</span>
        </button>)}</div>
      </div>
      {visibleModels.length === 0 && <p className="field-help">Nenhum modelo com esse nome.</p>}
    </Group>}
    {tab === "colors" && <Group title="Paleta" description="A base de cores da página. O que você ajustar em Ajuste fino fica por cima dela.">
      <div className="palette-tabs" role="tablist" aria-label="Paletas">
        <button type="button" role="tab" aria-selected={paletteTab === "dark"} className={paletteTab === "dark" ? "active" : ""} onClick={() => setPaletteTab("dark")}>Escuras (14)</button>
        <button type="button" role="tab" aria-selected={paletteTab === "light"} className={paletteTab === "light" ? "active" : ""} onClick={() => setPaletteTab("light")}>Claras (11)</button>
      </div>
      <div className="palette-carousel-wrap">
        <div className="palette-carousel" ref={paletteCarousel}>
          {(paletteTab === "dark" ? DARK_PALETTES : LIGHT_PALETTES).map(row => {
            const [name, bg, text, muted, button, bar] = row;
            const selected = appearance.modelName === `Paleta ${name}`;
            return <button key={name} type="button" className={`palette-card ${selected ? "selected" : ""}`} aria-pressed={selected} onClick={() => applyPalette(row)}>
              <span className="palette-mini" style={{ backgroundColor: bg }} aria-hidden="true">
                <i className="palette-line palette-line-name" style={{ backgroundColor: text }} />
                <i className="palette-line palette-line-bio" style={{ backgroundColor: muted }} />
                <i className="palette-bar" style={{ backgroundColor: bar }} />
                <i className="palette-button" style={{ backgroundColor: button }} />
              </span>
              <span className="palette-name">{name}{selected && <Check size={15} aria-label="Selecionada" />}</span>
            </button>;
          })}
        </div>
        <button type="button" className="palette-next" aria-label="Próximos" onClick={() => paletteCarousel.current?.scrollBy({ left: 360, behavior: "smooth" })}><ChevronRight size={20} /></button>
      </div>
    </Group>}
    {tab === "colors" && <><Group title="Ajuste fino — cores e fundo" description="Defina um fundo sólido, gradiente, radial ou uma imagem sua.">
      <div className="editor-fields-grid">
        <SelectField label="Tipo de fundo" value={appearance.backgroundType} options={[
          { value: "solid", label: "Cor sólida" }, { value: "linear", label: "Gradiente linear" }, { value: "radial", label: "Gradiente radial" }, { value: "image", label: "Imagem de fundo" }, { value: "video", label: "Vídeo de fundo" },
        ]} onChange={backgroundType => update("backgroundType", backgroundType)} />
        <ColorField label="Cor de fundo" value={appearance.backgroundColor} onChange={backgroundColor => update("backgroundColor", backgroundColor)} />
        {(appearance.backgroundType === "linear" || appearance.backgroundType === "radial") && <>
          <ColorField label="Início do gradiente" value={appearance.gradientStart} onChange={gradientStart => update("gradientStart", gradientStart)} />
          <ColorField label="Fim do gradiente" value={appearance.gradientEnd} onChange={gradientEnd => update("gradientEnd", gradientEnd)} />
          {/* Direção só no linear: no radial o ângulo é ignorado (o centro é
              fixo em 50% 50% na página pública), então o slider confundia. */}
          {appearance.backgroundType === "linear" && <RangeField label="Direção do gradiente" value={appearance.gradientDirection} min={0} max={360} onChange={gradientDirection => update("gradientDirection", gradientDirection)} unit="°" />}
        </>}
        <ColorField label="Destaque" value={appearance.accent} onChange={accent => update("accent", accent)} />
        <ColorField label="Sobre o destaque" value={appearance.accent2} onChange={accent2 => update("accent2", accent2)} />
        <ColorField label="Texto" value={appearance.textColor} onChange={textColor => update("textColor", textColor)} />
        <ColorField label="Fundo do botão" value={appearance.buttonColor} onChange={buttonColor => update("buttonColor", buttonColor)} />
        <ColorField label="Cor de borda" value={appearance.borderColor} onChange={borderColor => update("borderColor", borderColor)} />
        <ColorField label="Cor global dos destaques" value={appearance.highlightColor} onChange={highlightColor => update("highlightColor", highlightColor)} />
        <ColorField label="Texto apagado" value={appearance.secondaryTextColor} onChange={secondaryTextColor => update("secondaryTextColor", secondaryTextColor)} />
        <ColorField label="Texto do botão" value={appearance.buttonTextColor} onChange={buttonTextColor => update("buttonTextColor", buttonTextColor)} />
        <ColorField label="Selo de verificado" value={appearance.verifiedColor} onChange={verifiedColor => update("verifiedColor", verifiedColor)} />
      </div>
      <p className="field-help">A cor global é aplicada aos botões e às bordas de destaque com herança ativada; os demais mantêm suas cores individuais.</p>
      {appearance.backgroundType === "image" && <>
        <MediaPicker
          pageId={pageId}
          label="Imagem de fundo"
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
      {appearance.backgroundType === "video" && <div className="editor-fields-grid">
        <Field label="Vídeo de fundo (URL MP4/WebM)" value={appearance.backgroundVideoUrl} maxLength={2048} placeholder="https://.../fundo.mp4" onChange={backgroundVideoUrl => update("backgroundVideoUrl", backgroundVideoUrl)} help="Toca mudo, em loop, atrás do conteúdo." />
        <RangeField label="Desfoque" value={appearance.backgroundBlur} min={0} max={40} onChange={backgroundBlur => update("backgroundBlur", backgroundBlur)} unit="px" />
        <RangeField label="Escurecer" value={appearance.backgroundDarken} min={0} max={100} onChange={backgroundDarken => update("backgroundDarken", backgroundDarken)} unit="%" />
      </div>}
    </Group>
    <Group title="Efeitos e superfícies" description="Ajustes leves que mantêm o texto legível em qualquer tema.">
      <div className="editor-fields-grid">
        <SelectField label="Estilo dos painéis" value={appearance.cardStyle} options={[{ value: "glass", label: "Vidro suave" }, { value: "solid", label: "Sólido" }, { value: "outline", label: "Contorno" }]} onChange={cardStyle => update("cardStyle", cardStyle)} />
        <RangeField label="Brilho de fundo" value={appearance.glow} min={0} max={60} onChange={glow => update("glow", glow)} unit="px" />
        <RangeField label="Sombra" value={appearance.shadow} min={0} max={60} onChange={shadow => update("shadow", shadow)} unit="px" />
        <RangeField label="Transparência dos painéis" value={appearance.transparency} min={0} max={1} step={0.01} onChange={transparency => update("transparency", transparency)} />
        <RangeField label="Desfoque do brilho" value={appearance.blur} min={0} max={40} onChange={blur => update("blur", blur)} unit="px" />
        <RangeField label="Brilho de borda" value={appearance.borderGlow} min={0} max={40} onChange={borderGlow => update("borderGlow", borderGlow)} unit="px" />
        <RangeField label="Opacidade do pano de fundo" value={appearance.opacity} min={0.25} max={1} step={0.01} onChange={opacity => update("opacity", opacity)} />
        <Toggle label="Transições suaves" checked={appearance.transitions} onChange={transitions => update("transitions", transitions)} />
      </div>
      <p className="field-help">A opacidade e a transparência são aplicadas às superfícies de fundo, sem reduzir a leitura do texto.</p>
    </Group>
    </>}
    {tab === "header" && <Group title="Cabeçalho e texto" description="Layout do topo, capa, foto, fontes e tamanhos.">
      <div className="button-options-layout header-options-layout">
        <ButtonOptionGroup title="Layout" value={appearance.headerLayout} options={[
          { value: "classic-minimal", label: "Clássico Minimal", previewClass: "header-classic-minimal" },
          { value: "inline-minimal", label: "Em linha Minimal", previewClass: "header-inline-minimal" },
          { value: "cover-minimal", label: "Capa Minimal", previewClass: "header-cover-minimal" },
          { value: "band", label: "Faixa", previewClass: "header-band" },
          { value: "portrait", label: "Retrato", previewClass: "header-portrait" },
          { value: "name-on-photo", label: "Nome na foto", previewClass: "header-name-on-photo" },
          { value: "name-above", label: "Nome acima", previewClass: "header-name-above" },
        ]} onChange={headerLayout => update("headerLayout", headerLayout)} />
        <ButtonOptionGroup title="Formato da foto" value={config.profile.avatar.shape} options={[
          { value: "circle", label: "Círculo", previewClass: "photo-circle" },
          { value: "square", label: "Quadrado", previewClass: "photo-square" },
          { value: "oval", label: "Oval", previewClass: "photo-oval" },
          { value: "arch", label: "Arco", previewClass: "photo-arch" },
          { value: "ring", label: "Anel", previewClass: "photo-ring" },
          { value: "portrait", label: "Retrato", previewClass: "photo-portrait" },
        ]} onChange={shape => setConfig(c => ({ ...c, profile: { ...c.profile, avatar: { ...c.profile.avatar, shape } } }))} />
      </div>
      <div className="typography-block">
        <h4>Tipografia</h4>
        <p>A fonte do nome e a do texto.</p>
        <h5>Pares prontos</h5>
        <p>Cada um é a fonte do nome e a do texto. O visitante baixa só as que você escolher.</p>
        <div className="type-pairs">
          {TYPE_PAIRS.map(pair => {
            const selected = appearance.nameFontFamily === pair.nameFont && appearance.fontFamily === pair.textFont;
            return <button key={pair.name} type="button" className={`type-pair-card ${selected ? "selected" : ""}`} aria-pressed={selected}
              onClick={() => setConfig(c => ({ ...c, appearance: { ...c.appearance, nameFontFamily: pair.nameFont, fontFamily: pair.textFont } }))}>
              {selected && <Check className="type-pair-check" size={16} aria-label="Selecionado" />}
              <span className="type-pair-name" style={{ fontFamily: fontStack(pair.nameFont), fontWeight: pair.weight ?? 700, textTransform: pair.uppercase ? "uppercase" : undefined }}>Seu nome aqui</span>
              <span className="type-pair-text" style={{ fontFamily: fontStack(pair.textFont) }}>O texto da sua página</span>
              <strong>{pair.name}</strong><small>{pair.hint}</small>
            </button>;
          })}
        </div>
      </div>
      <div className="editor-fields-grid">
        {(appearance.headerLayout === "cover" || appearance.headerLayout === "cover-minimal" || appearance.headerLayout === "band") && <Field label="Foto de capa (URL HTTPS)" value={appearance.coverUrl} maxLength={2048} placeholder="https://.../capa.jpg" onChange={coverUrl => update("coverUrl", coverUrl)} />}
        <RangeField label="Tamanho da foto de perfil" value={config.profile.avatar.size} min={48} max={220}
          onChange={size => setConfig(c => ({ ...c, profile: { ...c.profile, avatar: { ...c.profile.avatar, size } } }))} unit="px" />
        <SelectField label="Fonte do nome" value={appearance.nameFontFamily} options={fontOptions} onChange={nameFontFamily => update("nameFontFamily", nameFontFamily)} />
        <SelectField label="Fonte do texto" value={appearance.fontFamily} options={fontOptions} onChange={fontFamily => update("fontFamily", fontFamily)} />
        <SelectField label="Tamanho do nome" value={appearance.nameFontSize} options={[
          { value: "small", label: "Pequeno" }, { value: "medium", label: "Médio" }, { value: "large", label: "Grande" },
        ]} onChange={nameFontSize => update("nameFontSize", nameFontSize)} />
        <SelectField label="Tamanho do texto" value={appearance.textFontSize} options={[
          { value: "small", label: "Pequeno" }, { value: "medium", label: "Médio" }, { value: "large", label: "Grande" },
        ]} onChange={textFontSize => update("textFontSize", textFontSize)} />
        <Toggle label="Nome em negrito" checked={appearance.nameBold} onChange={nameBold => update("nameBold", nameBold)} />
        <Toggle label="Nome em caixa alta" checked={appearance.nameUppercase} onChange={nameUppercase => update("nameUppercase", nameUppercase)} />
        <ColorField label="Cor do nome" value={config.textStyles.name.color} onChange={color => setConfig(c => ({ ...c, textStyles: { ...c.textStyles, name: { ...c.textStyles.name, color } } }))} />
        <Toggle label="Selo de verificado ao lado do nome" checked={config.profile.showVerified}
          onChange={showVerified => setConfig(c => ({ ...c, profile: { ...c.profile, showVerified } }))} />
        <Toggle label="Rodapé LinkMach · MachBox" checked={appearance.showMachBoxSeal} onChange={showMachBoxSeal => update("showMachBoxSeal", showMachBoxSeal)} />
      </div>
      <p className="field-help">Mostrar nome, bio e redes fica em Layout → Visibilidade das seções.</p>
    </Group>}
    {tab === "buttons" && <Group title="Botões" description="O estilo de todos os botões da página. Cada botão ainda tem layout e animação próprios.">
      <div className="button-options-layout">
        <ButtonOptionGroup title="Preenchimento" value={appearance.buttonFill} options={[
          { value: "solid", label: "Sólido", previewClass: "fill-solid" },
          { value: "outline", label: "Contorno", previewClass: "fill-outline" },
          { value: "glass", label: "Vidro", previewClass: "fill-glass" },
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
        <ButtonOptionGroup title="Cantos" value={appearance.buttonCornerRadius} options={[
          { value: 0, label: "Reto", hint: "0px", previewClass: "corner-0" },
          { value: 6, label: "Leve", hint: "6px", previewClass: "corner-6" },
          { value: 14, label: "Arredondado", hint: "14px", previewClass: "corner-14" },
          { value: 22, label: "Suave", hint: "22px", previewClass: "corner-22" },
          { value: 999, label: "Pílula", hint: "999px", previewClass: "corner-999" },
        ]} onChange={buttonCornerRadius => setConfig(current => ({ ...current, appearance: { ...current.appearance, buttonCornerRadius, buttonShape: current.appearance.buttonFill !== "solid" ? current.appearance.buttonShape : buttonCornerRadius === 999 ? "pill" : buttonCornerRadius === 0 ? "square" : "rounded" } }))} />
        <ButtonOptionGroup title="Texto do botão" value={appearance.buttonTextAlign} options={[
          { value: "auto", label: "Automático", previewClass: "text-auto" },
          { value: "center", label: "Centro", previewClass: "text-center" },
          { value: "left", label: "Esquerda", previewClass: "text-left" },
        ]} onChange={buttonTextAlign => update("buttonTextAlign", buttonTextAlign)} />
      </div>
      <div className="editor-fields-grid">
        <SelectField label="Largura" value={appearance.buttonWidth} options={[
          { value: "full", label: "Total" }, { value: "auto", label: "Ajustada ao texto" },
        ]} onChange={buttonWidth => update("buttonWidth", buttonWidth)} />
        <SelectField label="Espaçamento entre blocos" value={appearance.blockSpacing} options={[
          { value: "compact", label: "Compacto" }, { value: "normal", label: "Normal" }, { value: "wide", label: "Amplo" },
        ]} onChange={blockSpacing => update("blockSpacing", blockSpacing)} />
        <SelectField label="Entrada dos blocos" value={appearance.blockEntry} options={[
          { value: "none", label: "Sem animação" }, { value: "rise", label: "Subir suave" },
          { value: "fade", label: "Aparecer" }, { value: "stagger", label: "Um a um" },
        ]} onChange={blockEntry => update("blockEntry", blockEntry)} />
        <Toggle label="Seta no botão" checked={appearance.buttonArrow} onChange={buttonArrow => update("buttonArrow", buttonArrow)} />
        <ColorField label="Cor da sombra" value={appearance.buttonShadowColor} onChange={buttonShadowColor => update("buttonShadowColor", buttonShadowColor)} />
        <Toggle label="Texto em caixa alta" checked={appearance.buttonUppercase} onChange={buttonUppercase => update("buttonUppercase", buttonUppercase)} />
        <Toggle label="Brilho nos botões" checked={appearance.buttonShine} onChange={buttonShine => update("buttonShine", buttonShine)} />
      </div>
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
      <div className="visibility-grid">{visibilityKeys.map(key => <Toggle key={key} label={sectionTitles[key]} checked={isSectionEffectivelyVisible(key)} onChange={checked => setSectionVisible(key, checked)} />)}</div>
    </Group>
    <Group title="Ordem e posição" description="Arraste o controle de pegada ou use as setas para mover seções. A ordem aparece também na prévia.">
      <div className="section-order-list">{layout.sectionOrder.map((key, index) => <div key={`${key}-${index}`} className={`section-order-row ${dragOver === index ? "drag-over" : ""}`} onDragOver={event => { event.preventDefault(); setDragOver(index); }} onDragLeave={() => setDragOver(null)} onDrop={event => { event.preventDefault(); setDragOver(null); const from = Number(event.dataTransfer.getData("text/plain")); if (Number.isInteger(from)) reorder(from, index); }}>
        <DragHandle index={index} /><span>{index + 1}</span><strong>{sectionTitles[key]}</strong><span className={isSectionEffectivelyVisible(key) ? "order-visible" : "order-hidden"}>{isSectionEffectivelyVisible(key) ? "Visível" : "Oculta"}</span><ReorderButtons canMoveUp={index > 0} canMoveDown={index < layout.sectionOrder.length - 1} onMoveUp={() => reorder(index, index - 1)} onMoveDown={() => reorder(index, index + 1)} />
      </div>)}</div>
    </Group>
  </>;
}
