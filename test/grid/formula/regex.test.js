// The pattern functions, REGEXMATCH, REGEXEXTRACT and REGEXREPLACE, matched by an RE2 port as
// Google Sheets matches them: no look-behind or back reference, \p{...} classes refused, numbers
// refused as text, and every pattern answered in time linear in the text. The functions are added
// for these tests and removed after, as the grid-regex plugin adds them on a page.
import { createEngine } from "../../../src/grid/formula/engine.js";
import { addFunctions } from "../../../src/grid/formula/functions.js";
import { REGEX } from "../../../src/grid/formula/regex.js";
import { modelWorkbook } from "../../../src/grid/workbook-backing.js";

global.__SAP_KEEP_CONSOLE__ = true;

const CASES = [
  ['=REGEXMATCH("Apple pie","^a")', false],
  ['=REGEXMATCH("Apple pie","(?i)^a")', true],
  ['=REGEXMATCH("aa","(a)\\1")', "#REF!"],
  ['=REGEXMATCH("ab","(?<=a)b")', "#REF!"],
  ['=REGEXMATCH("a","(")', "#REF!"],
  ['=REGEXMATCH("Ωmega","\\p{Greek}")', "#REF!"],
  ['=REGEXMATCH(42,"4")', "#VALUE!"],
  // Bug: a group that repeats a part of varying length, itself repeated, backtracks without end in
  // JavaScript (2.5 s on a 27-letter name), so such patterns were refused. RE2 answers at once.
  ['=REGEXMATCH("Ana Ana Ana Ana Ana Ana Ana Ana Ana Ana1","^([A-Za-z]+ ?)+$")', false],
  ['=REGEXMATCH("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!","^(a+)+$")', false],
  ['=REGEXMATCH("ab ab","^(?:(a)*b ?){1,}$")', true],
  ['=REGEXMATCH("colorcolour","^(colou?r)+$")', true],
  ['=REGEXMATCH("555-123-4567","^(\\d{3}-){2}\\d{4}$")', true],
  ['=REGEXEXTRACT("Order 1234 shipped","\\d+")', "1234"],
  ['=REGEXEXTRACT("Order 1234 shipped","Order (\\d+)")', "1234"],
  ['=REGEXEXTRACT("Order","(x)?Order")', ""],
  ['=REGEXEXTRACT("no digits","\\d")', "#N/A"],
  ['=REGEXEXTRACT(1234,"\\d")', "#VALUE!"],
  ['=REGEXREPLACE("a1b22c333","\\d+","#")', "a#b#c#"],
  ['=REGEXREPLACE("Doe, Jane","(\\w+), (\\w+)","$2 $1")', "Jane Doe"],
  ['=REGEXREPLACE("pin","p","$0$0")', "ppin"],
  ['=REGEXREPLACE("abc","","-")', "-a-b-c-"],
  ['=REGEXREPLACE("abc","(","-")', "#REF!"],
  ['=INDEX(ARRAYFORMULA(REGEXREPLACE(A1:A2,"p","b")),2,1)', "bob"],
];

let remove;
beforeAll(() => {
  remove = addFunctions(REGEX);
});
afterAll(() => remove());

function sheetOf(formulas) {
  const cols = Array.from({ length: 4 }, (_, c) => ({ id: `c${c}`, pos: `a${c}` }));
  const rows = [
    { id: "r0", pos: "a00", cells: [{ text: "pin" }] },
    { id: "r1", pos: "a01", cells: [{ text: "pop" }] },
    ...formulas.map((f, i) => ({ id: `f${i}`, pos: `b${String(i).padStart(3, "0")}`, cells: [null, { text: "", f }] })),
  ];
  const wb = modelWorkbook([{ id: "s", name: "Data", pos: "A", sheet: { cols, rows } }]);
  const engine = createEngine(wb);
  engine.load();
  const read = (row) => {
    const value = engine.result("s", row, "c1");
    return value !== null && typeof value === "object" ? value.error : value;
  };
  const backing = wb.sheets()[0].backing;
  read.text = (row, c) => backing.cell(backing.rowIndex(row), c)?.text ?? null;
  return read;
}

test("REGEXMATCH, REGEXEXTRACT and REGEXREPLACE give what Google Sheets gives", () => {
  const read = sheetOf(CASES.map(([f]) => f));
  expect(CASES.map(([f], i) => [f, read(`f${i}`)])).toEqual(CASES);
});

// Bug this guards: a grid or core module importing the matcher puts its 45 KB in every page that has
// a sheet. Only the grid-regex file may carry it.
test("only the grid-regex build carries the RE2 matcher", () => {
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  const carries = (file) => readFileSync(join(__dirname, "..", "..", "..", "dist", file), "utf8").includes("invalid nested repetition operator");
  expect(["sap.js", "sap-core.js", "sap-plugins/grid.js", "sap-plugins/grid-functions.js", "sap-plugins/grid-formats.js", "sap-plugins/grid-regex.js"].map(carries)).toEqual([false, false, false, false, false, true]);
});

test("REGEXEXTRACT with several groups spills one group into each column", () => {
  const read = sheetOf(['=REGEXEXTRACT("due 2026-12-16","(\\d+)-(\\d+)-(\\d+)")']);
  expect([1, 2, 3].map((c) => read.text("f0", c))).toEqual(["2026", "12", "16"]);
});
