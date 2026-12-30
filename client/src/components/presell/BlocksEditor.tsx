import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { moveBlockToken, orderedBlockTokens, type PresellBlock, type PresellConfig } from "@shared/presell";
import { BlockCardHeader, Field, RangeField, SelectField, SwitchCard } from "./EditorControls";
import { duplicateId, moveItem, type ConfigSetter } from "./editor-utils";
import { createDefaultButton, createDefaultHighlight } from "./CollectionEditors";

// Grade "+ Adicionar" do ZIP aprovado: ícone, nome e descrição de cada tipo.
// Botão adaptado ao escopo presell (sem robô/checkout).
const types = [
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
const typeLabel = (type: PresellBlock["type"]) => types.find(t => t.value === type)?.label ?? type;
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
  imageUrl: "", destination: "", buttonLabel: "", code: "",
  layout: "grid", alignment: "center", size: "medium", countdownMode: "visit",
  countdownMinutes: 15, countdownEndAt: "", expiredText: "",
  items: type === "testimonials" || type === "faq" || type === "previews" ? [newItem()] : [],
  ...defaults[type],
});
const newItem = () => ({ id: duplicateId(), name: "", text: "", imageUrl: "", destination: "", badge: "", rating: 5, question: "", answer: "" });

export function BlocksEditor({ config, setConfig, children, onlyId, catalog = false, onAdded }: {
  config: PresellConfig; setConfig: ConfigSetter; children?: ReactNode;
  /** Só o card deste bloco genérico (centro B do editor). */
  onlyId?: string;
  /** Só o catálogo de tipos + "Mais opções" dos blocos. */
  catalog?: boolean;
  onAdded?: (token: string) => void;
}) {
  const blocks = config.blocks ?? [];
  const total = config.buttons.length + config.highlights.length + blocks.length;
  const [gridOpen, setGridOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const linkBehavior = config.linkBehavior ?? { openInApp: true, forceBrowser: false };
  const setLinkBehavior = (patch: Partial<typeof linkBehavior>) =>
    setConfig(c => ({ ...c, linkBehavior: { ...(c.linkBehavior ?? linkBehavior), ...patch } }));
  const add = (type: string) => {
    if (total >= 30) return toast.error("Limite de 30 blocos por página (botões + destaques + blocos).");
    setGridOpen(false);
    if (type === "button") { const b = createDefaultButton(config.appearance);
      setConfig(c => ({ ...c, buttons: [...c.buttons, b], blockOrder: [...orderedBlockTokens(c), `button:${b.id}`] }));
      return onAdded?.(`button:${b.id}`); }
    if (type === "highlights") { const h = createDefaultHighlight(config);
      setConfig(c => ({ ...c, highlights: [...c.highlights, h], blockOrder: [...orderedBlockTokens(c), `highlight:${h.id}`] }));
      return onAdded?.(`highlight:${h.id}`); }
    const b = newBlock(type as PresellBlock["type"]);
    setConfig(c => ({ ...c, blocks: [...(c.blocks ?? []), b], blockOrder: [...orderedBlockTokens(c), `block:${b.id}`] }));
    onAdded?.(`block:${b.id}`);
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
  const linkOptions = <details className="advanced-details paridade-advanced">
    <summary>Mais opções dos blocos</summary>
    <div className="molde-switch-rows">
      <SwitchCard title="Abrir os botões direto no app"
        help="Link de Telegram, Instagram, TikTok, YouTube ou Kwai abre no app."
        checked={linkBehavior.openInApp} onChange={openInApp => setLinkBehavior({ openInApp })} />
      <SwitchCard title="Levar a página para o navegador do celular"
        help="Quem chega por outro app vê a sua bio no navegador do próprio celular."
        extraHelp="Em alguns celulares a pessoa confirma com um toque antes de abrir."
        checked={linkBehavior.forceBrowser} onChange={forceBrowser => setLinkBehavior({ forceBrowser })} />
    </div>
  </details>;
  if (catalog) return <div className="paridade-blocks">
    <div className="paridade-section-head">
      <div><h3>Adicionar bloco</h3><p>Escolha o tipo. Ele entra no fim da página e já abre pra editar. {total}/30</p></div>
    </div>
    <div className="paridade-type-grid">
      {types.map(type =>
        <button key={type.value} type="button" className="paridade-type-card" onClick={() => add(type.value)}>
          <span className="paridade-type-icon" aria-hidden="true">{type.icon}</span>
          <span className="paridade-type-text"><strong>{type.label}</strong><small>{type.description}</small></span>
        </button>)}
    </div>
    {linkOptions}
  </div>;
  return <div className="paridade-blocks">
    {!onlyId && linkOptions}
    {!onlyId && order.length > 1 && <div className="molde-order" aria-label="Ordem dos blocos na página">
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
    {!onlyId && <div className="paridade-section-head">
      <div><h3>▦ Blocos da página</h3><p>Eles aparecem na ordem desta lista. {total}/30</p></div>
      <button type="button" className="paridade-btn-primary" aria-expanded={gridOpen} onClick={() => setGridOpen(v => !v)}>+ Adicionar</button>
    </div>}
    {!onlyId && gridOpen && <div className="paridade-type-grid">
      {types.map(type =>
        <button key={type.value} type="button" className="paridade-type-card" onClick={() => add(type.value)}>
          <span className="paridade-type-icon" aria-hidden="true">{type.icon}</span>
          <span className="paridade-type-text"><strong>{type.label}</strong><small>{type.description}</small></span>
        </button>)}
    </div>}
    {children}
    <div className="collection-stack">{blocks.map((block, index) => { if (onlyId && block.id !== onlyId) return null;
      const expanded = onlyId ? true : !collapsed[block.id];
      return <article key={block.id} className="collection-card paridade-block-card">
      <BlockCardHeader index={config.buttons.length + config.highlights.length + index}
        title={block.title ? `${typeLabel(block.type)} · ${block.title}` : typeLabel(block.type)}
        expanded={expanded} enabled={block.enabled}
        canMoveUp={index > 0} canMoveDown={index < blocks.length - 1}
        onToggleExpand={() => setCollapsed(c => ({ ...c, [block.id]: expanded }))}
        onMoveUp={() => setConfig(c => ({ ...c, blocks: moveItem(c.blocks ?? [], index, index - 1) }))}
        onMoveDown={() => setConfig(c => ({ ...c, blocks: moveItem(c.blocks ?? [], index, index + 1) }))}
        onToggleEnabled={enabled => update(block.id, { enabled, ...(enabled ? { visible: true } : {}) })}
        onDelete={() => setConfig(c => ({ ...c, blocks: (c.blocks ?? []).filter(b => b.id !== block.id) }))} />
      {expanded && <div className="paridade-block-body">
      <div className="editor-fields-grid compact-fields">
        {block.type !== "separator" && block.type !== "spacer" && <>
          <Field label="Título" value={block.title} maxLength={240} onChange={title => update(block.id, { title })} />
          <Field label="Subtítulo/texto de apoio" value={block.subtitle} maxLength={240} onChange={subtitle => update(block.id, { subtitle })} />
        </>}
        {(block.type === "text" || block.type === "presence") && <Field label="Texto" value={block.text} maxLength={4000} multiline onChange={text => update(block.id, { text })} />}
        {block.type === "presence" && <Field label="Foto (URL HTTPS)" value={block.imageUrl} maxLength={2048} onChange={imageUrl => update(block.id, { imageUrl })} />}
        {block.type === "previews" && <SelectField label="Formato" value={block.layout} options={[
          { value: "grid", label: "Grade" }, { value: "carousel", label: "Carrossel" },
          { value: "grid3", label: "Grade de 3 colunas" }, { value: "mosaic", label: "Mosaico" }, { value: "stacked", label: "Empilhadas" },
        ]} onChange={layout => update(block.id, { layout })} />}
        {block.type === "text" && <><SelectField label="Alinhamento" value={block.alignment} options={[
          { value: "left", label: "Esquerda" }, { value: "center", label: "Centro" }, { value: "right", label: "Direita" },
        ]} onChange={alignment => update(block.id, { alignment })} />
        <SelectField label="Tamanho" value={block.size} options={[
          { value: "small", label: "Pequeno" }, { value: "medium", label: "Médio" }, { value: "large", label: "Grande" },
        ]} onChange={size => update(block.id, { size })} /></>}
        {block.type === "spacer" && <SelectField label="Tamanho do espaço" value={block.size} options={[
          { value: "small", label: "Pequeno" }, { value: "medium", label: "Médio" }, { value: "large", label: "Grande" },
        ]} onChange={size => update(block.id, { size })} />}
        {block.type === "countdown" && <>
          <SelectField label="Como conta" value={block.countdownMode} options={[
            { value: "date", label: "Para uma data" }, { value: "visit", label: "Recomeça a cada visita" }, { value: "daily", label: "Recomeça todo dia" },
          ]} onChange={countdownMode => update(block.id, { countdownMode })} />
          {block.countdownMode === "date"
            ? <Field label="Data final" type="datetime-local" value={block.countdownEndAt} onChange={countdownEndAt => update(block.id, { countdownEndAt })} />
            : <RangeField label="Duração" value={block.countdownMinutes} min={1} max={1440} onChange={countdownMinutes => update(block.id, { countdownMinutes })} unit="min" />}
          <Field label="Texto quando acaba" value={block.expiredText} maxLength={240} onChange={expiredText => update(block.id, { expiredText })} />
        </>}
        {block.type === "coupon" && <Field label="Código do cupom" value={block.code} maxLength={80} onChange={code => update(block.id, { code })} />}
        {(block.type === "previews" || block.type === "countdown" || block.type === "coupon" || block.type === "text") && <>
          <Field label="Texto do botão" value={block.buttonLabel} maxLength={240} onChange={buttonLabel => update(block.id, { buttonLabel })} />
          <Field label="Destino do botão (URL)" value={block.destination} maxLength={2048} placeholder="https://t.me/seu_canal" onChange={destination => update(block.id, { destination })} />
        </>}
      </div>
      {(block.type === "previews" || block.type === "testimonials" || block.type === "faq") && <>
        <div className="collection-stack">{block.items.map(item => <div key={item.id} className="collection-card">
          <div className="editor-fields-grid compact-fields">
            {block.type === "previews" && <>
              <Field label="Foto (URL HTTPS)" value={item.imageUrl} maxLength={2048} onChange={imageUrl => updateItem(block.id, item.id, { imageUrl })} />
              <Field label="Legenda" value={item.text} maxLength={4000} onChange={text => updateItem(block.id, item.id, { text })} />
              <Field label="Selo (ex.: NOVO)" value={item.badge} maxLength={240} onChange={badge => updateItem(block.id, item.id, { badge })} />
              <Field label="Link ao clicar" value={item.destination} maxLength={2048} onChange={destination => updateItem(block.id, item.id, { destination })} />
            </>}
            {block.type === "testimonials" && <>
              <Field label="Nome" value={item.name} maxLength={240} onChange={name => updateItem(block.id, item.id, { name })} />
              <Field label="Depoimento" value={item.text} maxLength={4000} multiline onChange={text => updateItem(block.id, item.id, { text })} />
              <Field label="Foto (URL HTTPS)" value={item.imageUrl} maxLength={2048} onChange={imageUrl => updateItem(block.id, item.id, { imageUrl })} />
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
      <footer className="collection-card-footer">
        <button type="button" className="subtle-action" disabled={total >= 30} onClick={() => setConfig(c => ({ ...c, blocks: [...(c.blocks ?? []), { ...structuredClone(block), id: duplicateId(), enabled: false, items: block.items.map(item => ({ ...item, id: duplicateId() })) }] }))}>Duplicar bloco</button>
      </footer>
      </div>}
    </article>;
    })}</div>
  </div>;
}
