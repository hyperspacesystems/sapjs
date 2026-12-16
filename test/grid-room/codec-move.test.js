/**
 * @jest-environment node
 */
// A move in a room: its needs, its undo beside coworkers' edits, and where an open editor goes
// when a coworker's sort or move lands.
import { sheetCodec as codec } from "../../src/grid/room-codec.js";
import { gridModel } from "../../src/grid/codec/read.js";

const KEYS = "GHIJKLMN";
const table = (cols, rows) =>
  gridModel(
    `<table grid><colgroup>${cols.map((id, i) => `<col data-id="${id}" data-pos="${KEYS[i]}">`).join("")}</colgroup>\n<tbody>\n${rows.map(([id, cells], i) => `<tr data-id="${id}" data-pos="${KEYS[i]}">${cells}</tr>\n`).join("")}</tbody></table>`,
    0,
  );
const book = () => ({
  tabs: [
    {
      id: "s1",
      name: "Budget",
      pos: "G",
      sheet: table(["a", "b", "c", "d"], [
        ["r1", "<td>pens</td><td n>30</td>"],
        ["r2", "<td>ink</td><td n>10</td>"],
        ["r3", "<td>paper</td><td n>20</td>"],
        ["r4", '<td>Total</td><td n f="=SUM(B1:B3)">60</td>'],
      ]),
    },
  ],
});
const RECORD = { rev: 1 };
const bytes = (doc) => codec.write(structuredClone(doc), RECORD);
const cur = (doc, r, c) => codec.current(doc, `s1/${r}/${c}`);
const CUT = { v: 1, t: "move", sheet: "s1", rows: ["r1", "r2", "r3"], cols: ["b"], to: { sheet: "s1", rows: ["r1", "r2", "r3"], cols: ["d"] } };
const undoOf = (out) => ({ ...out.inverse, of: "h1" });

// Bug: a codec that does not know `move` refuses every paste of a cut in a room.
test("the codec takes a move and refuses one whose place has another shape", () => {
  expect(codec.validate(CUT)).toBe(true);
  expect(codec.validate({ ...CUT, to: { ...CUT.to, rows: ["r1"] } })).toBe(false);
  expect(codec.validate({ ...CUT, extra: 1 })).toBe(false);
});

// Bug: `validMove` that checks only the shape of `fill` lets an undo carry cell fields no paste may.
test("a move's fill is checked as a paste's cells are", () => {
  expect(codec.validate({ ...CUT, fill: [["r1", "b", "note", { fmt: null, css: "" }]] })).toBe(true);
  expect(codec.validate({ ...CUT, fill: [["r1", "b", "note", { fmt: null, css: "", owner: "x" }]] })).toBe(false);
  expect(codec.validate({ ...CUT, fill: [["r1", "b", "note", { fmt: null, css: "a\u0000b" }]] })).toBe(false);
  expect(codec.validate({ ...CUT, fill: [["r9", "b", "note", { fmt: null, css: "" }]] })).toBe(false);
  expect(codec.validate({ ...CUT, fill: [["r1", "b", { f: "=A1", r: 5, refs: [["s1", "r1", "a", "r1", "a"]] }, { fmt: null, css: "" }]] })).toBe(true);
  expect(codec.validate({ ...CUT, fill: [["r1", "b", { f: "=A1", refs: [] }, { fmt: null, css: "" }]] })).toBe(false);
});

// Bug: a move applied from the values its author saw leaves a coworker's formula pointing at the
// emptied cells.
test("a coworker's formula admitted just before the cut follows the cells, and the undo puts it back", () => {
  const doc = book();
  codec.apply(doc, { v: 1, t: "set", sheet: "s1", cells: [["r1", "c", { f: "=B2*3" }]] });
  const out = codec.apply(doc, CUT);
  expect(out.out).toBe("applied");
  expect(cur(doc, "r1", "c")).toEqual({ f: "=D2*3" });
  expect(codec.apply(doc, undoOf(out)).out).toBe("applied");
  expect(cur(doc, "r1", "c")).toEqual({ f: "=B2*3" });
});

