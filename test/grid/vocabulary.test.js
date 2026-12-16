import { VOCABULARY } from "../../src/grid/vocabulary.js";
import { cleanStyle } from "../../src/grid/styles.js";
import { fmtKind, formatValue } from "../../src/grid/format.js";
import { ruleProblem } from "../../src/grid/codec/rules.js";
import { settingsProblem } from "../../src/grid/settings.js";

// Guards: every value a menu offers is one the file keeps. Bug: a menu offers a font, a size, a
// rotation, a currency, a legend place or a region that the codec drops, so the choice is lost on
// the next save.
test("every value in the vocabulary survives its own codec", () => {
  for (const font of VOCABULARY.fonts) expect(cleanStyle(`font-family:${font}`)).toBe(`font-family:${font}`);
  const [low, high] = VOCABULARY.fontPoints;
  expect([cleanStyle(`font-size:${low}pt`), cleanStyle(`font-size:${high}pt`), cleanStyle(`font-size:${low - 1}pt`)]).toEqual([`font-size:${low}pt`, `font-size:${high}pt`, undefined]);
  for (const place of VOCABULARY.verticalAligns) expect(cleanStyle(`vertical-align:${place}`)).toBe(`vertical-align:${place}`);
  for (const style of Object.values(VOCABULARY.rotations)) {
    const text = Object.entries(style).map(([key, value]) => `${key}:${value}`).join(";");
    expect(cleanStyle(text)).toBe(text);
  }
  for (const mark of VOCABULARY.currencies) {
    expect(fmtKind(`${mark}#,##0.00`)).toBe("currency");
    expect(formatValue(1, `${mark}#,##0.00`)).toBe(`${mark}1.00`);
  }
  const chart = { id: "c", pos: "G", kind: "chart", range: "A1:B2", source: "A1:B2", type: "line" };
  for (const legend of VOCABULARY.legendPlaces) expect(ruleProblem({ ...chart, legend })).toBeNull();
  expect(ruleProblem({ ...chart, colors: Array(VOCABULARY.maxSeriesColors).fill("#4a90e2").join(",") })).toBeNull();
  for (const locale of VOCABULARY.regions) expect(settingsProblem({ v: 1, t: "settings", set: { locale } })).toBeNull();
});

test("the vocabulary is frozen, so a menu cannot change what the codec keeps", () => {
  expect(Object.isFrozen(VOCABULARY)).toBe(true);
  expect(Object.isFrozen(VOCABULARY.fonts)).toBe(true);
  expect(Object.isFrozen(VOCABULARY.rotations.stacked)).toBe(true);
  expect(Object.keys(VOCABULARY.rotations)).toEqual(["up", "down", "stacked"]);
});
