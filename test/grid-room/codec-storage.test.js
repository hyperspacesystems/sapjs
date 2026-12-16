/**
 * @jest-environment node
 */
import { sheetCodec as codec } from "../../src/grid/room-codec.js";
import { gridModel } from "../../src/grid/codec/read.js";

global.__SAP_KEEP_CONSOLE__ = true;

const RECORD = { v: 2, doc: "doc0123456789abc", gen: "1.00000001", commit: "c1" };
const table = (rows) =>
  gridModel(`<table grid><colgroup><col data-id="a" data-pos="G"><col data-id="b" data-pos="V"></colgroup>\n<tbody>\n${rows.map(([id, pos, cells]) => `<tr data-id="${id}" data-pos="${pos}">${cells}</tr>\n`).join("")}</tbody></table>`, 0);
const book = () => ({
  tabs: [
    { id: "s1", name: "Budget", pos: "V", sheet: table([["r1", "G", "<td>pens</td><td n>30</td>"], ["r2", "V", "<td>ink</td><td n>10</td>"]]) },
    { id: "s2", name: "Notes", pos: "l", sheet: table([["x1", "V", "<td>hi</td>"]]) },
  ],
});
const COMMIT = `<script type="application/json" sheet-commit="">${JSON.stringify(RECORD)}</script>`;

// Guards: the room reads and writes a tab's color and hidden mark, and the settings block, in the
// page's spelling. Bug: the room drops them on its next save, so a colored or hidden tab comes back
// plain and the region goes back to United States for every coworker.
test("the room keeps a tab's color and hidden mark and the settings block", () => {
  const doc = book();
  const plain = codec.write(doc, RECORD);
  expect(plain).not.toContain("tab-");
  expect(plain).not.toContain("sheet-settings");
  doc.tabs[0] = { ...doc.tabs[0], color: "#4a90e2", hidden: true };
  doc.settings = { locale: "en-GB" };
  const bytes = codec.write(doc, RECORD);
  expect(bytes).toContain('<section item="" data-id="s1" data-pos="V" tab-color="#4a90e2" tab-hidden=""><h2 bind="name">Budget</h2>');
  expect(bytes.endsWith(`</section>\n<script type="application/json" sheet-settings="">{"locale":"en-GB"}</script>\n${COMMIT}`)).toBe(true);
  const back = codec.read(bytes);
  expect(back.doc.tabs[0]).toMatchObject({ id: "s1", color: "#4a90e2", hidden: true });
  expect(back.doc.settings).toEqual({ locale: "en-GB" });
  expect(codec.write(back.doc, RECORD)).toBe(bytes);
});

// Guards: a page's own save reads the same: the block may sit between the tabs and the commit
// record, with white space, and a hand-edited color the room cannot write is dropped. Bug: the room
// refuses a file a page saved, or keeps a color the page cannot show.
test("the room reads a page's save, and refuses two settings blocks", () => {
  const page = `<section item="" data-id="s1" data-pos="V" tab-hidden="" tab-color="red"><h2 bind="name">Budget</h2>${codec.write(book(), RECORD).split('<h2 bind="name">Budget</h2>')[1].split("</section>")[0]}</section>\n  <script type="application/json" sheet-settings="">{"locale":"de"}</script>\n  ${COMMIT}`;
  const back = codec.read(page);
  expect(back.doc.tabs[0].hidden).toBe(true);
  expect(back.doc.tabs[0].color).toBeUndefined();
  expect(back.doc.settings).toEqual({ locale: "de" });
  const twice = page.replace(COMMIT, '<script type="application/json" sheet-settings="">{}</script>' + COMMIT);
  expect(() => codec.read(twice)).toThrow("two settings blocks");
});

// Guards: changeSheet is a room action with a guarded undo. Bug: undo of a tab color puts the old
// color back over a coworker's later color.
test("changeSheet applies, and its undo leaves a field a coworker changed since", () => {
  const doc = book();
  expect(codec.validate({ v: 1, t: "changeSheet", sheet: "s2", color: "#4a90e2", hidden: true })).toBe(true);
  expect(codec.validate({ v: 1, t: "changeSheet", sheet: "s2", color: "#4a90e2", name: "x" })).toBe(false);
  expect(codec.targets({ v: 1, t: "changeSheet", sheet: "s2", color: "#4a90e2", hidden: true })).toEqual(["s2#color", "s2#hidden"]);
  const mine = codec.apply(doc, { v: 1, t: "changeSheet", sheet: "s2", color: "#4a90e2", hidden: true });
  expect(mine.out).toBe("applied");
  expect([codec.current(doc, "s2#color"), codec.current(doc, "s2#hidden")]).toEqual(["#4a90e2", true]);
  codec.apply(doc, { v: 1, t: "changeSheet", sheet: "s2", color: "#e94e77" });
  const undo = codec.apply(doc, mine.inverse);
  expect(undo.out).toBe("applied");
  expect(undo.skipped).toEqual(["s2#color"]);
  expect([codec.current(doc, "s2#color"), codec.current(doc, "s2#hidden")]).toEqual(["#e94e77", false]);
  expect(codec.describe({ v: 1, t: "changeSheet", sheet: "s2", hidden: false }, doc).title).toBe("Change a tab");
});

