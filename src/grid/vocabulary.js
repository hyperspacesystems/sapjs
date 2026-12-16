// The values Sheet's menus offer for the markup the file stores, one list per menu, so a menu never
// offers a value the codec drops: fonts, font sizes, vertical places, text rotations, currencies,
// chart legend places and colors, and regions.

import { CURRENCY_MARKS } from "./format.js";
import { LEGEND_PLACES, MAX_SERIES_COLORS } from "./codec/rules.js";
import { REGIONS } from "./settings.js";
import { FONT_FAMILIES, MAX_FONT_POINTS, MIN_FONT_POINTS, ROTATIONS, VERTICAL_ALIGNS } from "./styles.js";

const frozen = (value) => Object.freeze(Array.isArray(value) ? [...value] : { ...value });

export const VOCABULARY = Object.freeze({
  fonts: frozen(FONT_FAMILIES),
  fontPoints: frozen([MIN_FONT_POINTS, MAX_FONT_POINTS]),
  verticalAligns: frozen(VERTICAL_ALIGNS),
  rotations: Object.freeze(Object.fromEntries(Object.entries(ROTATIONS).map(([name, style]) => [name, frozen(style)]))),
  currencies: frozen(CURRENCY_MARKS),
  legendPlaces: frozen(LEGEND_PLACES),
  maxSeriesColors: MAX_SERIES_COLORS,
  regions: frozen(REGIONS),
});
