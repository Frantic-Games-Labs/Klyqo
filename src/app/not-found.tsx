import Link from "next/link";
import Navbar from "@/components/Navbar";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Navbar />
      <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center">
        <span className="font-mono text-sm font-bold text-[var(--brand)]">404</span>
        <h1 className="mt-2 text-3xl font-bold">Cartridge not found</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          That game or page doesn’t exist in the KLYQO catalog.
        </p>
        <Link
          href="/"
          className="tactile-btn mt-6 rounded-xl bg-[var(--brand)] px-5 py-2.5 text-sm font-bold text-white"
        >
          Back to Arcade
        </Link>
      </main>
    </div>
  );
}
