import { tableHtml } from "../../src/grid/codec/write.js";
import { createGrid, createSheets } from "../../src/grid/grid.js";
import { addFunctions } from "../../src/grid/formula/functions.js";
import { PACK } from "../../src/grid/formula/pack.js";
import { regionFor } from "../../src/grid/settings.js";

global.__SAP_KEEP_CONSOLE__ = true;

const sheet = () => ({
  cols: [{ id: "c1", pos: "A" }, { id: "c2", pos: "B" }],
  rows: ["A", "B", "C", "D"].map((pos, r) => ({ id: `r${r + 1}`, pos, cells: r === 0 ? [{ text: "1234.5", n: true }, { f: "=A1*2", text: "2469", n: true }] : [] })),
});
const SETTINGS = (tag) => (tag ? `<script type="application/json" sheet-settings="">{"locale":"${tag}"}</script>` : "");
function page(tag, { stale = false } = {}) {
  const root = document.createElement("main");
  const html = tableHtml(sheet());
  root.innerHTML = `<section item data-id="s1" data-pos="A"><h2 bind="name">Budget</h2>${stale ? html.replace("<table grid>", "<table grid stale>") : html}</section>${SETTINGS(tag)}`;
  document.body.replaceChildren(root);
  const sheets = createSheets(root, { write: (fn) => fn(), today: () => 46000 });
  return { root, grid: sheets.grid(root.querySelector("table")) };
}

// Guards (design 3.12): on a page, the file's region decides how typing reads and how cells show.
// Bug: the Grid types and draws in United States marks whatever the file's region, so 14.3.2026
// is text in a German file and 1.234,5 is refused.
test("a German file reads and shows German numbers, dates and money", () => {
  const { grid } = page("de");
  expect(grid.region().tag).toBe("de");
  expect(grid.region().codes.date).toBe("dd.mm.yyyy");
  grid.set("A2", "14.3.2026");
  grid.set("A3", "1.234,5");
  grid.set("A4", "5,00 €");
  expect([grid.get("A2"), grid.cell("A2").fmt, grid.cell("A2").text]).toEqual([46095, "dd.mm.yyyy", "14.03.2026"]);
  expect([grid.get("A3"), grid.cell("A3").text, grid.input("A3")]).toEqual([1234.5, "1.234,5", "1234,5"]);
  expect([grid.get("A4"), grid.cell("A4").fmt, grid.cell("A4").text]).toEqual([5, "€#,##0.00", "5,00 €"]);
  expect(grid.cell("A1").text).toBe("1234.5");
  expect(grid.cell("B1").text).toBe("2469");
});

// Guards: a date formula in a day-first file shows its result day first, as a typed date does.
// Bug: =DATE(2026,3,4) and =NOW() bring the United States codes, so a British file shows 4 March
// as 3/4/2026 beside a typed 4 March that shows 4/3/2026.
test("a date formula shows its result in the file's date order", () => {
  const { grid } = page("en-GB");
  grid.set("A2", "=DATE(2026,3,4)");
  grid.set("A3", "=NOW()");
  grid.set("A4", "=A2+1");
  expect([grid.cell("A2").fmt, grid.cell("A2").text, grid.cell("A3").fmt, grid.cell("A4").text]).toEqual(["dd/mm/yyyy", "04/03/2026", "dd/mm/yyyy hh:mm:ss", "05/03/2026"]);
  const german = page("de").grid;
  german.set("A2", "=DATUM(2026;3;4)");
  expect([german.cell("A2").fmt, german.cell("A2").text]).toEqual(["dd.mm.yyyy", "04.03.2026"]);
});

