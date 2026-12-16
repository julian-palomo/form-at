import { PageTitle } from "@form-at/ui";
import { createFileRoute } from "@tanstack/react-router";
import { LinkBuilder } from "~/components/LinkBuilder";

export const Route = createFileRoute("/links")({
  head: () => ({ meta: [{ title: "Links · Form:at Admin" }] }),
  component: LinksPage,
});

// Builds the tagged link, and its QR code, for a page of the site and the
// place the link will be posted. Reads nothing and stores nothing: the page
// is a view of the tag list and the catalogue.
function LinksPage() {
  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <PageTitle>links</PageTitle>
      <p className="t-body sm:t-body-md text-grey">
        every link you post gets a tag, so the site can tell where people come from
      </p>
      <LinkBuilder />
    </div>
  );
}
