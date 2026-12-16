import { backing, bytesOf, rowLine, startTag, S } from "./support/ops-fixture.js";
import { derive } from "../../src/grid/content.js";
import { apply, GridRefused, targets, validate } from "../../src/grid/ops.js";
import { createGrid } from "../../src/grid/grid.js";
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

test("a hide names the field it writes", () => {
  expect(targets({ v: 1, t: "changeRows", sheet: S, rows: [{ id: "r3", hidden: true }] })).toContainEqual([S, "row", "r3", "hidden"]);
  expect(targets({ v: 1, t: "changeCols", sheet: S, cols: [{ id: "cb", hidden: false }] })).toContainEqual([S, "col", "cb", "hidden"]);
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
