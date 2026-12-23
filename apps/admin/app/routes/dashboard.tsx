import { createFileRoute } from "@tanstack/react-router";
// Internal read-only analytics dashboard. NO IN-APP AUTHENTICATION HERE —
// this is deliberate, not an oversight. Access is restricted at the edge by
// Cloudflare Access on the admin.formatglasgow.com subdomain itself, which is
// configured outside this repo's scope. A future session finding no
// login check on this route should read this comment before "fixing" it —
// adding in-app auth here would be solving an already-solved problem with a
// weaker mechanism (client-side checks are trivially bypassed; Cloudflare
// Access blocks the request before it ever reaches this app). Any future
// mutating admin endpoint MUST verify Access identity server-side rather
// than relying on the page load being gated — Access protects the page,
// not automatically every server-function call.
//
// Pure display: aggregate COUNT/GROUP BY reads only (see
// ~/data/overview.ts), no mutations, no forms, nothing that writes.
import { OverviewPage } from "~/components/overview/OverviewPage";
import { fetchLive } from "~/data/live";
import { fetchOverview } from "~/data/overview";

export const Route = createFileRoute("/dashboard")({
  // Awaited, not deferred: the read is the whole page, and each block inside
  // it already degrades on its own.
  loader: async () => {
    const [overview, live] = await Promise.all([fetchOverview(), fetchLive()]);
    return { overview, live };
  },
  // Never kept after leaving: the live block dates these numbers when it mounts,
  // so the last visit's would show as just read.
  gcTime: 0,
  head: () => ({ meta: [{ title: "Overview · Form:at Admin" }] }),
  component: Overview,
});

function Overview() {
  return <OverviewPage {...Route.useLoaderData()} />;
}
