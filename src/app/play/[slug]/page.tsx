import { notFound } from "next/navigation";
import { getGameBySlug } from "@/lib/store";
import GameTheater from "@/components/GameTheater";

export const dynamic = "force-dynamic";

export default async function PlayPage(context: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await context.params;
  const game = await getGameBySlug(slug);
  if (!game) notFound();
  return <GameTheater game={game} standalone />;
}
