// Prints the token estimate (chars / 3.59) of the three tool lists (out of a
// fight, in a fight, steady), with DM_COMPACT_TOOLS off and on, and checks
// the compact lists keep every tool and every field's name, required flags and
// enums. Run: node scripts/tool-list-size.mjs
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";

const world = await openWorld();
const { dmTurnTools } = await import("../src/lib/dm/turn.ts");
const campaign = world.campaign();
const lists = () => ({
  "out of a fight": dmTurnTools(campaign, false, false, false),
  "in a fight": dmTurnTools(campaign, true, false, false),
  steady: dmTurnTools(campaign, false, false, false, true),
});
const tokens = (tools) => Math.round(JSON.stringify(tools).length / 3.59);
// Everything but descriptions: names, types, enums, required, nesting.
const skeleton = (value) => {
  if (Array.isArray(value)) return value.map(skeleton);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key, v]) => !(key === "description" && typeof v === "string")).map(([key, v]) => [key, skeleton(v)]));
};

delete process.env.DM_COMPACT_TOOLS;
const before = lists();
process.env.DM_COMPACT_TOOLS = "1";
const after = lists();
delete process.env.DM_COMPACT_TOOLS;
assert.equal(JSON.stringify(lists()), JSON.stringify(before), "off: byte-identical");
for (const name of Object.keys(before)) {
  assert.deepEqual(after[name].map((t) => t.function.name), before[name].map((t) => t.function.name));
  assert.deepEqual(after[name].map(skeleton), before[name].map(skeleton), `${name}: only descriptions differ`);
  assert.ok(JSON.stringify(after[name]).length < JSON.stringify(before[name]).length);
  console.log(`${name.padEnd(15)} ${String(before[name].length).padStart(3)} tools  ${tokens(before[name])} -> ${tokens(after[name])} tokens (chars/3.59)`);
}
process.exit(0);
