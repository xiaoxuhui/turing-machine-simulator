import { expect, it } from "vitest";
import { preserveLegacyCampaign } from "../src/campaign-preservation";

it("preserves retired and oversized drafts and unknown metadata on automatic save", () => {
  const old = { version: 1, completedLevelIds: ["retired"], drafts: { retired: "q,_->H,□,N", active: "long draft" }, future: { marker: 1 } };
  expect(preserveLegacyCampaign(JSON.stringify(old), { version: 1, completedLevelIds: [], drafts: {} }, new Set(["active"]), 3)).toEqual(old);
});
it("saves active edits while refusing unsafe legacy collisions or malformed data", () => {
  const progress = { version: 1 as const, completedLevelIds: [], drafts: { active: "new" } };
  const old = { version: 1, completedLevelIds: [], drafts: { active: "old" } };
  expect((preserveLegacyCampaign(JSON.stringify(old), progress, new Set(["active"]), 3) as typeof progress).drafts.active).toBe("new");
  expect(() => preserveLegacyCampaign(JSON.stringify(old), progress, new Set(["active"]), 2)).toThrow(/阻止自动覆盖/);
  for (const raw of ["not json", "{}", '{"version":2,"completedLevelIds":[],"drafts":{}}']) {
    expect(() => preserveLegacyCampaign(raw, progress, new Set(), 100)).toThrow(/阻止自动覆盖/);
  }
});
