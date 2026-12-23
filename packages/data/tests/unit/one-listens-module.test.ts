import { resolve } from "node:path";
import { expect, it } from "vitest";
import { filesNamingPlays } from "../helpers/playsSql";

// Each workspace checks its own files: a test that read another workspace's
// would be replayed from Turborepo's cache when only that one changed.
it("names the plays table in listens.ts and nowhere else", () => {
  expect(filesNamingPlays(resolve(__dirname, "../.."), ["src"])).toEqual(["src/listens.ts"]);
});
