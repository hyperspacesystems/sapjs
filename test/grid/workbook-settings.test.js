import { applyWorkbook, domWorkbook, modelWorkbook } from "../../src/grid/index.js";
import { tableHtml } from "../../src/grid/codec/write.js";
import { cleanSettings, REGIONS, settingsJson } from "../../src/grid/settings.js";

const sheet = () => ({ cols: [{ id: "c1", pos: "G" }], rows: [{ id: "r1", pos: "G", cells: [{ text: "a" }] }] });
const book = (settings) => modelWorkbook([{ id: "s1", name: "Budget", pos: "G", sheet: sheet() }], settings);

// Guards: a sheet's region is a workbook setting with an exact undo. Bug: the workbook knows no
// settings action, so choosing a region in File > Settings is refused, or its undo leaves it set.
test("a settings action sets the region, and its inverse puts the old one back", () => {
  const wb = book();
  expect(wb.settings()).toEqual({});
  const out = applyWorkbook(wb, { v: 1, t: "settings", set: { locale: "en-GB" } });
  expect(out.out).toBe("applied");
  expect(wb.settings()).toEqual({ locale: "en-GB" });
  expect(out.inverse).toEqual({ action: { v: 1, t: "settings", set: { locale: null } }, restore: [] });
  expect(out.changed.settings).toEqual(["locale"]);
  expect(applyWorkbook(wb, out.inverse).out).toBe("applied");
  expect(wb.settings()).toEqual({});
});

// Guards: United States is the default and is never written, so every file saved before this change
// keeps its bytes and reads as United States. Bug: "en-US" is stored, and a file's bytes change when
// a person picks the region it already had.
test("choosing United States removes the setting", () => {
  const wb = book({ locale: "de" });
  const out = applyWorkbook(wb, { v: 1, t: "settings", set: { locale: "en-US" } });
  expect([out.out, wb.settings()]).toEqual(["applied", {}]);
  expect(out.inverse.action.set).toEqual({ locale: "de" });
  expect(applyWorkbook(wb, { v: 1, t: "settings", set: { locale: null } }).changed.settings).toEqual([]);
});

// Guards: only the launch regions are stored. Bug: an unknown tag is saved and each reader falls
// back to a different region.
test.each([
  ["an unknown region", { locale: "xx" }],
  ["a region with the wrong case", { locale: "EN-GB" }],
  ["an unknown setting", { theme: "dark" }],
  ["no setting", {}],
])("a settings action with %s is refused", (what, set) => {
  expect(applyWorkbook(book(), { v: 1, t: "settings", set })).toMatchObject({ out: "refused", code: "bad_action" });
});

test("the twelve launch regions, United States first", () => {
  expect(REGIONS).toEqual(["en-US", "en-GB", "en-IE", "en-CA", "en-AU", "en-NZ", "de", "fr", "es", "it", "nl", "pt-BR"]);
  expect(cleanSettings({ locale: "fr", other: 1 })).toEqual({ locale: "fr" });
  expect(cleanSettings({ locale: "en-US" })).toEqual({});
  expect(cleanSettings("nope")).toEqual({});
  expect(settingsJson({ locale: "fr" })).toBe('{"locale":"fr"}');
  expect(settingsJson({})).toBeNull();
});

// Guards: the page writes the block the room writes, after the last tab, and removes it at the
// default. Bug: the page writes the block in another place or keeps an empty one, so the page and
// the room disagree on the file's bytes.
test("the page writes the settings block after the last tab and removes it at the default", () => {
  const root = document.createElement("div");
  root.innerHTML = '<section item="" data-id="s1" data-pos="G"><h2 bind="name">Budget</h2>' + tableHtml(sheet()) + '</section><script type="application/json" sheet-commit="">{}</script>';
  const wb = domWorkbook(root);
  expect(wb.settings()).toEqual({});
  applyWorkbook(wb, { v: 1, t: "settings", set: { locale: "pt-BR" } });
  expect([...root.children].map((el) => el.localName + (el.hasAttribute("sheet-settings") ? "[sheet-settings]" : ""))).toEqual(["section", "script[sheet-settings]", "script"]);
  expect(root.querySelector("script[sheet-settings]").outerHTML).toBe('<script type="application/json" sheet-settings="">{"locale":"pt-BR"}</script>');
  expect(domWorkbook(root).settings()).toEqual({ locale: "pt-BR" });
  applyWorkbook(wb, { v: 1, t: "settings", set: { locale: null } });
  expect(root.querySelector("script[sheet-settings]")).toBeNull();
});

// Guards: a hand-edited block never stops the page. Bug: a broken block throws when the page reads it.
test("a broken settings block reads as the default", () => {
  const root = document.createElement("div");
  root.innerHTML = '<section item="" data-id="s1" data-pos="G"><h2 bind="name">Budget</h2>' + tableHtml(sheet()) + '</section><script type="application/json" sheet-settings="">{nope</script>';
  expect(domWorkbook(root).settings()).toEqual({});
});
