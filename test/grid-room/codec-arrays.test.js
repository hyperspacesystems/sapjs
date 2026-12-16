/**
 * @jest-environment node
 */
import { sheetCodec as codec } from "../../src/grid/room-codec.js";
import { gridModel } from "../../src/grid/codec/read.js";

global.__SAP_KEEP_CONSOLE__ = true;

const RECORD = { v: 2, doc: "doc0123456789abc", gen: "1.00000001", commit: "c1" };
const table = (rows) =>
  gridModel(`<table grid><colgroup><col data-id="a" data-pos="G"><col data-id="b" data-pos="V"><col data-id="c" data-pos="l"></colgroup>\n<tbody>\n${rows.map(([id, pos, cells]) => `<tr data-id="${id}" data-pos="${pos}">${cells}</tr>\n`).join("")}</tbody></table>`, 0);
const book = () => ({
  tabs: [{ id: "s1", name: "Budget", pos: "V", sheet: table([["r1", "G", '<td>pens</td><td n>30</td><td f="=A1:A3"></td>'], ["r2", "V", "<td>ink</td><td n>10</td>"], ["r3", "l", '<td>tape</td><td n>5</td><td fmt="0.00" style="color:#cc0000"></td>']]) }],
});
const saved = (doc) => codec.write(doc, RECORD, { result: codec.results(doc) });

// Guards: the room host writes an array's filled cells where a page does, from its own results.
// Bug: the room's doc holds no filled values, so every room save wrote the array's cells empty.
test("a room write with results writes the cells an array fills, and reading it back writes the same bytes", () => {
  const bytes = saved(book());
  expect(bytes).toContain('<td f="=A1:A3">pens</td>');
  expect(bytes).toContain("<td spill>ink</td>");
  expect(bytes).toContain('<td fmt="0.00" spill style="color:#cc0000">tape</td>');
  const back = codec.read(bytes);
  expect(back.doc.tabs[0].sheet.rows[1].cells.length).toBe(2);
  expect(saved(back.doc)).toBe(bytes);
});

// Guards: an admitted edit to an array's source changes its filled cells in the room's next save.
// Bug: the room writes the filled cells it read, so coworkers see the old array.
test("an edit to the source changes the filled cells the room writes", () => {
  const doc = codec.read(saved(book())).doc;
  expect(codec.apply(doc, { v: 1, t: "set", sheet: "s1", cells: [["r2", "a", "paper"]] }).out).toBe("applied");
  expect(saved(doc)).toContain("<td spill>paper</td>");
  expect(codec.apply(doc, { v: 1, t: "set", sheet: "s1", cells: [["r3", "c", "typed"]] }).out).toBe("applied");
  const blocked = saved(doc);
  expect(blocked).toContain('<td f="=A1:A3">#REF!</td>');
  expect(blocked).not.toContain("spill");
});
