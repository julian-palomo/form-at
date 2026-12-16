import { createFileRoute, useRouter } from "@tanstack/react-router";
import { MusicPage } from "~/components/music/MusicPage";
import { fetchMusic } from "~/data/music";
import { fetchSetsPageData } from "~/data/sets-admin";

// Same "Access gates the page load" pattern as
// dashboard.tsx/notifications.tsx — this component has no
// auth logic of its own; the mutating work happens in
// routes/api/sets-presign.ts and routes/api/sets.ts, which verify the
// Access identity themselves.
export const Route = createFileRoute("/sets")({
  loader: async () => {
    const [sets, music] = await Promise.all([
      fetchSetsPageData(),
      // The questions are extra: if their read fails as a whole, the list and
      // the upload form must still load.
      fetchMusic().catch(() => null),
    ]);
    return { sets, music };
  },
  head: () => ({ meta: [{ title: "Music · Form:at Admin" }] }),
  component: SetsPage,
});

function SetsPage() {
  const { sets, music } = Route.useLoaderData();
  const router = useRouter();
  return (
    <MusicPage
      music={music}
      sets={sets.sets}
      recentDeletions={sets.recentDeletions}
      onChanged={() => router.invalidate()}
    />
  );
}
