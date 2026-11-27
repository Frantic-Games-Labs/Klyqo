"use client";

import Link from "next/link";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] px-4 text-center text-[var(--text)]">
      <span className="font-mono text-xs font-bold text-[var(--brand)]">SYSTEM ERROR</span>
      <h1 className="mt-2 text-2xl font-bold">Something went sideways</h1>
      <p className="mt-2 max-w-md text-sm text-[var(--muted)]">
        An unexpected error occurred while loading this view.
      </p>
      <div className="mt-6 flex gap-3">
        <button
          type="button"
          onClick={reset}
          className="tactile-btn rounded-xl bg-[var(--brand)] px-4 py-2 text-sm font-bold text-white hover:bg-[var(--brand-hover)]"
        >
          Try again
        </button>
        <Link
          href="/"
          className="tactile-btn rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium"
        >
          Home
        </Link>
      </div>
    </div>
  );
}
