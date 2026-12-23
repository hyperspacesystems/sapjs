/**
 * @jest-environment node
 */
import { neutralInput, typedFmt } from "../../src/grid/locale-text.js";
import { localeOf } from "../../src/grid/locales.js";
import { parseInput } from "../../src/grid/input.js";

const typed = (text, tag) => {
  const locale = localeOf(tag);
  const read = parseInput(neutralInput(text, locale), { today: 0 });
  return read.fmt === undefined ? read : { ...read, fmt: typedFmt(read.fmt, locale) };
};

// Guards (ported from fable's F15-1): a typed pound, euro or real amount is a number with its own
// currency code, in every region. Bugs: £5 is stored as text, and 5,00 € typed in a German file is
// a plain 5 that loses its currency.
test("typed money keeps its own mark in every region", () => {
  expect({
    "us £5": typed("£5", "en-US"),
    "us €1,250.5": typed("€1,250.5", "en-US"),
    "us $5": typed("$5", "en-US"),
    "us -£5": typed("-£5", "en-US"),
    "us R$-2": typed("R$-2", "en-US"),
    "de 12,50 €": typed("12,50 €", "de"),
    "de £3": typed("£3", "de"),
    "de -1.234,5 €": typed("-1.234,5 €", "de"),
    "br R$ 1.234,56": typed("R$ 1.234,56", "pt-BR"),
    "gb £1,234.50": typed("£1,234.50", "en-GB"),
    "de 1.234,56": typed("1.234,56", "de"),
  }).toEqual({
    "us £5": { content: 5, fmt: "£#,##0.00" },
    "us €1,250.5": { content: 1250.5, fmt: "€#,##0.00" },
    "us $5": { content: 5, fmt: "$#,##0.00" },
    "us -£5": { content: -5, fmt: "£#,##0.00" },
    "us R$-2": { content: -2, fmt: "R$#,##0.00" },
    "de 12,50 €": { content: 12.5, fmt: "€#,##0.00" },
    "de £3": { content: 3, fmt: "£#,##0.00" },
    "de -1.234,5 €": { content: -1234.5, fmt: "€#,##0.00" },
    "br R$ 1.234,56": { content: 1234.56, fmt: "R$#,##0.00" },
    "gb £1,234.50": { content: 1234.5, fmt: "£#,##0.00" },
    "de 1.234,56": { content: 1234.56, fmt: "#,##0.00" },
  });
});

// Guards: text that only looks like money stays text. Bug: two marks, a mark with a percent or a
// mark inside the digits reads as a number.
test("text that only looks like money stays text", () => {
  for (const text of ["$5$", "€5%", "12€50", "- 5", "€", "R$", "5 € €"]) expect(typeof typed(text, "en-US").content).toBe("string");
  expect(typeof typed("12€50", "de").content).toBe("string");
});

// Guards (ported from fable's F15-3): a date typed in a day-first region reads day first and gets
// that region's short date code. Bug: 14/3/2026 is text in a British file, or 14.3.2026 gets the
// month-first code and shows 3/14/2026.
test.each([
  ["de", "14.3.2026", "dd.mm.yyyy"],
  ["en-GB", "14/3/2026", "dd/mm/yyyy"],
  ["nl", "14-3-2026", "dd-mm-yyyy"],
  ["de", "14-3-2026", "dd.mm.yyyy"],
  ["en-GB", "14-3-26", "dd/mm/yyyy"],
  ["fr", "14-3-2026 10:30", "dd/mm/yyyy hh:mm"],
  ["fr", "14/3/2026 10:30", "dd/mm/yyyy hh:mm"],
  ["en-AU", "14/3/2026 10:30:15", "d/m/yyyy h:mm:ss"],
  ["en-NZ", "14/3/2026 10:30:15", "d/mm/yyyy h:mm:ss"],
  ["en-US", "3/14/2026", "m/d/yyyy"],
  ["en-CA", "3/14/2026", "yyyy-mm-dd"],
])("%s reads %s as 14 March 2026 with the code %s", (tag, text, fmt) => {
  const read = typed(text, tag);
  expect(Math.floor(read.content)).toBe(46095);
  expect(read.fmt).toBe(fmt);
});

