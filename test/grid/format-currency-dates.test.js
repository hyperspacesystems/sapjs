import { adjustDecimals, fmtKind, formatValue, isBuiltin, US } from "../../src/grid/format.js";

// Guards: a cell's money format names its own currency. Bug: pound and euro codes fall outside the
// built-in list, so a sheet without the numfmt formatter shows their numbers raw.
test.each([
  [1234.5, "£#,##0.00", "£1,234.50"],
  [1234.5, "€#,##0.00", "€1,234.50"],
  [1234.5, "R$#,##0.00", "R$1,234.50"],
  [-1234.5, "£#,##0", "-£1,235"],
  [0.5, "€0.00", "€0.50"],
])("formatValue(%s, %s) is %s", (value, fmt, text) => {
  expect(formatValue(value, fmt)).toBe(text);
  expect(fmtKind(fmt)).toBe("currency");
  expect(isBuiltin(fmt)).toBe(true);
});

// Guards: the mark printed is the code's, never the reader's region. Bug: today a "$" code prints
// the region's currency, so a file read under a euro region would relabel dollars as euros.
test("a dollar code prints a dollar whatever currency the locale names", () => {
  expect(formatValue(5, "$#,##0.00", { ...US, currency: "€" })).toBe("$5.00");
});

test("adding decimals keeps the code's currency", () => {
  expect(adjustDecimals("€#,##0", 2)).toBe("€#,##0.00");
  expect(adjustDecimals("R$#,##0.00", -1)).toBe("R$#,##0.0");
});

// Guards: day-first dates are built-in codes. Bug: a day-first code falls outside the list and the
// cell shows its serial number.
test.each([
  [46095, "d/m/yyyy", "14/3/2026", "date"],
  [46095, "d.m.yyyy", "14.3.2026", "date"],
  [46095, "d-m-yyyy", "14-3-2026", "date"],
  [46095.5, "d/m/yyyy h:mm", "14/3/2026 12:00", "datetime"],
  [46095.75, "d.m.yyyy h:mm:ss", "14.3.2026 18:00:00", "datetime"],
  [46095.25, "d-m-yyyy h:mm", "14-3-2026 6:00", "datetime"],
  [46085, "dd/mm/yyyy", "04/03/2026", "date"],
  [46085, "dd.mm.yyyy", "04.03.2026", "date"],
  [46085, "d/mm/yyyy", "4/03/2026", "date"],
  [46085.25, "dd-mm-yyyy hh:mm", "04-03-2026 06:00", "datetime"],
  [46085.75, "yyyy-mm-dd hh:mm:ss", "2026-03-04 18:00:00", "datetime"],
  [0.25, "hh:mm", "06:00", "time"],
  [0.25, "hh:mm:ss", "06:00:00", "time"],
])("formatValue(%s, %s) is %s", (value, fmt, text, kind) => {
  expect(formatValue(value, fmt)).toBe(text);
  expect(fmtKind(fmt)).toBe(kind);
});

test("a month-first code stays month first", () => {
  expect(formatValue(46095, "m/d/yyyy")).toBe("3/14/2026");
});
