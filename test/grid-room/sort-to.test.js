/**
 * @jest-environment node
 */
// A sort inside some columns is undone by the sort back along the same rows (`to`), so a
// coworker's later edit travels home with its row instead of being lost or landing on another.
import { sheetCodec as codec } from "../../src/grid/room-codec.js";
import { gridModel } from "../../src/grid/codec/read.js";
import { applyWorkbook } from "../../src/grid/workbook.js";
import { modelWorkbook } from "../../src/grid/workbook-backing.js";

const table = (rows, cols = [["a", "G"], ["b", "V"]]) =>
  gridModel(
    `<table grid><colgroup>${cols.map(([id, pos]) => `<col data-id="${id}" data-pos="${pos}">`).join("")}</colgroup>\n<tbody>\n${rows.map(([id, pos, cells]) => `<tr data-id="${id}" data-pos="${pos}">${cells}</tr>\n`).join("")}</tbody></table>`,
    0,
  );
const budget = () => table([["r1", "G", "<td>pens</td><td n>30</td>"], ["r2", "V", "<td>ink</td><td n>10</td>"], ["r3", "l", "<td>paper</td><td n>20</td>"]]);
const book = () => ({ tabs: [{ id: "s1", name: "Budget", pos: "V", sheet: budget() }] });
const cell = (doc, r, c) => codec.current(doc, `s1/${r}/${c}`);
const colB = (doc) => ["r1", "r2", "r3"].map((r) => cell(doc, r, "b"));
const narrow = { v: 1, t: "sort", sheet: "s1", rows: ["r2", "r3", "r1"], cols: ["b"] };
const workbook = () => modelWorkbook([{ id: "s1", name: "Budget", pos: "V", sheet: budget() }]);

// Bug: today's undo writes old values by position and skips the edited cell, so 30 is lost and 99
// sits on the wrong row ([99, 10, 20]).
test("a coworker's edit made after a range sort travels home with its row when the sort is undone", () => {
  const doc = book();
  const sort = codec.apply(doc, narrow);
  expect(colB(doc)).toEqual([10, 20, 30]);
  expect(codec.apply(doc, { v: 1, t: "set", sheet: "s1", cells: [["r1", "b", 99]] }).out).toBe("applied");
  const undo = codec.apply(doc, sort.inverse);
  expect(undo.out).toBe("applied");
  expect(colB(doc)).toEqual([30, 99, 20]);
  expect(undo.skipped).toEqual([]);
  expect(sort.inverse.step.action).toEqual({ v: 1, t: "sort", sheet: "s1", rows: ["r1", "r2", "r3"], cols: ["b"], to: ["r2", "r3", "r1"] });
  const redo = codec.apply(doc, undo.inverse);
  expect(redo.out).toBe("applied");
  expect(colB(doc)).toEqual([99, 20, 30]);
});

// Bug: an undo that writes by position gives a moved row another row's value.
test("the undo goes by row id, so a row a coworker moved since still takes its own value back", () => {
  const doc = book();
  const sort = codec.apply(doc, narrow);
  codec.apply(doc, { v: 1, t: "changeRows", sheet: "s1", rows: [{ id: "r2", pos: "A" }] });
  expect(codec.apply(doc, sort.inverse).out).toBe("applied");
  expect(colB(doc)).toEqual([30, 10, 20]);
});

// Bug: today's undo writes the deleted row's value back and drops a live one ([30, 20]).
test("after a coworker deleted a sorted row, every value still in the sheet keeps one row: none written twice, none dropped", () => {
  const doc = book();
  const sort = codec.apply(doc, narrow);
  expect(codec.apply(doc, { v: 1, t: "deleteRows", sheet: "s1", rows: ["r2"] }).out).toBe("applied");
  const undo = codec.apply(doc, sort.inverse);
  expect(undo.out).toBe("applied");
  expect(cell(doc, "r1", "b")).toBe(30);
  expect(cell(doc, "r3", "b")).toBe(10);
});

