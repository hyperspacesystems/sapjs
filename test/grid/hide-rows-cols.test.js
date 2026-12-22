import { backing, bytesOf, rowLine, startTag, S } from "./support/ops-fixture.js";
import { derive } from "../../src/grid/content.js";
import { apply, GridRefused, validate } from "../../src/grid/ops.js";
import { createGrid, createSheets } from "../../src/grid/grid.js";
import { tableHtml } from "../../src/grid/codec/write.js";

// Guards: a person can hide a row and a column, and undo brings them back. Bug: the reducer
// refuses `hidden` outside an undo's insert ("hiding waits for step X2"), so Hide row does nothing.
test("changeRows and changeCols hide and show, and the inverse puts each back", () => {
  const store = backing();
  const before = bytesOf(store);
  const rows = apply(store, { v: 1, t: "changeRows", sheet: S, rows: [{ id: "r3", hidden: true }] }, { derive });
  expect(rows.out).toBe("applied");
  expect(rowLine(bytesOf(store), "r3")).toMatch(/^<tr data-id="r3" data-pos="O" hidden>/);
  expect(rows.inverse).toEqual({ v: 1, t: "changeRows", sheet: S, rows: [{ id: "r3", hidden: false }] });
  expect(rows.changes.rows).toEqual([{ sheet: S, row: "r3", kind: "hidden" }]);
  const cols = apply(store, { v: 1, t: "changeCols", sheet: S, cols: [{ id: "cb", hidden: true }] }, { derive });
  expect(cols.out).toBe("applied");
  expect(bytesOf(store)).toContain('<col data-id="cb" data-pos="G" fmt="#,##0" hidden>');
  expect(apply(store, cols.inverse, { derive }).out).toBe("applied");
  expect(apply(store, rows.inverse, { derive }).out).toBe("applied");
  expect(bytesOf(store)).toBe(before);
});

// Guards: hidden is a plain true or false. Bug: a string slips into the file as a hidden mark.
test("hidden is true or false", () => {
  expect(() => validate({ v: 1, t: "changeRows", sheet: S, rows: [{ id: "r3", hidden: "yes" }] })).toThrow(GridRefused);
  expect(() => validate({ v: 1, t: "insertCols", sheet: S, cols: [{ id: "cz", pos: "z", hidden: false }] })).toThrow(GridRefused);
});

// Guards: a Grid reports a hide in its change event. Bug: the Grid's row and column field lists
// leave out `hidden`, so a change that only hides is dropped and nothing redraws.
test("a Grid's change event names a row and a column that were only hidden", () => {
  const holder = document.createElement("div");
  holder.innerHTML = tableHtml({ cols: [{ id: "a", pos: "G" }, { id: "b", pos: "V" }], rows: [{ id: "r1", pos: "G", cells: [{ text: "x" }] }, { id: "r2", pos: "V", cells: [{ text: "y" }] }] });
  document.body.append(holder);
  const grid = createGrid(holder.querySelector("table"));
  const rowEvent = grid.apply({ v: 1, t: "changeRows", sheet: grid.sheet.id, rows: [{ id: "r2", hidden: true }] });
  expect(rowEvent?.rows.changed).toEqual(["r2"]);
  expect(holder.querySelector('tr[data-id="r2"]').hasAttribute("hidden")).toBe(true);
  const colEvent = grid.apply({ v: 1, t: "changeCols", sheet: grid.sheet.id, cols: [{ id: "b", hidden: true }] });
  expect(colEvent?.cols.changed).toEqual(["b"]);
  holder.remove();
});

