import { applyWorkbook, derivePlain, domWorkbook, modelWorkbook } from "../../src/grid/index.js";
import { tableHtml } from "../../src/grid/codec/write.js";

const sheet = () => ({
  cols: [{ id: "c1", pos: "G" }, { id: "c2", pos: "H", fmt: "€#,##0.00" }],
  rows: [
    { id: "r1", pos: "G", cells: [{ text: "1234.5", n: true }, { text: "€5.00", n: true, v: "5" }] },
    { id: "r2", pos: "H", cells: [{ text: "3/14/2026", n: true, v: "46095", fmt: "m/d/yyyy" }, { text: "€12.50", n: true, v: "12.5", f: "=B1*2.5" }] },
    { id: "r3", pos: "I", cells: [{ text: "Rent" }, { text: "30.00 kg", n: true, v: "30", fmt: "0.00 \"kg\"" }] },
  ],
});
const book = (settings) => modelWorkbook([{ id: "s1", name: "Budget", pos: "G", sheet: sheet() }], settings);
const texts = (wb) => wb.sheets()[0].backing.sheet.rows.map((row) => row.cells.map((cell) => cell?.text ?? null));

// Guards: a cell written in a German file shows German marks, and its value is saved beside the
// text so every reader gets the same number. Bug: the reducer draws every cell in United States
// marks, so 1234,5 typed in a German file shows 1234.5.
test("a write in a region's file draws the region's marks", () => {
  const wb = book({ locale: "de" });
  const out = applyWorkbook(wb, { v: 1, t: "set", sheet: "s1", cells: [["r3", "c1", 1234.5], ["r1", "c2", 7]] });
  expect(out.out).toBe("applied");
  expect(wb.sheets()[0].backing.sheet.rows[2].cells[0]).toEqual({ text: "1234,5", n: true, v: "1234.5" });
  expect(wb.sheets()[0].backing.sheet.rows[0].cells[1]).toEqual({ text: "7,00 €", n: true, v: "7" });
});

// Guards (design 3.12): changing the region redraws every shown cell and rewrites no value, and
// its undo puts every byte back. Bug: the setting changes but the cells keep United States text
// until something else touches them, or the undo leaves German text behind.
test("a region change redraws every cell, and its undo puts the bytes back", () => {
  const wb = book();
  const before = tableHtml(wb.sheets()[0].backing.sheet);
  const out = applyWorkbook(wb, { v: 1, t: "settings", set: { locale: "de" } });
  expect(out.out).toBe("applied");
  expect(texts(wb)).toEqual([["1234,5", "5,00 €"], ["14.03.2026", "12,50 €"], ["Rent", "30.00 kg"]]);
  expect(wb.sheets()[0].backing.sheet.rows[0].cells[0]).toEqual({ text: "1234,5", n: true, v: "1234.5" });
  expect(out.changed.cells.map(({ row, col }) => row + col)).toEqual(["r1c1", "r1c2", "r2c1", "r2c2"]);
  expect(out.changed.cells.every(({ before, after }) => JSON.stringify(before) === JSON.stringify(after))).toBe(true);
  expect(applyWorkbook(wb, out.inverse).out).toBe("applied");
  expect(tableHtml(wb.sheets()[0].backing.sheet)).toBe(before);
});

