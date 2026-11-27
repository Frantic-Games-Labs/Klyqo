import { notFound } from "next/navigation";
import { getGameBySlug, getTopScores } from "@/lib/store";
import GameDetailClient from "@/components/GameDetailClient";

export const dynamic = "force-dynamic";

export default async function GameDetailPage(context: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await context.params;
  const game = await getGameBySlug(slug);
  if (!game) notFound();
  const scores = await getTopScores(slug, 10);
  return <GameDetailClient game={game} initialScores={scores} />;
}
