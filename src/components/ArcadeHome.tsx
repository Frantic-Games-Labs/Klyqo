"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  Dices,
  Flame,
  Heart,
  Play,
  Search,
  Trophy,
  X,
} from "lucide-react";
import type { Game } from "@/db/schema";
import Navbar from "@/components/Navbar";
import GameTheater from "@/components/GameTheater";
import AdSlot from "@/components/AdSlot";

interface ArcadeHomeProps {
  initial: {
    games: Game[];
    total: number;
    categories: string[];
  };
}

function playUiClick(enabled: boolean, freq = 520) {
  if (!enabled) return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.035, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.045);
  } catch {}
}

export default function ArcadeHome({ initial }: ArcadeHomeProps) {
  const [games, setGames] = useState<Game[]>(initial.games);
  const [activeGame, setActiveGame] = useState<Game | null>(null);
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [uiSfx, setUiSfx] = useState(true);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [sort, setSort] = useState<"featured" | "plays" | "hypes" | "newest">("featured");

  const [favorites, setFavorites] = useState<string[]>([]);
  const [recentSlugs, setRecentSlugs] = useState<string[]>([]);
  const [bests, setBests] = useState<Record<string, number>>({});

  const [email, setEmail] = useState("");
  const [subState, setSubState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [subMsg, setSubMsg] = useState("");

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const favs = JSON.parse(localStorage.getItem("klyqo:favs") || "[]");
        if (Array.isArray(favs)) setFavorites(favs);
        const recents = JSON.parse(localStorage.getItem("klyqo:recent") || "[]");
        if (Array.isArray(recents)) setRecentSlugs(recents);

        const loadedBests: Record<string, number> = {};
        for (const g of initial.games) {
          const b = Number(localStorage.getItem(`klyqo:best:${g.slug}`) || 0);
          if (b > 0) loadedBests[g.slug] = b;
        }
        setBests(loadedBests);
      } catch {}
    });
  }, [initial.games]);

  const liveGames = useMemo(() => games.filter((g) => g.status === "live"), [games]);

  const featuredList = useMemo(() => {
    const f = liveGames.filter((g) => g.featured);
    return f.length > 0 ? f : liveGames.slice(0, 3);
  }, [liveGames]);

  const spotlight =
    featuredList[featuredIndex % Math.max(featuredList.length, 1)] ?? liveGames[0];

  const launchGame = useCallback(
    (game: Game) => {
      playUiClick(uiSfx, 660);
      setActiveGame(game);
      setRecentSlugs((prev) => {
        const next = [game.slug, ...prev.filter((s) => s !== game.slug)].slice(0, 6);
        try {
          localStorage.setItem("klyqo:recent", JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [uiSfx]
  );

  const launchRandom = useCallback(() => {
    if (liveGames.length === 0) return;
    const pool = activeGame ? liveGames.filter((g) => g.slug !== activeGame.slug) : liveGames;
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? liveGames[0];
    launchGame(pick);
  }, [activeGame, launchGame, liveGames]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (activeGame) return;

      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key.toLowerCase() === "r" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        launchRandom();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeGame, launchRandom]);

  const toggleFavorite = (slug: string) => {
    playUiClick(uiSfx, 480);
    setFavorites((prev) => {
      const next = prev.includes(slug) ? prev.filter((s) => s !== slug) : [slug, ...prev];
      try {
        localStorage.setItem("klyqo:favs", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    return games
      .filter((g) => {
        if (category === "Saved") return favorites.includes(g.slug);
        if (category !== "All" && g.category.toLowerCase() !== category.toLowerCase()) return false;
        if (!q) return true;
        return `${g.title} ${g.tagline} ${g.tags} ${g.category}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (sort === "plays") return b.plays - a.plays;
        if (sort === "hypes") return b.hypes - a.hypes;
        if (sort === "newest") return b.id - a.id;
        return Number(b.featured) - Number(a.featured) || a.sortOrder - b.sortOrder;
      });
  }, [category, favorites, games, search, sort]);

  const continueGames = useMemo(() => {
    return recentSlugs
      .map((s) => games.find((g) => g.slug === s))
      .filter((g): g is Game => Boolean(g));
  }, [games, recentSlugs]);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubState("loading");
    setSubMsg("");
    try {
      const res = await fetch("/api/subscribers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubState("error");
        setSubMsg(data.error ?? "Could not subscribe.");
      } else {
        setSubState("done");
        setSubMsg("You're on the KLYQO release list.");
        setEmail("");
      }
    } catch {
      setSubState("error");
      setSubMsg("Network error. Please try again.");
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Navbar
        onFocusSearch={() => searchInputRef.current?.focus()}
        onRandomGame={launchRandom}
        uiSfx={uiSfx}
        onToggleUiSfx={() => setUiSfx((v) => !v)}
      />

      <main className="mx-auto max-w-7xl px-4 pb-24 pt-8 sm:px-6 sm:pt-12">
        {/* Hero Stage */}
        {spotlight && (
          <section className="grid gap-8 border-b border-[var(--border)] pb-12 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <h1 className="text-4xl font-bold tracking-tight text-[var(--text)] sm:text-5xl lg:text-6xl">
                Pick a cartridge.
                <br />
                Play in seconds.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--muted)] sm:text-lg">
                Original browser games built for crisp 60fps sessions. No downloads, no
                accounts, no interruptions.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => launchGame(spotlight)}
                  className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[var(--brand)] px-6 py-3.5 text-sm font-bold text-white hover:bg-[var(--brand-hover)]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Play {spotlight.title}
                </button>
                <button
                  type="button"
                  onClick={launchRandom}
                  className="tactile-btn inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5 text-sm font-semibold text-[var(--text)] hover:border-[var(--brand)]"
                >
                  <Dices className="h-4 w-4 text-[var(--brand)]" />
                  Surprise me
                </button>
              </div>
            </div>

            {/* Featured Cartridge Deck */}
            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
                <div
                  onClick={() => launchGame(spotlight)}
                  className="group relative aspect-[16/10] w-full cursor-pointer overflow-hidden bg-[#101216]"
                >
                  {spotlight.coverUrl ? (
                    <img
                      src={spotlight.coverUrl}
                      alt={spotlight.title}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center font-mono text-5xl font-bold text-[#252936]">
                      {spotlight.glyph}
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0c0d10]/95 via-[#0c0d10]/70 to-transparent p-5">
                    <div className="flex items-end justify-between gap-4">
                      <div>
                        <span className="inline-block rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
                          {spotlight.category}
                        </span>
                        <h2 className="mt-2 text-2xl font-bold text-white">
                          {spotlight.title}
                        </h2>
                        <p className="text-sm text-gray-300">{spotlight.tagline}</p>
                      </div>
                      <span className="tactile-btn shrink-0 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#0c0d10] group-hover:bg-[var(--brand)] group-hover:text-white">
                        Launch
                      </span>
                    </div>
                  </div>
                </div>

                {featuredList.length > 1 && (
                  <div className="flex items-center gap-2 border-t border-[var(--border)] bg-[var(--surface-2)] p-2">
                    {featuredList.map((fg, idx) => (
                      <button
                        key={fg.slug}
                        type="button"
                        onClick={() => {
                          playUiClick(uiSfx, 440);
                          setFeaturedIndex(idx);
                        }}
                        className={`tactile-btn flex flex-1 items-center gap-2 rounded-xl px-3 py-2 text-left text-xs ${
                          idx === featuredIndex % featuredList.length
                            ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                            : "text-[var(--muted)] hover:text-[var(--text)]"
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: fg.accent }}
                        />
                        <span className="truncate font-semibold">{fg.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Continue Playing Shelf */}
        {continueGames.length > 0 && (
          <section className="mt-10">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Jump back in
            </h2>
            <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
              {continueGames.map((g) => (
                <button
                  key={g.slug}
                  type="button"
                  onClick={() => launchGame(g)}
                  className="tactile-btn flex shrink-0 items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-left hover:border-[var(--brand)]"
                >
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-lg font-mono text-xs font-bold text-[#0c0d10]"
                    style={{ backgroundColor: g.accent }}
                  >
                    {g.glyph}
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-[var(--text)]">{g.title}</div>
                    <div className="font-mono text-[11px] text-[var(--muted)]">
                      {bests[g.slug] ? `Best ${bests[g.slug].toLocaleString()}` : g.category}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Top Horizontal Ad Placement */}
        <div className="my-8">
          <AdSlot variant="horizontal" label="Sponsored" />
        </div>

        {/* Filter & Search Bar */}
        <section className="mt-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {["All", ...initial.categories, ...(favorites.length > 0 ? ["Saved"] : [])].map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      playUiClick(uiSfx, 420);
                      setCategory(cat);
                    }}
                    className={`tactile-btn rounded-xl px-3.5 py-1.5 text-xs font-semibold ${
                      category === cat
                        ? "bg-[var(--brand)] text-white"
                        : "border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {cat}
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search games..."
                  aria-label="Search games"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-8 text-sm text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--brand)] focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text)]"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as typeof sort)}
                aria-label="Sort games"
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
              >
                <option value="featured">Featured</option>
                <option value="plays">Most Played</option>
                <option value="hypes">Most Hyped</option>
                <option value="newest">Newest</option>
              </select>
            </div>
          </div>

          {/* Cartridge Grid + Desktop Vertical Rail */}
          {filteredGames.length === 0 ? (
            <div className="mt-12 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center">
              <h3 className="text-lg font-bold text-[var(--text)]">No matching games</h3>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Try clearing your search or switching back to All categories.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setCategory("All");
                }}
                className="tactile-btn mt-4 rounded-xl bg-[var(--brand)] px-4 py-2 text-xs font-bold text-white"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="mt-6 flex items-start gap-6">
              <div className="grid flex-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredGames.map((g) => {
                  const isFav = favorites.includes(g.slug);
                  const isLive = g.status === "live";
                  const myBest = bests[g.slug];
                  return (
                    <article
                      key={g.slug}
                      className="cartridge-card group flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]"
                    >
                      <div
                        className="relative aspect-[16/10] cursor-pointer overflow-hidden bg-[#101216]"
                        onClick={() => isLive && launchGame(g)}
                      >
                        {g.coverUrl ? (
                          <img
                            src={g.coverUrl}
                            alt={g.title}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center font-mono text-4xl font-bold text-[#252936]">
                            {g.glyph}
                          </div>
                        )}

                        <div className="absolute left-3 top-3 flex items-center gap-1.5">
                          <span className="rounded-md bg-[#09090b]/75 px-2 py-0.5 text-[10px] font-medium text-zinc-200 backdrop-blur-sm">
                            {g.category}
                          </span>
                          {myBest ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#09090b]/80 px-2 py-0.5 font-mono text-[10px] text-emerald-400 backdrop-blur-sm">
                              <Trophy className="h-2.5 w-2.5" />
                              {myBest.toLocaleString()}
                            </span>
                          ) : null}
                          {!isLive && (
                            <span className="rounded-md bg-[#09090b]/80 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                              SOON
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(g.slug);
                          }}
                          aria-label={isFav ? `Remove ${g.title} from favorites` : `Save ${g.title}`}
                          className="tactile-btn absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-xl bg-[#0c0d10]/75 text-white hover:text-[var(--brand)]"
                        >
                          <Heart
                            className={`h-4 w-4 ${isFav ? "fill-[#ff5a36] text-[#ff5a36]" : ""}`}
                          />
                        </button>
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-4">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-lg font-bold text-[var(--text)]">{g.title}</h3>
                            <Link
                              href={`/games/${g.slug}`}
                              className="text-[var(--muted)] hover:text-[var(--brand)]"
                              title="Game details & leaderboard"
                              aria-label={`${g.title} details`}
                            >
                              <ArrowUpRight className="h-4 w-4" />
                            </Link>
                          </div>
                          <p className="mt-1 line-clamp-2 text-sm text-[var(--muted)]">
                            {g.tagline}
                          </p>
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3">
                          <div className="flex items-center gap-3 font-mono text-xs text-[var(--muted)]">
                            <span>{g.plays.toLocaleString()} plays</span>
                            <span className="inline-flex items-center gap-1">
                              <Flame className="h-3.5 w-3.5 text-[var(--brand)]" />
                              {g.hypes}
                            </span>
                          </div>

                          {isLive ? (
                            <button
                              type="button"
                              onClick={() => launchGame(g)}
                              className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--surface-2)] px-3.5 py-1.5 text-xs font-bold text-[var(--text)] hover:bg-[var(--brand)] hover:text-white"
                            >
                              <Play className="h-3.5 w-3.5 fill-current" />
                              Play
                            </button>
                          ) : (
                            <Link
                              href={`/games/${g.slug}`}
                              className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)]"
                            >
                              Details
                            </Link>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div className="sticky top-20 hidden shrink-0 xl:block">
                <AdSlot variant="vertical" label="Sponsored" />
              </div>
            </div>
          )}
        </section>

        {/* Bottom Horizontal Ad Placement */}
        <div className="mt-12">
          <AdSlot variant="horizontal" label="Sponsored" />
        </div>

        {/* Release List Signup */}
        <section className="mt-16 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-xl font-bold text-[var(--text)]">
                New games drop here first.
              </h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Get an occasional note when new browser games go live on KLYQO.
              </p>
            </div>

            <form onSubmit={handleSubscribe} className="flex w-full max-w-md gap-2">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                aria-label="Email address"
                className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--brand)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={subState === "loading"}
                className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-bold text-white hover:bg-[var(--brand-hover)] disabled:opacity-60"
              >
                {subState === "done" ? <Check className="h-4 w-4" /> : null}
                {subState === "loading" ? "Joining..." : "Notify me"}
              </button>
            </form>
          </div>
          {subMsg && (
            <p
              className={`mt-3 text-xs ${
                subState === "error" ? "text-[#fb7185]" : "text-[var(--mint)]"
              }`}
            >
              {subMsg}
            </p>
          )}
        </section>
      </main>

      <footer className="border-t border-[var(--border)] py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-[var(--muted)] sm:flex-row sm:px-6">
          <span>KLYQO — Independent Browser Arcade</span>
          <div className="flex items-center gap-5">
            <Link href="/why-ads" className="hover:text-[var(--text)]">
              Why Ads
            </Link>
            <Link href="/privacy" className="hover:text-[var(--text)]">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-[var(--text)]">
              Terms
            </Link>
          </div>
        </div>
      </footer>

      {activeGame && (
        <GameTheater
          game={activeGame}
          onClose={() => setActiveGame(null)}
          onHypeUpdated={(slug, hypes) =>
            setGames((prev) => prev.map((g) => (g.slug === slug ? { ...g, hypes } : g)))
          }
          onPlayRecorded={(slug, plays) =>
            setGames((prev) => prev.map((g) => (g.slug === slug ? { ...g, plays } : g)))
          }
        />
      )}
    </div>
  );
}