// Guards: a date typed under the old region's preset code shows in the new region's order, as
// Sheets redraws default-format dates on a locale change; a code a person chose stays, and the undo
// and redo put back each code exactly. Bug: 14 March typed in a United States file still shows
// 3/14/2026 after the file goes British, where it reads as 3 April; or an undo that recodes by the
// region's presets turns a chosen d/m/yyyy into m/d/yyyy.
test("a region change gives preset date and time codes the new region's, and its undo puts each code back", () => {
  const timed = {
    cols: [{ id: "c1", pos: "G" }, { id: "c2", pos: "H" }, { id: "c3", pos: "I", fmt: "m/d/yyyy" }],
    rows: [
      { id: "r1", pos: "G", cells: [{ text: "3/14/2026", n: true, v: "46095", fmt: "m/d/yyyy" }, { text: "1:30 PM", n: true, v: "0.5625", fmt: "h:mm AM/PM" }, { text: "3/14/2026", n: true, v: "46095" }] },
      { id: "r2", pos: "H", cells: [{ text: "3/14/2026 13:30:00", n: true, v: "46095.5625", fmt: "m/d/yyyy h:mm:ss" }, { text: "14/3/2026", n: true, v: "46095", fmt: "d/m/yyyy" }, { text: "2026-03-14", n: true, v: "46095", fmt: "yyyy-mm-dd" }] },
    ],
  };
  const wb = modelWorkbook([{ id: "s1", name: "Budget", pos: "G", sheet: timed }]);
  const before = tableHtml(wb.sheets()[0].backing.sheet);
  const out = applyWorkbook(wb, { v: 1, t: "settings", set: { locale: "en-GB" } });
  expect(out.out).toBe("applied");
  const sheet = () => wb.sheets()[0].backing.sheet;
  const fmts = () => [...sheet().rows.flatMap((row) => row.cells.map((cell) => cell.fmt ?? null)), sheet().cols[2].fmt];
  expect(fmts()).toEqual(["dd/mm/yyyy", "hh:mm", null, "dd/mm/yyyy hh:mm:ss", "d/m/yyyy", "yyyy-mm-dd", "dd/mm/yyyy"]);
  expect(texts(wb)).toEqual([["14/03/2026", "13:30", "14/03/2026"], ["14/03/2026 13:30:00", "14/3/2026", "2026-03-14"]]);
  const after = tableHtml(sheet());
  const undo = applyWorkbook(wb, out.inverse);
  expect(undo.out).toBe("applied");
  expect(tableHtml(sheet())).toBe(before);
  expect(applyWorkbook(wb, undo.inverse).out).toBe("applied");
  expect(tableHtml(sheet())).toBe(after);
});

// Guards: the page writes the same redrawn cells the room does. Bug: the page's table keeps the old
// text while the room's copy changes, so the two disagree on the file's bytes.
test("the page redraws its table too", () => {
  const root = document.createElement("div");
  root.innerHTML = '<section item="" data-id="s1" data-pos="G"><h2 bind="name">Budget</h2>' + tableHtml(sheet()) + '</section><script type="application/json" sheet-commit="">{}</script>';
  const wb = domWorkbook(root);
  const model = book();
  for (const one of [wb, model]) applyWorkbook(one, { v: 1, t: "settings", set: { locale: "fr" } });
  expect(tableHtml(domWorkbook(root).sheets()[0].backing.sheet)).toBe(tableHtml(model.sheets()[0].backing.sheet));
  expect(root.querySelector("td").textContent).toBe("1234,5");
});

// Guards: a host with no formatter draws nothing; it marks the tab stale so the page draws it in
// the region when it opens. Bug: the host writes plain text under the new region and the page
// never draws it again.
test("a host with the plain derive marks the tabs stale", () => {
  const wb = book();
  const out = applyWorkbook(wb, { v: 1, t: "settings", set: { locale: "de" } }, { derive: derivePlain });
  expect(out.out).toBe("applied");
  expect(texts(wb)[0]).toEqual(["1234.5", "€5.00"]);
  expect(wb.sheets()[0].backing.sheet.stale).toBe(true);
});

// Guards: a region change rewrites only the cells whose text it changes. Bug: it puts every cell in
// normal form too, so untouched cells change bytes and a coworker's save of that tab clashes.
test("a region change leaves the cells whose text stays", () => {
  const cells = [{ text: "3", n: true, v: "3" }, { text: "", n: true }];
  const wb = modelWorkbook([{ id: "s1", name: "Budget", pos: "G", sheet: { cols: [{ id: "c1", pos: "G" }], rows: cells.map((cell, r) => ({ id: `r${r + 1}`, pos: "GH"[r], cells: [cell] })) } }]);
  const out = applyWorkbook(wb, { v: 1, t: "settings", set: { locale: "de" } });
  expect(out.changed.cells).toEqual([]);
  expect(wb.sheets()[0].backing.sheet.rows.map((row) => row.cells[0])).toEqual(cells);
});
