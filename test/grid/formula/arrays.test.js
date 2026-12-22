/**
 * @jest-environment node
 */
import { applyWorkbook } from "../../../src/grid/index.js";
import { createEngine } from "../../../src/grid/formula/engine.js";
import { addFunctions } from "../../../src/grid/formula/functions.js";
import { PACK } from "../../../src/grid/formula/pack.js";
import { modelWorkbook } from "../../../src/grid/workbook-backing.js";
import { gridModel } from "../../../src/grid/codec/read.js";
import { tableHtml } from "../../../src/grid/codec/write.js";
import { contentOf } from "../../../src/grid/content.js";

const rows = (n) => ({
  isRange: true,
  height: n,
  width: 1,
  innerHeight: n,
  innerWidth: 1,
  outside: 0,
  get: (i) => (i < n ? i + 1 : null),
  forEach(visit) {
    for (let i = 0; i < n; i++) visit(i + 1, i, 0);
  },
});
let reads = 0;
const counted = (n) => ({ ...rows(n), get: (i) => { reads += 1; return i < n ? i + 1 : null; } });
const remove = addFunctions([["TESTSEQ", { run: ([n]) => rows(typeof n === "number" ? n : 1) }], ["TESTREADS", { run: ([n]) => counted(n) }]]);
afterAll(() => remove());

const text = (value) => ({ text: value });
const formula = (f) => ({ text: "", f });
const KEYS = "ABCDEFGHIJ";
function sheetOf(height, width, cells) {
  const sheet = { cols: Array.from({ length: width }, (_, c) => ({ id: `c${c + 1}`, pos: KEYS[c] })), rows: Array.from({ length: height }, (_, r) => ({ id: `r${r + 1}`, pos: KEYS[r], cells: [] })) };
  for (const [at, cell] of Object.entries(cells)) {
    const [r, c] = at.split(",").map(Number);
    while (sheet.rows[r].cells.length < c) sheet.rows[r].cells.push(null);
    sheet.rows[r].cells[c] = cell;
  }
  return sheet;
}
const open = (sheet) => {
  const wb = modelWorkbook([{ id: "s1", name: "Data", pos: "V", sheet }]);
  const engine = createEngine(wb);
  const written = engine.load();
  return { wb, engine, written };
};
const col = (wb, c, n = 6) => {
  const b = wb.sheets()[0].backing;
  return Array.from({ length: n }, (_, r) => {
    const cell = b.cell(r, c);
    return cell === null ? null : `${cell.text}${cell.spill ? "~" : ""}`;
  });
};
const step = (wb, engine, action) => applyWorkbook(wb, { v: 1, sheet: "s1", ...action }, { engine });
const set = (wb, engine, cells) => step(wb, engine, { t: "set", cells });
const data = () => sheetOf(6, 5, { "0,0": text("b"), "1,0": text("a"), "2,0": text("c"), "0,2": formula("=A1:A3"), "0,3": formula("=COUNTA(C1:C5)"), "0,4": formula('=C2&"!"') });

test("a range result fills the cells below its formula as filled cells, and formulas reading them compute after it (bug: the engine collapses it to #VALUE!)", () => {
  const { wb } = open(data());
  expect(col(wb, 2)).toEqual(["b", "a~", "c~", null, null, null]);
  expect([col(wb, 3)[0], col(wb, 4)[0]]).toEqual(["3", "a!"]);
});

test("a change in the source changes the filled cells and their readers (bug: filled cells keep stale values)", () => {
  const { wb, engine } = open(data());
  expect(set(wb, engine, [["r2", "c1", "z"]]).out).toBe("applied");
  expect(col(wb, 2)).toEqual(["b", "z~", "c~", null, null, null]);
  expect(col(wb, 4)[0]).toBe("z!");
});

test("a value typed into a filled cell blocks the array with the cell named, and clearing it or undoing it brings the array back (bug: the array overwrites the typing)", () => {
  const { wb, engine } = open(data());
  const typed = set(wb, engine, [["r3", "c3", "X"]]);
  expect(col(wb, 2)).toEqual(["#REF!", null, "X", null, null, null]);
  expect(engine.result("s1", "r1", "c3")).toEqual({ error: "#REF!", reason: "spill-blocked", at: { row: "r3", col: "c3" } });
  expect(applyWorkbook(wb, typed.inverse, { engine }).out).toBe("applied");
  expect(col(wb, 2)).toEqual(["b", "a~", "c~", null, null, null]);
  set(wb, engine, [["r3", "c3", "X"]]);
  set(wb, engine, [["r3", "c3", null]]);
  expect(col(wb, 2)).toEqual(["b", "a~", "c~", null, null, null]);
});

