import { applyWorkbook, createEngine, modelWorkbook } from "../../src/grid/index.js";

const KEYS = "ABCDEFGH".split("");
const sheet = (formulas) => ({
  cols: [{ id: "c1", pos: "A" }, { id: "c2", pos: "B" }],
  rows: formulas.map((f, r) => ({ id: `r${r + 1}`, pos: KEYS[r], cells: [{ text: "1.25", n: true }, { f, text: "" }] })),
});
const FORMULAS = ['=TEXT(1234.5,"#,##0.00")', '=VALUE("1.234,5")', '=DATEVALUE("14.3.2026")', "=A1*2", '=TEXT(A1,"0.0%")'];
const opened = (settings) => {
  const wb = modelWorkbook([{ id: "s1", name: "Data", pos: "A", sheet: sheet(FORMULAS) }], settings);
  const engine = createEngine(wb);
  engine.load();
  return { wb, engine };
};
const results = (engine) => FORMULAS.map((f, r) => engine.result("s1", `r${r + 1}`, "c2"));
const shown = (wb) => wb.sheets()[0].backing.sheet.rows.map((row) => row.cells[1].text);

// Guards: TEXT draws, and VALUE and DATEVALUE read, in the file's region, as Google Sheets does.
// Bug: a German file's TEXT shows 1,234.50 and VALUE("1.234,5") is #VALUE!.
test("TEXT, VALUE and DATEVALUE follow the file's region", () => {
  const { wb, engine } = opened({ locale: "de" });
  expect(results(engine)).toEqual(["1.234,50", 1234.5, 46095, 2.5, "125,0%"]);
  expect(shown(wb)).toEqual(["1.234,50", "1234,5", "46095", "2,5", "125,0%"]);
});

test("the same formulas in a United States file", () => {
  const { engine } = opened();
  expect(results(engine)).toEqual(["1,234.50", { error: "#VALUE!" }, { error: "#VALUE!" }, 2.5, "125.0%"]);
});

// Guards: VALUE and DATEVALUE read a text that starts with "=" as no number in every region, so
// IFERROR catches it. Bug: in a decimal-comma region the text went through the formula reader,
// which gives null for "=1.5", and the engine threw a TypeError that stopped the file and room saves.
test('VALUE and DATEVALUE of a text starting with "=" are #VALUE! in a decimal-comma region', () => {
  const wb = modelWorkbook([{ id: "s1", name: "Data", pos: "A", sheet: {
    cols: [{ id: "c1", pos: "A" }, { id: "c2", pos: "B" }, { id: "c3", pos: "C" }],
    rows: [{ id: "r1", pos: "A", cells: [{ text: "=1.5", t: true }, { f: "=IFERROR(VALUE(A1), 0)", text: "" }, { f: '=DATEVALUE("=1,5")', text: "" }] }],
  } }], { locale: "de" });
  const engine = createEngine(wb);
  engine.load();
  expect([engine.result("s1", "r1", "c2"), engine.result("s1", "r1", "c3")]).toEqual([0, { error: "#VALUE!" }]);
});

// Guards: SPLIT reads its parts as numbers with the file's decimal mark, also after a region change.
// Bug: SPLIT read only "1.5", so =SUMME(SPLIT("1,5;2,5"; ";")) in a German file totalled 0.
test("SPLIT reads numbers with the file's decimal mark", () => {
  const book = (settings) => modelWorkbook([{ id: "s1", name: "Data", pos: "A", sheet: {
    cols: [{ id: "c1", pos: "A" }],
    rows: [{ id: "r1", pos: "A", cells: [{ f: '=SUM(SPLIT("1,5;2,5;1.5", ";"))', text: "" }] }],
  } }], settings);
  const de = book({ locale: "de" });
  const engine = createEngine(de);
  engine.load();
  expect(engine.result("s1", "r1", "c1")).toBe(4);
  const us = book();
  const usEngine = createEngine(us);
  usEngine.load();
  expect(usEngine.result("s1", "r1", "c1")).toBe(1.5);
  applyWorkbook(us, { v: 1, t: "settings", set: { locale: "de" } }, { engine: usEngine });
  expect(usEngine.result("s1", "r1", "c1")).toBe(4);
});

// Guards: a region change computes again what reads the region and redraws every result, and its
// undo puts the old results back. Bug: the engine keeps the region it loaded with, so TEXT shows
// the old region's marks until the file is opened again.
test("a region change computes the region's functions again", () => {
  const { wb, engine } = opened();
  const out = applyWorkbook(wb, { v: 1, t: "settings", set: { locale: "de" } }, { engine });
  expect(out.out).toBe("applied");
  expect(results(engine)).toEqual(["1.234,50", 1234.5, 46095, 2.5, "125,0%"]);
  expect(shown(wb)).toEqual(["1.234,50", "1234,5", "46095", "2,5", "125,0%"]);
  applyWorkbook(wb, out.inverse, { engine });
  expect(results(engine)).toEqual(["1,234.50", { error: "#VALUE!" }, { error: "#VALUE!" }, 2.5, "125.0%"]);
  expect(shown(wb)).toEqual(["1,234.50", "#VALUE!", "#VALUE!", "2.5", "125.0%"]);
});

// Guards: a region a peer's room wrote (the settings block set with no step on this page) reaches
// the engine at its next update. Bug: the engine computes in the region it loaded with.
test("a region set from outside reaches the engine at its next update", () => {
  const { wb, engine } = opened();
  wb.setSettings({ locale: "de" });
  engine.update({ sheets: [], structure: false, cells: [], rows: [], cols: [], table: [], formulas: [] }, { fromStep: false });
  expect(results(engine)[0]).toBe("1.234,50");
});

// Guards: the cells an array fills are drawn in the file's region, at open and after a region
// change. Bug: filled cells kept United States marks ("0.25") beside the array's own "1234,5", and
// the room server saved that text.
test("an array's filled cells show the file's region, also after a region change", () => {
  const book = (settings) => modelWorkbook([{ id: "s1", name: "Data", pos: "A", sheet: {
    cols: [{ id: "c1", pos: "A" }, { id: "c2", pos: "B" }],
    rows: [
      { id: "r1", pos: "A", cells: [{ text: "1234.5", n: true }, { text: "", f: "=A1:A3" }] },
      { id: "r2", pos: "B", cells: [{ text: "0.25", n: true }] },
      { id: "r3", pos: "C", cells: [{ text: "2.5", n: true }] },
    ],
  } }], settings);
  const filled = (wb) => [0, 1, 2].map((r) => wb.sheets()[0].backing.cell(r, 1)?.text);
  const de = book({ locale: "de" });
  createEngine(de).load();
  expect(filled(de)).toEqual(["1234,5", "0,25", "2,5"]);
  const us = book();
  const engine = createEngine(us);
  engine.load();
  expect(filled(us)).toEqual(["1234.5", "0.25", "2.5"]);
  const out = applyWorkbook(us, { v: 1, t: "settings", set: { locale: "de" } }, { engine });
  expect(out.out).toBe("applied");
  expect(filled(us)).toEqual(["1234,5", "0,25", "2,5"]);
  applyWorkbook(us, out.inverse, { engine });
  expect(filled(us)).toEqual(["1234.5", "0.25", "2.5"]);
});
