import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { moveBlockToken, orderedBlockTokens, transformDefaults, type PresellBlock, type PresellConfig } from "@shared/presell";
import { BlockCardHeader, Field, RangeField, SelectField, ToggleControl } from "./EditorControls";
import { duplicateId, moveItem, type ConfigSetter } from "./editor-utils";
import { createDefaultButton, createDefaultHighlight, useGaveta, type InspectorGroup } from "./CollectionEditors";
import { useConfirm } from "../ui/confirm-dialog";
import { MediaPicker } from "./MediaPicker";
import { transformFrom } from "./media-transform";
type ImageRecord = { id: string; imageUrl: string; fileName: string; fileSize: number };

// Grade "+ Adicionar" do ZIP aprovado: ícone, nome e descrição de cada tipo.
// Botão adaptado ao escopo presell (sem robô/checkout).
export const blockCatalogTypes = [
  { value: "button", icon: "🔗", label: "Botão", description: "Um link, o WhatsApp ou o Telegram" },
  { value: "highlights", icon: "🎁", label: "Destaques", description: "Carrossel estilo stories" },
  { value: "previews", icon: "🖼", label: "Prévias", description: "Galeria, com desfoque se quiser" },
  { value: "text", icon: "𝐀", label: "Texto", description: "Um recado entre os botões" },
  { value: "separator", icon: "➖", label: "Separador", description: "Uma linha para dividir seções" },
  { value: "presence", icon: "🟢", label: "Presença", description: "Online agora e a cidade de quem visita" },
  { value: "countdown", icon: "⏳", label: "Contagem regressiva", description: "Urgência: o tempo da oferta correndo" },
  { value: "coupon", icon: "🎟", label: "Cupom", description: "Código de desconto com botão de copiar" },
  { value: "testimonials", icon: "⭐", label: "Depoimentos", description: "Avaliações com estrelas" },
  { value: "faq", icon: "❓", label: "Perguntas frequentes", description: "Tira a dúvida antes da venda" },
  { value: "spacer", icon: "↕", label: "Espaço", description: "Um respiro entre blocos" },
] as const;
export const blockTypeLabel = (type: PresellBlock["type"]) => blockCatalogTypes.find(t => t.value === type)?.label ?? type;
const typeLabel = blockTypeLabel;
const defaults: Partial<Record<PresellBlock["type"], Partial<PresellBlock>>> = {
  previews: { title: "Prévias", buttonLabel: "Quero ver tudo" },
  text: { title: "Título", text: "Escreva seu texto aqui." },
  presence: { title: "Online agora", subtitle: "Responde em poucos minutos" },
  countdown: { title: "Termina em", expiredText: "Oferta encerrada" },
  coupon: { title: "Cupom especial", code: "BEMVINDO" },
  testimonials: { title: "Depoimentos" },
  faq: { title: "Perguntas frequentes" },
};
const newBlock = (type: PresellBlock["type"]): PresellBlock => ({
  id: duplicateId(), type, enabled: true, visible: true, title: "", subtitle: "", text: "",
  imageUrl: "", ...transformDefaults("image"), destination: "", buttonLabel: "", code: "",
  layout: "grid", alignment: "center", size: "medium", countdownMode: "visit",
  countdownMinutes: 15, countdownEndAt: "", expiredText: "",
  items: type === "testimonials" || type === "faq" || type === "previews" ? [newItem()] : [],
  ...defaults[type],
});
const newItem = () => ({ id: duplicateId(), name: "", text: "", imageUrl: "", ...transformDefaults("image"), destination: "", badge: "", rating: 5, question: "", answer: "" });