test("merging across a filled cell blocks the array and leaves a merged cell the file can hold, and the undo brings the array back (bug: the merged cell keeps the spill mark and writing the file throws)", () => {
  const { wb, engine } = open(data());
  const merged = step(wb, engine, { t: "merge", from: ["r2", "c3"], to: ["r2", "c4"], clears: [] });
  expect(merged.out).toBe("applied");
  expect(engine.result("s1", "r1", "c3")).toEqual({ error: "#REF!", reason: "spill-blocked", at: { row: "r2", col: "c3" } });
  expect(tableHtml(wb.sheets()[0].backing.sheet)).not.toContain("spill");
  expect(applyWorkbook(wb, merged.inverse, { engine }).out).toBe("applied");
  expect(col(wb, 2)).toEqual(["b", "a~", "c~", null, null, null]);
});

test("a column format change shows a filled cell's value in the new format and keeps it filled, with no engine to fill it again (bug: the cell is rebuilt from its content and comes back blank)", () => {
  const wb = modelWorkbook([{ id: "s1", name: "Data", pos: "V", sheet: sheetOf(3, 1, { "0,0": text("x"), "1,0": { text: "2", n: true, spill: true } }) }]);
  expect(applyWorkbook(wb, { v: 1, sheet: "s1", t: "changeCols", cols: [{ id: "c1", fmt: "0.00" }] }).out).toBe("applied");
  expect(col(wb, 0, 2)).toEqual(["x", "2.00~"]);
});

test("undoing typing over a filled cell in a column whose format the grid does not know brings the array back (bug: the undo carries the filled cell's shown text and writes it back as a value that blocks the array)", () => {
  const sheet = data();
  sheet.cols[2].fmt = '0.0 "kg"';
  const { wb, engine } = open(sheet);
  const typed = set(wb, engine, [["r3", "c3", "X"]]);
  expect(applyWorkbook(wb, typed.inverse, { engine }).out).toBe("applied");
  expect([engine.result("s1", "r1", "c3"), col(wb, 2)[2]]).toEqual(["b", "c~"]);
});

test("the file keeps filled cells with the spill mark, reads back the same, and opening it writes nothing (bug: the mark is lost or a load rewrites the cells)", () => {
  const { wb } = open(data());
  const html = tableHtml(wb.sheets()[0].backing.sheet);
  expect(html).toContain("<td spill>a</td>");
  const again = open(gridModel(html, 0));
  expect(col(again.wb, 2)).toEqual(["b", "a~", "c~", null, null, null]);
  expect(again.written).toEqual([]);
  expect(tableHtml(again.wb.sheets()[0].backing.sheet)).toBe(html);
});

test("a filled mark no array claims is cleared at load, and an array past the tab's edge says how many rows it lacks (bug: a stale mark survives as data)", () => {
  const stale = open(sheetOf(3, 2, { "0,0": text("keep"), "1,0": { text: "old", spill: true } }));
  expect(col(stale.wb, 0, 3)).toEqual(["keep", null, null]);
  const tight = open(sheetOf(3, 2, { "0,0": text("b"), "1,0": text("a"), "2,0": text("c"), "1,1": formula("=A1:A3") }));
  expect(col(tight.wb, 1, 3)).toEqual([null, "#REF!", null]);
  expect(tight.engine.result("s1", "r2", "c2")).toEqual({ error: "#REF!", reason: "spill-edge", rows: 1, cols: 0 });
  expect(tight.engine.edges()).toEqual([{ sheet: "s1", rows: 1, cols: 0 }]);
});

test("an array that reads its own filled cells, or whose size feeds on them, settles as circular (bug: recalculation loops)", () => {
  const self = open(sheetOf(5, 2, { "0,0": text("a"), "1,0": text("b"), "0,1": formula("=A1:B3") }));
  expect(self.engine.result("s1", "r1", "c2")).toEqual({ error: "#REF!", reason: "circular" });
  const feeds = open(sheetOf(6, 4, { "0,3": formula("=TESTSEQ(COUNTA(D2:D6)+2)") }));
  expect(feeds.engine.result("s1", "r1", "c4")).toEqual({ error: "#REF!", reason: "circular" });
  expect(col(feeds.wb, 3).slice(1).every((one) => one === null)).toBe(true);
});