// Bug: SUBTOTAL(109, ...) counted a hidden row, and hiding a row computed nothing again.
test("SUBTOTAL 109 leaves out rows hidden by hand as they are hidden and shown, and SUBTOTAL 9 keeps them", () => {
  const root = document.createElement("main");
  const cells = [{ text: "10", n: true }, { text: "20", n: true }, { text: "30", n: true }, { text: "", f: "=SUBTOTAL(109,A1:A3)" }, { text: "", f: "=SUBTOTAL(9,A1:A3)" }];
  const table = tableHtml({ cols: [{ id: "c1", pos: "G" }], rows: cells.map((cell, r) => ({ id: `r${r + 1}`, pos: "GHIJK"[r], cells: [cell] })) });
  root.innerHTML = `<section item data-id="s1" data-pos="G"><h2 bind="name">Sheet</h2>${table}</section>`;
  document.body.append(root);
  const grid = createSheets(root).grid(root.querySelector("table"));
  const totals = () => [grid.get("A4"), grid.get("A5")];
  const hide = (hidden) => grid.apply({ v: 1, t: "changeRows", sheet: "s1", rows: [{ id: "r2", hidden }] });
  expect(totals()).toEqual([60, 60]);
  hide(true);
  expect(totals()).toEqual([40, 60]);
  hide(false);
  expect(totals()).toEqual([60, 60]);
  root.remove();
});

const twoTabs = (dataCells, summary) => {
  const root = document.createElement("main");
  const col = (cells) => tableHtml({ cols: [{ id: "c1", pos: "G" }, { id: "c2", pos: "H" }], rows: cells.map((row, r) => ({ id: `r${r + 1}`, pos: "GHIJKLMN"[r], cells: row })) });
  root.innerHTML = `<section item data-id="s1" data-pos="G"><h2 bind="name">Data</h2>${col(dataCells)}</section><section item data-id="s2" data-pos="H"><h2 bind="name">Summary</h2>${col(summary)}</section>`;
  document.body.replaceChildren(root);
  const sheets = createSheets(root);
  const [data, other] = [...root.querySelectorAll("table")].map((table) => sheets.grid(table));
  return { root, data, other };
};
const three = [[{ text: "a" }, { text: "10", n: true }], [{ text: "b" }, { text: "20", n: true }], [{ text: "c" }, { text: "30", n: true }]];

// Bug: INDEX(A1:B3,0,2) lost which of its rows are hidden, so its SUBTOTAL counted them all.
test("SUBTOTAL 109 of a column INDEX picks leaves out the hidden rows", () => {
  const { root, data, other } = twoTabs(three, [[{ text: "", f: "=SUBTOTAL(109,INDEX(Data!A1:B3,0,2))" }]]);
  data.apply({ v: 1, t: "changeRows", sheet: "s1", rows: [{ id: "r2", hidden: true }] });
  expect(other.get("A1")).toBe(40);
  root.remove();
});

// Bug: a page undo shows a row again by its markup alone, and a total on another tab kept the sum
// without it.
test("a page undo that shows a row again brings it back into a SUBTOTAL on another tab", () => {
  const { root, data, other } = twoTabs(three, [[{ text: "", f: "=SUBTOTAL(109,Data!B1:B3)" }]]);
  data.apply({ v: 1, t: "changeRows", sheet: "s1", rows: [{ id: "r2", hidden: true }] });
  expect(other.get("A1")).toBe(40);
  const row = root.querySelector('tr[data-id="r2"]');
  row.removeAttribute("hidden");
  data.foreignWrite([row]);
  expect(other.get("A1")).toBe(60);
  root.remove();
});

// Bug: a color rule that stripes the rows in sight with SUBTOTAL(103, ...) stopped the sheet from
// drawing.
test("a color rule with SUBTOTAL 103 counts the rows in sight", () => {
  const { root, data } = twoTabs(three, [[{ text: "" }]]);
  data.apply({ v: 1, t: "changeRows", sheet: "s1", rows: [{ id: "r2", hidden: true }] });
  expect(data.ruleMatches("=ISEVEN(SUBTOTAL(103,A$1:A1))", "A1:A3")).toEqual([[false], [false], [true]]);
  root.remove();
});
