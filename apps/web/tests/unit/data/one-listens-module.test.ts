// @vitest-environment node
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { filesNamingPlays } from "../../../../../packages/data/tests/helpers/playsSql";

it("leaves every statement on the plays table to @form-at/data/listens", () => {
  expect(filesNamingPlays(resolve(__dirname, "../../.."), ["app", "scripts"])).toEqual([]);
});