test("a row inserted inside the source and the filled cells: the range grows and the array fills the new row too, and the undo restores it (bug: positions go stale after an insert)", () => {
  const { wb, engine } = open(data());
  const out = step(wb, engine, { t: "insertRows", rows: [{ id: "rnew", pos: "AV" }] });
  expect(out.out).toBe("applied");
  expect(col(wb, 2, 7)).toEqual(["b", "~", "a~", "c~", null, null, null]);
  expect(applyWorkbook(wb, out.inverse, { engine }).out).toBe("applied");
  expect(col(wb, 2)).toEqual(["b", "a~", "c~", null, null, null]);
});

test("two arrays that want one cell: the one whose home comes first wins, in whatever order they were computed (bug: the first computed wins, so replicas differ)", () => {
  const both = { "0,0": text("x"), "1,0": text("y"), "2,0": text("z"), "0,1": text("p"), "0,2": formula("=A1:A3") , "1,1": formula("=A1:B1") };
  const loaded = open(sheetOf(4, 4, both));
  const winner = [col(loaded.wb, 2, 4), col(loaded.wb, 1, 4)];
  expect(winner).toEqual([["x", "y~", "z~", null], ["p", "#REF!", null, null]]);
  expect(loaded.engine.result("s1", "r2", "c2")).toEqual({ error: "#REF!", reason: "spill-blocked", at: { row: "r2", col: "c3" } });
  const later = open(sheetOf(4, 4, { "0,0": text("x"), "1,0": text("y"), "2,0": text("z"), "0,1": text("p"), "1,1": formula("=A1:B1") }));
  expect(col(later.wb, 2, 4)).toEqual([null, "p~", null, null]);
  set(later.wb, later.engine, [["r1", "c3", { f: "=A1:A3" }]]);
  expect([col(later.wb, 2, 4), col(later.wb, 1, 4)]).toEqual(winner);
  const first = open(sheetOf(4, 4, { "0,0": text("x"), "1,0": text("y"), "2,0": text("z"), "0,1": text("p"), "0,2": formula("=A1:A3") }));
  set(first.wb, first.engine, [["r2", "c2", { f: "=A1:B1" }]]);
  expect([col(first.wb, 2, 4), col(first.wb, 1, 4)]).toEqual(winner);
});

test("formatting a filled cell keeps its spill mark and shows the value in the new format (bug: the format turns it into a typed value that blocks the array)", () => {
  const { wb, engine } = open(sheetOf(4, 3, { "0,0": { text: "1", n: true }, "1,0": { text: "2", n: true }, "0,2": formula("=A1:A2") }));
  expect(step(wb, engine, { t: "format", cells: [["r2", "c3", { fmt: "0.00", style: { "font-weight": "bold" } }]] }).out).toBe("applied");
  const cell = wb.sheets()[0].backing.cell(1, 2);
  expect([cell.text, cell.spill, cell.fmt]).toEqual(["2.00", true, "0.00"]);
  expect(engine.result("s1", "r1", "c3")).toBe(1);
  expect(tableHtml(wb.sheets()[0].backing.sheet)).toContain('<td n v="2" fmt="0.00" spill style="font-weight:bold">2.00</td>');
});

test("the interface finds an array from a filled cell or its home (bug: spillAt answers only one of them)", () => {
  const { engine } = open(data());
  const answer = { home: { row: "r1", col: "c3" }, height: 3, width: 1 };
  expect(engine.spillAt("s1", "r1", "c3")).toEqual(answer);
  expect(engine.spillAt("s1", "r3", "c3")).toEqual(answer);
  expect(engine.spillAt("s1", "r4", "c3")).toBe(null);
  expect(engine.edges()).toEqual([]);
});

test("a blocked array's home still names its size, so its cells in the way can be cleared (bug: spillAt is null while blocked)", () => {
  const { wb, engine } = open(data());
  set(wb, engine, [["r2", "c3", "typed"]]);
  expect(engine.result("s1", "r1", "c3")).toEqual({ error: "#REF!", reason: "spill-blocked", at: { row: "r2", col: "c3" } });
  expect(engine.spillAt("s1", "r1", "c3")).toEqual({ home: { row: "r1", col: "c3" }, height: 3, width: 1 });
  expect(engine.spillAt("s1", "r3", "c3")).toBe(null);
});

