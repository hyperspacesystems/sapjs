// The plugin seams and the plugin host are in the core build, which ClayJS loads on
// every page with a [sap] root. This keeps their cost from growing unseen.
//
// The design set a target of 2,500 gzipped bytes over 0.7.1 for the closed boundary
// rule, pass.changes, helpers and the host together. They take about 3,550: the engine
// changes about 1,330 and the host about 2,220. The ceiling here is what was measured,
// with room for a different zlib. Which number to keep is an open question. Raised to
// 3,700 when usd and usd2 learned to write a negative amount as -$162.40 (48 bytes). Raised to
// 3,800 when the manifest named the grid, with its own attributes for lint, a shipped plugin with
// no address left unfetched, and Sap.use ending a load in flight (95 bytes). Raised to 3,900 when
// scopes started to nest: a scope reads the scopes around it, writes find the nearest holder, and
// row actions find the row (49 bytes). Raised to 4,150 for named templates (measured 4,117): the
// core knows a use host is a scope, halts on use with E50, and its mount checks read inside named
// templates and skip drawn copies. Raised to 4,200 for sources (measured 4,170): the core halts on
// from: and mount: with E50 and knows the E70 to E74 codes (53 bytes; their parsing is registered
// by the full build). Raised to 4,520 for widget inputs and the final review fixes (measured
// 4,488): a bind on a use host is an input, not a control; a write never mirrors a field that is
// unsaved; persist on an unsaved field is E34; a detail panel's options and bound text are painted;
// what a mount: handler draws is never an edit; E67 to E69 (318 bytes). Raised to 4,800 for the
// second review's fixes (measured 4,781): a per-tab control keeps its authored attributes, a
// link reads and writes where a set: at the host would, show-when follows a widget input, a
// scope inside a widget passes the widget's fields up, and the sap-mounted marker (261 bytes).
// Raised to 4,850 for saving at rest (measured 4,802): effects run on the saved copy outside
// kept parts, and lint accepts ephemeral: markers (21 bytes).

const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { gzipSync } = require("node:zlib");

const CORE_0_7_1 = 15762;
const CEILING = 4850;

test("the core build has grown by no more than 4,850 gzipped bytes over 0.7.1", () => {
  const size = gzipSync(readFileSync(join(__dirname, "..", "dist", "sap-core.min.js")), { level: 9 }).length;
  expect(size - CORE_0_7_1).toBeGreaterThan(0);
  expect(size - CORE_0_7_1).toBeLessThanOrEqual(CEILING);
});
