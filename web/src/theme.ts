import { useSyncExternalStore } from "react";

export type ThemeMode = "light" | "dark";

const STORAGE_KEY = "showme-theme";

function readStored(): ThemeMode | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function systemMode(): ThemeMode {
  if (typeof window.matchMedia !== "function") return "dark";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

let current: ThemeMode = readStored() ?? systemMode();
const listeners = new Set<() => void>();

function apply(mode: ThemeMode) {
  document.documentElement.dataset.theme = mode;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute("content", mode === "light" ? "#fafafa" : "#161616");
  }
}

apply(current);

// Follow the OS setting until the user picks a mode with the toggle.
if (typeof window.matchMedia === "function") {
  window.matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", () => {
    if (readStored()) return;
    setThemeMode(systemMode(), { persist: false });
  });
}

export function getThemeMode(): ThemeMode {
  return current;
}

export function setThemeMode(mode: ThemeMode, { persist = true } = {}) {
  current = mode;
  apply(mode);
  if (persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Storage can be unavailable (private window); the mode still applies for this page.
    }
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribe, getThemeMode, getThemeMode);
}
