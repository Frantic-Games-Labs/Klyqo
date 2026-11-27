import Link from "next/link";
import Navbar from "@/components/Navbar";

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <h1 className="text-3xl font-bold">Terms of Use</h1>
        <div className="mt-6 space-y-4 text-sm leading-relaxed text-[var(--muted)]">
          <p>
            KLYQO is an independent browser arcade. Games are provided as-is for personal
            entertainment. Automated score spoofing or abuse of public endpoints may be rate-limited
            or removed.
          </p>
          <p>
            External games embedded in KLYQO remain the property of their respective creators and
            are loaded in sandboxed frames.
          </p>
        </div>
        <Link href="/" className="mt-8 inline-block text-sm text-[var(--brand)] hover:underline">
          ← Back to arcade
        </Link>
      </main>
    </div>
  );
}