export function addBlockToConfig(config: PresellConfig, type: string): { next: PresellConfig; token: string } {
  if (type === "button") { const b = createDefaultButton(config.appearance); return { next: { ...config, buttons: [...config.buttons, b], blockOrder: [...orderedBlockTokens(config), `button:${b.id}`] }, token: `button:${b.id}` }; }
  if (type === "highlights") { const h = createDefaultHighlight(config); return { next: { ...config, highlights: [...config.highlights, h], blockOrder: [...orderedBlockTokens(config), `highlight:${h.id}`] }, token: `highlight:${h.id}` }; }
  const b = newBlock(type as PresellBlock["type"]);
  return { next: { ...config, blocks: [...(config.blocks ?? []), b], blockOrder: [...orderedBlockTokens(config), `block:${b.id}`] }, token: `block:${b.id}` };
}
export function LinkBehaviorEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const linkBehavior = config.linkBehavior ?? { openInApp: true, forceBrowser: false };
  const setLinkBehavior = (patch: Partial<typeof linkBehavior>) =>
    setConfig(c => ({ ...c, linkBehavior: { ...(c.linkBehavior ?? linkBehavior), ...patch } }));
  return <div className="molde-switch-rows">
      <ToggleControl variant="card" label="Abrir os botões direto no app"
        help="Link de Telegram, Instagram, TikTok, YouTube ou Kwai abre no app."
        checked={linkBehavior.openInApp} onChange={openInApp => setLinkBehavior({ openInApp })} />
      <ToggleControl variant="card" label="Levar a página para o navegador do celular"
        help="Quem chega por outro app vê a sua bio no navegador do próprio celular."
        extraHelp="Em alguns celulares a pessoa confirma com um toque antes de abrir."
        checked={linkBehavior.forceBrowser} onChange={forceBrowser => setLinkBehavior({ forceBrowser })} />
    </div>;
}
export function BlocksEditor({ pageId, images = [], config, setConfig, children, onlyId, group }: { pageId?: string; images?: ImageRecord[]; config: PresellConfig; setConfig: ConfigSetter; children?: ReactNode; onlyId?: string; group?: InspectorGroup }) {
  const show = (g: InspectorGroup) => !group || group === g;
  const blocks = config.blocks ?? [];
  const total = config.buttons.length + config.highlights.length + blocks.length;
  const [gridOpen, setGridOpen] = useState(false);
  const confirm = useConfirm();
  const { collapsed, setCollapsed, concluir } = useGaveta(blocks.map(b => b.id), "bloco-card");
  const linkBehavior = config.linkBehavior ?? { openInApp: true, forceBrowser: false };
  const setLinkBehavior = (patch: Partial<typeof linkBehavior>) =>
    setConfig(c => ({ ...c, linkBehavior: { ...(c.linkBehavior ?? linkBehavior), ...patch } }));
  const add = (type: string) => {
    if (total >= 30) return toast.error("Limite de 30 blocos por página (botões + destaques + blocos).");
    setGridOpen(false);
    if (type === "button") return setConfig(c => { const b = createDefaultButton(c.appearance); return { ...c, buttons: [...c.buttons, b], blockOrder: [...orderedBlockTokens(c), `button:${b.id}`] }; });
    if (type === "highlights") return setConfig(c => { const h = createDefaultHighlight(c); return { ...c, highlights: [...c.highlights, h], blockOrder: [...orderedBlockTokens(c), `highlight:${h.id}`] }; });
    setConfig(c => { const b = newBlock(type as PresellBlock["type"]); return { ...c, blocks: [...(c.blocks ?? []), b], blockOrder: [...orderedBlockTokens(c), `block:${b.id}`] }; });
  };
  const update = (id: string, patch: Partial<PresellBlock>) =>
    setConfig(c => ({ ...c, blocks: (c.blocks ?? []).map(b => b.id === id ? { ...b, ...patch } : b) }));
  const updateItem = (id: string, itemId: string, patch: Partial<PresellBlock["items"][number]>) =>
    setConfig(c => ({ ...c, blocks: (c.blocks ?? []).map(b => b.id === id ? { ...b, items: b.items.map(i => i.id === itemId ? { ...i, ...patch } : i) } : b) }));
  const order = orderedBlockTokens(config);
  const labelOf = (token: string) => { const [kind, ...r] = token.split(":"); const id = r.join(":");
    if (kind === "button") return `🔗 ${config.buttons.find(b => b.id === id)?.title || "Botão"}`;
    if (kind === "highlight") return `🎁 ${config.highlights.find(h => h.id === id)?.title || "Destaque"}`;
    const b = blocks.find(x => x.id === id); return b ? `${typeLabel(b.type)}${b.title ? ` · ${b.title}` : ""}` : "Bloco"; };
  return <div className="paridade-blocks">
    {!onlyId && <>
    <div className="molde-switch-rows">
      <ToggleControl variant="card" label="Abrir os botões direto no app"
        help="Link de Telegram, Instagram, TikTok, YouTube ou Kwai abre no app."
        checked={linkBehavior.openInApp} onChange={openInApp => setLinkBehavior({ openInApp })} />
      <ToggleControl variant="card" label="Levar a página para o navegador do celular"
        help="Quem chega por outro app vê a sua bio no navegador do próprio celular."
        extraHelp="Em alguns celulares a pessoa confirma com um toque antes de abrir."
        checked={linkBehavior.forceBrowser} onChange={forceBrowser => setLinkBehavior({ forceBrowser })} />
    </div>
    {order.length > 1 && <div className="molde-order" aria-label="Ordem dos blocos na página">
      <p className="molde-order-help">Arraste para intercalar botões, destaques e blocos na ordem da página.</p>
      {order.map((token, i) => <div key={token} className="molde-order-row" draggable
        onDragStart={e => e.dataTransfer.setData("text/plain", String(i))}
        onDragOver={e => e.preventDefault()}
        onDrop={e => { e.preventDefault(); const from = Number(e.dataTransfer.getData("text/plain"));
          if (!Number.isNaN(from)) setConfig(c => ({ ...c, blockOrder: moveBlockToken(c, from, i) })); }}>
        <span aria-hidden="true">⠿</span><span>{i + 1}. {labelOf(token)}</span>
        <button type="button" aria-label="Mover para cima" disabled={i === 0} onClick={() => setConfig(c => ({ ...c, blockOrder: moveBlockToken(c, i, i - 1) }))}>↑</button>
        <button type="button" aria-label="Mover para baixo" disabled={i === order.length - 1} onClick={() => setConfig(c => ({ ...c, blockOrder: moveBlockToken(c, i, i + 1) }))}>↓</button>
      </div>)}
    </div>}
    <div className="paridade-section-head">
      <div><h3>▦ Blocos da página</h3><p>Eles aparecem na ordem desta lista. {total}/30</p></div>
      <button type="button" className="paridade-btn-primary" aria-expanded={gridOpen} onClick={() => setGridOpen(v => !v)}>+ Adicionar</button>
    </div>
    {gridOpen && <div className="paridade-type-grid">
      {blockCatalogTypes.map(type =>
        <button key={type.value} type="button" className="paridade-type-card" onClick={() => add(type.value)}>
          <span className="paridade-type-icon" aria-hidden="true">{type.icon}</span>
          <span className="paridade-type-text"><strong>{type.label}</strong><small>{type.description}</small></span>
        </button>)}
    </div>}
    {children}
    </>}
    <div className="collection-stack">{blocks.filter(block => !onlyId || block.id === onlyId).map(block => { const index = blocks.indexOf(block);
      const expanded = onlyId ? true : !(collapsed[block.id] ?? true);
      return <article key={block.id} id={`bloco-card-${block.id}`} className="collection-card paridade-block-card">
      {!onlyId && <BlockCardHeader index={config.buttons.length + config.highlights.length + index}
        title={block.title ? `${typeLabel(block.type)} · ${block.title}` : typeLabel(block.type)}
        expanded={expanded} enabled={block.enabled}
        onToggleExpand={() => setCollapsed(c => ({ ...c, [block.id]: expanded }))}
        onToggleEnabled={enabled => update(block.id, { enabled, ...(enabled ? { visible: true } : {}) })}
        onDelete={() => void (async () => { if (await confirm(`Excluir o bloco “${typeLabel(block.type)}${block.title ? ` · ${block.title}` : ""}”?`, { danger: true })) setConfig(c => ({ ...c, blocks: (c.blocks ?? []).filter(b => b.id !== block.id) })); })()} />}
      {expanded && <div className="paridade-block-body">
      <div className="editor-fields-grid compact-fields">
        {show("conteudo") && block.type !== "separator" && block.type !== "spacer" && <>
          <Field label="Título" value={block.title} maxLength={240} onChange={title => update(block.id, { title })} />
          <Field label="Subtítulo/texto de apoio" value={block.subtitle} maxLength={240} onChange={subtitle => update(block.id, { subtitle })} />
        </>}
        {show("conteudo") && (block.type === "text" || block.type === "presence") && <Field label="Texto" value={block.text} maxLength={4000} multiline onChange={text => update(block.id, { text })} />}
        {show("conteudo") && block.type === "presence" && (pageId
          ? <MediaPicker pageId={pageId} label="Foto da presença" currentUrl={block.imageUrl} images={images} targetWidth={400} targetHeight={400}
              {...transformFrom(block, "image")} onTransformChange={patch => update(block.id, patch)}
              onSelect={imageUrl => update(block.id, { imageUrl, ...transformDefaults("image") })}
              onSelectExisting={imageUrl => update(block.id, { imageUrl, ...transformDefaults("image") })} />
          : <Field label="Foto (URL HTTPS)" value={block.imageUrl} maxLength={2048} onChange={imageUrl => update(block.id, { imageUrl })} />)}
        {show("aparencia") && block.type === "previews" && <SelectField label="Formato" value={block.layout} options={[
          { value: "grid", label: "Grade" }, { value: "carousel", label: "Carrossel" },
          { value: "grid3", label: "Grade de 3 colunas" }, { value: "mosaic", label: "Mosaico" }, { value: "stacked", label: "Empilhadas" },
        ]} onChange={layout => update(block.id, { layout })} />}
        {show("aparencia") && block.type === "text" && <><SelectField label="Alinhamento" value={block.alignment} options={[
          { value: "left", label: "Esquerda" }, { value: "center", label: "Centro" }, { value: "right", label: "Direita" },
        ]} onChange={alignment => update(block.id, { alignment })} />
        <SelectField label="Tamanho" value={block.size} options={[
          { value: "small", label: "Pequeno" }, { value: "medium", label: "Médio" }, { value: "large", label: "Grande" },
        ]} onChange={size => update(block.id, { size })} /></>}
        {show("aparencia") && block.type === "spacer" && <SelectField label="Tamanho do espaço" value={block.size} options={[
          { value: "small", label: "Pequeno" }, { value: "medium", label: "Médio" }, { value: "large", label: "Grande" },
        ]} onChange={size => update(block.id, { size })} />}
        {show("conteudo") && block.type === "countdown" && <>
          <SelectField label="Como conta" value={block.countdownMode} options={[
            { value: "date", label: "Para uma data" }, { value: "visit", label: "Recomeça a cada visita" }, { value: "daily", label: "Recomeça todo dia" },
          ]} onChange={countdownMode => update(block.id, { countdownMode })} />
          {block.countdownMode === "date"
            ? <Field label="Data final" type="datetime-local" value={block.countdownEndAt} onChange={countdownEndAt => update(block.id, { countdownEndAt })} />
            : <RangeField label="Duração" value={block.countdownMinutes} min={1} max={1440} onChange={countdownMinutes => update(block.id, { countdownMinutes })} unit="min" />}
          <Field label="Texto quando acaba" value={block.expiredText} maxLength={240} onChange={expiredText => update(block.id, { expiredText })} />
        </>}
        {show("conteudo") && block.type === "coupon" && <Field label="Código do cupom" value={block.code} maxLength={80} onChange={code => update(block.id, { code })} />}
        {show("comportamento") && (block.type === "previews" || block.type === "countdown" || block.type === "coupon" || block.type === "text") && <>
          <Field label="Texto do botão" value={block.buttonLabel} maxLength={240} onChange={buttonLabel => update(block.id, { buttonLabel })} />
          <Field label="Destino do botão (URL)" value={block.destination} maxLength={2048} placeholder="https://t.me/seu_canal" onChange={destination => update(block.id, { destination })} />
        </>}
      </div>
      {show("conteudo") && (block.type === "previews" || block.type === "testimonials" || block.type === "faq") && <>
        <div className="collection-stack">{block.items.map(item => <div key={item.id} className="collection-card">
          <div className="editor-fields-grid compact-fields">
            {block.type === "previews" && <>
              {pageId
                ? <MediaPicker pageId={pageId} label="Foto da prévia" currentUrl={item.imageUrl} images={images} targetWidth={800} targetHeight={1000}
                    {...transformFrom(item, "image")} onTransformChange={patch => updateItem(block.id, item.id, patch)}
                    onSelect={imageUrl => updateItem(block.id, item.id, { imageUrl, ...transformDefaults("image") })}
                    onSelectExisting={imageUrl => updateItem(block.id, item.id, { imageUrl, ...transformDefaults("image") })} />
                : <Field label="Foto (URL HTTPS)" value={item.imageUrl} maxLength={2048} onChange={imageUrl => updateItem(block.id, item.id, { imageUrl })} />}
              <Field label="Legenda" value={item.text} maxLength={4000} onChange={text => updateItem(block.id, item.id, { text })} />
              <Field label="Selo (ex.: NOVO)" value={item.badge} maxLength={240} onChange={badge => updateItem(block.id, item.id, { badge })} />
              <Field label="Link ao clicar" value={item.destination} maxLength={2048} onChange={destination => updateItem(block.id, item.id, { destination })} />
            </>}
            {block.type === "testimonials" && <>
              <Field label="Nome" value={item.name} maxLength={240} onChange={name => updateItem(block.id, item.id, { name })} />
              <Field label="Depoimento" value={item.text} maxLength={4000} multiline onChange={text => updateItem(block.id, item.id, { text })} />
              {pageId
                ? <MediaPicker pageId={pageId} label="Foto do depoimento" currentUrl={item.imageUrl} images={images} targetWidth={400} targetHeight={400}
                    {...transformFrom(item, "image")} onTransformChange={patch => updateItem(block.id, item.id, patch)}
                    onSelect={imageUrl => updateItem(block.id, item.id, { imageUrl, ...transformDefaults("image") })}
                    onSelectExisting={imageUrl => updateItem(block.id, item.id, { imageUrl, ...transformDefaults("image") })} />
                : <Field label="Foto (URL HTTPS)" value={item.imageUrl} maxLength={2048} onChange={imageUrl => updateItem(block.id, item.id, { imageUrl })} />}
              <RangeField label="Estrelas" value={item.rating} min={0} max={5} onChange={rating => updateItem(block.id, item.id, { rating })} />
            </>}
            {block.type === "faq" && <>
              <Field label="Pergunta" value={item.question} maxLength={240} onChange={question => updateItem(block.id, item.id, { question })} />
              <Field label="Resposta" value={item.answer} maxLength={4000} multiline onChange={answer => updateItem(block.id, item.id, { answer })} />
            </>}
          </div>
          <button type="button" className="subtle-action" onClick={() => update(block.id, { items: block.items.filter(i => i.id !== item.id) })}>Remover item</button>
        </div>)}</div>
        <button type="button" className="small-add" onClick={() => update(block.id, { items: [...block.items, newItem()] })}><Plus size={14} />Adicionar item</button>
      </>}
      {show("avancado") && <footer className="collection-card-footer">
        <button type="button" className="subtle-action" disabled={total >= 30} onClick={() => { setConfig(c => ({ ...c, blocks: [...(c.blocks ?? []), { ...structuredClone(block), id: duplicateId(), enabled: false, items: block.items.map(item => ({ ...item, id: duplicateId() })) }] })); toast.info("Cópia criada desativada. Ligue o interruptor dela pra aparecer na página."); }}>Duplicar bloco</button>
        {!onlyId && <button type="button" className="paridade-btn-primary" onClick={() => concluir(block.id)}>Concluir este bloco</button>}
      </footer>}
      </div>}
    </article>;
    })}</div>
  </div>;
}