// Guards: a room applies a cut that holds a whole merge as the page does, and its undo puts the
// merge back. Bug: the room refuses the paste the page made, or its undo leaves the merge at the
// place.
test("a cut holding a whole merge moves it in the room, and the undo gives the bytes back", () => {
  const doc = { tabs: [{ id: "s1", name: "Budget", pos: "G", sheet: table(["a", "b", "c", "d"], [["r1", '<td colspan="2">Title</td><td hidden></td>'], ["r2", "<td>x</td>"], ["r3", ""]]) }] };
  const before = bytes(doc);
  const out = codec.apply(doc, { v: 1, t: "move", sheet: "s1", rows: ["r1"], cols: ["a", "b"], to: { sheet: "s1", rows: ["r3"], cols: ["c", "d"] } });
  expect(out.out).toBe("applied");
  const cell = (r, c) => doc.tabs[0].sheet.rows[r].cells[c] ?? null;
  expect([cell(2, 2)?.text, cell(2, 2)?.colspan, cell(2, 3)?.hidden, cell(0, 0)?.colspan]).toEqual(["Title", 2, true, undefined]);
  expect(codec.validate(undoOf(out))).toBe(true);
  expect(codec.apply(doc, undoOf(out)).out).toBe("applied");
  expect(bytes(doc)).toBe(before);
});

// Bug: an undo that writes back the values it took drops a coworker's edit to a moved cell.
test("a coworker's edit to a moved cell travels back with it on undo", () => {
  const doc = book();
  const out = codec.apply(doc, CUT);
  codec.apply(doc, { v: 1, t: "set", sheet: "s1", cells: [["r2", "d", 25]] });
  expect(codec.apply(doc, undoOf(out)).out).toBe("applied");
  expect([cur(doc, "r1", "b"), cur(doc, "r2", "b"), cur(doc, "r2", "d")]).toEqual([30, 25, null]);
  expect(cur(doc, "r4", "b")).toEqual({ f: "=SUM(B1:B3)" });
});

// Bug: without a guard on the emptied cells, the move back writes over the coworker's typing.
test("when a coworker typed where the cells came from, the whole undo is skipped and the typing stays", () => {
  const doc = book();
  const out = codec.apply(doc, CUT);
  codec.apply(doc, { v: 1, t: "set", sheet: "s1", cells: [["r1", "b", "note"]] });
  const before = bytes(doc);
  const undo = codec.apply(doc, undoOf(out));
  expect(undo.out).toBe("applied");
  expect(undo.skipped).toEqual(expect.arrayContaining(["s1/r1/b"]));
  expect(cur(doc, "r1", "b")).toBe("note");
  expect(cur(doc, "r1", "d")).toBe(30);
  expect(bytes(doc)).toBe(before);
});

// Bug: an undo that needs every row of the block is refused outright after a coworker's delete.
test("after a coworker deleted a row of the block, the undo moves the other cells back", () => {
  const doc = book();
  const out = codec.apply(doc, CUT);
  codec.apply(doc, { v: 1, t: "deleteRows", sheet: "s1", rows: ["r2"] });
  expect(codec.apply(doc, undoOf(out)).out).toBe("applied");
  expect([cur(doc, "r1", "b"), cur(doc, "r3", "b"), cur(doc, "r1", "d")]).toEqual([30, 20, null]);
});

// Bug: the undo writes the formulas the paste covered back as A1 text, so after a coworker inserted
// a row above they read the row above the one they read before (=A1*10 where =A2*10 is right).
test("the undo of a paste over formulas gives them back reading the same cells after a coworker inserted a row above", () => {
  const doc = {
    tabs: [{ id: "s1", name: "Budget", pos: "G", sheet: table(["a", "b", "c", "d"], [["r1", '<td n>5</td><td n>7</td><td></td><td f="=A1*10"></td>'], ["r2", '<td n>6</td><td n>8</td><td></td><td f="=A2*10"></td>']]) }],
  };
  const out = codec.apply(doc, { v: 1, t: "move", sheet: "s1", rows: ["r1", "r2"], cols: ["b"], to: { sheet: "s1", rows: ["r1", "r2"], cols: ["d"] } });
  expect(out.out).toBe("applied");
  expect(codec.validate(out.inverse)).toBe(true);
  expect(codec.apply(doc, { v: 1, t: "insertRows", sheet: "s1", rows: [{ id: "r0", pos: "A" }] }).out).toBe("applied");
  expect(codec.apply(doc, undoOf(out)).out).toBe("applied");
  expect([cur(doc, "r1", "d"), cur(doc, "r2", "d")]).toEqual([{ f: "=A2*10" }, { f: "=A3*10" }]);
});

