/**
 * @jest-environment node
 */
import { derive } from "../../src/grid/content.js";
import { formatValue } from "../../src/grid/format.js";
import { localeOf, shownOf } from "../../src/grid/locales.js";

const shownIn = (tag) => shownOf(localeOf(tag));

// Guards: a money code prints its own mark where the region puts it, with the region's marks.
// Bug: the mark always leads with no space, so a German file shows €1.234,50 where Google Sheets
// shows 1.234,50 €.
test.each([
  ["en-US", "$#,##0.00", 1234.5, "$1,234.50"],
  ["en-GB", "£#,##0.00", 1234.5, "£1,234.50"],
  ["de", "€#,##0.00", 1234.5, "1.234,50 €"],
  ["de", "$#,##0.00", 1234.5, "1.234,50 $"],
  ["fr", "€#,##0.00", 1234.5, "1\u202f234,50 €"],
  ["nl", "€#,##0.00", 1234.5, "€ 1.234,50"],
  ["pt-BR", "R$#,##0.00", 1234.5, "R$ 1.234,50"],
  ["de", "€#,##0.00", -5, "-5,00 €"],
  ["en-GB", "£#,##0", -1234.5, "-£1,235"],
])("%s shows %s", (tag, fmt, value, text) => {
  expect(formatValue(value, fmt, shownIn(tag))).toBe(text);
});

// Guards: an automatic number and a percent show the region's decimal mark, and a date code shows
// its own order in every region. Bug: 1234.5 shows 1234.5 in a German file, or a region change
// turns a month-first date day first.
test("automatic numbers and percents use the region's decimal mark; date codes keep their order", () => {
  expect(formatValue(1234.5, null, shownIn("de"))).toBe("1234,5");
  expect(formatValue(1234, null, shownIn("de"))).toBe("1234");
  expect(formatValue(-0.25, "", shownIn("de"))).toBe("-0,25");
  expect(formatValue(0.125, "0.00%", shownIn("de"))).toBe("12,50%");
  expect(formatValue(1234.5, "#,##0.00", shownIn("fr"))).toBe("1\u202f234,50");
  expect(formatValue("1.5", null, shownIn("de"))).toBe("1.5");
  expect(formatValue(46095, "d.m.yyyy", shownIn("en-US"))).toBe("14.3.2026");
  expect(formatValue(46095, "m/d/yyyy", shownIn("de"))).toBe("3/14/2026");
});

// Guards: derive writes a number's shown text in the region and keeps its plain value beside it,
// so the saved file reads back the same number. Bug: the text is the US text, or the value is lost.
test("derive draws in the region and keeps the value", () => {
  expect(derive(1234.5, null, undefined, shownIn("de"))).toEqual({ text: "1234,5", n: true, v: "1234.5" });
  expect(derive(1234, null, undefined, shownIn("de"))).toEqual({ text: "1234", n: true });
  expect(derive({ f: "=A1" }, "€#,##0.00", 5, shownIn("de"))).toEqual({ f: "=A1", text: "5,00 €", n: true, v: "5" });
  expect(derive(1234.5, null)).toEqual({ text: "1234.5", n: true });
  expect(derive(true, null, undefined, shownIn("de"))).toEqual({ text: "TRUE" });
});
