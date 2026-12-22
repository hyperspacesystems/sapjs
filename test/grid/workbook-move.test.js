/**
 * @jest-environment node
 */
// Cut and paste is one action, `move`: the cells go to their new place, every reference that lies
// wholly inside the block follows them, and one inverse puts it all back.
import { modelWorkbook } from "../../src/grid/workbook-backing.js";
import { applyWorkbook } from "../../src/grid/workbook.js";
import { gridModel } from "../../src/grid/codec/read.js";
import { tableHtml } from "../../src/grid/codec/write.js";

const table = (rows, cols = [["a", "G"], ["b", "V"], ["c", "l"]]) =>
  gridModel(
    `<table grid><colgroup>${cols.map(([id, pos]) => `<col data-id="${id}" data-pos="${pos}">`).join("")}</colgroup>\n<tbody>\n${rows.map(([id, pos, cells]) => `<tr data-id="${id}" data-pos="${pos}">${cells}</tr>\n`).join("")}</tbody></table>`,
    0,
  );
const book = () =>
  modelWorkbook([
    {
      id: "s1",
      name: "Budget",
      pos: "V",
      sheet: table([
        ["r1", "G", '<td n>1</td><td f="=SUM(A1:A2)"></td><td>keep</td>'],
        ["r2", "V", '<td n>2</td><td f="=A1*10"></td>'],
        ["r3", "l", '<td f="=A1+A2"></td><td f="=SUM(A1:A3)"></td>'],
        ["r4", "t", '<td></td><td f="=A3*2"></td>'],
      ]),
    },
    { id: "s2", name: "Notes", pos: "l", sheet: table([["x1", "V", '<td f="=Budget!A1"></td>'], ["x2", "l", ""]]) },
  ]);
const at = (wb, s, r, c) => {
  const b = wb.sheets().find((tab) => tab.id === s).backing;
  const cell = b.cell(b.rowIndex(r), b.colIndex(c));
  return cell === null ? null : cell.f ?? cell.text;
};
const shot = (wb) => ({
  A: ["r1", "r2", "r3", "r4"].map((r) => at(wb, "s1", r, "a")),
  B: ["r1", "r2", "r3", "r4"].map((r) => at(wb, "s1", r, "b")),
  C: ["r1", "r2", "r3", "r4"].map((r) => at(wb, "s1", r, "c")),
  notes: [at(wb, "s2", "x1", "a"), at(wb, "s2", "x1", "b")],
});
const blank = (v) => v === null || v === "";
const move = (rows, cols, to) => ({ v: 1, t: "move", sheet: "s1", rows, cols, to });

// Bug: a cut built as "set here, clear there" leaves every reader pointing at the emptied cells.
test("cut A1:A2 and paste on C1: the cells move, every reference to them follows, one undo puts it all back, redo moves again", () => {
  const wb = book();
  const start = shot(wb);
  const out = applyWorkbook(wb, move(["r1", "r2"], ["a"], { sheet: "s1", rows: ["r1", "r2"], cols: ["c"] }), {});
  expect(out.out).toBe("applied");
  const moved = shot(wb);
  expect(moved.C.slice(0, 2)).toEqual(["1", "2"]);
  expect(moved.A.slice(0, 2).every(blank)).toBe(true);
  expect(moved.A[2]).toBe("=C1+C2");
  expect(moved.B).toEqual(["=SUM(C1:C2)", "=C1*10", "=SUM(A1:A3)", "=A3*2"]);
  expect(moved.notes[0]).toBe("=Budget!C1");
  const undo = applyWorkbook(wb, out.inverse, {});
  expect(undo.out).toBe("applied");
  const back = shot(wb);
  expect(back.B).toEqual(start.B);
  expect(back.A.slice(0, 3)).toEqual(["1", "2", "=A1+A2"]);
  expect(back.C[0]).toBe("keep");
  expect(blank(back.C[1])).toBe(true);
  expect(back.notes[0]).toBe("=Budget!A1");
  const redo = applyWorkbook(wb, undo.inverse, {});
  expect(redo.out).toBe("applied");
  expect(shot(wb)).toEqual(moved);
});

// Bug: `print` keeps a typed tab prefix, so without a whole-text restore the formula comes home as
// =Budget!A1+Budget!A2.
test("a formula moved to another tab keeps reading the same cells, a formula that read it follows it, and undo gives both texts back", () => {
  const wb = book();
  const out = applyWorkbook(wb, move(["r3"], ["a"], { sheet: "s2", rows: ["x1"], cols: ["b"] }), {});
  expect(out.out).toBe("applied");
  const moved = shot(wb);
  expect(moved.notes[1]).toBe("=Budget!A1+Budget!A2");
  expect(moved.B[3]).toBe("=Notes!B1*2");
  expect(blank(moved.A[2])).toBe(true);
  expect(applyWorkbook(wb, out.inverse, {}).out).toBe("applied");
  const undone = shot(wb);
  expect(undone.A[2]).toBe("=A1+A2");
  expect(undone.B[3]).toBe("=A3*2");
  expect(blank(undone.notes[1])).toBe(true);
});

