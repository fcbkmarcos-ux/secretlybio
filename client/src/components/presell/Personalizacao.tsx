import { Monitor, Moon, Sun } from "lucide-react";
import {
  FONTS, PALETTES, useTheme,
  type DensityId, type FontId, type PaletteId, type ThemeMode,
} from "@/contexts/ThemeContext";

const MODES: Array<{ id: ThemeMode; label: string; Icon: typeof Sun }> = [
  { id: "system", label: "Sistema", Icon: Monitor },
  { id: "light", label: "Claro", Icon: Sun },
  { id: "dark", label: "Escuro", Icon: Moon },
];

const DENSITIES: Array<{ id: DensityId; label: string }> = [
  { id: "confortavel", label: "Confortável" },
  { id: "compacta", label: "Compacta" },
];

/**
 * Configurações > Personalização.
 * - variant="page": tela completa do dashboard (card "Personalização").
 * - variant="compact" (padrão): só o Modo do Tema, como já era na sidebar do editor.
 */
export function Personalizacao({ variant = "compact" }: { variant?: "compact" | "page" }) {
  const { mode, setMode, palette, setPalette, font, setFont, density, setDensity } = useTheme();

  if (variant === "compact") {
    return (
      <div className="personalizacao" aria-label="Personalização">
        <span className="personalizacao-label">Personalização · Modo do Tema</span>
        <div className="segmented-control personalizacao-modes" role="group" aria-label="Modo do Tema">
          {MODES.map(({ id, label, Icon }) => (
            <button key={id} type="button" className={mode === id ? "selected" : ""} aria-pressed={mode === id} onClick={() => setMode(id)}>
              <Icon size={14} />{label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="paridade-personalizacao">
      <header className="paridade-personalizacao-header">
        <h1 className="paridade-personalizacao-title">Configurações</h1>
        <p className="paridade-personalizacao-subtitle">Personalização da interface do LinkMach.</p>
      </header>

      <section className="paridade-personalizacao-card" aria-labelledby="paridade-personalizacao-card-title">
        <h2 id="paridade-personalizacao-card-title" className="paridade-personalizacao-card-title">Personalização</h2>

        <div className="paridade-personalizacao-group">
          <span className="paridade-personalizacao-label" id="paridade-tema-label">Modo do Tema</span>
          <div className="paridade-segmented" role="group" aria-labelledby="paridade-tema-label">
            {MODES.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                className={`paridade-segmented-option${mode === id ? " paridade-segmented-option--selected" : ""}`}
                aria-pressed={mode === id}
                onClick={() => setMode(id)}
              >
                <Icon size={15} />{label}
              </button>
            ))}
          </div>
          <p className="paridade-personalizacao-help">Sistema segue o tema do seu aparelho.</p>
        </div>

        <div className="paridade-personalizacao-group">
          <span className="paridade-personalizacao-label" id="paridade-paleta-label">Paleta de Cores</span>
          <div className="paridade-palette-options" role="group" aria-labelledby="paridade-paleta-label">
            {(Object.keys(PALETTES) as PaletteId[]).map(id => (
              <button
                key={id}
                type="button"
                className={`paridade-palette-option${palette === id ? " paridade-palette-option--selected" : ""}`}
                aria-pressed={palette === id}
                onClick={() => setPalette(id)}
              >
                <span className="paridade-palette-swatch" style={{ background: PALETTES[id].accent }} aria-hidden="true" />
                {PALETTES[id].label}
              </button>
            ))}
          </div>
          <p className="paridade-personalizacao-help">A cor de destaque da interface: botões, seleções e interruptores.</p>
        </div>

        <div className="paridade-personalizacao-group">
          <label className="paridade-personalizacao-label" htmlFor="paridade-fonte-select">Fonte</label>
          <select
            id="paridade-fonte-select"
            className="paridade-select paridade-personalizacao-font-select"
            value={font}
            onChange={event => setFont(event.target.value as FontId)}
          >
            {FONTS.map(option => <option key={option} value={option}>{option}</option>)}
          </select>
        </div>

        <div className="paridade-personalizacao-group">
          <span className="paridade-personalizacao-label" id="paridade-densidade-label">Densidade da interface</span>
          <div className="paridade-segmented" role="group" aria-labelledby="paridade-densidade-label">
            {DENSITIES.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                className={`paridade-segmented-option${density === id ? " paridade-segmented-option--selected" : ""}`}
                aria-pressed={density === id}
                onClick={() => setDensity(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
