import ArcadeHome from "@/components/ArcadeHome";
import { queryGames } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initial = await queryGames({ limit: 48 });
  return <ArcadeHome initial={initial} />;
}