// Bug: a move copies only a cell's own format, so 25% shown through its column's format arrives as
// 0.25, and a plain 7 moved into a percent column shows 700%.
test("a moved cell looks the same at its place, the format it shows through its column coming with it, and undo gives the file back byte for byte", () => {
  const doc = {
    tabs: [{ id: "s1", name: "Budget", pos: "G", sheet: gridModel('<table grid><colgroup><col data-id="a" data-pos="G"><col data-id="b" data-pos="H" fmt="0%"><col data-id="c" data-pos="I"></colgroup>\n<tbody>\n<tr data-id="r1" data-pos="G"><td n>7</td><td n v="0.25">25%</td></tr>\n</tbody></table>', 0) }],
  };
  const shown = (c) => doc.tabs[0].sheet.rows[0].cells[c]?.text;
  const start = bytes(doc);
  const out = codec.apply(doc, { v: 1, t: "move", sheet: "s1", rows: ["r1"], cols: ["b"], to: { sheet: "s1", rows: ["r1"], cols: ["c"] } });
  expect(out.out).toBe("applied");
  expect(shown(2)).toBe("25%");
  expect(codec.apply(doc, undoOf(out)).out).toBe("applied");
  expect(bytes(doc)).toBe(start);
  const into = codec.apply(doc, { v: 1, t: "move", sheet: "s1", rows: ["r1"], cols: ["a"], to: { sheet: "s1", rows: ["r1"], cols: ["b"] } });
  expect(into.out).toBe("applied");
  expect(shown(1)).toBe("7");
  expect(codec.apply(doc, undoOf(into)).out).toBe("applied");
  expect(bytes(doc)).toBe(start);
});

// Bug: the move back writes no format for a cell whose column shows the one it has, so a cell that
// had its own 0% in a 0% column comes home without it and the file differs after undo.
test("a cell whose own format matches its column's gets it back when the move is undone", () => {
  const doc = {
    tabs: [{ id: "s1", name: "Budget", pos: "G", sheet: gridModel('<table grid><colgroup><col data-id="a" data-pos="G"><col data-id="b" data-pos="H" fmt="0%"><col data-id="c" data-pos="I"></colgroup>\n<tbody>\n<tr data-id="r1" data-pos="G"><td n>7</td><td n v="0.25" fmt="0%">25%</td></tr>\n</tbody></table>', 0) }],
  };
  const start = bytes(doc);
  const out = codec.apply(doc, { v: 1, t: "move", sheet: "s1", rows: ["r1"], cols: ["b"], to: { sheet: "s1", rows: ["r1"], cols: ["c"] } });
  expect(out.out).toBe("applied");
  expect(codec.validate(out.inverse)).toBe(true);
  expect(codec.apply(doc, undoOf(out)).out).toBe("applied");
  expect(bytes(doc)).toBe(start);
  expect(codec.validate({ ...CUT, fmt: [["r1", "b", "0%"]] })).toBe(true);
  expect(codec.validate({ ...CUT, fmt: [["r1", "d", "0%"]] })).toBe(false);
  expect(codec.validate({ ...CUT, fmt: [["r1", "b", "x".repeat(300)]] })).toBe(false);
});

// Bug: restore entries computed before the step's own restores ran leave the file different after
// undo (the codec writer caches rows, so the check writes a copy).
test("undo and redo with nobody else give the file back byte for byte", () => {
  const doc = book();
  const start = bytes(doc);
  const out = codec.apply(doc, CUT);
  const moved = bytes(doc);
  const undo = codec.apply(doc, undoOf(out));
  expect(undo.out).toBe("applied");
  expect(bytes(doc)).toBe(start);
  expect(codec.apply(doc, { ...undo.inverse, of: "h2" }).out).toBe("applied");
  expect(bytes(doc)).toBe(moved);
});

// Bug: with no `move` branch in `storedOf`, the card says the paste writes nothing at D1:D3, and
// its title reads "Edit".
test("the conflict card shows what a move writes at its place and that the cells it leaves become empty or as before", () => {
  const doc = book();
  const card = codec.describe(CUT, doc);
  expect(card.title).toBe("Cut and paste");
  const stored = Object.fromEntries(card.cells.map((one) => [one.target, one.stored]));
  expect([stored["s1/r1/d"], stored["s1/r2/d"], stored["s1/r3/d"]]).toEqual([30, 10, 20]);
  expect([stored["s1/r1/b"], stored["s1/r2/b"], stored["s1/r3/b"]]).toEqual([null, null, null]);
  expect(cur(doc, "r1", "b")).toBe(30);
  expect(cur(doc, "r1", "d")).toBe(null);
  codec.apply(doc, { v: 1, t: "set", sheet: "s1", cells: [["r1", "d", "old"]] });
  const out = codec.apply(doc, CUT);
  const back = Object.fromEntries(codec.describe(undoOf(out), doc).cells.map((one) => [one.target, one.stored]));
  expect([back["s1/r1/b"], back["s1/r2/b"], back["s1/r3/b"]]).toEqual([30, 10, 20]);
  expect([back["s1/r1/d"], back["s1/r2/d"]]).toEqual(["old", null]);
});

