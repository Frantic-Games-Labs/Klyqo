"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Dices,
  Gamepad2,
  Moon,
  Search,
  Sun,
  Volume2,
  VolumeX,
} from "lucide-react";

interface NavbarProps {
  onFocusSearch?: () => void;
  onRandomGame?: () => void;
  uiSfx?: boolean;
  onToggleUiSfx?: () => void;
}

export default function Navbar({
  onFocusSearch,
  onRandomGame,
  uiSfx,
  onToggleUiSfx,
}: NavbarProps) {
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    const current = document.documentElement.getAttribute("data-theme");
    if (current === "light" || current === "dark") {
      queueMicrotask(() => setTheme(current));
    }
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("klyqo:theme", next);
    } catch {}
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="tactile-btn flex items-center gap-2.5 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--brand)] text-white">
            <Gamepad2 className="h-5 w-5" />
          </span>
          <span className="text-lg font-bold tracking-tight text-[var(--text)]">
            KLYQO
          </span>
        </Link>

        <nav className="flex items-center gap-2">
          {onFocusSearch && (
            <button
              type="button"
              onClick={onFocusSearch}
              className="tactile-btn hidden items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--muted)] hover:text-[var(--text)] sm:inline-flex"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search</span>
            </button>
          )}

          {onRandomGame && (
            <button
              type="button"
              onClick={onRandomGame}
              className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-medium text-[var(--text)] hover:border-[var(--brand)]"
              title="Play a random game"
            >
              <Dices className="h-4 w-4 text-[var(--brand)]" />
              <span className="hidden sm:inline">Surprise me</span>
            </button>
          )}

          {onToggleUiSfx && (
            <button
              type="button"
              onClick={onToggleUiSfx}
              aria-label={uiSfx ? "Mute UI sounds" : "Enable UI sounds"}
              title={uiSfx ? "UI sounds: On" : "UI sounds: Off"}
              className="tactile-btn inline-flex items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--muted)] hover:text-[var(--text)]"
            >
              {uiSfx ? (
                <Volume2 className="h-4 w-4 text-[var(--mint)]" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
            className="tactile-btn inline-flex items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--muted)] hover:text-[var(--text)]"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </nav>
      </div>
    </header>
  );
}
