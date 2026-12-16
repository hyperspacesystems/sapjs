import { createGrid } from "../../src/grid/grid.js";

global.__SAP_KEEP_CONSOLE__ = true;

afterEach(() => {
  document.body.innerHTML = "";
});

// A tab named Budget: names in A, amounts in B, and in C a formula whose stored result is 1.
const TAB = [
  '<section item data-id="s1"><h2 bind="name">Budget</h2><table grid><colgroup><col data-id="a" data-pos="G"><col data-id="b" data-pos="V"><col data-id="c" data-pos="l"></colgroup>',
  "<tbody>",
  '<tr data-id="r1" data-pos="8"><td>Name</td><td>Amount</td><td>Check</td></tr>',
  '<tr data-id="r2" data-pos="G"><td>Ann</td><td n v="5">5</td><td n f="=B2/B2" v="1">1</td></tr>',
  '<tr data-id="r3" data-pos="V"><td>Bo</td><td n v="12">12</td><td></td></tr>',
  '<tr data-id="r4" data-pos="d"><td>Ann</td><td n v="30">30</td><td></td></tr>',
  '<tr data-id="r5" data-pos="l"><td></td><td></td><td></td></tr>',
  "</tbody></table></section>",
].join("\n");

const tab = () => {
  document.body.innerHTML = TAB;
  return createGrid(document.body.querySelector("table"));
};

// Guards: a custom formula rule is written for the top-left cell of its range and runs at every
// cell with its relative references moved, as Google Sheets runs one. Bug it catches: a tester
// that runs the formula as written at every cell (every row reads B2, so no row matches), or one
// that also moves a $ reference (column C reads C instead of B).
test("a formula rule moves its relative references to each cell and keeps its $ references", () => {
  const grid = tab();
  expect(grid.ruleMatches("=$B2>10", "A2:C5")).toEqual([
    [false, false, false],
    [true, true, true],
    [true, true, true],
    [false, false, false],
  ]);
  expect(grid.ruleMatches("=COUNTIF($A:$A,A2)>1", "A2:A5")).toEqual([[true], [false], [true], [false]]);
});

// Guards: a cell matches only when the formula gives TRUE or a number other than 0, and a stored
// formula result counts as the cell's value. Bug it catches: a tester that treats any text or an
// error as true paints every cell of a column of names, and one that reads a formula cell's text
// misses its result.
test("a formula rule matches on TRUE or a number other than 0, never on text, a blank or an error", () => {
  const grid = tab();
  expect(grid.ruleMatches("=B2", "B2:B5")).toEqual([[true], [true], [true], [false]]);
  expect(grid.ruleMatches("=A2", "A2:A3")).toEqual([[false], [false]]);
  expect(grid.ruleMatches("=B2/0", "B2:B3")).toEqual([[false], [false]]);
  expect(grid.ruleMatches("=C2=1", "C2:C3")).toEqual([[true], [false]]);
  expect(grid.ruleMatches("=(", "B2:B3")).toEqual([[false], [false]]);
});

// Guards: a rule reaches only its own tab, as in Sheets, where another tab needs INDIRECT. Bug it
// catches: a reference to another tab read from this tab's cells, which paints by the wrong data.
test("a formula rule that names another tab matches nothing, and one naming its own tab reads it", () => {
  const grid = tab();
  expect(grid.ruleMatches("=Other!B2>0", "B2:B3")).toEqual([[false], [false]]);
  expect(grid.ruleMatches("=Budget!B2>10", "B2:B4")).toEqual([[false], [true], [true]]);
});

// Guards: a painter that runs a rule on only part of its range (the rows on screen) names the cell the
// formula is written for, and each cell's references move from there. Bug it catches: a tester that
// moves them from the part's own corner, so the rows on screen read the range's first rows.
test("a formula rule run on part of its range moves its references from the cell it is written for", () => {
  const grid = tab();
  expect(grid.ruleMatches("=$B2>10", "A4:C5", { from: "A2" })).toEqual([
    [true, true, true],
    [false, false, false],
  ]);
  expect(grid.ruleMatches("=COUNTIF($A:$A,A2)>1", "A4:A5", { from: "A2" })).toEqual([[true], [false]]);
});

// Guards: an area past the tab's last row is cut at its edge, as the painter's rule boxes are.
// Bug it catches: a tester that runs every row of B2:B99 and hands back rows the tab does not have.
test("a rule area past the last row is cut at the edge of the tab", () => {
  const grid = tab();
  expect(grid.ruleMatches("=B2>1", "B2:B99")).toEqual([[true], [true], [true], [false]]);
});


// Guards: one pass of a rule over its range shares the recalculation budget, as the engine's
// formulas do, so a rule that builds a large array at every cell stops matching past it instead of
// keeping the page busy. Bug: rule formulas had no budget, so a range of such cells built hundreds
// of millions of array cells in one paint.
test("a formula rule's arrays share one budget per pass over its range", () => {
  const grid = tab();
  const painted = grid.ruleMatches("=SUM(SEQUENCE(190000))>0", "A1:C5").flat();
  expect(painted.filter(Boolean).length).toBe(10);
  expect(painted.slice(10).every((on) => on === false)).toBe(true);
});