// Guards: a date in the other order is never read as another day. Bug: 3/14/2026 in a British file
// becomes a date in month 14, or 3 February of the next year.
test("a date in the other order is not a date", () => {
  expect(typeof typed("3/14/2026", "en-GB").content).toBe("string");
  expect(typeof typed("14/3/2026", "en-US").content).toBe("string");
});

// Guards: text that is no date is kept as it was typed. Bug: its first two numbers traded places, so
// 31/2/2026 was stored as 2/31/2026, and a Dutch part number 10-45-2026 as 45-10-2026.
test.each([
  ["en-GB", "3/14/2026"],
  ["en-GB", "31/2/2026"],
  ["de", "31.2.2026"],
  ["nl", "10-45-2026"],
  ["en-GB", "10-45-2026"],
  ["de", "5-12"],
  ["en-GB", "5-12-202"],
])("%s keeps %s as it was typed", (tag, text) => {
  expect(typed(text, tag)).toEqual({ content: text });
});

// Guards: a day first date with no year still takes this year's. Bug: February 29 is refused.
test("29.2. is February 29 in a leap year", () => {
  expect(parseInput(neutralInput("29.2.", localeOf("de")), { today: 45400 }).content).toBe(45351);
});

// Guards: a month-name date reads as a date in a day-first English region, as in the United
// States, and "14 Mar" is 14 March this year; a numeric date with a time is read day first.
// Bug: a British file stores "14 March 2026" and "March 14, 2026" as text, which
// neither sorts nor counts as a date.
test.each(["en-GB", "en-IE", "en-AU", "en-NZ"])("%s reads month-name dates", (tag) => {
  for (const text of ["14 March 2026", "March 14, 2026", "14 Mar 2026"]) expect(typed(text, tag)).toEqual({ content: 46095, fmt: "mmm d, yyyy" });
  expect(typed("14 March 2026 10:30", tag)).toEqual({ content: 46095.4375, fmt: { "en-GB": "dd/mm/yyyy hh:mm", "en-IE": "dd/mm/yyyy hh:mm", "en-AU": "d/m/yyyy h:mm", "en-NZ": "d/mm/yyyy h:mm" }[tag] });
  expect(parseInput(neutralInput("14 Mar", localeOf(tag)), { today: 46095 })).toEqual({ content: 46095, fmt: "mmm d, yyyy" });
  expect(typed("3-4-2026 10:00 PM", tag).content).toBeCloseTo(46115 + 22 / 24, 9);
});

// Guards: a French number grouped with a plain space reads as a number. Bug: the region's group
// mark is a narrow no-break space, so 1 234,5 typed with the space bar is text.
test("a French grouped number with a plain space or the narrow space", () => {
  expect(typed("1 234,5", "fr")).toEqual({ content: 1234.5, fmt: "#,##0.0" });
  expect(typed("1\u202f234,5", "fr")).toEqual({ content: 1234.5, fmt: "#,##0.0" });
});

// Guards: a number typed with group marks keeps a grouped format in every region, as in the
// United States. Bug: 1.234,50 in a German file, or 1,234.50 in a British one, stores 1234.5 with
// no format, so the cell shows 1234,5 or 1234.5.
test("a grouped number keeps its grouped format in every region", () => {
  expect([typed("1,234.50", "en-US"), typed("1.234,50", "de"), typed("1,234.50", "en-GB"), typed("1.234", "de")]).toEqual([
    { content: 1234.5, fmt: "#,##0.00" },
    { content: 1234.5, fmt: "#,##0.00" },
    { content: 1234.5, fmt: "#,##0.00" },
    { content: 1234, fmt: "#,##0" },
  ]);
});