// Bug: a formula carried by the sort back without its shift reads the wrong rows.
test("formulas keep their relative shape there and back, also after a coworker inserted a row on top", () => {
  const doc = { tabs: [{ id: "s1", name: "Budget", pos: "V", sheet: table([["r1", "G", '<td n>1</td><td f="=A1*2"></td>'], ["r2", "V", '<td n>2</td><td f="=A2*3"></td>'], ["r3", "l", '<td n>3</td><td f="=A3*4"></td>']]) }] };
  const sort = codec.apply(doc, narrow);
  expect(colB(doc)).toEqual([{ f: "=A1*3" }, { f: "=A2*4" }, { f: "=A3*2" }]);
  expect(codec.apply(doc, { v: 1, t: "insertRows", sheet: "s1", rows: [{ id: "r0", pos: "A" }] }).out).toBe("applied");
  expect(codec.apply(doc, sort.inverse).out).toBe("applied");
  expect(colB(doc)).toEqual([{ f: "=A2*2" }, { f: "=A3*3" }, { f: "=A4*4" }]);
});

// Bug: the undo shifts each formula by the rows between its two places as they are when the undo
// runs, so after a coworker inserted a row inside the range a formula that reads another row reads
// the wrong rows (=A3-A2 and =A6-A4 where =A4-A2 and =A5-A4 are right).
test("after a coworker inserted a row inside a sorted range, undo gives back formulas that read other rows reading the same cells", () => {
  const doc = { tabs: [{ id: "s1", name: "Budget", pos: "V", sheet: table([["r1", "G", '<td n>30</td><td f="=A2-A1"></td>'], ["r2", "V", '<td n>10</td><td f="=A3-A2"></td>'], ["r3", "l", '<td n>20</td><td f="=A4-A3"></td>'], ["r4", "t", "<td n>99</td>"]]) }] };
  const sort = codec.apply(doc, { v: 1, t: "sort", sheet: "s1", rows: ["r2", "r3", "r1"], cols: ["a", "b"] });
  expect(sort.out).toBe("applied");
  expect(codec.apply(doc, { v: 1, t: "insertRows", sheet: "s1", rows: [{ id: "r9", pos: "X" }] }).out).toBe("applied");
  expect(codec.apply(doc, sort.inverse).out).toBe("applied");
  expect(["r1", "r2", "r3"].map((r) => cell(doc, r, "b"))).toEqual([{ f: "=A2-A1" }, { f: "=A4-A2" }, { f: "=A5-A4" }]);
  expect(["r1", "r2", "r3"].map((r) => cell(doc, r, "a"))).toEqual([30, 10, 20]);
});

// Bug: a formula whose landed shape read a row a coworker deleted since counts as changed, so the
// undo shifts its #REF! home (=#REF!-A2 where =A3-A2, which never read that row, is right).
test("after a coworker deleted a row a sorted formula read only where it landed, undo gives back the formula as it was", () => {
  const doc = { tabs: [{ id: "s1", name: "Budget", pos: "V", sheet: table([["r1", "G", '<td n>30</td><td f="=A2-A1"></td>'], ["r2", "V", '<td n>10</td><td f="=A3-A2"></td>'], ["r3", "l", '<td n>20</td><td f="=A4-A3"></td>'], ["r4", "t", '<td n>99</td><td f="=A5-A4"></td>'], ["r5", "z", "<td n>7</td>"]]) }] };
  const sort = codec.apply(doc, { v: 1, t: "sort", sheet: "s1", rows: ["r3", "r1", "r4", "r2"], cols: ["a", "b"] });
  expect(cell(doc, "r4", "b")).toEqual({ f: "=A5-A4" });
  expect(codec.apply(doc, { v: 1, t: "deleteRows", sheet: "s1", rows: ["r5"] }).out).toBe("applied");
  expect(codec.apply(doc, sort.inverse).out).toBe("applied");
  expect(["r1", "r2", "r3", "r4"].map((r) => cell(doc, r, "b"))).toEqual([{ f: "=A2-A1" }, { f: "=A3-A2" }, { f: "=A4-A3" }, { f: "=#REF!-A4" }]);
});

