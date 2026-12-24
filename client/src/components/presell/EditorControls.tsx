import { useState, type ChangeEvent, type ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight, MoveDown, MoveUp } from "lucide-react";
import type { PresellConfig, TextStyle } from "@shared/presell";

export function Field({
  label,
  value,
  onChange,
  placeholder,
  multiline = false,
  type = "text",
  maxLength,
  help,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  type?: string;
  maxLength?: number;
  help?: string;
}) {
  const common = {
    value,
    maxLength,
    placeholder,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.target.value),
  };
  return <label className="field">
    <span>{label}</span>
    {multiline ? <textarea {...common} rows={4} /> : <input {...common} type={type} />}
    {help && <small className="field-help">{help}</small>}
  </label>;
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return <label className="field"><span>{label}</span><select value={value} disabled={disabled} onChange={event => onChange(event.target.value as T)}>
    {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select></label>;
}

export function ColorField({ label, value, onChange, disabled = false }: { label: string; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  return <label className="color-field"><span>{label}</span><span className="color-control"><input aria-label={label} type="color" value={value} disabled={disabled} onChange={event => onChange(event.target.value)} /><code>{value.toUpperCase()}</code></span></label>;
}

export function RangeField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  unit = "",
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  unit?: string;
}) {
  const snapped = Math.min(max, Math.max(min, Math.round((value - min) / step) * step + min));
  const shown = Number.isInteger(step) ? snapped : Number(snapped.toFixed(2));
  return <label className="range-field">
    <span>{label}<output aria-live="polite">{shown}{unit}</output></span>
    <input aria-label={label} type="range" min={min} max={max} step={step} value={snapped} onChange={event => onChange(Number(event.target.value))} />
  </label>;
}

export function Toggle({ label, checked, onChange, help }: { label: string; checked: boolean; onChange: (checked: boolean) => void; help?: string }) {
  return <div className="toggle-field"><div><strong>{label}</strong>{help && <small>{help}</small>}</div>
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`toggle ${checked ? "on" : ""}`} onClick={() => onChange(!checked)}><i /></button>
  </div>;
}

export function Group({ title, description, actions, children, className = "" }: { title: string; description?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`editor-group ${className}`}>
    <div className="editor-group-heading"><div><h3>{title}</h3>{description && <p>{description}</p>}</div>{actions}</div>
    {children}
  </section>;
}

export function TextStyleEditor({ value, onChange, appearance, itemStyleOverrides = false, showPreserveLineBreaks = true }: { value: TextStyle; onChange: (value: TextStyle) => void; appearance: Pick<PresellConfig["appearance"], "fontFamily" | "textColor">; itemStyleOverrides?: boolean; showPreserveLineBreaks?: boolean }) {
  const update = <K extends keyof TextStyle>(key: K, next: TextStyle[K]) => onChange({ ...value, [key]: next });
  return <details className="text-style-details">
    <summary>Estilo deste texto</summary>
    <div className="editor-fields-grid">
      {!itemStyleOverrides && <>
        <Toggle label="Usar cor global" checked={value.inheritGlobalColor} onChange={inheritGlobalColor => update("inheritGlobalColor", inheritGlobalColor)} />
        <ColorField label="Cor" value={value.inheritGlobalColor ? appearance.textColor : value.color} disabled={value.inheritGlobalColor} onChange={color => update("color", color)} />
      </>}
      <Toggle label="Usar fonte global" checked={value.inheritGlobalFont} onChange={inheritGlobalFont => update("inheritGlobalFont", inheritGlobalFont)} />
      <SelectField label="Fonte" value={value.inheritGlobalFont ? appearance.fontFamily : value.fontFamily} options={[
        { value: "DM Sans", label: "DM Sans" },
        { value: "Manrope", label: "Manrope" },
        { value: "system-ui", label: "Sistema" },
        { value: "serif", label: "Serifada" },
      ]} disabled={value.inheritGlobalFont} onChange={fontFamily => update("fontFamily", fontFamily)} />
      {!itemStyleOverrides && <RangeField label="Tamanho" value={value.fontSize} min={6} max={72} onChange={fontSize => update("fontSize", fontSize)} unit="px" />}
      {!itemStyleOverrides && <RangeField label="Peso" value={value.fontWeight} min={300} max={900} step={100} onChange={fontWeight => update("fontWeight", fontWeight)} />}
      <div className="text-align-choice"><span>Alinhamento</span><div>
        {(["left", "center", "right"] as const).map(align => {
          const Icon = align === "left" ? AlignLeft : align === "center" ? AlignCenter : AlignRight;
          return <button key={align} type="button" aria-pressed={value.alignment === align} className={value.alignment === align ? "selected" : ""} onClick={() => update("alignment", align)}><Icon size={15} /></button>;
        })}
      </div></div>
      <RangeField label="Altura de linha" value={value.lineHeight} min={0.8} max={2.5} step={0.1} onChange={lineHeight => update("lineHeight", lineHeight)} unit="×" />
      <RangeField label="Espaçamento de letras" value={value.letterSpacing} min={-2} max={12} step={0.1} onChange={letterSpacing => update("letterSpacing", letterSpacing)} unit="px" />
      <RangeField label="Margem superior" value={value.marginTop} min={0} max={120} onChange={marginTop => update("marginTop", marginTop)} unit="px" />
      <RangeField label="Margem inferior" value={value.marginBottom} min={0} max={120} onChange={marginBottom => update("marginBottom", marginBottom)} unit="px" />
      {showPreserveLineBreaks && <Toggle label="Preservar quebras de linha" checked={value.preserveLineBreaks} onChange={preserve => update("preserveLineBreaks", preserve)} />}
      <Toggle label="Exibir este texto" checked={value.visible} onChange={visible => update("visible", visible)} />
    </div>
  </details>;
}

