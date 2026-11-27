"use client";

import Link from "next/link";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0e1013] px-4 text-center text-[#f4f5f7]">
      <span className="font-mono text-xs font-bold text-[#fb7185]">SYSTEM ERROR</span>
      <h1 className="mt-2 text-2xl font-bold">Something went sideways</h1>
      <p className="mt-2 max-w-md text-sm text-[#9ca3af]">
        An unexpected error occurred while loading this view.
      </p>
      <div className="mt-6 flex gap-3">
        <button
          type="button"
          onClick={reset}
          className="tactile-btn rounded-xl bg-[#d4fb54] px-4 py-2 text-sm font-bold text-[#0e1013]"
        >
          Try again
        </button>
        <Link
          href="/"
          className="tactile-btn rounded-xl border border-[#2a303c] bg-[#16191f] px-4 py-2 text-sm font-medium"
        >
          Home
        </Link>
      </div>
    </div>
  );
}
