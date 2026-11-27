"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Flame, Play, Trophy } from "lucide-react";
import type { Game, Score } from "@/db/schema";
import Navbar from "@/components/Navbar";
import GameTheater from "@/components/GameTheater";
import AdSlot from "@/components/AdSlot";

interface GameDetailClientProps {
  game: Game;
  initialScores: Score[];
}

export default function GameDetailClient({ game, initialScores }: GameDetailClientProps) {
  const [playing, setPlaying] = useState(false);
  const [hypes, setHypes] = useState(game.hypes);

  const handleHype = async () => {
    setHypes((h) => h + 1);
    try {
      const res = await fetch(`/api/games/${game.slug}/hype`, { method: "POST" });
      if (res.ok) {
        const d = await res.json();
        if (typeof d.hypes === "number") setHypes(d.hypes);
      }
    } catch {}
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--muted)] hover:text-[var(--text)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to arcade
        </Link>

        <div className="mt-6 grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              <div className="aspect-[16/10] bg-[#101216]">
                {game.coverUrl ? (
                  <img
                    src={game.coverUrl}
                    alt={game.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center font-mono text-5xl font-bold text-[#252936]">
                    {game.glyph}
                  </div>
                )}
              </div>
              <div className="p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 text-xs font-medium text-[var(--text)]">
                    {game.category}
                  </span>
                  <span className="font-mono text-xs text-[var(--muted)]">
                    {game.plays.toLocaleString()} plays
                  </span>
                </div>
                <h1 className="mt-3 text-3xl font-bold text-[var(--text)]">{game.title}</h1>
                <p className="mt-1 text-base text-[var(--brand)]">{game.tagline}</p>
                <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">
                  {game.description}
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  {game.status === "live" && (
                    <button
                      type="button"
                      onClick={() => setPlaying(true)}
                      className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[var(--brand)] px-5 py-3 text-sm font-bold text-white hover:bg-[var(--brand-hover)]"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      Play Now
                    </button>
                  )}
                  <Link
                    href={`/play/${game.slug}`}
                    className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-sm font-medium text-[var(--text)] hover:border-[var(--brand)]"
                  >
                    Full Window <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={handleHype}
                    className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 font-mono text-sm text-[var(--text)] hover:border-[var(--brand)]"
                  >
                    <Flame className="h-4 w-4 text-[var(--brand)]" />
                    {hypes}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--muted)]">
                Controls
              </h2>
              <p className="mt-2 font-mono text-xs leading-relaxed text-[var(--text)]">
                {game.controls}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[var(--brand)]" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--muted)]">
                  Leaderboard
                </h2>
              </div>
              {initialScores.length === 0 ? (
                <p className="mt-3 text-xs text-[var(--muted)]">
                  No scores posted yet. Be the first!
                </p>
              ) : (
                <ol className="mt-3 space-y-2">
                  {initialScores.map((s, idx) => (
                    <li
                      key={s.id}
                      className="flex items-center justify-between rounded-lg bg-[var(--surface-2)] px-3 py-2 font-mono text-xs"
                    >
                      <span>
                        <span className="mr-2 text-[var(--muted)]">#{idx + 1}</span>
                        {s.player}
                      </span>
                      <span className="font-bold text-[var(--mint)]">
                        {s.score.toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </div>

        <div className="mt-10">
          <AdSlot variant="horizontal" label="Sponsored" />
        </div>
      </main>

      {playing && (
        <GameTheater
          game={game}
          onClose={() => setPlaying(false)}
          onHypeUpdated={(_s, h) => setHypes(h)}
        />
      )}
    </div>
  );
}
