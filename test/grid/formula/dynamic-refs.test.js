/**
 * @jest-environment node
 */
import { applyWorkbook } from "../../../src/grid/index.js";
import { createEngine } from "../../../src/grid/formula/engine.js";
import { modelWorkbook } from "../../../src/grid/workbook-backing.js";

const KEYS = "ABCDEF";
const sheetOf = (cells) => {
  const sheet = { cols: Array.from({ length: 4 }, (_, c) => ({ id: `c${c}`, pos: KEYS[c] })), rows: Array.from({ length: 4 }, (_, r) => ({ id: `r${r}`, pos: KEYS[r], cells: [] })) };
  for (const [at, cell] of Object.entries(cells)) {
    const [r, c] = at.split(",").map(Number);
    while (sheet.rows[r].cells.length < c) sheet.rows[r].cells.push(null);
    sheet.rows[r].cells[c] = cell;
  }
  return sheet;
};
const n = (value) => ({ text: String(value), n: true });
const f = (text) => ({ text: "", f: text });

function open() {
  const wb = modelWorkbook([
    { id: "s1", name: "Data", pos: "A", sheet: sheetOf({ "0,0": n(1), "1,0": n(2), "0,1": f("=A1*10"), "0,2": f('=INDIRECT("B1")+OFFSET(A1,1,0)'), "1,2": f('=INDIRECT("Rates!A1")') }) },
    { id: "s2", name: "Rates", pos: "B", sheet: sheetOf({ "0,0": n(7) }) },
  ]);
  const engine = createEngine(wb);
  engine.load();
  return { wb, engine };
}

// Bug: OFFSET and INDIRECT name their cells only when they run, so with no entry in the graph they
// kept an old value after the cell they point at changed, or read a formula before it was computed.
test("OFFSET and INDIRECT compute again when a cell they point at changes, and read formulas computed after them", () => {
  const { wb, engine } = open();
  expect([engine.result("s1", "r0", "c2"), engine.result("s1", "r1", "c2")]).toEqual([12, 7]);
  applyWorkbook(wb, { v: 1, t: "set", sheet: "s1", cells: [["r0", "c0", 3], ["r1", "c0", 5]] }, { engine });
  expect(engine.result("s1", "r0", "c2")).toBe(35);
  applyWorkbook(wb, { v: 1, t: "set", sheet: "s2", cells: [["r0", "c0", 9]] }, { engine });
  expect(engine.result("s1", "r1", "c2")).toBe(9);
});

// Bug: a tab rename rewrote the text inside INDIRECT, which Sheets leaves alone, so the formula
// kept working where Sheets shows #REF!.
test("a tab rename leaves INDIRECT's text, which then names no tab", () => {
  const { wb, engine } = open();
  applyWorkbook(wb, { v: 1, t: "renameSheet", sheet: "s2", name: "Prices" }, { engine });
  expect(wb.sheets()[0].backing.cell(1, 2).f).toBe('=INDIRECT("Rates!A1")');
  expect(engine.result("s1", "r1", "c2")).toEqual({ error: "#REF!" });
});

const tabOf = (cells) => {
  const wb = modelWorkbook([{ id: "s1", name: "Data", pos: "A", sheet: sheetOf(cells) }]);
  const engine = createEngine(wb);
  engine.load();
  const set = (cells) => applyWorkbook(wb, { v: 1, t: "set", sheet: "s1", cells }, { engine });
  return { engine, set };
};

// Bug: the cells INDIRECT and OFFSET read when they run had no cycle check, so a running total whose
// range took in its own cell added to itself on every edit (3, 6, 9, ...) and saved the grown number.
test("INDIRECT or OFFSET that reads its own cell, directly or through another formula, stays circular through later edits, and computes once it reads elsewhere", () => {
  const { engine, set } = tabOf({ "0,1": n(1), "1,1": n(2), "2,1": f('=SUM(INDIRECT("B1:B"&ROW()))'), "0,2": f("=OFFSET(A1,1,2)"), "1,2": f("=C1+1"), "3,0": f("=INDIRECT(D4)"), "3,3": { text: "A4" } });
  const circular = { error: "#REF!", reason: "circular" };
  const seen = () => [engine.result("s1", "r2", "c1"), engine.result("s1", "r0", "c2"), engine.result("s1", "r1", "c2"), engine.result("s1", "r3", "c0")];
  expect(seen()).toEqual([circular, circular, circular, circular]);
  set([["r0", "c3", "note"]]);
  set([["r0", "c3", "again"]]);
  expect(seen()).toEqual([circular, circular, circular, circular]);
  set([["r3", "c3", "B1"]]);
  expect(engine.result("s1", "r3", "c0")).toBe(1);
});

// Bug: one extra pass after a load or an edit, so INDIRECT reading INDIRECT ended a step behind:
// blank at load, then the value from before the last edit.
test("a chain of INDIRECTs ends with the value at its end, at load and after an edit", () => {
  const { engine, set } = tabOf({ "0,0": n(1), "0,1": f('=INDIRECT("C1")'), "0,2": f('=INDIRECT("D1")'), "0,3": f("=A1*2") });
  expect(engine.result("s1", "r0", "c1")).toBe(2);
  set([["r0", "c0", 5]]);
  expect(engine.result("s1", "r0", "c1")).toBe(10);
});

// Bug: one cell waiting for the extended pack made every OFFSET and INDIRECT, and what reads them,
// count as waiting, so a room host saved those cells with no result.
test("only formulas that read a cell waiting for the extended pack wait with it", () => {
  const { engine } = tabOf({ "0,0": n(5), "0,1": f("=OFFSET(A1,0,0)"), "1,1": f("=B1*2"), "0,2": f('=REPT("x",2)'), "0,3": f('=INDIRECT("C1")') });
  expect([...engine.unresolved()].map((key) => key.split("\u0000").slice(1).join("/")).sort()).toEqual(["r0/c2", "r0/c3"]);
});
