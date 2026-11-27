import Link from "next/link";
import Navbar from "@/components/Navbar";

export default function PrivacyPage() {
  const contact = process.env.PUBLISHER_CONTACT_EMAIL ?? "hello@klyqo.swiftsane.com";
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <h1 className="text-3xl font-bold">Privacy Policy</h1>
        <div className="mt-6 space-y-4 text-sm leading-relaxed text-[var(--muted)]">
          <p>
            KLYQO lets you play browser games without creating an account. Your personal bests,
            saved favorites, and recently played list stay in your browser’s local storage.
          </p>
          <p>
            When a game submits a score to the arcade leaderboard, only your chosen display handle
            and numeric score are stored.
          </p>
          <p>
            If you join the release list, your email is stored solely to notify you of new KLYQO
            game drops. Contact <span className="text-[var(--text)]">{contact}</span> to request
            deletion at any time.
          </p>
        </div>
        <Link href="/" className="mt-8 inline-block text-sm text-[var(--brand)] hover:underline">
          ← Back to arcade
        </Link>
      </main>
    </div>
  );
}
