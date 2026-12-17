// The Nights section: one night at a time, chosen with `?night=<event id>`.
// The loader verifies the Access identity itself (data/sales.ts) because the
// page holds every buyer's name and email.
import { createFileRoute } from "@tanstack/react-router";
import { NightsPage } from "~/components/nights/NightsPage";
import { fetchSalesPageData } from "~/data/sales";

export const Route = createFileRoute("/tickets")({
  validateSearch: (search: Record<string, unknown>): { night?: string } =>
    typeof search.night === "string" ? { night: search.night } : {},
  loaderDeps: ({ search }) => ({ night: search.night }),
  loader: ({ deps }) => fetchSalesPageData({ data: { night: deps.night } }),
  head: () => ({ meta: [{ title: "Nights · Form:at Admin" }] }),
  component: TicketsPage,
});

function TicketsPage() {
  return <NightsPage data={Route.useLoaderData()} />;
}