// Bug: an inverse that writes back the values it took drops a coworker's later edit.
test("a coworker edits a moved cell where it landed, then the move is undone: the edit goes home with the cell", () => {
  const wb = book();
  const out = applyWorkbook(wb, move(["r1", "r2"], ["a"], { sheet: "s1", rows: ["r1", "r2"], cols: ["c"] }), {});
  expect(applyWorkbook(wb, { v: 1, t: "set", sheet: "s1", cells: [["r1", "c", 500]] }, {}).out).toBe("applied");
  expect(applyWorkbook(wb, out.inverse, {}).out).toBe("applied");
  const undone = shot(wb);
  expect(undone.A.slice(0, 2)).toEqual(["500", "2"]);
  expect(undone.C[0]).toBe("keep");
  expect(undone.B[0]).toBe("=SUM(A1:A2)");
});

// Bug: writing before reading the whole block copies a moved cell twice when block and place overlap.
test("a move onto cells it partly covers (A1:A2 down one row) clears only A1, and undo brings back what A3 held", () => {
  const wb = book();
  const out = applyWorkbook(wb, move(["r1", "r2"], ["a"], { sheet: "s1", rows: ["r2", "r3"], cols: ["a"] }), {});
  expect(out.out).toBe("applied");
  const moved = shot(wb);
  expect(blank(moved.A[0])).toBe(true);
  expect(moved.A.slice(1, 3)).toEqual(["1", "2"]);
  expect(moved.B[0]).toBe("=SUM(A2:A3)");
  expect(applyWorkbook(wb, out.inverse, {}).out).toBe("applied");
  const undone = shot(wb);
  expect(undone.A.slice(0, 3)).toEqual(["1", "2", "=A1+A2"]);
  expect(undone.B[0]).toBe("=SUM(A1:A2)");
});

// Bug: a formula that read a cell the paste overwrote silently reads the pasted value instead.
test("a formula that read a cell the paste overwrote shows #REF!, and undo gives its text back", () => {
  const wb = modelWorkbook([{ id: "s1", name: "Budget", pos: "V", sheet: table([["r1", "G", '<td n>5</td><td></td><td n>7</td><td f="=C1+1"></td>']], [["a", "G"], ["b", "V"], ["c", "l"], ["d", "t"]]) }]);
  const out = applyWorkbook(wb, move(["r1"], ["a"], { sheet: "s1", rows: ["r1"], cols: ["c"] }), {});
  expect(out.out).toBe("applied");
  expect(at(wb, "s1", "r1", "c")).toBe("5");
  expect(at(wb, "s1", "r1", "d")).toBe("=#REF!+1");
  expect(applyWorkbook(wb, out.inverse, {}).out).toBe("applied");
  expect(at(wb, "s1", "r1", "a")).toBe("5");
  expect(at(wb, "s1", "r1", "c")).toBe("7");
  expect(at(wb, "s1", "r1", "d")).toBe("=C1+1");
});

// Bug: a move that cuts a merge or lands on another shape writes cells the grid cannot hold.
// Bug: a cut under a filter takes the rows in sight, and a total over all of them went with its two
// ends: =SUM(A1:A3) became =SUM(C1:C3), which left out the hidden A2 and counted what C2 held.
test("a range over a row the cut leaves behind keeps its place, and so does one whose rows land apart", () => {
  const wb = book();
  const start = shot(wb);
  const out = applyWorkbook(wb, move(["r1", "r3"], ["a"], { sheet: "s1", rows: ["r1", "r3"], cols: ["c"] }), {});
  expect(out.out).toBe("applied");
  const moved = shot(wb);
  expect(moved.B).toEqual(["=SUM(A1:A2)", "=C1*10", "=SUM(A1:A3)", "=C3*2"]);
  expect(moved.C.slice(0, 3)).toEqual(["1", null, "=C1+A2"]);
  expect(applyWorkbook(wb, out.inverse, {}).out).toBe("applied");
  expect(shot(wb).B).toEqual(start.B);
  expect(at(wb, "s1", "r3", "a")).toBe("=A1+A2");

  const apart = book();
  const split = applyWorkbook(apart, move(["r1", "r2"], ["a"], { sheet: "s1", rows: ["r1", "r3"], cols: ["c"] }), {});
  expect(split.out).toBe("applied");
  expect(shot(apart).B).toEqual(["=SUM(A1:A2)", "=C1*10", "=SUM(A1:A3)", "=A3*2"]);
  expect(at(apart, "s1", "r3", "a")).toBe("=C1+C3");

  // So does a rule: the row left behind keeps it, and no row beside the new place gets it.
  const ruled = book();
  ruled.sheets()[0].backing.setRules([{ id: "k1", pos: "V", kind: "list", range: "A1:A3", items: ["x"] }]);
  const gone = applyWorkbook(ruled, move(["r1", "r3"], ["a"], { sheet: "s1", rows: ["r1", "r3"], cols: ["c"] }), {});
  expect(gone.out).toBe("applied");
  expect(ruled.sheets()[0].backing.rules().map((rule) => rule.range)).toEqual(["A1:A3"]);
});

