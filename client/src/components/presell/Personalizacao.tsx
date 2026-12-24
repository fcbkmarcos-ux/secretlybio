import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type ThemeMode } from "@/contexts/ThemeContext";

const MODES: Array<{ id: ThemeMode; label: string; Icon: typeof Sun }> = [
  { id: "system", label: "Sistema", Icon: Monitor },
  { id: "light", label: "Claro", Icon: Sun },
  { id: "dark", label: "Escuro", Icon: Moon },
];

/** Configurações > Personalização > Modo do Tema (Sistema/Claro/Escuro). */
export function Personalizacao() {
  const { mode, setMode } = useTheme();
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
