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
  return <label className="field molde-field">
    <span style={{ color: "var(--orion-ink)" }}>{label}</span>
    {multiline ? <textarea {...common} rows={4} autoComplete="off" /> : <input {...common} type={type} autoComplete={type === "password" ? "new-password" : "off"} autoCorrect="off" spellCheck={false} />}
    {help && <small className="field-help" style={{ color: "var(--orion-muted)" }}>{help}</small>}
  </label>;
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
  help,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  help?: string;
}) {
  return <label className="field molde-field"><span style={{ color: "var(--orion-ink)" }}>{label}</span>
    <select className="molde-select" value={value} disabled={disabled} aria-label={label}
      style={{ width: "100%", minHeight: 44, padding: "10px 12px", borderRadius: 10, border: "1px solid var(--orion-line)", background: "transparent", color: "var(--orion-ink)", fontSize: 13.5 }}
      onChange={event => onChange(event.target.value as T)}>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    {help && <small className="field-help" style={{ color: "var(--orion-muted)" }}>{help}</small>}
  </label>;
}

/**
 * Interruptor único do editor (substitui os antigos SwitchToggle, Toggle e SwitchCard).
 * Uma implementação central, três apresentações com o markup de sempre:
 * - "bare": só o interruptor 46×26, roxo quando ligado (cabeçalhos, linhas).
 * - "field": linha com rótulo + ajuda e o interruptor ao lado.
 * - "card": card com título + ajuda, interruptor e conteúdo opcional embaixo.
 */
export function ToggleControl({ label, help, extraHelp, checked, onChange, variant = "field", children }: {
  label: string; help?: string; extraHelp?: string; checked: boolean;
  onChange: (checked: boolean) => void; variant?: "bare" | "field" | "card"; children?: ReactNode;
}) {
  const control = <button type="button" role="switch" aria-checked={checked} aria-label={label}
    className={`toggle paridade-switch molde-switch ${checked ? "on" : ""}`}
    style={{ width: 46, height: 26, flex: "0 0 46px", padding: 3, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "flex-start", background: checked ? "var(--paridade-accent,#5b3df5)" : undefined }}
    onClick={() => onChange(!checked)}>
    <i style={{ width: 20, height: 20, flex: "none", margin: 0, transform: checked ? "translateX(20px)" : "translateX(0px)", background: "#fff" }} />
  </button>;
  if (variant === "bare") return control;
  if (variant === "card") return <div className="paridade-switch-card molde-switch-card" style={{ borderColor: "var(--orion-line)" }}>
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, width: "100%" }}>
      <div className="paridade-switch-text"><strong style={{ color: "var(--orion-ink)" }}>{label}</strong>{help && <small>{help}</small>}{extraHelp && <small>{extraHelp}</small>}</div>
      {control}
    </div>
    {children}
  </div>;
  return <div className="toggle-field molde-toggle-field" style={{ background: "transparent", borderColor: "var(--orion-line)", borderRadius: 12, padding: "13px 15px" }}>
    <div><strong style={{ color: "var(--orion-ink)", fontSize: 13.5 }}>{label}</strong>{help && <small style={{ color: "var(--orion-muted)" }}>{help}</small>}</div>
    {control}
  </div>;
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
  const shown = Number.isInteger(step) ? String(snapped) : snapped.toFixed(2).replace(".", ",");
  return <label className="range-field">
    <span>{label}<output aria-live="polite">{shown}{unit}</output></span>
    <input aria-label={label} type="range" min={min} max={max} step={step} value={snapped} onChange={event => onChange(Number(event.target.value))} />
  </label>;
}

export function Group({ title, description, actions, children, className = "" }: { title: string; description?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`editor-group molde-box ${className}`}
    style={{ background: "transparent", borderColor: "var(--orion-line)", borderRadius: 14, padding: 18, color: "var(--orion-ink)" }}>
    <div className="editor-group-heading"><div>
      <h3 style={{ color: "var(--orion-ink)", fontSize: 15 }}>{title}</h3>
      {description && <p style={{ color: "var(--orion-muted)", fontSize: 12.5 }}>{description}</p>}
    </div>{actions}</div>
    {children}
  </section>;
}

