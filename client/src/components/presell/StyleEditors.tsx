import { useState } from "react";
import { GripVertical } from "lucide-react";
import { toast } from "sonner";
import type { PresellConfig } from "@shared/presell";
import { ColorField, Field, Group, RangeField, ReorderButtons, SelectField, Toggle } from "./EditorControls";
import { MediaPicker } from "./MediaPicker";
import { useConfirm } from "../ui/confirm-dialog";
import { moveItem, sectionTitles, type ConfigSetter } from "./editor-utils";

type ImageRecord = { id: string; imageUrl: string; fileName: string; fileSize: number };

type AppearancePreset = Pick<PresellConfig["appearance"], "backgroundType" | "backgroundColor" | "gradientStart" | "gradientEnd" | "gradientDirection" | "brightness" | "accent" | "accent2" | "textColor" | "buttonColor" | "borderColor" | "highlightColor" | "transparency" | "blur" | "cardStyle" | "fontFamily">;
const presets: Array<{ name: string; hint: string; swatches: [string, string, string]; settings: AppearancePreset }> = [
  { name: "Midnight Blue", hint: "Secret Ly · azul elétrico e violeta", swatches: ["#09090B", "#6366F1", "#8B5CF6"], settings: { backgroundType: "radial", backgroundColor: "#09090B", gradientStart: "#09090B", gradientEnd: "#18181D", gradientDirection: 135, brightness: 0.24, accent: "#6366F1", accent2: "#8B5CF6", textColor: "#FFFFFF", buttonColor: "#6366F1", borderColor: "#27272A", highlightColor: "#E4E4E7", transparency: 0.08, blur: 10, cardStyle: "glass", fontFamily: "DM Sans" } },
  { name: "Oceano", hint: "Azul profundo e menta", swatches: ["#071720", "#65d5cb", "#6aa8fa"], settings: { backgroundType: "radial", backgroundColor: "#071720", gradientStart: "#071720", gradientEnd: "#143a49", gradientDirection: 135, brightness: 0.26, accent: "#65d5cb", accent2: "#6aa8fa", textColor: "#f1fbfc", buttonColor: "#65d5cb", borderColor: "#3a6671", highlightColor: "#a8e9e3", transparency: 0.08, blur: 12, cardStyle: "glass", fontFamily: "Manrope" } },
  { name: "Terracota", hint: "Calor, energia e contraste", swatches: ["#20120e", "#ffb36b", "#f57369"], settings: { backgroundType: "linear", backgroundColor: "#20120e", gradientStart: "#20120e", gradientEnd: "#42221b", gradientDirection: 155, brightness: 0.18, accent: "#ffb36b", accent2: "#f57369", textColor: "#fff6ef", buttonColor: "#ffb36b", borderColor: "#785244", highlightColor: "#fbd2b2", transparency: 0.1, blur: 8, cardStyle: "solid", fontFamily: "DM Sans" } },
  { name: "Editorial", hint: "Minimalismo alto contraste", swatches: ["#151516", "#e4dcae", "#c4c1bd"], settings: { backgroundType: "solid", backgroundColor: "#151516", gradientStart: "#151516", gradientEnd: "#2a2928", gradientDirection: 90, brightness: 0.12, accent: "#e4dcae", accent2: "#c4c1bd", textColor: "#faf8f2", buttonColor: "#e4dcae", borderColor: "#67635c", highlightColor: "#e9e3ca", transparency: 0.06, blur: 5, cardStyle: "outline", fontFamily: "serif" } },
];

function DragHandle({ index }: { index: number }) {
  return <button type="button" draggable className="drag-handle" aria-label="Arraste para reordenar" onDragStart={event => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(index)); }}><GripVertical size={15} /></button>;
}