// Bug: SEQUENCE had a cap per formula and none for the workbook, and ROW inside ARRAYFORMULA and
// SORT built their lists before any cap, so a few KB of formulas kept a page or a room host busy for
// seconds to minutes and took hundreds of MB.
test("the arrays of one recalculation share a cell budget, and ROW or SORT of a huge range shows #NUM! without building it", () => {
  const cells = {};
  for (let r = 0; r < 6; r++) for (let c = 0; c < 10; c++) cells[`${r},${c}`] = formula("=SUM(SEQUENCE(199999))");
  const { engine } = open(sheetOf(6, 10, cells));
  const got = [];
  for (let r = 1; r <= 6; r++) for (let c = 1; c <= 10; c++) got.push(engine.result("s1", `r${r}`, `c${c}`));
  const refused = got.filter((value) => typeof value !== "number");
  expect(refused.length).toBeGreaterThan(0);
  expect(refused.length).toBeLessThan(60);
  expect(refused).toEqual(refused.map(() => ({ error: "#NUM!", reason: "workbook-size" })));
  const huge = open(sheetOf(2, 3, { "0,1": formula("=SUM(ARRAYFORMULA(ROW(A1:A9999999)))"), "0,2": formula("=ROWS(SORT(A1:A9999999))") }));
  expect([huge.engine.result("s1", "r1", "c2"), huge.engine.result("s1", "r1", "c3")]).toEqual([{ error: "#NUM!" }, { error: "#NUM!" }]);
});

// Guards: a lifted lookup or COUNTIF reads the range it searches once, not once per key, and the
// recalculation budget pays for what it reads. Bug: ARRAYFORMULA(VLOOKUP(keys, table, 2, FALSE))
// scanned the whole table again for every key at no cost to the budget, so 15,000 keys kept a room
// host busy for over 30 seconds.
test("a lifted lookup or COUNTIF reads its range once per formula, not once per key", () => {
  const formulas = [
    "=SUM(ARRAYFORMULA(VLOOKUP(TESTSEQ(400),TESTREADS(400),1,FALSE)))",
    "=SUM(ARRAYFORMULA(MATCH(TESTSEQ(400),TESTREADS(400))))",
    "=SUM(ARRAYFORMULA(MATCH(TESTSEQ(400),TESTREADS(400),0)))",
    "=SUM(ARRAYFORMULA(XLOOKUP(TESTSEQ(400),TESTREADS(400),TESTSEQ(400))))",
    "=SUM(ARRAYFORMULA(COUNTIF(TESTREADS(400),TESTSEQ(400))))",
  ];
  for (const f of formulas) {
    reads = 0;
    const { engine } = open(sheetOf(1, 1, { "0,0": formula(f) }));
    expect([f, engine.result("s1", "r1", "c1"), reads < 3 * 400]).toEqual([f, f.includes("COUNTIF") ? 400 : 80200, true]);
  }
});

// Guards: the index a lifted lookup or COUNTIF uses finds what one call per key finds, on unsorted
// data of mixed kinds, in every match mode. Bug: an index that sorts or folds text differently from
// the scan gives another row.
test("a lifted lookup or COUNTIF gives what one call per key gives, on unsorted data of mixed kinds", () => {
  const values = [3, "b", 1, "A", true, 7, "a", 2, "ß", 5, null, "B", 0.1 + 0.2, "ẞ", 4, "5", " 5", 9, "1/2"];
  const keys = [0, 1, 2, 3, 4, 5, 6, 8, 10, 0.3, "a", "b", "c", "ß", "ẞ", "a*", "?", true, false, "5", "<4", ">=b", "<>a", "1/2", "=1/2"];
  const cells = {};
  values.forEach((value, r) => { cells[`${r},0`] = value === null ? null : typeof value === "number" ? { text: String(value), n: true } : typeof value === "boolean" ? { text: String(value).toUpperCase(), b: true } : text(value); });
  keys.forEach((key, r) => { cells[`${r},1`] = typeof key === "number" ? { text: String(key), n: true } : typeof key === "boolean" ? { text: String(key).toUpperCase(), b: true } : text(key); });
  const n = keys.length;
  const calls = ["VLOOKUP(#,A1:A19,1,FALSE)", "VLOOKUP(#,A1:A19,1)", "MATCH(#,A1:A19,0)", "MATCH(#,A1:A19,1)", "MATCH(#,A1:A19,-1)", "XLOOKUP(#,A1:A19,A1:A19,,0,-1)", "XLOOKUP(#,A1:A19,A1:A19,,2)", "COUNTIF(A1:A19,#)", "SUMIF(A1:A19,#,A1:A19)"];
  calls.forEach((call, k) => {
    cells[`0,${2 + 2 * k}`] = formula(`=ARRAYFORMULA(${call.replace("#", `B1:B${n}`)})`);
    for (let r = 0; r < n; r++) cells[`${r},${3 + 2 * k}`] = formula(`=${call.replace("#", `B${r + 1}`)}`);
  });
  const height = Math.max(values.length, n);
  const width = 2 + 2 * calls.length;
  const sheet = { cols: Array.from({ length: width }, (_, c) => ({ id: `c${c + 1}`, pos: `P${String(c).padStart(2, "0")}` })), rows: Array.from({ length: height }, (_, r) => ({ id: `r${r + 1}`, pos: `P${String(r).padStart(2, "0")}`, cells: [] })) };
  for (const [at, cell] of Object.entries(cells)) {
    const [r, c] = at.split(",").map(Number);
    while (sheet.rows[r].cells.length < c) sheet.rows[r].cells.push(null);
    sheet.rows[r].cells[c] = cell;
  }
  const { wb } = open(sheet);
  const b = wb.sheets()[0].backing;
  calls.forEach((call, k) => {
    const lifted = Array.from({ length: n }, (_, r) => b.cell(r, 2 + 2 * k)?.text ?? "");
    const each = Array.from({ length: n }, (_, r) => b.cell(r, 3 + 2 * k)?.text ?? "");
    expect([call, lifted]).toEqual([call, each]);
  });
});

