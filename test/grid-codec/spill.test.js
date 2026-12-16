import { cellHtml, tableHtml } from "../../src/grid/codec/write.js";
import { canonicalGrid, domAdapter } from "../../src/grid/codec/canonical.js";
import { cellInput } from "../../src/grid/codec/digest.js";
import { cellValue } from "../../src/grid/codec/value.js";
import { domBacking } from "../../src/grid/backing-dom.js";
import { scanAt } from "./support/scan-helpers.js";

const table = (cells) => `<table grid><colgroup></colgroup>\n<tbody>\n<tr data-id="r" data-pos="G">${cells}</tr>\n</tbody></table>`;
const parse = (html) => new DOMParser().parseFromString("<!DOCTYPE html><body>" + html, "text/html");

// Guards: an array formula's filled cells keep their mark through the strict reader and writer.
// Bug it catches: a reader that does not know `spill` misses the whole table, and a writer that
// drops it saves the results as typed values.
test("a filled cell's spill mark is read and written back byte for byte", () => {
  const src = table('<td n f="=A2:A3">1</td><td n spill>2</td><td n v="3" fmt="0.00" spill style="color:#cc0000">3.00</td>');
  const out = scanAt(src, 0);
  expect(out.verdict).toBe("accept");
  expect(out.rows[0].row.cells.slice(1)).toEqual([
    { text: "2", n: true, spill: true },
    { text: "3.00", n: true, v: "3", fmt: "0.00", spill: true, style: "color:#cc0000" },
  ]);
  expect(tableHtml({ cols: [], rows: [out.rows[0].row] })).toBe(src);
});

// Guards: the mark has one place and one meaning. Bug: a reader that takes the mark anywhere, or
// on a formula, a covered cell or a merge, reads a table the writer would never write.
test.each([
  ["a filled cell that holds a formula", '<td n f="=1" spill>1</td>'],
  ["a covered cell marked filled", '<td>a</td><td spill hidden></td>'],
  ["a merge anchor marked filled", '<td spill colspan="2">a</td><td hidden></td>'],
  ["the mark before the format", '<td n spill fmt="0.00">1.00</td>'],
  ["the mark with a value", '<td n spill="">1</td>'],
])("the strict reader refuses %s", (what, cells) => {
  expect(scanAt(table(cells), 0).verdict).toBe("miss");
});

// Guards: the writer never emits a mark the reader refuses. Bug: a formula cell written with the
// mark, which every reader then refuses.
test("the writer refuses a filled cell that is also a formula, a covered cell or a merge", () => {
  expect(() => cellHtml({ text: "1", f: "=1", spill: true })).toThrow(/filled/);
  expect(() => cellHtml({ text: "", hidden: true, spill: true })).toThrow(/filled/);
  expect(() => cellHtml({ text: "a", colspan: 2, spill: true })).toThrow(/filled/);
});

// Guards: a recalculation that grows or shrinks an array is never counted as a person's data.
// Bug: the data loss guard alarms when an array shrinks, because its filled cells counted as
// typed inputs.
test("a filled cell's value is its result, and its input for the guard is empty", () => {
  const cell = { text: "2", n: true, spill: true };
  expect(cellValue(cell)).toBe(2);
  expect(cellInput(cell)).toBe("");
});

// Guards: the live table writes the mark when the engine fills a cell and removes it when the
// cell is cleared. Bug: the DOM backing's attribute list leaves `spill` out, so the live page
// and the saved file disagree.
test("the DOM backing writes and removes the mark", () => {
  const doc = parse(table('<td n>1</td><td></td>'));
  const backing = domBacking(doc.querySelector("table"));
  backing.putCell(0, 1, { text: "2", n: true, spill: true });
  expect(doc.querySelector("tr").innerHTML).toBe('<td n="">1</td><td n="" spill="">2</td>');
  expect(backing.cell(0, 1)).toEqual({ text: "2", n: true, spill: true });
  backing.putCell(0, 1, { text: "2", n: true });
  expect(doc.querySelector("tr").innerHTML).toBe('<td n="">1</td><td n="">2</td>');
});

// Guards: the tree route (a hand-edited table) keeps the mark where the grammar allows it and drops
// it where it does not. Bug: the tree route writes a formula cell with the mark, which the strict
// writer then refuses.
test("the tree route keeps a filled cell's mark and drops it from a formula cell", () => {
  const doc = parse('<table grid><tbody><tr data-id="r" data-pos="G"><td n f="=1" spill="">1</td><td n spill="">2</td></tr></tbody></table>');
  expect(canonicalGrid(domAdapter, doc.querySelector("table"))).toBe(table('<td n f="=1">1</td><td n spill>2</td>'));
});
