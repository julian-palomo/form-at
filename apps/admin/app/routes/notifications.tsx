import { createFileRoute, useRouter } from "@tanstack/react-router";
import { SendPushForm } from "~/components/SendPushForm";
import { PushResults } from "~/components/push/PushResults";
import { fetchPushPage } from "~/data/push-opens";

export const Route = createFileRoute("/notifications")({
  loader: () => fetchPushPage(),
  head: () => ({ meta: [{ title: "Push · Form:at Admin" }] }),
  component: PushPage,
});

// The Push page: how many devices a push reaches, what each recent push was
// followed by (above the form, so an accidental duplicate is seen before it
// is sent), and the send form with its confirm step. The send itself, and its
// Access check, is routes/api/send-push.ts.
function PushPage() {
  const data = Route.useLoaderData();
  const router = useRouter();

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div className="space-y-3 font-sans">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-2xl font-semibold">Push</h1>
          {data.isSampleData && (
            <span className="border border-gold px-2 py-0.5 font-mono text-xs text-gold">
              sample data
            </span>
          )}
        </div>
        <p className="text-sm text-grey">
          A push reaches <span className="font-mono text-white">{data.subscriberCount}</span>{" "}
          {data.subscriberCount === 1 ? "device" : "devices"} today.
        </p>
        <PushResults results={data.results} />
      </div>
      <SendPushForm
        subscriberCount={data.subscriberCount}
        onSent={() => {
          // Reloads the loader: a send can remove dead subscriptions, and the
          // push just sent joins the list.
          router.invalidate();
        }}
      />
    </div>
  );
}