export function TextStyleEditor({ value, onChange, appearance, itemStyleOverrides = false, showPreserveLineBreaks = true }: { value: TextStyle; onChange: (value: TextStyle) => void; appearance: Pick<PresellConfig["appearance"], "fontFamily" | "textColor">; itemStyleOverrides?: boolean; showPreserveLineBreaks?: boolean }) {
  const update = <K extends keyof TextStyle>(key: K, next: TextStyle[K]) => onChange({ ...value, [key]: next });
  return <details className="text-style-details paridade-avancado molde-avancado">
    <summary>Estilo deste texto</summary>
    <div className="editor-fields-grid">
      {!itemStyleOverrides && <>
        <ToggleControl label="Usar cor global" checked={value.inheritGlobalColor} onChange={inheritGlobalColor => update("inheritGlobalColor", inheritGlobalColor)} />
        <ColorField label="Cor" value={value.inheritGlobalColor ? appearance.textColor : value.color} disabled={value.inheritGlobalColor} onChange={color => update("color", color)} />
      </>}
      <ToggleControl label="Usar fonte global" checked={value.inheritGlobalFont} onChange={inheritGlobalFont => update("inheritGlobalFont", inheritGlobalFont)} />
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
      {showPreserveLineBreaks && <ToggleControl label="Preservar quebras de linha" checked={value.preserveLineBreaks} onChange={preserve => update("preserveLineBreaks", preserve)} />}
      <ToggleControl label="Exibir este texto" checked={value.visible} onChange={visible => update("visible", visible)} />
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
        ? <textarea value={value} maxLength={maxLength} placeholder={placeholder} rows={3} autoComplete="off" onChange={event => onChange(event.target.value)} />
        : <input value={value} maxLength={maxLength} placeholder={placeholder} autoComplete="off" autoCorrect="off" spellCheck={false} onChange={event => onChange(event.target.value)} />}
      <button type="button" className="paridade-emoji-btn" aria-label="Inserir emoji" aria-expanded={open} onClick={() => setOpen(v => !v)}>☺</button>
    </div>
    {open && <div className="paridade-emoji-picker">{emojiChoices.map(emoji =>
      <button type="button" key={emoji} aria-label={`Inserir ${emoji}`} onClick={() => { onChange((value + emoji).slice(0, maxLength)); setOpen(false); }}>{emoji}</button>)}</div>}
    {help && <small className="field-help paridade-field-help">{help}</small>}
  </label>;
}

/** Cabeçalho de bloco do ZIP: ⠿ #N título ↑ ↓ ⌃/⌄ switch 🗑. */
export function BlockCardHeader({ index, title, expanded, enabled, canMoveUp, canMoveDown, onToggleExpand, onMoveUp, onMoveDown, onToggleEnabled, onDelete }: {
  index: number; title: string; expanded: boolean; enabled: boolean;
  canMoveUp?: boolean; canMoveDown?: boolean;
  onToggleExpand: () => void; onMoveUp?: () => void; onMoveDown?: () => void;
  onToggleEnabled: (enabled: boolean) => void; onDelete: () => void;
}) {
  return <header className="paridade-block-head">
    <span className="paridade-drag" aria-hidden="true">⠿</span>
    <span className="paridade-block-num">#{index + 1}</span>
    <strong className="paridade-block-title">{title}</strong>
    {onMoveUp && <button type="button" className="paridade-mini-btn" aria-label="Mover para cima" disabled={!canMoveUp} onClick={onMoveUp}>↑</button>}
    {onMoveDown && <button type="button" className="paridade-mini-btn" aria-label="Mover para baixo" disabled={!canMoveDown} onClick={onMoveDown}>↓</button>}
    <button type="button" className="paridade-mini-btn" aria-label={expanded ? "Recolher bloco" : "Expandir bloco"} aria-expanded={expanded} onClick={onToggleExpand}>{expanded ? "⌃" : "⌄"}</button>
    <ToggleControl variant="bare" label="Mostrar bloco na página" checked={enabled} onChange={onToggleEnabled} />
    <button type="button" className="paridade-mini-btn paridade-danger" aria-label="Excluir bloco" onClick={onDelete}>🗑</button>
  </header>;
}
