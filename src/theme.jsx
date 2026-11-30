import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from "react";
import { DEFAULT_PALETTE_ID, getPalette, isPaletteId } from "./themes";
import { loadPalettePreference, loadThemePreference, savePalettePreference, saveThemePreference } from "./utils/storage";

const ThemeContext = createContext(null);

export function applyAppearance(mode, paletteId) {
  if (typeof document === "undefined") return;
  const palette = getPalette(paletteId);
  const resolvedMode = mode === "dark" ? "dark" : "light";
  const root = document.documentElement;
  root.dataset.palette = palette.id;
  root.classList.toggle("dark", resolvedMode === "dark");
  root.style.colorScheme = resolvedMode;
  // Tab bar + system chrome stay neutral white/black so palette accents never tint them violet.
  const chromeColor = resolvedMode === "dark" ? "#09090b" : "#ffffff";
  const pageColor = palette.themeColor[resolvedMode];
  root.style.setProperty("--chrome-bg", chromeColor);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", chromeColor);
  document.documentElement.style.backgroundColor = pageColor;
  if (document.body) document.body.style.backgroundColor = pageColor;
}

export function ThemeProvider({ children }) {
  const [mode, setModeState] = useState(() => (typeof window === "undefined" ? "light" : loadThemePreference()));
  const [palette, setPaletteState] = useState(() => {
    if (typeof window === "undefined") return DEFAULT_PALETTE_ID;
    const stored = loadPalettePreference();
    return isPaletteId(stored) ? stored : DEFAULT_PALETTE_ID;
  });

  useLayoutEffect(() => {
    const resolvedPalette = isPaletteId(palette) ? palette : DEFAULT_PALETTE_ID;
    applyAppearance(mode, resolvedPalette);
    saveThemePreference(mode);
    savePalettePreference(resolvedPalette);
  }, [mode, palette]);

  const setMode = useCallback((next) => {
    setModeState(next === "dark" ? "dark" : "light");
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((current) => (current === "dark" ? "light" : "dark"));
  }, []);

  const setPalette = useCallback((id) => {
    if (isPaletteId(id)) setPaletteState(id);
  }, []);

  const value = useMemo(
    () => ({ mode, palette, setMode, setPalette, toggleMode }),
    [mode, palette, setMode, setPalette, toggleMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within ThemeProvider");
  return context;
}
