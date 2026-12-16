/**
 * @jest-environment node
 */
import { EN_US, localeOf, localeTags, shownOf, timeCodes } from "../../src/grid/locales.js";
import { fromLocalFormula, toLocalFormula } from "../../src/grid/locale-text.js";
import { REGIONS } from "../../src/grid/settings.js";
import { formatValue, isBuiltin, US } from "../../src/grid/format.js";

// Guards: every launch region the File menu offers reads and shows as itself. Bug: en-GB, en-IE,
// en-CA, en-AU and en-NZ are missing from the table, so a British file falls back to the United
// States and reads 14/3/2026 as text.
test("every launch region has its own entry", () => {
  for (const tag of REGIONS) expect(localeOf(tag).tag).toBe(tag);
  expect([...localeTags()].sort()).toEqual([...REGIONS].sort());
});

// Guards: the codes a region's Date, Time and Currency presets and its typed dates get, which are
// Google Sheets' own for that locale. Bug: a preset applies the United States code in every region,
// so a German file shows 3/14/2026; or a region drops Google's leading zeros, so a British file
// shows 4/3/2026 where Google shows 04/03/2026.
test.each([
  ["en-US", "m/d/yyyy", "h", "h:mm AM/PM", "$", "3/4/2026 6:00:00"],
  ["en-GB", "dd/mm/yyyy", "hh", "hh:mm", "£", "04/03/2026 06:00:00"],
  ["en-IE", "dd/mm/yyyy", "hh", "hh:mm", "€", "04/03/2026 06:00:00"],
  ["en-CA", "yyyy-mm-dd", "h", "h:mm AM/PM", "$", "2026-03-04 6:00:00"],
  ["en-AU", "d/m/yyyy", "h", "h:mm AM/PM", "$", "4/3/2026 6:00:00"],
  ["en-NZ", "d/mm/yyyy", "h", "h:mm AM/PM", "$", "4/03/2026 6:00:00"],
  ["de", "dd.mm.yyyy", "hh", "hh:mm", "€", "04.03.2026 06:00:00"],
  ["fr", "dd/mm/yyyy", "hh", "hh:mm", "€", "04/03/2026 06:00:00"],
  ["es", "d/m/yyyy", "h", "h:mm", "€", "4/3/2026 6:00:00"],
  ["it", "dd/mm/yyyy", "hh", "hh:mm", "€", "04/03/2026 06:00:00"],
  ["nl", "dd-mm-yyyy", "hh", "hh:mm", "€", "04-03-2026 06:00:00"],
  ["pt-BR", "dd/mm/yyyy", "hh", "hh:mm", "R$", "04/03/2026 06:00:00"],
])("%s presets", (tag, date, hour, time, mark, shown) => {
  const { codes } = localeOf(tag);
  expect(codes).toEqual({ date, datetime: `${date} ${hour}:mm`, datetimeSeconds: `${date} ${hour}:mm:ss`, time, timeSeconds: time.replace(":mm", ":mm:ss"), currency: `${mark}#,##0.00` });
  expect(timeCodes(localeOf(tag)).every(isBuiltin)).toBe(true);
  expect(formatValue(46085.25, codes.datetimeSeconds)).toBe(shown);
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
