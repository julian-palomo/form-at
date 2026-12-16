// Who is looking at the admin, for the parts of the page that depend on it
// (the nav). The role comes from server.ts, which verified the Access
// identity for this request; see utils/accessRole.ts.
import { createServerFn } from "@tanstack/react-start";
import { type AccessRole, roleOfContext } from "~/utils/accessRole";

export type Viewer = { role: AccessRole };

// A request with no role (local dev, the e2e server) sees every section, as
// the pages themselves behave there.
export const fetchViewer = createServerFn({ method: "GET" }).handler(
  async ({ context }): Promise<Viewer> => ({ role: roleOfContext(context) ?? "admin" }),
);