export function ReorderButtons({ onMoveUp, onMoveDown, canMoveUp, canMoveDown }: { onMoveUp: () => void; onMoveDown: () => void; canMoveUp: boolean; canMoveDown: boolean }) {
  return <div className="reorder-buttons" aria-label="Reordenar item">
    <button type="button" disabled={!canMoveUp} aria-label="Mover para cima" onClick={onMoveUp}><MoveUp size={14} /></button>
    <button type="button" disabled={!canMoveDown} aria-label="Mover para baixo" onClick={onMoveDown}><MoveDown size={14} /></button>
  </div>;
}

/* ---- Paridade ZIP aprovado (classes paridade-*, CSS do coordenador) ---- */

const emojiChoices = ["🔥", "✨", "💬", "👉", "🎁", "⭐", "❤️", "🚀", "👀", "💎"];

/** Campo de texto do ZIP: rótulo com contador "N/limite" e botão ☺ de emoji. */
export function EmojiField({ label, value, maxLength, placeholder, help, multiline = false, showCount = false, onChange }: {
  label: string; value: string; maxLength: number; placeholder?: string; help?: string;
  multiline?: boolean; showCount?: boolean; onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return <label className="field paridade-emoji-field">
    <span className="paridade-field-label">{label}{showCount && <em className="paridade-count">{value.length}/{maxLength}</em>}</span>
    <div className="paridade-emoji-input">
      {multiline
        ? <textarea value={value} maxLength={maxLength} placeholder={placeholder} rows={3} onChange={event => onChange(event.target.value)} />
        : <input value={value} maxLength={maxLength} placeholder={placeholder} onChange={event => onChange(event.target.value)} />}
      <button type="button" className="paridade-emoji-btn" aria-label="Inserir emoji" aria-expanded={open} onClick={() => setOpen(v => !v)}>☺</button>
    </div>
    {open && <div className="paridade-emoji-picker">{emojiChoices.map(emoji =>
      <button type="button" key={emoji} aria-label={`Inserir ${emoji}`} onClick={() => { onChange((value + emoji).slice(0, maxLength)); setOpen(false); }}>{emoji}</button>)}</div>}
    {help && <small className="field-help paridade-field-help">{help}</small>}
  </label>;
}

/** Card com switch do ZIP (selo, abrir no app, clique automático etc.). */
export function SwitchCard({ title, help, extraHelp, checked, onChange, children }: {
  title: string; help?: string; extraHelp?: string; checked: boolean;
  onChange: (checked: boolean) => void; children?: ReactNode;
}) {
  return <div className="paridade-switch-card">
    <div className="paridade-switch-row">
      <div className="paridade-switch-text"><strong>{title}</strong>{help && <small>{help}</small>}{extraHelp && <small>{extraHelp}</small>}</div>
      <button type="button" role="switch" aria-checked={checked} aria-label={title}
        className={`toggle paridade-switch ${checked ? "on" : ""}`} onClick={() => onChange(!checked)}><i /></button>
    </div>
    {children}
  </div>;
}

/** Cabeçalho de bloco do ZIP: ⠿ #N título ↑ ↓ ⌃/⌄ switch 🗑. */
export function BlockCardHeader({ index, title, expanded, enabled, canMoveUp, canMoveDown, onToggleExpand, onMoveUp, onMoveDown, onToggleEnabled, onDelete }: {
  index: number; title: string; expanded: boolean; enabled: boolean;
  canMoveUp: boolean; canMoveDown: boolean;
  onToggleExpand: () => void; onMoveUp: () => void; onMoveDown: () => void;
  onToggleEnabled: (enabled: boolean) => void; onDelete: () => void;
}) {
  return <header className="paridade-block-head">
    <span className="paridade-drag" aria-hidden="true">⠿</span>
    <span className="paridade-block-num">#{index + 1}</span>
    <strong className="paridade-block-title">{title}</strong>
    <button type="button" className="paridade-mini-btn" aria-label="Mover para cima" disabled={!canMoveUp} onClick={onMoveUp}>↑</button>
    <button type="button" className="paridade-mini-btn" aria-label="Mover para baixo" disabled={!canMoveDown} onClick={onMoveDown}>↓</button>
    <button type="button" className="paridade-mini-btn" aria-label={expanded ? "Recolher bloco" : "Expandir bloco"} aria-expanded={expanded} onClick={onToggleExpand}>{expanded ? "⌃" : "⌄"}</button>
    <button type="button" role="switch" aria-checked={enabled} aria-label="Mostrar bloco na página"
      className={`toggle paridade-switch ${enabled ? "on" : ""}`} onClick={() => onToggleEnabled(!enabled)}><i /></button>
    <button type="button" className="paridade-mini-btn paridade-danger" aria-label="Excluir bloco" onClick={onDelete}>🗑</button>
  </header>;
}
