// The paths the suite's server answers besides the app's own, named here so
// the Vite config and the spec agree. Nothing else may import from this file's
// folder into the app.

/** GET: every row of `listens`, as JSON. */
export const LISTENS_PATH = "/__listens";
/** POST `{ "on": boolean }`: while on, `POST /api/collect` answers 503. */
export const FAILING_PATH = "/__listens/failing";