// Guards: a room never hides or deletes its last shown tab, as the page refuses it. Bug: two
// coworkers each hide the other tab at once and the room shows no tab.
test("the last shown tab is never hidden or deleted", () => {
  const doc = book();
  expect(codec.apply(doc, { v: 1, t: "changeSheet", sheet: "s2", hidden: true }).out).toBe("applied");
  expect(codec.needs({ v: 1, t: "changeSheet", sheet: "s1", hidden: true })).toContain("s1#shown");
  expect(codec.fits(doc, { v: 1, t: "changeSheet", sheet: "s1", hidden: true })).toBe(false);
  expect(codec.fits(doc, { v: 1, t: "deleteSheet", sheet: "s1" })).toBe(false);
  expect(codec.fits(doc, { v: 1, t: "deleteSheet", sheet: "s2" })).toBe(true);
});

// Guards: the region is a room action with a guarded undo, and the digest sees it. Bug: a coworker
// who changed the region is overwritten by another's undo, or two docs that differ only in region
// read as the same sheet.
test("settings applies, its undo is guarded, and the digest sees it", () => {
  const doc = book();
  const before = codec.digest(doc);
  expect(codec.validate({ v: 1, t: "settings", set: { locale: "fr" } })).toBe(true);
  expect(codec.validate({ v: 1, t: "settings", set: { locale: "fr-CA" } })).toBe(false);
  expect(codec.targets({ v: 1, t: "settings", set: { locale: "fr" } })).toEqual(["~#locale"]);
  expect(codec.has(doc, "~#locale")).toBe(true);
  const mine = codec.apply(doc, { v: 1, t: "settings", set: { locale: "fr" } });
  expect([mine.out, doc.settings, codec.current(doc, "~#locale")]).toEqual(["applied", { locale: "fr" }, "fr"]);
  expect(codec.digest(doc)).not.toEqual(before);
  expect(codec.describe({ v: 1, t: "settings", set: { locale: "fr" } }, doc)).toEqual({ title: "Change the region", cells: [{ target: "~#locale", label: "Region", stored: "fr" }] });
  const back = codec.apply(doc, mine.inverse);
  expect([back.out, doc.settings, codec.digest(doc)]).toEqual(["applied", undefined, before]);
  const again = codec.apply(doc, { v: 1, t: "settings", set: { locale: "de" } });
  codec.apply(doc, { v: 1, t: "settings", set: { locale: "it" } });
  expect(codec.apply(doc, again.inverse).skipped).toEqual(["~#locale"]);
  expect(doc.settings).toEqual({ locale: "it" });
});

// Guards: hiding rows and columns is a room action with a guarded undo. Bug: the room refuses a hide
// its own reducer takes, or an undo shows a row a coworker hid since.
test("a hidden row or column is a room action whose undo is guarded", () => {
  const doc = book();
  const mine = codec.apply(doc, { v: 1, t: "changeRows", sheet: "s1", rows: [{ id: "r2", hidden: true }] });
  expect(mine.out).toBe("applied");
  expect(codec.current(doc, "s1/r2#hidden")).toBe(true);
  expect(codec.write(doc, RECORD)).toContain('<tr data-id="r2" data-pos="V" hidden>');
  expect(codec.apply(doc, mine.inverse).out).toBe("applied");
  expect(codec.current(doc, "s1/r2#hidden")).toBeNull();
  const row = codec.apply(doc, { v: 1, t: "changeRows", sheet: "s1", rows: [{ id: "r2", hidden: true }] });
  codec.apply(doc, { v: 1, t: "changeRows", sheet: "s1", rows: [{ id: "r2", hidden: false }] });
  expect(codec.apply(doc, row.inverse).skipped).toEqual(["s1/r2#hidden"]);
  const col = codec.apply(doc, { v: 1, t: "changeCols", sheet: "s1", cols: [{ id: "b", hidden: true, width: 120 }] });
  codec.apply(doc, { v: 1, t: "changeCols", sheet: "s1", cols: [{ id: "b", hidden: false }] });
  const undo = codec.apply(doc, col.inverse);
  expect(undo.skipped).toEqual(["s1//b#hidden"]);
  expect([codec.current(doc, "s1//b#hidden"), codec.current(doc, "s1//b#width")]).toEqual([null, null]);
});

// Guards: an array formula's filled cells are results, never a room's content. Bug: the room
// stores them as typed values, so a coworker's recalculation fights its own old results.
test("the room reads a filled cell as no content, keeping its format and style", () => {
  const doc = book();
  const bytes = codec.write(doc, RECORD).replace("<td>ink</td><td n>10</td>", '<td n f="=A1:A2">1</td><td n fmt="0.00" spill style="color:#cc0000">2.00</td>');
  const back = codec.read(bytes);
  expect(back.doc.tabs[0].sheet.rows[1].cells).toEqual([{ text: "1", n: true, f: "=A1:A2" }, { text: "", fmt: "0.00", style: "color:#cc0000" }]);
});