test("a move is refused when its place has another shape, when it takes merged cells, or when a tab is missing", () => {
  const wb = book();
  expect(applyWorkbook(wb, move(["r1", "r2"], ["a"], { sheet: "s1", rows: ["r1"], cols: ["c"] }), {})).toMatchObject({ out: "refused", code: "bad_action" });
  expect(applyWorkbook(wb, move(["r1"], ["a"], { sheet: "s9", rows: ["r1"], cols: ["c"] }), {})).toMatchObject({ out: "refused", code: "missing_sheet" });
  const merged = modelWorkbook([{ id: "s1", name: "Budget", pos: "V", sheet: table([["r1", "G", '<td colspan="2">wide</td><td hidden></td><td>z</td>'], ["r2", "V", "<td>a</td>"]]) }]);
  expect(applyWorkbook(merged, move(["r1"], ["a"], { sheet: "s1", rows: ["r2"], cols: ["c"] }), {})).toMatchObject({ out: "refused", code: "merge_cut" });
});

// Guards: a cut that holds whole merges moves them with their spans, as Google Sheets does, and one
// undo puts them back; a cut through a merge, or onto one, is still refused. Bug: a merged title
// could not be cut at all, or it lands as one wide cell's text beside empty cells, or the undo
// leaves the merge at its new place.
test("a cut holding whole merges moves them with their spans, and one undo puts them back", () => {
  const merged = () =>
    modelWorkbook([{ id: "s1", name: "Budget", pos: "V", sheet: table([["r1", "G", '<td colspan="2">wide</td><td hidden></td><td>z</td>'], ["r2", "V", '<td rowspan="2">tall</td><td>b2</td>'], ["r3", "l", "<td hidden></td><td>b3</td>"], ["r4", "t", ""]]) }]);
  const span = (wb, r, c) => {
    const b = wb.sheets()[0].backing;
    const cell = b.cell(b.rowIndex(r), b.colIndex(c));
    return cell === null ? null : [cell.text ?? "", cell.colspan ?? 1, cell.rowspan ?? 1, cell.hidden === true];
  };
  const html = (wb) => tableHtml(wb.sheets()[0].backing.sheet);
  const wb = merged();
  const start = html(wb);
  const out = applyWorkbook(wb, move(["r1", "r2", "r3"], ["a", "b"], { sheet: "s1", rows: ["r2", "r3", "r4"], cols: ["b", "c"] }), {});
  expect(out.out).toBe("applied");
  expect([span(wb, "r2", "b"), span(wb, "r2", "c"), span(wb, "r3", "b"), span(wb, "r4", "b"), span(wb, "r3", "c")]).toEqual([["wide", 2, 1, false], ["", 1, 1, true], ["tall", 1, 2, false], ["", 1, 1, true], ["b2", 1, 1, false]]);
  expect([span(wb, "r1", "a"), span(wb, "r1", "b")]).toEqual([null, null]);
  const after = html(wb);
  const undo = applyWorkbook(wb, out.inverse, {});
  expect(undo.out).toBe("applied");
  expect(html(wb)).toBe(start);
  expect(applyWorkbook(wb, undo.inverse, {}).out).toBe("applied");
  expect(html(wb)).toBe(after);

  const shifted = merged();
  expect(applyWorkbook(shifted, move(["r1"], ["a", "b"], { sheet: "s1", rows: ["r1"], cols: ["b", "c"] }), {}).out).toBe("applied");
  expect([span(shifted, "r1", "a"), span(shifted, "r1", "b"), span(shifted, "r1", "c")]).toEqual([null, ["wide", 2, 1, false], ["", 1, 1, true]]);

  const refused = (rows, cols, to) => applyWorkbook(merged(), move(rows, cols, { sheet: "s1", ...to }), {});
  expect(refused(["r1"], ["b"], { rows: ["r4"], cols: ["a"] })).toMatchObject({ out: "refused", code: "merge_cut" });
  expect(refused(["r2"], ["a"], { rows: ["r4"], cols: ["a"] })).toMatchObject({ out: "refused", code: "merge_cut" });
  expect(refused(["r4"], ["b"], { rows: ["r1"], cols: ["b"] })).toMatchObject({ out: "refused", code: "merge_cut" });
});

