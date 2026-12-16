/**
 * @jest-environment node
 */
import { createEngine } from "../../../src/grid/formula/engine.js";
import { modelWorkbook } from "../../../src/grid/workbook-backing.js";

const KEYS = "ABCDEFGHIJKLMNOP";
// A tab of 12 rows and 8 columns: `data` fills columns A and B from row 1, the formula sits in E1.
function shown(data, f, { rows = 12, cols = 8 } = {}) {
  const sheet = { cols: Array.from({ length: cols }, (_, c) => ({ id: `c${c}`, pos: KEYS[c] })), rows: Array.from({ length: rows }, (_, r) => ({ id: `r${r}`, pos: KEYS[r], cells: [] })) };
  data.forEach((line, r) => {
    sheet.rows[r].cells = line.map((value) => (value === null ? null : typeof value === "number" ? { text: String(value), n: true } : { text: value }));
  });
  while (sheet.rows[0].cells.length < 4) sheet.rows[0].cells.push(null);
  sheet.rows[0].cells[4] = { text: "", f };
  const wb = modelWorkbook([{ id: "s1", name: "Data", pos: "V", sheet }]);
  createEngine(wb).load();
  const b = wb.sheets()[0].backing;
  const out = [];
  for (let r = 0; r < rows; r++) {
    const line = [];
    for (let c = 4; c < cols; c++) line.push(b.cell(r, c)?.text ?? "");
    while (line.length > 0 && line.at(-1) === "") line.pop();
    out.push(line);
  }
  while (out.length > 0 && out.at(-1).length === 0) out.pop();
  return out;
}
const fruit = [["pear", 3], ["apple", 12], ["Pear", 7], ["fig", null], ["apple", 12]];

test("SEQUENCE fills rows and columns from a start by a step (bug: no array, one value)", () => {
  expect(shown([], "=SEQUENCE(3)")).toEqual([["1"], ["2"], ["3"]]);
  expect(shown([], "=SEQUENCE(2,3,10,5)")).toEqual([["10", "15", "20"], ["25", "30", "35"]]);
  expect(shown([], "=SEQUENCE(0)")).toEqual([["#VALUE!"]]);
  expect(shown([], "=SEQUENCE(1000,1000)")).toEqual([["#NUM!"]]);
});

test("UNIQUE keeps each row once in first-seen order, case sensitive, and can keep rows seen exactly once (bug: duplicates kept)", () => {
  expect(shown(fruit, "=UNIQUE(A1:B5)")).toEqual([["pear", "3"], ["apple", "12"], ["Pear", "7"], ["fig"]]);
  expect(shown(fruit, "=UNIQUE(A1:A5,FALSE,TRUE)")).toEqual([["pear"], ["Pear"], ["fig"]]);
});

test("FILTER keeps the rows whose conditions hold, reads its conditions element by element, and shows #N/A when none match (bug: the condition is one value)", () => {
  expect(shown(fruit, "=FILTER(A1:A5,B1:B5>5)")).toEqual([["apple"], ["Pear"], ["apple"]]);
  expect(shown(fruit, '=FILTER(A1:B5,B1:B5>5,A1:A5="apple")')).toEqual([["apple", "12"], ["apple", "12"]]);
  expect(shown(fruit, "=FILTER(A1:A5,B1:B5>100)")).toEqual([["#N/A"]]);
  expect(shown(fruit, "=FILTER(A1:A5,B1:B3>1)")).toEqual([["#VALUE!"]]);
});

test("SORT orders rows by a column either way, blanks last (bug: blanks sort first)", () => {
  expect(shown(fruit, "=SORT(A1:B5,2,FALSE)")).toEqual([["apple", "12"], ["apple", "12"], ["Pear", "7"], ["pear", "3"], ["fig"]]);
  expect(shown(fruit, "=SORT(B1:B5)")).toEqual([["3"], ["7"], ["12"], ["12"]]);
});

test("TRANSPOSE turns rows into columns and SPLIT fills a row, numbers as numbers (bug: SPLIT's parts stay text)", () => {
  expect(shown(fruit.slice(0, 2), "=TRANSPOSE(A1:B2)")).toEqual([["pear", "apple"], ["3", "12"]]);
  expect(shown([], '=SPLIT("a,b,,7",",")')).toEqual([["a", "b", "7"]]);
  expect(shown([], '=SUM(SPLIT("1-2-3","-"))')).toEqual([["6"]]);
});

test("ARRAYFORMULA runs operators and one-value functions element by element and stretches a single cell (bug: #VALUE! for a range in an operator)", () => {
  expect(shown(fruit, "=ARRAYFORMULA(B1:B3*2)")).toEqual([["6"], ["24"], ["14"]]);
  expect(shown(fruit, '=ARRAYFORMULA(IF(B1:B3>5,"big","small"))')).toEqual([["small"], ["big"], ["big"]]);
  expect(shown(fruit, '=ARRAYFORMULA(UPPER(A1:A2)&"-"&B1)')).toEqual([["PEAR-3"], ["APPLE-3"]]);
  expect(shown(fruit, "=ARRAYFORMULA(ROW(A1:A3))")).toEqual([["1"], ["2"], ["3"]]);
  expect(shown(fruit, "=ARRAYFORMULA(VLOOKUP(A1:A2,A1:B5,2,FALSE))")).toEqual([["3"], ["12"]]);
  expect(shown(fruit, "=SUM(ARRAYFORMULA(B1:B3*B1:B3))")).toEqual([["202"]]);
  expect(shown(fruit, "=B1:B3*2")).toEqual([["#VALUE!"]]);
});
