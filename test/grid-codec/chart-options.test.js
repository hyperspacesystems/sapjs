import { ruleProblem } from "../../src/grid/codec/rules.js";
import { ruleHtml } from "../../src/grid/codec/write.js";
import { ruleRefusal } from "../../src/grid/ops.js";
import { scanAt } from "./support/scan-helpers.js";

const chart = (extra) => ({ id: "c1", pos: "G", kind: "chart", range: "E2:J14", source: "A1:C9", type: "line", ...extra });
const inTable = (html) => `<table grid><colgroup></colgroup>\n<tbody>\n</tbody><template rules>\n${html}\n</template></table>`;

// Guards: a chart's options are saved in the file and read back. Bug: a reader or writer that does
// not list an option drops it (writer) or misses the table (reader).
test("a chart's axis titles, data labels, legend place and series colors round trip", () => {
  const rule = chart({ title: "Sales", "x-title": "Month", "y-title": "Dollars", labels: true, legend: "bottom", colors: "#4a90e2,#e94e77" });
  const html = ruleHtml(rule);
  expect(html).toBe('<rule data-id="c1" data-pos="G" kind="chart" range="E2:J14" source="A1:C9" type="line" title="Sales" x-title="Month" y-title="Dollars" labels legend="bottom" colors="#4a90e2,#e94e77"></rule>');
  const out = scanAt(inTable(html), 0);
  expect(out.verdict).toBe("accept");
  expect(out.rules[0].rule).toEqual(rule);
  expect(ruleRefusal(rule)).toBeNull();
});

// Guards: each option has one spelling. Bug: a legend place, a color list or an axis title the
// chart drawer cannot draw is saved, and a pie gains axis titles it has no axes for.
test.each([
  ["a legend place not in the list", { legend: "middle" }],
  ["a color not written #rrggbb", { colors: "#4A90E2" }],
  ["a color list with an empty entry", { colors: "#4a90e2,,#e94e77" }],
  ["thirteen series colors", { colors: Array.from({ length: 13 }, () => "#4a90e2").join(",") }],
  ["an empty axis title", { "x-title": "" }],
  ["an axis title over 255 characters", { "y-title": "x".repeat(256) }],
  ["labels with a value", { labels: "yes" }],
  ["axis titles on a pie", { type: "pie", "x-title": "Month" }],
])("a chart rule refuses %s", (what, extra) => {
  expect(ruleProblem(chart(extra))).not.toBeNull();
});

// Guards: the options belong to charts only. Bug: a conditional format carrying a legend is
// written, and every reader then refuses the tab.
test("a rule that is not a chart takes none of the chart options", () => {
  expect(ruleProblem({ id: "w", pos: "G", kind: "when", range: "A1:A9", test: "empty", style: "color:#cc0000", legend: "top" })).toMatch(/legend/);
});