// Guards: a dropdown or conditional format partly inside a cut splits as Google Sheets splits it.
// Bug: the rule kept its whole range, so the moved cells lost their dropdown and the cells that
// took their place got one they never had.
test("a cut takes the part of a rule inside it to the new place, the rest stays as rules of their own, and undo gives the rule back whole", () => {
  const style = "background-color:#fde2e1";
  const rules = [
    { id: "pick", pos: "G", kind: "list", range: "A1:A4", items: ["ink", "paper"] },
    { id: "hot", pos: "V", kind: "when", range: "A1:B4", test: "formula", f: "=A1>1", style },
    { id: "tick", pos: "l", kind: "check", range: "A3:A" },
  ];
  const list = (wb, id) => wb.sheets().find((tab) => tab.id === id).backing.rules().map((rule) => [rule.id, rule.range, ...(rule.f === undefined ? [] : [rule.f])]);
  const wb = book();
  wb.sheets()[0].backing.setRules(rules);
  const out = applyWorkbook(wb, move(["r2", "r3"], ["a"], { sheet: "s1", rows: ["r2", "r3"], cols: ["c"] }));
  expect(out.out).toBe("applied");
  const after = list(wb, "s1");
  expect(after).toEqual([
    ["pick", "C2:C3"], ["pick-1", "A1"], ["pick-2", "A4"],
    ["hot", "C2:C3", "=C2>1"], ["hot-1", "A1:B1", "=A1>1"], ["hot-2", "A4:B4", "=A4>1"], ["hot-3", "B2:B3", "=B2>1"],
    ["tick", "C3"], ["tick-1", "A4:A"],
  ]);
  const undo = applyWorkbook(wb, out.inverse);
  expect(undo.out).toBe("applied");
  expect(wb.sheets()[0].backing.rules()).toEqual(rules);
  expect(applyWorkbook(wb, undo.inverse).out).toBe("applied");
  expect(list(wb, "s1")).toEqual(after);

  const other = book();
  other.sheets()[0].backing.setRules(rules);
  const away = applyWorkbook(other, move(["r2", "r3"], ["a"], { sheet: "s2", rows: ["x1", "x2"], cols: ["b"] }));
  expect([list(other, "s1"), list(other, "s2")]).toEqual([
    [["pick-1", "A1"], ["pick-2", "A4"], ["hot-1", "A1:B1", "=A1>1"], ["hot-2", "A4:B4", "=A4>1"], ["hot-3", "B2:B3", "=B2>1"], ["tick-1", "A4:A"]],
    [["pick", "B1:B2"], ["hot", "B1:B2", "=B1>1"], ["tick", "B2"]],
  ]);
  expect(applyWorkbook(other, away.inverse).out).toBe("applied");
  expect([other.sheets()[0].backing.rules(), list(other, "s2")]).toEqual([rules, []]);
});

// Guards: a formula rule goes to another tab only when every cell it reads goes with it, since a
// rule formula reads only its own tab. Bug: the cut carried "=$B1>$C$1" to Notes as
// "=$B1>Budget!$C$1", which then matched nothing on either tab.
test("a cut to another tab leaves behind a formula rule that reads cells outside the block", () => {
  const wb = book();
  const style = "background-color:#fde2e1";
  wb.sheets()[0].backing.setRules([
    { id: "out", pos: "G", kind: "when", range: "A1:B2", test: "formula", f: "=$B1>$C$1", style },
    { id: "in", pos: "V", kind: "when", range: "A1:B2", test: "formula", f: "=$A1>$B1", style },
  ]);
  const out = applyWorkbook(wb, move(["r1", "r2"], ["a", "b"], { sheet: "s2", rows: ["x1", "x2"], cols: ["a", "b"] }));
  expect(out.out).toBe("applied");
  const ids = (id) => wb.sheets().find((tab) => tab.id === id).backing.rules().map((rule) => [rule.id, rule.f]);
  expect(ids("s1")).toEqual([["out", "=$B1>$C$1"]]);
  expect(ids("s2")).toEqual([["in", "=$A1>$B1"]]);
  expect(applyWorkbook(wb, out.inverse).out).toBe("applied");
  expect(ids("s1").map(([id]) => id).sort()).toEqual(["in", "out"]);
  expect(ids("s2")).toEqual([]);
});
