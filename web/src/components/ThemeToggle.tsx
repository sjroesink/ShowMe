import { Moon, Sun } from "lucide-react";
import { setThemeMode, useThemeMode } from "../theme";

export function ThemeToggle() {
  const mode = useThemeMode();
  const isDark = mode === "dark";

  return (
    <button
      type="button"
      onClick={() => setThemeMode(isDark ? "light" : "dark")}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Light mode" : "Dark mode"}
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-chip hover:text-fg-strong focus-visible:outline-2 focus-visible:outline-fg-faint cursor-pointer"
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
