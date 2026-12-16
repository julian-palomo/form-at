import { cn } from "@form-at/ui";
import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import { AdminNav } from "~/components/AdminNav";
import { HydrateMarker } from "~/components/HydrateMarker";
import { PhoneNav } from "~/components/PhoneNav";
import { fetchViewer } from "~/data/viewer";
import "~/styles/global.css";

export const Route = createRootRoute({
  // Who is looking, for the nav: a door-only person sees the door link alone.
  // It can't change while the page is open, so it is read once.
  loader: () => fetchViewer(),
  staleTime: Number.POSITIVE_INFINITY,
  head: () => ({
    meta: [
      { title: "Form:at Admin" },
      { name: "robots", content: "noindex" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
    ],
  }),
  component: Root,
});

function Root() {
  const { role } = Route.useLoaderData();
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      {/* The shell: a sidebar beside the page from `sm` up, a top bar and a
          bottom bar around it below. `--admin-side` is the sidebar's width
          and `--admin-bar` the bottom bar's height, safe area included; the
          door's scan strip reads both to stay clear of the shell. Only an
          admin has a bottom bar, so only then are the bar's variables set. */}
      <body
        className={cn(
          "bg-black text-white font-mono antialiased min-h-dvh flex flex-col sm:flex-row sm:[--admin-side:14rem]",
          role === "admin" &&
            "max-sm:[--admin-bar:calc(3.5rem+env(safe-area-inset-bottom))] max-sm:[--door-strip-pad:0.75rem]",
        )}
      >
        <HydrateMarker />
        <AdminNav viewerRole={role} />
        <PhoneNav viewerRole={role} />
        <main className="min-w-0 flex-1 pb-[var(--admin-bar,0px)]">
          <Outlet />
        </main>
        <Scripts />
      </body>
    </html>
  );
}
