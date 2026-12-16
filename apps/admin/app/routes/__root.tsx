import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import { AdminNav } from "~/components/AdminNav";
import { HydrateMarker } from "~/components/HydrateMarker";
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
      <body className="bg-black text-white font-mono antialiased min-h-dvh flex flex-col">
        <HydrateMarker />
        <AdminNav viewerRole={role} />
        <main className="flex-1">
          <Outlet />
        </main>
        <Scripts />
      </body>
    </html>
  );
}
