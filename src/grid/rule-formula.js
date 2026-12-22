// A conditional format's custom formula, run as Google Sheets runs one: the formula is written for
// the top-left cell of the rule's range, and each cell of the range runs it with its relative
// references moved by that cell's distance from the corner. A cell matches when the formula gives
// TRUE or a number other than 0; text, a blank and an error never match. A reference reaches the
// rule's own tab only, as in Sheets, where another tab needs INDIRECT: one naming another tab reads
// #REF!. Values come from what the tab stores, a formula cell's saved result included, so a page
// with no formula engine paints the same cells as the editor.

import { cellValue } from "./codec/value.js";
import { systemNow, systemRandom } from "./formula/clock.js";
import { compile } from "./formula/compile.js";
import { MAX_RECALC_CELLS } from "./formula/lift.js";
import { parse } from "./formula/text.js";
import { ERRORS, error, single } from "./formula/values.js";

const lettersIndex = (letters) => {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.toUpperCase().charCodeAt(0) - 64);
  return n - 1;
};

const matches = (value) => value === true || (typeof value === "number" && value !== 0 && Number.isFinite(value));

const SUBTOTAL = /\bSUBTOTAL\s*\(/i;

// One row of booleans per row of `box` ({ top, left, bottom, right }, indexes on the tab).
// `cellAt(r, c)` gives the stored cell, `hiddenRow(r)` whether a row is hidden, `size` the tab's rows
// and columns, `sheet` its name, and `from` ({ top, left }) the cell the formula is written for, the box's own corner unless given.
export function formulaMatches(f, box, { cellAt, hiddenRow = () => false, size, sheet, from = box }) {
  const { top, left, bottom, right } = box;
  const parsed = typeof f === "string" && f.startsWith("=") ? parse(f.slice(1)) : { error: "#ERROR!" };
  const out = [];
  if (parsed.error) {
    for (let r = top; r <= bottom; r++) out.push(Array.from({ length: Math.max(0, right - left + 1) }, () => false));
    return out;
  }
  const run = compile(parsed);
  const own = String(sheet ?? "").toLowerCase();

  const valueAt = (r, c) => {
    if (r < 0 || c < 0 || r >= size.rows || c >= size.cols) return null;
    const cell = cellAt(r, c);
    if (cell === null || cell.hidden === true) return null;
    const value = cellValue(cell);
    return cell.f !== undefined && ERRORS.includes(value) ? error(value) : value;
  };

  const rangeView = ({ r0, r1, c0, c1 }) => {
    const height = r1 - r0 + 1;
    const width = c1 - c0 + 1;
    const innerHeight = Math.max(0, Math.min(height, size.rows - r0));
    const innerWidth = Math.max(0, Math.min(width, size.cols - c0));
    return {
      isRange: true,
      height,
      width,
      innerHeight,
      innerWidth,
      outside: height * width - innerHeight * innerWidth,
      top: r0,
      left: c0,
      get: (i, j) => (i < height && j < width ? valueAt(r0 + i, c0 + j) : null),
      subtotal: (i, j) => i < innerHeight && j < innerWidth && SUBTOTAL.test(cellAt(r0 + i, c0 + j)?.f ?? ""),
      hiddenRow: (i) => i < innerHeight && hiddenRow(r0 + i),
      forEach(visit) {
        for (let i = 0; i < innerHeight; i++) for (let j = 0; j < innerWidth; j++) visit(valueAt(r0 + i, c0 + j), i, j);
      },
    };
  };

  // Where reference i points from the cell dr rows and dc columns past the corner, or null for
  // #REF!: another tab, or a relative reference moved off the top or the left edge.
  const placeOf = (node, dr, dc) => {
    if (node.sheet !== null && node.sheet.toLowerCase() !== own) return null;
    const row = (end, open) => (end.row === null ? open : end.row - 1 + (end.absRow ? 0 : dr));
    const col = (end, open) => (end.col === null ? open : lettersIndex(end.col) + (end.absCol ? 0 : dc));
    if (node.type === "ref") {
      const r = row(node, 0);
      const c = col(node, 0);
      return r < 0 || c < 0 ? null : { cell: true, r0: r, r1: r, c0: c, c1: c };
    }
    const ra = row(node.from, 0);
    const rb = row(node.to, size.rows - 1);
    const ca = col(node.from, 0);
    const cb = col(node.to, size.cols - 1);
    if (Math.min(ra, rb, ca, cb) < 0) return null;
    return { cell: false, r0: Math.min(ra, rb), r1: Math.max(ra, rb), c0: Math.min(ca, cb), c1: Math.max(ca, cb) };
  };

  let places = [];
  // The arrays and lifted searches of one pass over the range share the recalculation budget, so a
  // rule over many cells cannot keep a page or a room host busy for minutes.
  let spent = 0;
  const ctx = {
    spend: (cells) => {
      if (spent + cells > MAX_RECALC_CELLS) return false;
      spent += cells;
      return true;
    },
    home: null,
    read: (i, whole) => {
      const place = places[i];
      if (place === null) return error("#REF!");
      if (place.cell && !whole) return valueAt(place.r0, place.c0);
      return rangeView(place);
    },
    area: (i) => {
      const place = places[i];
      return place === null ? error("#REF!") : { isArea: true, top: place.r0, left: place.c0, height: place.r1 - place.r0 + 1, width: place.c1 - place.c0 + 1 };
    },
    now: systemNow,
    random: systemRandom,
  };
  for (let r = top; r <= bottom; r++) {
    const line = [];
    for (let c = left; c <= right; c++) {
      places = parsed.refs.map((node) => placeOf(node, r - from.top, c - from.left));
      ctx.home = { row: r, col: c };
      let value;
      try {
        value = single(run(ctx));
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
        value = null;
      }
      line.push(matches(value));
    }
    out.push(line);
  }
  return out;
}
