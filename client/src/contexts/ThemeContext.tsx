import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "system" | "light" | "dark";
type Theme = "light" | "dark";

export type PaletteId = "roxo" | "azul" | "verde" | "rosa" | "ambar";
export type FontId = "Inter" | "DM Sans" | "Poppins" | "Montserrat";
export type DensityId = "confortavel" | "compacta";

/** Cor de destaque de cada paleta (botões, seleções e interruptores). */
export const PALETTES: Record<PaletteId, { label: string; accent: string; accentHover: string }> = {
  roxo: { label: "Roxo", accent: "#7c3aed", accentHover: "#6d28d9" },
  azul: { label: "Azul", accent: "#2563eb", accentHover: "#1d4ed8" },
  verde: { label: "Verde", accent: "#059669", accentHover: "#047857" },
  rosa: { label: "Rosa", accent: "#db2777", accentHover: "#be185d" },
  ambar: { label: "Âmbar", accent: "#d97706", accentHover: "#b45309" },
};

export const FONTS: FontId[] = ["Inter", "DM Sans", "Poppins", "Montserrat"];

interface ThemeContextType {
  theme: Theme;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  toggleTheme?: () => void;
  switchable: boolean;
  palette: PaletteId;
  setPalette: (palette: PaletteId) => void;
  font: FontId;
  setFont: (font: FontId) => void;
  density: DensityId;
  setDensity: (density: DensityId) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
const STORAGE_KEY = "linkmach-tema";
const PALETTE_KEY = "linkmach-paleta";
const FONT_KEY = "linkmach-fonte";
const DENSITY_KEY = "linkmach-densidade";
const FONT_LINK_ID = "linkmach-fontes-personalizacao";

function stored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
  } catch { return fallback; }
}

function persist(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* sem persistencia */ }
}

/** Garante as 4 fontes da Personalização carregadas (Montserrat não vem no CSS base). */
function ensureFontsLoaded() {
  if (typeof document === "undefined" || document.getElementById(FONT_LINK_ID)) return;
  const link = document.createElement("link");
  link.id = FONT_LINK_ID;
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Inter:wght@400;500;600;700;800&family=Montserrat:wght@400;500;600;700;800&family=Poppins:wght@400;500;600;700;800&display=swap";
  document.head.appendChild(link);
}

function systemTheme(): Theme {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function ThemeProvider({ children }: { children: React.ReactNode; defaultTheme?: Theme; switchable?: boolean }) {
  const [mode, setModeState] = useState<ThemeMode>(() => stored(STORAGE_KEY, ["system", "light", "dark"] as const, "dark"));
  const [palette, setPaletteState] = useState<PaletteId>(() => stored(PALETTE_KEY, Object.keys(PALETTES) as PaletteId[], "roxo"));
  const [font, setFontState] = useState<FontId>(() => stored(FONT_KEY, FONTS, "Inter"));
  const [density, setDensityState] = useState<DensityId>(() => stored(DENSITY_KEY, ["confortavel", "compacta"] as const, "confortavel"));
  const [system, setSystem] = useState<Theme>(systemTheme);

  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => setSystem(systemTheme());
    query.addEventListener?.("change", onChange);
    return () => query.removeEventListener?.("change", onChange);
  }, []);

  const theme: Theme = mode === "system" ? system : mode;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.classList.toggle("light", theme === "light");
    root.style.colorScheme = theme;
    persist(STORAGE_KEY, mode);
  }, [theme, mode]);

  useEffect(() => {
    ensureFontsLoaded();
    const root = document.documentElement;
    const { accent, accentHover } = PALETTES[palette];
    root.dataset.paridadePalette = palette;
    root.dataset.paridadeFont = font;
    root.dataset.paridadeDensity = density;
    root.style.setProperty("--paridade-accent", accent);
    root.style.setProperty("--paridade-accent-hover", accentHover);
    // Translúcido da cor de destaque (item ativo da sidebar, selos).
    root.style.setProperty("--paridade-accent-soft", `${accent}2e`);
    root.style.setProperty("--paridade-on-accent", "#ffffff");
    root.style.setProperty("--paridade-font-family", `'${font}', system-ui, sans-serif`);
    root.style.setProperty("--paridade-density-row-padding", density === "compacta" ? "8px" : "14px");
    root.style.setProperty("--paridade-density-card-padding", density === "compacta" ? "14px" : "20px");
    root.style.setProperty("--paridade-density-gap", density === "compacta" ? "10px" : "16px");
    persist(PALETTE_KEY, palette);
    persist(FONT_KEY, font);
    persist(DENSITY_KEY, density);
  }, [palette, font, density]);

  return (
    <ThemeContext.Provider value={{
      theme,
      mode,
      setMode: setModeState,
      toggleTheme: () => setModeState(theme === "dark" ? "light" : "dark"),
      switchable: true,
      palette,
      setPalette: setPaletteState,
      font,
      setFont: setFontState,
      density,
      setDensity: setDensityState,
    }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within ThemeProvider");
  return context;
}
