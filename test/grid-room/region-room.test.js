/**
 * @jest-environment node
 */
import { results, sheetCodec as codec } from "../../src/grid/room-codec.js";
import { gridModel } from "../../src/grid/codec/read.js";

global.__SAP_KEEP_CONSOLE__ = true;

const RECORD = { v: 2, doc: "doc0123456789abc", gen: "1.00000001", commit: "c1" };
const table = (rows) =>
  gridModel(`<table grid><colgroup><col data-id="a" data-pos="G"><col data-id="b" data-pos="V"></colgroup>\n<tbody>\n${rows.map(([id, pos, cells]) => `<tr data-id="${id}" data-pos="${pos}">${cells}</tr>\n`).join("")}</tbody></table>`, 0);
const book = (settings) => ({
  tabs: [{ id: "s1", name: "Budget", pos: "V", sheet: table([["r1", "G", '<td n>1234.5</td><td n f="=A1*2">2469</td>'], ["r2", "V", "<td>ink</td>"]]) }],
  ...(settings ? { settings } : {}),
});

// Guards: a coworker's edit that reaches the room is written in the file's region, as the page
// writes it. Bug: the room draws the cell in United States marks, so the saved file disagrees with
// every open page.
test("the room writes a German file's cells in German marks", () => {
  const doc = book({ locale: "de" });
  expect(codec.apply(doc, { v: 1, t: "set", sheet: "s1", cells: [["r2", "a", 1.5]] }).out).toBe("applied");
  expect(codec.write(doc, RECORD)).toContain('<td n v="1.5">1,5</td>');
});

// Guards: a region change from a coworker redraws the room's cells, and its revert puts the bytes
// back. Bug: the room's file keeps the old text under the new region until each cell is edited.
test("a region change redraws the room's cells, and its revert puts the bytes back", () => {
  const doc = book();
  const before = codec.write(doc, RECORD);
  const out = codec.apply(doc, { v: 1, t: "settings", set: { locale: "de" } });
  expect(out.out).toBe("applied");
  const bytes = codec.write(doc, RECORD);
  expect(bytes).toContain('<td n v="1234.5">1234,5</td>');
  expect(bytes).toContain('sheet-settings=""');
  expect(codec.apply(doc, out.inverse).out).toBe("applied");
  expect(codec.write(doc, RECORD)).toBe(before);
});

// Guards: the host's recalculation computes in the file's region. Bug: `results` builds its
// workbook without the settings, so a German file's formulas are saved in United States marks.
test("results computes in the doc's region", () => {
  const extras = results(book({ locale: "de" }));
  expect(extras("s1", "r1", "b")).toMatchObject({ text: "2469", n: true });
  const doc = book({ locale: "de" });
  doc.tabs[0].sheet.rows[0].cells[1] = { f: "=A1/4", text: "308.625", n: true };
  expect(results(doc)("s1", "r1", "b")).toMatchObject({ text: "308,625", v: "308.625", n: true });
});