// Guards: a time formula shows a time, in the file's clock, as Sheets shows =TIME(14,30,0) as
// 2:30:00 PM. Bug: TIME and VALUE("14:30") bring no format, so the cell shows 0.6041666667.
test("a time formula shows a time in the file's clock", () => {
  const remove = addFunctions(PACK);
  try {
    const { grid } = page();
    grid.set("A2", "=TIME(14,30,0)");
    grid.set("A3", '=VALUE("14:30")');
    grid.set("A4", '=VALUE("1,234")');
    expect([grid.cell("A2").fmt, grid.cell("A2").text, grid.cell("A3").fmt, grid.cell("A3").text, grid.cell("A4").fmt]).toEqual(["h:mm:ss AM/PM", "2:30:00 PM", "h:mm:ss AM/PM", "2:30:00 PM", null]);
    const british = page("en-GB").grid;
    british.set("A2", "=TIME(14,30,0)");
    expect([british.cell("A2").fmt, british.cell("A2").text]).toEqual(["hh:mm:ss", "14:30:00"]);
  } finally {
    remove();
  }
});

// Guards: the conditional format panel's custom formula reads as a cell formula does, in the file's
// region, and stores the neutral form; a formula that does not parse reads as null, so the panel
// can say so instead of saving it. Bug: a German person's =ZÄHLENWENN($A:$A;$A2)>1,5 is refused or
// stored in German, which no engine reads.
test("a rule's custom formula reads and shows in the file's region", () => {
  const german = page("de").grid;
  expect(german.ruleFormula("=ZÄHLENWENN($A:$A;$A2)>1,5")).toBe("=COUNTIF($A:$A,$A2)>1.5");
  expect(german.ruleFormulaText("=COUNTIF($A:$A,$A2)>1.5")).toBe("=ZÄHLENWENN($A:$A;$A2)>1,5");
  expect(german.ruleFormula("=A1>1.5")).toBe(null);
  const { grid } = page();
  expect([grid.ruleFormula("$B2>100"), grid.ruleFormula(" =$B2>100 "), grid.ruleFormula("=$B2>"), grid.ruleFormula("=SUM(")]).toEqual(["=$B2>100", "=$B2>100", null, null]);
});

// Guards: CSV export and import follow the file's region, and a number in a column with a format
// exports in that format. Bug: a German file exports "1234.5,2469" and imports 1,5 as text, or a
// date in a Date column exports as its day number 46095, which imports back as a plain number.
test("CSV export and import follow the file's region", () => {
  const { grid } = page("de");
  expect(grid.toDelimited("A1:B1")).toBe("1234,5;2469");
  grid.importDelimited("1,5;14.3.2026", "A3");
  expect([grid.get("A3"), grid.get("B3"), grid.cell("B3").fmt]).toEqual([1.5, 46095, "dd.mm.yyyy"]);
  grid.setRange("A4", [[0.125, 46095]]);
  grid.format("A:A", { fmt: "0.0%" });
  grid.format("B:B", { fmt: "d.m.yyyy" });
  expect([grid.cell("A4").fmt, grid.cell("B4").fmt, grid.toDelimited("A4:B4")]).toEqual([null, null, "12,5%;14.3.2026"]);
  grid.importDelimited(grid.toDelimited("A4:B4"), "A2");
  expect([grid.get("A2"), grid.get("B2")]).toEqual([0.125, 46095]);
});

// Guards: setRegion writes the settings block, redraws every cell and is one undoable step. Bug:
// the region menu changes the block but the cells keep the old marks, or undo leaves them.
test("setRegion redraws the file and its inverse puts it back", () => {
  const { root, grid } = page();
  const event = grid.setRegion("de");
  expect(root.querySelector("script[sheet-settings]").textContent).toBe('{"locale":"de"}');
  expect([grid.cell("A1").text, grid.region().tag]).toEqual(["1234,5", "de"]);
  expect(event.cells.map(({ row, col }) => row + col)).toEqual(["r1c1"]);
  grid.apply(event.inverse);
  expect(root.querySelector("script[sheet-settings]")).toBeNull();
  expect([grid.cell("A1").text, grid.region().tag]).toEqual(["1234.5", "en-US"]);
  expect(grid.setRegion("en-US")).toBeNull();
});