// Guards: SPLIT counts against the array caps like every other array function. Bug: SPLIT built and
// counted its parts at no cost to the recalculation budget.
test("SPLIT calls of more parts than one recalculation may build show #NUM!", () => {
  const removePack = addFunctions(PACK);
  try {
    const parts = (calls) => formula(`=SUM(${Array(calls).fill('COLUMNS(SPLIT(REPT("a,",25000),","))').join(",")})`);
    const total = (calls) => open(sheetOf(1, 1, { "0,0": parts(calls) })).engine.result("s1", "r1", "c1");
    expect([total(2), total(410)]).toEqual([50000, { error: "#NUM!", reason: "workbook-size" }]);
  } finally {
    removePack();
  }
});

// Bug: cells an array gave up woke only formulas that read them, never an array they had blocked, so
// the later array kept #REF! naming an empty cell until the file was opened again, and a coworker
// who saw the change saved another file than one who opened it later.
test("an array blocked by another array's cells fills when that array shrinks or is deleted, as opening the file again shows", () => {
  const sheet = () => sheetOf(4, 4, { "0,1": formula("=SEQUENCE(D1)"), "0,3": { text: "3", n: true }, "1,0": formula("=SEQUENCE(1,3)") });
  const second = (wb) => [0, 1, 2].map((c) => {
    const cell = wb.sheets()[0].backing.cell(1, c);
    return cell === null ? null : `${cell.text}${cell.spill ? "~" : ""}`;
  });
  const shrunk = open(sheet());
  expect(shrunk.engine.result("s1", "r2", "c1")).toEqual({ error: "#REF!", reason: "spill-blocked", at: { row: "r2", col: "c2" } });
  set(shrunk.wb, shrunk.engine, [["r1", "c4", 1]]);
  expect(second(shrunk.wb)).toEqual(["1", "2~", "3~"]);
  expect(open(gridModel(tableHtml(shrunk.wb.sheets()[0].backing.sheet), 0)).written).toEqual([]);
  const deleted = open(sheet());
  set(deleted.wb, deleted.engine, [["r1", "c2", null]]);
  expect(second(deleted.wb)).toEqual(["1", "2~", "3~"]);
});

// Bug: every changed cell looked at every array of the workbook, so a paste of N rows beside an array
// per row took time growing with N squared (5,000 rows: 1.5 s against 33 ms with no arrays).
test("a paste beside an array per row costs about what the same paste costs beside plain formulas", () => {
  const N = 4000;
  const tall = (f) => ({ cols: ["a", "b", "c", "d", "e"].map((pos, c) => ({ id: `c${c + 1}`, pos })), rows: Array.from({ length: N }, (_, r) => ({ id: `r${r + 1}`, pos: `a${String(r).padStart(5, "0")}`, cells: [text(`x,${r},y`), formula(f(r + 1))] })) });
  const paste = (f) => {
    const { wb, engine } = open(tall(f));
    const started = performance.now();
    set(wb, engine, Array.from({ length: N }, (_, r) => [`r${r + 1}`, "c5", r]));
    return performance.now() - started;
  };
  const plain = paste((r) => `=LEN(A${r})`);
  const arrays = paste((r) => `=SPLIT(A${r},",")`);
  expect(arrays).toBeLessThan(plain * 5);
});