export function AppearanceEditor({ pageId, config, setConfig, images }: { pageId: string; config: PresellConfig; setConfig: ConfigSetter; images: ImageRecord[] }) {
  const confirm = useConfirm();
  const appearance = config.appearance;
  const update = <K extends keyof PresellConfig["appearance"]>(key: K, value: PresellConfig["appearance"][K]) => setConfig(current => ({ ...current, appearance: { ...current.appearance, [key]: value } }));
  const applyPreset = async (preset: typeof presets[number]) => {
    if (!await confirm(`Aplicar o tema “${preset.name}”? Isso altera cores, fundo, painel e fonte global; preserva o conteúdo e qualquer estilo de texto definido localmente.`)) return;
    setConfig(current => ({ ...current, appearance: { ...current.appearance, ...preset.settings } }));
    toast.success(`Tema ${preset.name} aplicado.`);
  };
  return <>
    <Group title="Temas iniciais" description="Cada tema pode ser personalizado depois; não altera conteúdo nem links.">
      <div className="theme-presets">{presets.map(preset => <button key={preset.name} type="button" className="theme-preset" onClick={() => applyPreset(preset)}>
        <span className="theme-swatches">{preset.swatches.map(color => <i key={color} style={{ backgroundColor: color }} />)}</span><strong>{preset.name}</strong><small>{preset.hint}</small>
      </button>)}</div>
    </Group>
    <Group title="Fundo e cores" description="Defina um fundo sólido, gradiente, radial ou uma imagem sua.">
      <div className="editor-fields-grid">
        <SelectField label="Tipo de fundo" value={appearance.backgroundType} options={[
          { value: "solid", label: "Cor sólida" }, { value: "linear", label: "Gradiente linear" }, { value: "radial", label: "Gradiente radial" }, { value: "image", label: "Imagem de fundo" },
        ]} onChange={backgroundType => update("backgroundType", backgroundType)} />
        <ColorField label="Cor de fundo" value={appearance.backgroundColor} onChange={backgroundColor => update("backgroundColor", backgroundColor)} />
        {(appearance.backgroundType === "linear" || appearance.backgroundType === "radial") && <>
          <ColorField label="Início do gradiente" value={appearance.gradientStart} onChange={gradientStart => update("gradientStart", gradientStart)} />
          <ColorField label="Fim do gradiente" value={appearance.gradientEnd} onChange={gradientEnd => update("gradientEnd", gradientEnd)} />
          {/* Direção só no linear: no radial o ângulo é ignorado (o centro é
              fixo em 50% 50% na página pública), então o slider confundia. */}
          {appearance.backgroundType === "linear" && <RangeField label="Direção do gradiente" value={appearance.gradientDirection} min={0} max={360} onChange={gradientDirection => update("gradientDirection", gradientDirection)} unit="°" />}
        </>}
        <ColorField label="Cor de destaque" value={appearance.accent} onChange={accent => update("accent", accent)} />
        <ColorField label="Cor complementar" value={appearance.accent2} onChange={accent2 => update("accent2", accent2)} />
        <ColorField label="Cor do texto" value={appearance.textColor} onChange={textColor => update("textColor", textColor)} />
        <ColorField label="Cor global dos botões" value={appearance.buttonColor} onChange={buttonColor => update("buttonColor", buttonColor)} />
        <ColorField label="Cor de borda" value={appearance.borderColor} onChange={borderColor => update("borderColor", borderColor)} />
        <ColorField label="Cor global dos destaques" value={appearance.highlightColor} onChange={highlightColor => update("highlightColor", highlightColor)} />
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
        <RangeField label="Escurecimento da imagem" value={appearance.brightness} min={0} max={1} step={0.01} onChange={brightness => update("brightness", brightness)} />
      </>}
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
    <Group title="Fonte global" description="Cada texto pode herdar esta família ou conservar sua própria fonte. Tamanho, peso, alinhamento, altura de linha e margens continuam independentes por texto.">
      <div className="editor-fields-grid">
        <SelectField label="Família tipográfica" value={appearance.fontFamily} options={[{ value: "DM Sans", label: "DM Sans" }, { value: "Manrope", label: "Manrope" }, { value: "system-ui", label: "Sistema" }, { value: "serif", label: "Serifada" }]} onChange={fontFamily => update("fontFamily", fontFamily)} />
      </div>
    </Group>
    {/* "Restaurar tema padrão" foi removido: aplicar o preset Midnight Blue
        acima faz exatamente isso, sem um segundo botão para a mesma ação. */}
  </>;
}

export function LayoutEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const layoutPresets: Array<{ name: string; hint: string; values: Pick<PresellConfig["layout"], "sectionOrder" | "maxWidth" | "margin" | "padding" | "spacingVertical" | "spacingHorizontal" | "alignment" | "buttonPosition" | "highlightColumns" | "highlightAspect"> }> = [
    { name: "Bio vertical", hint: "Perfil compacto e centralizado", values: { sectionOrder: ["status", "avatar", "name", "handle", "subtitle", "description", "socials", "buttons", "helper", "highlights", "footer"], maxWidth: 520, margin: 0, padding: 24, spacingVertical: 14, spacingHorizontal: 14, alignment: "center", buttonPosition: "center", highlightColumns: 2, highlightAspect: "1:1" } },
    { name: "Portfólio", hint: "Destaques antes das ações", values: { sectionOrder: ["status", "avatar", "name", "handle", "subtitle", "description", "highlights", "socials", "buttons", "helper", "footer"], maxWidth: 960, margin: 18, padding: 32, spacingVertical: 22, spacingHorizontal: 18, alignment: "left", buttonPosition: "left", highlightColumns: 3, highlightAspect: "3:2" } },
    { name: "Editorial", hint: "Mais espaço e ritmo vertical", values: { sectionOrder: ["avatar", "name", "subtitle", "status", "description", "socials", "highlights", "buttons", "helper", "handle", "footer"], maxWidth: 760, margin: 22, padding: 40, spacingVertical: 28, spacingHorizontal: 22, alignment: "center", buttonPosition: "center", highlightColumns: 2, highlightAspect: "4:3" } },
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
    <Group title="Visibilidade das seções" description="Desative seções sem apagar o conteúdo; preserve o rascunho para depois. Este é o único lugar que controla a visibilidade — o controle duplicado da seção Perfil foi removido.">
      <div className="visibility-grid">{visibilityKeys.map(key => <Toggle key={key} label={sectionTitles[key]} checked={isSectionEffectivelyVisible(key)} onChange={checked => setSectionVisible(key, checked)} />)}</div>
    </Group>
    <Group title="Ordem e posição" description="Arraste o controle de pegada ou use as setas para mover seções. A ordem aparece também na prévia.">
      <div className="section-order-list">{layout.sectionOrder.map((key, index) => <div key={`${key}-${index}`} className={`section-order-row ${dragOver === index ? "drag-over" : ""}`} onDragOver={event => { event.preventDefault(); setDragOver(index); }} onDragLeave={() => setDragOver(null)} onDrop={event => { event.preventDefault(); setDragOver(null); const from = Number(event.dataTransfer.getData("text/plain")); if (Number.isInteger(from)) reorder(from, index); }}>
        <DragHandle index={index} /><span>{index + 1}</span><strong>{sectionTitles[key]}</strong><span className={isSectionEffectivelyVisible(key) ? "order-visible" : "order-hidden"}>{isSectionEffectivelyVisible(key) ? "Visível" : "Oculta"}</span><ReorderButtons canMoveUp={index > 0} canMoveDown={index < layout.sectionOrder.length - 1} onMoveUp={() => reorder(index, index - 1)} onMoveDown={() => reorder(index, index + 1)} />
      </div>)}</div>
    </Group>
  </>;
}