// Guards: a host's plain write leaves a German file's tab stale; opening the page draws it in the
// region. Bug: the stale refresh draws in United States marks.
test("the stale refresh draws in the file's region", () => {
  const { grid } = page("de", { stale: true });
  expect(grid.cell("A1").text).toBe("1234,5");
});

// Guards: a lone table keeps the S6 contract: the `locale` option types and edits, nothing stored
// changes. Bug: a lone Grid reads a region it has no file for.
test("a lone table types in its locale option and stores the neutral form", () => {
  const holder = document.createElement("div");
  holder.innerHTML = tableHtml(sheet());
  const grid = createGrid(holder.firstElementChild, { locale: "de", today: () => 46000 });
  grid.set("A2", "14.3.2026");
  expect([grid.get("A2"), grid.cell("A2").fmt, grid.cell("A2").text]).toEqual([46095, "m/d/yyyy", "3/14/2026"]);
  expect(() => grid.setRegion("de")).toThrow();
});

// Guards: a new file takes its creator's region only when the browser names one we launch with.
// Bug: a Swiss or Mexican browser gets Germany or Spain, whose marks differ from theirs.
test("regionFor names the browser language's launch region, then the first one with the same language, then the United States", () => {
  expect(["de", "de-DE", "fr-FR", "en-GB", "en-gb", "pt-BR", "nl-NL", "es-ES", "it", "en-US", "en"].map(regionFor)).toEqual(["de", "de", "fr", "en-GB", "en-GB", "pt-BR", "nl", "es", "it", "en-US", "en-US"]);
  expect(["de-AT", "de-CH", "es-MX", "pt-PT", "pt", "fr-CA", "it-CH", "nl-BE", "en-IN", "en-ZA", "en-Latn-AU", "de_at"].map(regionFor)).toEqual(["de", "de", "es", "pt-BR", "pt-BR", "fr", "it", "nl", "en-GB", "en-GB", "en-AU", "de"]);
  expect(["ja", "zh-Hans-CN", "", null, 7].map(regionFor)).toEqual(["en-US", "en-US", "en-US", "en-US", "en-US"]);
});

// Bug: a German CSV lost currency marks and decimals ("2.200,00 €" became 2200) and put an
// apostrophe before text such as "12,5".
test("a German file's CSV holds the text on screen and imports back as the same values", () => {
  const { grid } = page("de");
  grid.set("A2", "2.200,00 €");
  grid.set("A3", "14.3.2026");
  grid.set("A4", "'12,5");
  const csv = grid.toDelimited("A2:A4");
  expect(csv).toBe("2.200,00 €\r\n14.03.2026\r\n12,5");
  expect(grid.toDelimited("A2:B2", { values: "raw" })).toBe("2200;");
  const target = page("de").grid;
  target.importDelimited(csv, "A2", { types: ["auto"] });
  expect([target.get("A2"), target.get("A3")]).toEqual([2200, 46095]);
});

// Guards: a page reads a typed number or date as the cell editor would, in the file's region.
test("readNumber gives the number a person typing the text would get, or null", () => {
  const german = page("de").grid;
  expect([german.readNumber("1.234,5"), german.readNumber("14.3.2026"), german.readNumber("5,00 €"), german.readNumber("x"), german.readNumber("")]).toEqual([1234.5, 46095, 5, null, null]);
  const us = page().grid;
  expect([us.readNumber("30%"), us.readNumber("$1,200"), us.readNumber("1/1/2026")]).toEqual([0.3, 1200, 46023]);
});

// Bug: the cells an array fills show the format of the array's own cell, and a German CSV wrote the
// bare number for each of them: 46096 for 15.03.2026. A format given to the array's cell after it
// filled reached the others only when the file was opened again.
test("a German CSV writes the cells an array fills as they show", () => {
  const { grid } = page("de");
  grid.set("A2", "=SEQUENZ(3;1;DATUM(2026;3;14);1)");
  grid.format("A2", { fmt: "dd.mm.yyyy" });
  expect(grid.toDelimited("A2:A4")).toBe("14.03.2026\r\n15.03.2026\r\n16.03.2026");
});
