/**
 * @jest-environment node
 */
import { EN_US, localeOf, localeTags, shownOf } from "../../src/grid/locales.js";
import { fromLocalFormula, toLocalFormula } from "../../src/grid/locale-text.js";
import { REGIONS } from "../../src/grid/settings.js";
import { US } from "../../src/grid/format.js";

// Guards: every launch region the File menu offers reads and shows as itself. Bug: en-GB, en-IE,
// en-CA, en-AU and en-NZ are missing from the table, so a British file falls back to the United
// States and reads 14/3/2026 as text.
test("every launch region has its own entry", () => {
  for (const tag of REGIONS) expect(localeOf(tag).tag).toBe(tag);
  expect([...localeTags()].sort()).toEqual([...REGIONS].sort());
});

// Guards: the codes a region's Date, Time and Currency presets and its typed dates get. Bug: a
// preset applies the United States code in every region, so a German file shows 3/14/2026.
test.each([
  ["en-US", "m/d/yyyy", "h:mm AM/PM", "$"],
  ["en-GB", "d/m/yyyy", "h:mm", "£"],
  ["en-IE", "d/m/yyyy", "h:mm", "€"],
  ["en-CA", "m/d/yyyy", "h:mm AM/PM", "$"],
  ["en-AU", "d/m/yyyy", "h:mm AM/PM", "$"],
  ["en-NZ", "d/m/yyyy", "h:mm AM/PM", "$"],
  ["de", "d.m.yyyy", "h:mm", "€"],
  ["fr", "d/m/yyyy", "h:mm", "€"],
  ["es", "d/m/yyyy", "h:mm", "€"],
  ["it", "d/m/yyyy", "h:mm", "€"],
  ["nl", "d-m-yyyy", "h:mm", "€"],
  ["pt-BR", "d/m/yyyy", "h:mm", "R$"],
])("%s presets", (tag, date, time, mark) => {
  expect(localeOf(tag).codes).toEqual({ date, datetime: `${date} h:mm`, time, timeSeconds: time.replace("h:mm", "h:mm:ss"), currency: `${mark}#,##0.00` });
});

// Guards: the marks a region shows numbers with, and where its money mark sits. Bug: shown text
// uses the United States marks in every region, so 1234.5 shows 1,234.50 in a German file.
test("what a region shows numbers with", () => {
  expect(shownOf(EN_US)).toBe(US);
  expect(shownOf(localeOf("de"))).toMatchObject({ group: ".", point: ",", currency: "€", currencyAt: "after", months: US.months });
  expect(shownOf(localeOf("nl")).currencyAt).toBe("before-space");
  expect(shownOf(localeOf("pt-BR")).currencyAt).toBe("before-space");
  expect(shownOf(localeOf("en-GB"))).toMatchObject({ group: ",", point: ".", currency: "£", currencyAt: "before" });
  expect(shownOf(localeOf("de"))).toBe(shownOf(localeOf("de")));
});

// Guards: the English regions write formulas as the United States does. Bug: a region with a
// day-first date counts as foreign for formulas too, and a formula's text changes on the way in.
test("an English region keeps a formula's text as typed", () => {
  const gb = localeOf("en-GB");
  for (const f of ["=SUM(A1:B2,3.5)", "=IF(TRUE,1.5,\"a,b\")", "=ROUND(A1,2)"]) {
    expect(toLocalFormula(f, gb)).toBe(f);
    expect(fromLocalFormula(f, gb)).toBe(f);
  }
});
