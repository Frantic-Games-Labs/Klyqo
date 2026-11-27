import Link from "next/link";
import Navbar from "@/components/Navbar";

export default function WhyAdsPage() {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <h1 className="text-3xl font-bold">How KLYQO Stays Free</h1>
        <div className="mt-6 space-y-4 text-sm leading-relaxed text-[var(--muted)]">
          <p>
            We keep KLYQO fast and free without forced pre-rolls, mid-round interruptions, or
            popunders. Any future display placements stay strictly outside the active game theater.
          </p>
        </div>
        <Link href="/" className="mt-8 inline-block text-sm text-[var(--brand)] hover:underline">
          ← Back to arcade
        </Link>
      </main>
    </div>
  );
}