// Bug: an undo that puts each sorted formula back whenever its references still mean the same cells
// drops a coworker's change to the rest of the formula (=A2*3 comes back where =A2*30 is right).
test("a coworker's change to a sorted formula travels home with its row when the sort is undone", () => {
  const doc = { tabs: [{ id: "s1", name: "Budget", pos: "V", sheet: table([["r1", "G", '<td n>1</td><td f="=A1*2"></td>'], ["r2", "V", '<td n>2</td><td f="=A2*3"></td>'], ["r3", "l", '<td n>3</td><td f="=A3*4"></td>']]) }] };
  const sort = codec.apply(doc, narrow);
  expect(colB(doc)).toEqual([{ f: "=A1*3" }, { f: "=A2*4" }, { f: "=A3*2" }]);
  expect(codec.apply(doc, { v: 1, t: "set", sheet: "s1", cells: [["r1", "b", { f: "=A1*30" }]] }).out).toBe("applied");
  expect(codec.apply(doc, sort.inverse).out).toBe("applied");
  expect(colB(doc)).toEqual([{ f: "=A1*2" }, { f: "=A2*30" }, { f: "=A3*4" }]);
});

// Bug: a codec that does not know `to` refuses every undo of a range sort; one that does not check
// it lets a sort write one row twice, in a room through `validate` and on a page through `applyWorkbook`.
test("a sort that names where each row's cells go is checked: the places are the same rows, for a sort inside some columns", () => {
  const doc = book();
  expect(codec.validate({ ...narrow, to: ["r1", "r2", "r3"] })).toBe(true);
  expect(codec.validate({ ...narrow, to: ["r1", "r2", "r9"] })).toBe(false);
  expect(codec.validate({ ...narrow, to: ["r1", "r1", "r3"] })).toBe(false);
  expect(codec.validate({ ...narrow, cols: null, to: ["r1", "r2", "r3"] })).toBe(false);
  expect(applyWorkbook(workbook(), { ...narrow, to: ["r1", "r1", "r3"] }, {})).toMatchObject({ out: "refused", code: "bad_action" });
  expect(applyWorkbook(workbook(), { ...narrow, cols: null, to: ["r1", "r2", "r3"] }, {})).toMatchObject({ out: "refused", code: "bad_action" });
  const out = codec.apply(doc, { ...narrow, to: ["r3", "r1", "r2"] });
  expect(out.out).toBe("applied");
  expect(colB(doc)).toEqual([20, 30, 10]);
  expect(out.inverse.step.action).toEqual({ v: 1, t: "sort", sheet: "s1", rows: ["r3", "r1", "r2"], cols: ["b"], to: ["r2", "r3", "r1"] });
});

// Bug: value guards on a permutation undo make it skip a row a coworker edited, splitting that
// row's cells from the rest of the record.
test("the undo of a range sort carries no value guards", () => {
  const doc = book();
  const sort = codec.apply(doc, narrow);
  expect(sort.inverse.t).toBe("revert");
  expect(sort.inverse.wrote).toEqual([]);
});

// Bug: the conflict card reads a sort by the slot rule and names the wrong value for a sort that
// names `to` (it would show 30 here).
test("the conflict card shows what a sort that names where cells go writes into each cell", () => {
  const doc = book();
  const shown = codec.describe({ ...narrow, to: ["r3", "r1", "r2"] }, doc).cells.find((one) => one.target === "s1/r3/b");
  expect(shown.stored).toBe(10);
});

// Bug: a second undo beside the sort back leaves the client to pick one, and the undo by cell values
// writes a coworker's edited row back by position.
test("a range sort is undone by the sort back alone", () => {
  const doc = book();
  const sort = codec.apply(doc, narrow);
  expect(Object.keys(sort).sort()).toEqual(["changed", "inverse", "out", "skipped"]);
  expect(codec.validate(sort.inverse)).toBe(true);
  expect(Object.keys(codec.apply(doc, sort.inverse)).sort()).toEqual(["changed", "inverse", "out", "skipped"]);
  expect(Object.keys(applyWorkbook(workbook(), narrow, {}).inverse).sort()).toEqual(["action", "restore"]);
});
