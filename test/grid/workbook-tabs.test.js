import { applyWorkbook, domWorkbook, modelWorkbook } from "../../src/grid/index.js";
import { tableHtml } from "../../src/grid/codec/write.js";

const sheet = (prefix) => ({ cols: [{ id: `${prefix}c1`, pos: "G" }], rows: [{ id: `${prefix}r1`, pos: "G", cells: [{ text: prefix }] }] });
const book = () =>
  modelWorkbook([
    { id: "s1", name: "Budget", pos: "G", sheet: sheet("a") },
    { id: "s2", name: "Notes", pos: "V", sheet: sheet("b") },
  ]);
const looks = (wb) => wb.sheets().map(({ id, color, hidden }) => [id, color ?? null, hidden === true]);
const domBook = () => {
  const root = document.createElement("div");
  root.innerHTML = [
    '<section item="" data-id="s1" data-pos="G"><h2 bind="name">Budget</h2>' + tableHtml(sheet("a")) + "</section>",
    '<section item="" data-id="s2" data-pos="V" tab-color="#cc0000"><h2 bind="name">Notes</h2>' + tableHtml(sheet("b")) + "</section>",
  ].join("");
  return { root, wb: domWorkbook(root) };
};
const openTag = (root, id) => root.querySelector(`section[data-id="${id}"]`).outerHTML.split(">")[0] + ">";

// Guards: a tab's color and hidden mark are one action with an exact undo. Bug: the workbook
// knows no changeSheet, so a tab color or a Hide tab is refused, or its undo leaves the color.
test("changeSheet colors and hides a tab, and its inverse puts both back", () => {
  const wb = book();
  const out = applyWorkbook(wb, { v: 1, t: "changeSheet", sheet: "s1", color: "#4a90e2", hidden: true });
  expect(out.out).toBe("applied");
  expect(looks(wb)).toEqual([["s1", "#4a90e2", true], ["s2", null, false]]);
  expect(out.inverse).toEqual({ action: { v: 1, t: "changeSheet", sheet: "s1", color: null, hidden: false }, restore: [] });
  expect([out.changed.looks, out.changed.sheets]).toEqual([["s1"], []]);
  expect(applyWorkbook(wb, out.inverse).out).toBe("applied");
  expect(looks(wb)).toEqual([["s1", null, false], ["s2", null, false]]);
});

// Guards: a workbook always shows a tab. Bug: hiding or deleting the last shown tab leaves a
// page with no tab to show.
test("the last shown tab is never hidden or deleted", () => {
  const wb = book();
  expect(applyWorkbook(wb, { v: 1, t: "changeSheet", sheet: "s2", hidden: true }).out).toBe("applied");
  expect(applyWorkbook(wb, { v: 1, t: "changeSheet", sheet: "s1", hidden: true })).toMatchObject({ out: "refused", code: "last_visible" });
  expect(applyWorkbook(wb, { v: 1, t: "deleteSheet", sheet: "s1" })).toMatchObject({ out: "refused", code: "last_visible" });
  expect(applyWorkbook(wb, { v: 1, t: "deleteSheet", sheet: "s2" }).out).toBe("applied");
});

// Guards: an undone delete brings the tab back as it looked. Bug: deleteSheet's record leaves the
// color and the mark out, so undo brings back a plain tab.
test("an undone delete brings back the tab's color and hidden mark", () => {
  const wb = book();
  applyWorkbook(wb, { v: 1, t: "changeSheet", sheet: "s2", color: "#e94e77", hidden: true });
  const gone = applyWorkbook(wb, { v: 1, t: "deleteSheet", sheet: "s2" });
  expect(gone.inverse.action.sheet).toMatchObject({ id: "s2", color: "#e94e77", hidden: true });
  expect(applyWorkbook(wb, gone.inverse).out).toBe("applied");
  expect(looks(wb)).toEqual([["s1", null, false], ["s2", "#e94e77", true]]);
});

// Guards: each field has one spelling. Bug: an uppercase or named color is saved and every strict
// reader then disagrees about the tab.
test.each([
  ["no field", { v: 1, t: "changeSheet", sheet: "s1" }],
  ["an uppercase color", { v: 1, t: "changeSheet", sheet: "s1", color: "#4A90E2" }],
  ["a named color", { v: 1, t: "changeSheet", sheet: "s1", color: "red" }],
  ["hidden that is not true or false", { v: 1, t: "changeSheet", sheet: "s1", hidden: "yes" }],
  ["a new tab hidden as false", { v: 1, t: "insertSheet", sheet: { id: "s9", name: "New", pos: "l", html: tableHtml(sheet("c")), hidden: false } }],
  ["a new tab with a short color", { v: 1, t: "insertSheet", sheet: { id: "s9", name: "New", pos: "l", html: tableHtml(sheet("c")), color: "#abc" } }],
])("a tab action with %s is refused", (what, action) => {
  expect(applyWorkbook(book(), action)).toMatchObject({ out: "refused", code: "bad_action" });
});

// Guards: the page writes the same markup the room writes: tab-color, then tab-hidden, after
// data-pos. Bug: the page and the room disagree on a tab's bytes, so every save after a color
// change reads as a conflict.
test("the page's tab gets tab-color and tab-hidden in the writer's order", () => {
  const { root, wb } = domBook();
  expect(looks(wb)).toEqual([["s1", null, false], ["s2", "#cc0000", false]]);
  const out = applyWorkbook(wb, { v: 1, t: "changeSheet", sheet: "s2", hidden: true });
  expect(out.out).toBe("applied");
  expect(openTag(root, "s2")).toBe('<section item="" data-id="s2" data-pos="V" tab-color="#cc0000" tab-hidden="">');
  applyWorkbook(wb, { v: 1, t: "changeSheet", sheet: "s2", color: "#4a90e2" });
  expect(openTag(root, "s2")).toBe('<section item="" data-id="s2" data-pos="V" tab-color="#4a90e2" tab-hidden="">');
  const gone = applyWorkbook(wb, { v: 1, t: "deleteSheet", sheet: "s2" });
  applyWorkbook(wb, gone.inverse);
  expect(openTag(root, "s2")).toBe('<section item="" data-id="s2" data-pos="V" tab-color="#4a90e2" tab-hidden="">');
  applyWorkbook(wb, { v: 1, t: "changeSheet", sheet: "s2", color: null, hidden: false });
  expect(openTag(root, "s2")).toBe('<section item="" data-id="s2" data-pos="V">');
});
