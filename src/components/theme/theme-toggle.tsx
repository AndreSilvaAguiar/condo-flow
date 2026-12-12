"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

const THEME_STORAGE_KEY = "condoflow_theme";
const THEME_EVENT = "condoflow-theme-change";

export interface ThemeToggleProps {
  variant?: "navy" | "surface";
  className?: string;
}

export function ThemeToggle({ variant = "surface", className }: ThemeToggleProps) {
  const [mounted, setMounted] = useState(false);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const syncTheme = () => {
      setIsDark(document.documentElement.classList.contains("dark"));
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const nextDark = event.newValue === "dark";
      document.documentElement.classList.toggle("dark", nextDark);
      setIsDark(nextDark);
    };

    syncTheme();
    setMounted(true);

    window.addEventListener(THEME_EVENT, syncTheme);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, syncTheme);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  function toggleTheme() {
    const nextDark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", nextDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextDark ? "dark" : "light");
    } catch {
      // Ignore storage errors (private mode / quota)
    }
    setIsDark(nextDark);
    window.dispatchEvent(new Event(THEME_EVENT));
  }

  const label = !mounted
    ? "Alternar tema"
    : isDark
      ? "Ativar modo claro"
      : "Ativar modo escuro";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2",
        variant === "navy"
          ? "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white focus-visible:ring-offset-[#0F172A]"
          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 focus-visible:ring-offset-white dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10 dark:focus-visible:ring-offset-[#0B0F17]",
        className
      )}
    >
      {!mounted ? (
        <Moon className="h-4 w-4 opacity-0" aria-hidden="true" />
      ) : isDark ? (
        <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  );
}
