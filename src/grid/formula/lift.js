// Element by element: inside ARRAYFORMULA, and in FILTER's conditions, an operator or a one-value
// function given ranges runs once for each place and gives an array. A single cell, a row or a
// column stretches to the size of the largest argument; a place past an argument's size is #N/A.

import { arrayOf, error, isRange, single } from "./values.js";

export const MAX_LIFTED_CELLS = 200000;
// The cells the arrays of one recalculation may build together, across the whole workbook, and the
// places its lifted searches may read: past it an array shows #NUM! with `workbook-size`, so a few
// short formulas cannot keep a page or a room host busy for minutes.
export const MAX_RECALC_CELLS = 2000000;

// The #NUM! for an array of this many cells, or null when it may be built: one formula builds at
// most MAX_LIFTED_CELLS, and the arrays of one recalculation together at most what the engine's
// `ctx.spend` allows, so a few short formulas cannot keep a page or a room host busy for minutes.
export function refused(cells, ctx) {
  if (cells > MAX_LIFTED_CELLS) return error("#NUM!");
  return ctx?.spend?.(cells) === false ? error("#NUM!", "workbook-size") : null;
}

const many = (value) => isRange(value) && (value.height > 1 || value.width > 1);

function placeOf(value, i, j) {
  if (!many(value)) return isRange(value) ? value.get(0, 0) : value;
  const r = value.height === 1 ? 0 : i;
  const c = value.width === 1 ? 0 : j;
  return r < value.height && c < value.width ? value.get(r, c) : error("#N/A");
}

// Runs `run(values)` once, or once per place when an argument at a position `lifts(k)` names is a
// range of more than one cell.
export function lifted(ctx, values, run, lifts = () => true) {
  const spread = values.filter((value, k) => lifts(k) && many(value));
  if (spread.length === 0) return run(values);
  const height = Math.max(...spread.map((value) => value.height));
  const width = Math.max(...spread.map((value) => value.width));
  const failure = refused(height * width, ctx);
  if (failure !== null) return failure;
  return arrayOf(Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => single(run(values.map((value, k) => (lifts(k) ? placeOf(value, i, j) : value)))))));
}

// One-value functions that run element by element when lifted, with the arguments that take one
// value each (true: every argument). A function not here runs once and takes ranges whole.
const ALL = true;
export const ELEMENTWISE = new Map([
  ...["ABS", "INT", "ROUND", "ROUNDUP", "ROUNDDOWN", "MOD", "POWER", "SQRT", "CEILING", "FLOOR"].map((name) => [name, ALL]),
  ...["LEFT", "RIGHT", "MID", "LEN", "LOWER", "UPPER", "PROPER", "TRIM", "SUBSTITUTE", "REPLACE", "FIND", "SEARCH", "TEXT", "VALUE", "EXACT", "REPT", "CHAR", "NUMBERVALUE", "REGEXMATCH", "REGEXEXTRACT", "REGEXREPLACE", "HYPERLINK"].map((name) => [name, ALL]),
  ...["IF", "IFS", "IFERROR", "IFNA", "NOT", "ISBLANK", "ISNUMBER", "ISTEXT", "ISERROR", "ISNA", "ISLOGICAL", "ISEVEN", "ISODD", "SWITCH"].map((name) => [name, ALL]),
  ...["YEAR", "MONTH", "DAY", "WEEKDAY", "WEEKNUM", "DATE", "EDATE", "EOMONTH", "DATEVALUE", "DAYS", "DATEDIF", "HOUR", "MINUTE", "SECOND", "TIME", "TIMEVALUE"].map((name) => [name, ALL]),
  ["VLOOKUP", [0, 2, 3]],
  ["HLOOKUP", [0, 2, 3]],
  ["MATCH", [0, 2]],
  ["XLOOKUP", [0, 3, 4, 5]],
  ["COUNTIF", [1]],
  ["SUMIF", [1]],
  ["AVERAGEIF", [1]],
]);

export const liftsOf = (positions) => (positions === ALL ? () => true : (k) => positions.includes(k));

// Calls whose arguments are read element by element even outside ARRAYFORMULA, as in Sheets.
export const LIFTED_ARGS = new Map([
  ["ARRAYFORMULA", () => true],
  ["FILTER", (k) => k > 0],
  ["SUMPRODUCT", () => true],
]);