// Bug: a cut leaves its dropdown and its color rule on the emptied cells, and the place's checkbox
// stays on the pasted cells, so the cells do not look the same at their place.
test("a cut carries the rules wholly inside it, splits one partly inside it, drops those wholly inside its place, and undo and redo give the file back byte for byte", () => {
  const doc = book();
  doc.tabs[0].sheet.rules = [
    { id: "ka", pos: "G", kind: "list", range: "B1:B2", items: ["ink", "paper"] },
    { id: "kb", pos: "H", kind: "when", range: "B1:B2", test: "formula", f: "=B1>$A$4", style: "background-color:#fde2e1" },
    { id: "kc", pos: "I", kind: "check", range: "B1:B4" },
    { id: "kd", pos: "J", kind: "check", range: "D1:D2" },
  ];
  const start = bytes(doc);
  const out = codec.apply(doc, { v: 1, t: "move", sheet: "s1", rows: ["r1", "r2"], cols: ["b"], to: { sheet: "s1", rows: ["r1", "r2"], cols: ["d"] } });
  expect(out.out).toBe("applied");
  expect(doc.tabs[0].sheet.rules).toEqual([
    { id: "ka", pos: "G", kind: "list", range: "D1:D2", items: ["ink", "paper"] },
    { id: "kb", pos: "H", kind: "when", range: "D1:D2", test: "formula", f: "=D1>$A$4", style: "background-color:#fde2e1" },
    { id: "kc", pos: "I", kind: "check", range: "D1:D2" },
    { id: "kc-1", pos: "I", kind: "check", range: "B3:B4" },
  ]);
  const moved = bytes(doc);
  expect(codec.validate(undoOf(out))).toBe(true);
  const undo = codec.apply(doc, undoOf(out));
  expect(undo.out).toBe("applied");
  expect(bytes(doc)).toBe(start);
  expect(codec.apply(doc, undoOf(undo)).out).toBe("applied");
  expect(bytes(doc)).toBe(moved);
});

// Bug: a cut to another tab leaves its dropdown on the emptied cells; one that took the id of a
// rule the other tab holds would replace that rule.
test("a cut to another tab takes its dropdown along, and is refused while that tab holds a rule with the same id", () => {
  const doc = book();
  doc.tabs.push({ id: "s2", name: "Notes", pos: "H", sheet: table(["a", "b"], [["r1", ""], ["r2", ""]]) });
  doc.tabs[0].sheet.rules = [{ id: "ka", pos: "G", kind: "list", range: "B1:B2", items: ["ink", "paper"] }];
  const start = bytes(doc);
  const move = { v: 1, t: "move", sheet: "s1", rows: ["r1", "r2"], cols: ["b"], to: { sheet: "s2", rows: ["r1", "r2"], cols: ["a"] } };
  const out = codec.apply(doc, move);
  expect(out.out).toBe("applied");
  expect(doc.tabs[0].sheet.rules ?? []).toEqual([]);
  expect(doc.tabs[1].sheet.rules).toEqual([{ id: "ka", pos: "G", kind: "list", range: "A1:A2", items: ["ink", "paper"] }]);
  expect(codec.apply(doc, undoOf(out)).out).toBe("applied");
  expect(bytes(doc)).toBe(start);
  doc.tabs[1].sheet.rules = [{ id: "ka", pos: "G", kind: "check", range: "B2" }];
  const taken = bytes(doc);
  expect(codec.apply(doc, move)).toMatchObject({ out: "refused", code: "exists" });
  expect(bytes(doc)).toBe(taken);
});

// Bug: an open editor that keeps its row index types into another record after a coworker's sort.
test("landing names where a cell's content is after a coworker's sort or move, as applying it does", () => {
  const cases = [
    { v: 1, t: "sort", sheet: "s1", rows: ["r2", "r3", "r1"], cols: ["b"] },
    { v: 1, t: "sort", sheet: "s1", rows: ["r2", "r3", "r1"], cols: ["b"], to: ["r3", "r1", "r2"] },
    CUT,
  ];
  for (const action of cases) {
    for (const row of ["r1", "r2", "r3"]) {
      const doc = book();
      const before = cur(doc, row, "b");
      const at = codec.landing(doc, action, { sheet: "s1", row, col: "b" });
      expect(codec.apply(doc, action).out).toBe("applied");
      expect(cur(doc, at.row, at.col)).toEqual(before);
    }
  }
  expect(codec.landing(book(), CUT, { sheet: "s1", row: "r4", col: "b" })).toEqual({ sheet: "s1", row: "r4", col: "b" });
  expect(codec.landing(book(), { v: 1, t: "set", sheet: "s1", cells: [] }, { sheet: "s1", row: "r1", col: "a" })).toEqual({ sheet: "s1", row: "r1", col: "a" });
});
