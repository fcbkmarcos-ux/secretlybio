import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { PresellBlock, PresellConfig } from "@shared/presell";
import { Field, Group, RangeField, ReorderButtons, SelectField, Toggle } from "./EditorControls";
import { duplicateId, moveItem, type ConfigSetter } from "./editor-utils";
import { createDefaultButton, createDefaultHighlight } from "./CollectionEditors";

const types = [
  ["button", "Botão"], ["highlights", "Destaques"], ["previews", "Prévias"], ["text", "Texto"], ["presence", "Presença online"],
  ["countdown", "Contagem regressiva"], ["coupon", "Cupom"], ["testimonials", "Depoimentos"],
  ["faq", "Perguntas frequentes"], ["separator", "Separador"], ["spacer", "Espaço"],
] as const;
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

export function BlocksEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const blocks = config.blocks ?? [];
  const total = config.buttons.length + config.highlights.length + blocks.length;
  const add = (type: string) => {
    if (total >= 30) return toast.error("Limite de 30 blocos por página (botões + destaques + blocos).");
    if (type === "button") return setConfig(c => ({ ...c, buttons: [...c.buttons, createDefaultButton(c.appearance)] }));
    if (type === "highlights") return setConfig(c => ({ ...c, highlights: [...c.highlights, createDefaultHighlight(c)] }));
    setConfig(c => ({ ...c, blocks: [...(c.blocks ?? []), newBlock(type as PresellBlock["type"])] }));
  };
  const update = (id: string, patch: Partial<PresellBlock>) =>
    setConfig(c => ({ ...c, blocks: (c.blocks ?? []).map(b => b.id === id ? { ...b, ...patch } : b) }));
  const updateItem = (id: string, itemId: string, patch: Partial<PresellBlock["items"][number]>) =>
    setConfig(c => ({ ...c, blocks: (c.blocks ?? []).map(b => b.id === id ? { ...b, items: b.items.map(i => i.id === itemId ? { ...i, ...patch } : i) } : b) }));
  return <Group title="Blocos" description={`${total}/30 blocos no total — 11 tipos: botão, destaques, prévias, texto, presença, contagem, cupom, depoimentos, FAQ, separador e espaço.`}>
    <div className="editor-fields-grid">{types.map(([value, label]) =>
      <button key={value} type="button" className="small-add" onClick={() => add(value)}><Plus size={14} />{label}</button>)}</div>
    <div className="collection-stack">{blocks.map((block, index) => <article key={block.id} className="collection-card">
      <header className="collection-card-heading"><strong>{types.find(([v]) => v === block.type)?.[1]}</strong><span className="collection-count">{index + 1}</span>
        <ReorderButtons canMoveUp={index > 0} canMoveDown={index < blocks.length - 1}
          onMoveUp={() => setConfig(c => ({ ...c, blocks: moveItem(c.blocks ?? [], index, index - 1) }))}
          onMoveDown={() => setConfig(c => ({ ...c, blocks: moveItem(c.blocks ?? [], index, index + 1) }))} />
        <button type="button" className="delete-btn" aria-label="Excluir bloco" onClick={() => setConfig(c => ({ ...c, blocks: (c.blocks ?? []).filter(b => b.id !== block.id) }))}><Trash2 size={15} /></button>
      </header>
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
          <Field label="Destino do botão (URL)" value={block.destination} maxLength={2048} placeholder="https://t.me/seu_robo" onChange={destination => update(block.id, { destination })} />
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
        <Toggle label="Ativo" checked={block.enabled} onChange={enabled => update(block.id, { enabled, ...(enabled ? { visible: true } : {}) })} />
        <button type="button" className="subtle-action" disabled={total >= 30} onClick={() => setConfig(c => ({ ...c, blocks: [...(c.blocks ?? []), { ...structuredClone(block), id: duplicateId(), enabled: false, items: block.items.map(item => ({ ...item, id: duplicateId() })) }] }))}>Duplicar</button>
      </footer>
    </article>)}</div>
  </Group>;
}
