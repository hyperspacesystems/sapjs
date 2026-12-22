// A text as the number a person typing it into a cell of this region would get ("1,234", "12%",
// "$15", "2/1/2026"), or null. `today` gives a date with no year its year.
import { parseInput } from "../input.js";
import { neutralInput } from "../locale-text.js";
import { localeOf } from "../locales.js";

export function typedNumber(text, locale = null, today = undefined) {
  const local = neutralInput(text, locale ?? localeOf(""));
  const read = typeof local === "string" ? parseInput(local, { today }).content : null;
  return typeof read === "number" ? read : null;
}
