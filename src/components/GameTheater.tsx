"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  Flame,
  Gamepad2,
  Info,
  Maximize2,
  Minimize2,
  RotateCcw,
  Trophy,
  X,
} from "lucide-react";
import type { Game, Score } from "@/db/schema";
import AdSlot from "@/components/AdSlot";
import { normalizePlayableUrl } from "@/lib/game-validation";

interface GameTheaterProps {
  game: Game;
  onClose?: () => void;
  onHypeUpdated?: (slug: string, hypes: number) => void;
  onPlayRecorded?: (slug: string, plays: number) => void;
  standalone?: boolean;
}

export function isExternalGame(game: Game): boolean {
  return (
    game.source === "external" ||
    game.source === "embed" ||
    Boolean(game.url && /^https?:\/\//i.test(game.url.trim()))
  );
}

export function resolveGameSrc(game: Game): string {
  if (isExternalGame(game) && game.url) {
    return normalizePlayableUrl(game.url);
  }
  if (game.url && game.url.startsWith("/")) {
    return game.url;
  }
  return `/games/${game.slug}/index.html`;
}

export default function GameTheater({
  game,
  onClose,
  onHypeUpdated,
  onPlayRecorded,
  standalone = false,
}: GameTheaterProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const [reloadNonce, setReloadNonce] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [slowWarning, setSlowWarning] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fsHeaderVisible, setFsHeaderVisible] = useState(true);
  const fsHeaderHoveredRef = useRef(false);
  const fsHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showControls, setShowControls] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [hypes, setHypes] = useState(game.hypes);
  const [hyping, setHyping] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [personalBest, setPersonalBest] = useState<number>(0);
  const [scores, setScores] = useState<Score[]>([]);
  const [lastScoreToast, setLastScoreToast] = useState<string | null>(null);
  const [playerName, setPlayerName] = useState("Player");

  const gameSrc = resolveGameSrc(game);

  const fitIframeViewport = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe || isExternalGame(game)) return;
    try {
      const doc = iframe.contentDocument;
      if (!doc?.documentElement) return;
      const htmlEl = doc.documentElement;
      htmlEl.style.zoom = "";
      const cw = iframe.clientWidth;
      const ch = iframe.clientHeight;
      if (cw <= 0 || ch <= 0) return;

      // Measure both the root document and any full-screen internal scrollers
      const contentW = htmlEl.scrollWidth;
      let contentH = htmlEl.scrollHeight;
      for (const el of doc.querySelectorAll<HTMLElement>("*")) {
        if (el.clientHeight >= ch - 8 && el.scrollHeight > contentH) {
          const style = doc.defaultView?.getComputedStyle(el);
          if (style && (style.overflowY === "auto" || style.overflowY === "scroll")) {
            contentH = el.scrollHeight;
          }
        }
      }

      if (contentW > cw + 2 || contentH > ch + 2) {
        const scale = Math.max(0.55, Math.min(1, cw / contentW, ch / contentH));
        if (scale < 0.99) {
          htmlEl.style.zoom = scale.toFixed(4);
        }
      }
    } catch {
      // Cross-origin iframe
    }
  }, [game]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    queueMicrotask(() => {
      try {
        if (
          iframe.contentDocument?.readyState === "complete" &&
          iframe.contentDocument.location?.href !== "about:blank"
        ) {
          setLoaded(true);
          fitIframeViewport();
        }
      } catch {
        // Cross-origin iframe
      }
    });
  }, [fitIframeViewport, gameSrc, reloadNonce]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      fitIframeViewport();
    });
    ro.observe(iframe);
    return () => ro.disconnect();
  }, [fitIframeViewport, loaded]);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const savedBest = Number(localStorage.getItem(`klyqo:best:${game.slug}`) || 0);
        if (Number.isFinite(savedBest)) setPersonalBest(savedBest);
        const alias = localStorage.getItem("klyqo:alias");
        if (alias) setPlayerName(alias);
      } catch {}
    });
  }, [game.slug]);

  useEffect(() => {
    let active = true;
    fetch(`/api/games/${game.slug}/play`, { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.plays && onPlayRecorded) {
          onPlayRecorded(game.slug, data.plays);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [game.slug, onPlayRecorded]);

  const loadScores = useCallback(() => {
    fetch(`/api/games/${game.slug}/scores`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.scores)) setScores(data.scores);
      })
      .catch(() => {});
  }, [game.slug]);

  useEffect(() => {
    loadScores();
  }, [loadScores]);

  useEffect(() => {
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const id = setTimeout(() => setSlowWarning(true), 6000);
    return () => clearTimeout(id);
  }, [game.slug, reloadNonce]);

  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return;
      const data = event.data;
      if (!data || typeof data !== "object") return;

      if (data.type === "klyqo:close" && onClose) {
        onClose();
        return;
      }

      if (data.type === "klyqo:score" && typeof data.score === "number" && Number.isFinite(data.score)) {
        const cleanScore = Math.max(0, Math.floor(data.score));
        let isNewBest = false;
        setPersonalBest((prev) => {
          isNewBest = cleanScore > prev;
          const next = Math.max(prev, cleanScore);
          try {
            localStorage.setItem(`klyqo:best:${game.slug}`, String(next));
          } catch {}
          return next;
        });

        setLastScoreToast(
          isNewBest ? `NEW BEST: ${cleanScore.toLocaleString()}!` : `+${cleanScore.toLocaleString()} recorded`
        );
        setTimeout(() => setLastScoreToast(null), 4000);

        try {
          const res = await fetch(`/api/games/${game.slug}/scores`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ player: playerName, score: cleanScore }),
          });
          if (res.ok) {
            const json = await res.json();
            if (Array.isArray(json.scores)) setScores(json.scores);
          }
        } catch {}
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [game.slug, onClose, playerName]);

  const handleHype = async () => {
    if (hyping) return;
    setHyping(true);
    setHypes((h) => h + 1);
    try {
      const res = await fetch(`/api/games/${game.slug}/hype`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.hypes === "number") {
          setHypes(data.hypes);
          onHypeUpdated?.(game.slug, data.hypes);
        }
      }
    } finally {
      setHyping(false);
    }
  };

  const clearFsHideTimer = useCallback(() => {
    if (fsHideTimerRef.current) {
      clearTimeout(fsHideTimerRef.current);
      fsHideTimerRef.current = null;
    }
  }, []);

  const scheduleFsHide = useCallback(
    (delayMs = 400) => {
      clearFsHideTimer();
      fsHideTimerRef.current = setTimeout(() => {
        if (!fsHeaderHoveredRef.current) {
          setFsHeaderVisible(false);
        }
      }, delayMs);
    },
    [clearFsHideTimer]
  );

  const revealFsHeader = useCallback(() => {
    clearFsHideTimer();
    setFsHeaderVisible(true);
  }, [clearFsHideTimer]);

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {}
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    clearFsHideTimer();
    if (!isFullscreen) {
      fsHeaderHoveredRef.current = false;
      queueMicrotask(() => setFsHeaderVisible(true));
      return;
    }
    queueMicrotask(() => setFsHeaderVisible(true));
    if (!showControls && !showLeaderboard) {
      scheduleFsHide(1100);
    }
    return clearFsHideTimer;
  }, [isFullscreen, showControls, showLeaderboard, clearFsHideTimer, scheduleFsHide]);

  // Also listen inside same-origin iframe so moving cursor to top edge from within a game reveals the bar
  useEffect(() => {
    if (!isFullscreen || isExternalGame(game)) return;
    const iframe = iframeRef.current;
    let doc: Document | null = null;
    try {
      doc = iframe?.contentDocument ?? null;
    } catch {
      return;
    }
    if (!doc) return;

    const onFrameMove = (e: MouseEvent) => {
      if (e.clientY <= 14) {
        revealFsHeader();
      } else if (e.clientY > 80 && !fsHeaderHoveredRef.current && !showControls && !showLeaderboard) {
        scheduleFsHide(350);
      }
    };
    doc.addEventListener("mousemove", onFrameMove);
    return () => {
      try {
        doc?.removeEventListener("mousemove", onFrameMove);
      } catch {}
    };
  }, [isFullscreen, loaded, game, showControls, showLeaderboard, revealFsHeader, scheduleFsHide]);

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
  const ss = String(elapsedSec % 60).padStart(2, "0");

  return (
    <div
      ref={containerRef}
      onMouseMove={(e) => {
        if (!isFullscreen) return;
        const top = containerRef.current?.getBoundingClientRect().top ?? 0;
        if (e.clientY - top <= 14) {
          revealFsHeader();
        }
      }}
      className={
        standalone
          ? "relative flex h-screen flex-col bg-[#0a0b0e]"
          : "fixed inset-0 z-50 flex flex-col bg-[#0a0b0e]/96 backdrop-blur-xl"
      }
    >
      {/* Top-edge taskbar sensor strip in fullscreen */}
      {isFullscreen && !fsHeaderVisible && !showControls && !showLeaderboard && (
        <div
          aria-hidden="true"
          data-testid="fs-top-sensor"
          onMouseEnter={revealFsHeader}
          onMouseMove={revealFsHeader}
          className="absolute inset-x-0 top-0 z-30 h-3.5"
        />
      )}

      {/* Top Bezel HUD */}
      <div
        data-testid="theater-header"
        onMouseEnter={() => {
          if (!isFullscreen) return;
          fsHeaderHoveredRef.current = true;
          revealFsHeader();
        }}
        onMouseLeave={() => {
          if (!isFullscreen) return;
          fsHeaderHoveredRef.current = false;
          if (!showControls && !showLeaderboard) {
            scheduleFsHide(350);
          }
        }}
        className={`fs-hud-bar flex items-center justify-between gap-3 border-b border-[#27272e] px-4 py-2.5 ${
          isFullscreen
            ? `absolute inset-x-0 top-0 z-40 bg-[#121215]/95 shadow-2xl backdrop-blur-md ${
                fsHeaderVisible || showControls || showLeaderboard
                  ? "pointer-events-auto translate-y-0 opacity-100"
                  : "pointer-events-none -translate-y-full opacity-0"
              }`
            : "relative bg-[#121215]"
        }`}
      >
        {/* Left — Klyqo home link */}
        <Link
          href="/"
          className="tactile-btn flex items-center gap-2 rounded-xl px-1 py-1 hover:opacity-80 transition-opacity shrink-0"
          title="Back to Klyqo"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#e11d48] text-white">
            <Gamepad2 className="h-4 w-4" />
          </span>
          <span className="hidden text-sm font-bold tracking-tight text-[#f5f7fa] sm:block">
            KLYQO
          </span>
        </Link>

        {/* Centre — game title + category + session */}
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-[#f5f7fa] sm:text-base">{game.title}</h2>
            <span className="rounded-md border border-[#252936] bg-[#191c24] px-1.5 py-0.5 font-mono text-[10px] text-[#98a1b3]">
              {game.category}
            </span>
          </div>
          <p className="hidden font-mono text-[11px] text-[#98a1b3] sm:block">
            SESSION {mm}:{ss} · BEST {personalBest.toLocaleString()}
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {lastScoreToast && (
            <span className="rounded-lg bg-[#2ee59d]/15 px-2.5 py-1 font-mono text-xs font-semibold text-[#2ee59d]">
              {lastScoreToast}
            </span>
          )}

          <button
            type="button"
            onClick={handleHype}
            disabled={hyping}
            className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[#252936] bg-[#191c24] px-2.5 py-1.5 font-mono text-xs text-[#f5f7fa] hover:border-[#ff5a36]"
            title="Hype this game"
          >
            <Flame className="h-3.5 w-3.5 text-[#ff5a36]" />
            <span>{hypes}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowLeaderboard((v) => !v);
              setShowControls(false);
            }}
            className={`tactile-btn inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium ${
              showLeaderboard
                ? "border-[#2ee59d] bg-[#2ee59d]/10 text-[#2ee59d]"
                : "border-[#252936] bg-[#191c24] text-[#f5f7fa] hover:border-[#383f52]"
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Scores</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowControls((v) => !v);
              setShowLeaderboard(false);
            }}
            className={`tactile-btn inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium ${
              showControls
                ? "border-[#ff5a36] bg-[#ff5a36]/10 text-[#ff5a36]"
                : "border-[#252936] bg-[#191c24] text-[#f5f7fa] hover:border-[#383f52]"
            }`}
          >
            <Info className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Controls</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setLoaded(false);
              setSlowWarning(false);
              setReloadNonce((n) => n + 1);
            }}
            className="tactile-btn inline-flex items-center gap-1 rounded-xl border border-[#252936] bg-[#191c24] p-1.5 text-[#f5f7fa] hover:border-[#383f52]"
            title="Restart game"
            aria-label="Restart game"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="tactile-btn inline-flex items-center gap-1 rounded-xl border border-[#252936] bg-[#191c24] p-1.5 text-[#f5f7fa] hover:border-[#383f52]"
            title="Toggle fullscreen"
            aria-label="Toggle fullscreen"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>

          <a
            href={gameSrc}
            target="_blank"
            rel="noopener noreferrer"
            className="tactile-btn inline-flex items-center gap-1 rounded-xl border border-[#252936] bg-[#191c24] p-1.5 text-[#f5f7fa] hover:border-[#383f52]"
            title="Open in new tab"
            aria-label="Open in new tab"
          >
            <ExternalLink className="h-4 w-4" />
          </a>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="tactile-btn inline-flex items-center gap-1 rounded-xl border border-[#252936] bg-[#191c24] px-2.5 py-1.5 text-xs font-semibold text-[#f5f7fa] hover:border-[#fb7185] hover:text-[#fb7185]"
              aria-label="Close player"
            >
              <X className="h-4 w-4" />
              <span className="hidden sm:inline">Esc</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Stage (with Vertical & Horizontal Ad Rails when NOT in fullscreen) */}
      <div className="flex flex-1 flex-col overflow-hidden bg-[#08090c]">
        <div className="flex flex-1 items-stretch overflow-hidden">
          {!isFullscreen && (
            <div className="hidden shrink-0 items-center justify-center px-3 py-3 xl:flex">
              <AdSlot variant="vertical" label="Sponsored" className="!min-h-0 h-full max-h-[600px]" />
            </div>
          )}

          <div
            className={`relative flex-1 overflow-hidden bg-[#08090c] ${
              isFullscreen
                ? ""
                : "md:my-2 [@media(min-height:760px)]:my-3 md:rounded-xl md:border md:border-[#27272e]"
            }`}
          >
            {!loaded && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#0a0b0e]">
                <div
                  className="h-8 w-8 animate-spin rounded-full border-2 border-[#252936]"
                  style={{ borderTopColor: game.accent }}
                />
                <p className="font-mono text-xs text-[#98a1b3]">Booting {game.title}...</p>
                {slowWarning && (
                  <div className="mt-2 flex flex-col items-center gap-2 rounded-xl border border-[#252936] bg-[#12141a] px-4 py-3 text-center">
                    <p className="text-xs text-[#98a1b3]">
                      Taking longer than usual or blocked from embedding?
                    </p>
                    <a
                      href={gameSrc}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#e11d48] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Launch in new tab <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </div>
            )}

            <iframe
              key={`${game.slug}-${reloadNonce}`}
              ref={iframeRef}
              src={gameSrc}
              title={game.title}
              onLoad={() => {
                setLoaded(true);
                fitIframeViewport();
                setTimeout(fitIframeViewport, 150);
              }}
              allow="fullscreen; autoplay; gamepad"
              sandbox={
                isExternalGame(game)
                  ? "allow-scripts allow-same-origin allow-pointer-lock allow-popups allow-forms"
                  : undefined
              }
              className="h-full w-full border-0"
            />

            {showControls && (
              <div
                className={`absolute right-4 z-20 w-72 rounded-2xl border border-[#252936] bg-[#12141a]/95 p-4 shadow-2xl backdrop-blur-md ${
                  isFullscreen ? "top-16" : "top-4"
                }`}
              >
                <h3 className="text-sm font-bold text-[#f5f7fa]">Controls</h3>
                <p className="mt-1.5 font-mono text-xs leading-relaxed text-[#98a1b3]">
                  {game.controls}
                </p>
                <div className="mt-3 border-t border-[#252936] pt-3">
                  <label className="block text-[11px] font-medium text-[#98a1b3]">
                    Leaderboard Handle
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={playerName}
                    onChange={(e) => {
                      const v = e.target.value;
                      setPlayerName(v);
                      try {
                        localStorage.setItem("klyqo:alias", v);
                      } catch {}
                    }}
                    className="mt-1 w-full rounded-lg border border-[#252936] bg-[#0a0b0e] px-2.5 py-1.5 font-mono text-xs text-[#f5f7fa] focus:border-[#e11d48] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {showLeaderboard && (
              <div
                className={`absolute right-4 z-20 w-72 rounded-2xl border border-[#252936] bg-[#12141a]/95 p-4 shadow-2xl backdrop-blur-md ${
                  isFullscreen ? "top-16" : "top-4"
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#f5f7fa]">Top Scores</h3>
                  <span className="font-mono text-[11px] text-[#2ee59d]">LIVE</span>
                </div>
                {scores.length === 0 ? (
                  <p className="mt-3 text-xs text-[#98a1b3]">
                    No scores recorded yet. Finish a round to claim #1.
                  </p>
                ) : (
                  <ol className="mt-3 space-y-1.5">
                    {scores.slice(0, 8).map((s, idx) => (
                      <li
                        key={s.id}
                        className="flex items-center justify-between rounded-lg bg-[#0a0b0e] px-2.5 py-1.5 font-mono text-xs"
                      >
                        <span className="flex items-center gap-2 text-[#f5f7fa]">
                          <span className="text-[#98a1b3]">#{idx + 1}</span>
                          <span className="max-w-[120px] truncate">{s.player}</span>
                        </span>
                        <span className="font-bold text-[#2ee59d]">
                          {s.score.toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </div>

          {!isFullscreen && (
            <div className="hidden shrink-0 items-center justify-center px-3 py-3 xl:flex">
              <AdSlot variant="vertical" label="Sponsored" className="!min-h-0 h-full max-h-[600px]" />
            </div>
          )}
        </div>

        {!isFullscreen && (
          <div className="hidden shrink-0 items-center justify-center border-t border-[#27272e] bg-[#09090b] px-4 py-2.5 [@media(min-width:768px)_and_(min-height:760px)]:flex">
            <AdSlot variant="horizontal" label="Sponsored" />
          </div>
        )}
      </div>
    </div>
  );
}
