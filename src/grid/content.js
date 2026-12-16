// How a cell's content plus its format become the saved fields (text, n, t, v, f), and how a
// saved cell reads back into content. The tab, the server and a host patch all come through
// here, so two copies of a sheet cannot drift apart. Pure: no clock, no page; the shown text is
// drawn in the region `locale` gives (`shownOf` in locales.js), the United States by default.

import { cellValue, shown, typed } from "./codec/value.js";
import { fmtKind, formatValue, US } from "./format.js";
import { localeOf, shownOf } from "./locales.js";

// The derive that draws in the region a workbook's settings name. A host's plain derive draws no
// shown text, so it is the same in every region.
export function regionDerive(derive, settings) {
  const locale = shownOf(localeOf(settings.locale ?? ""));
  if (derive.plain === true || locale === US) return derive;
  return (content, fmt, result) => derive(content, fmt, result, locale);
}

// A cell drawn again with `derive`: its shown parts made again from its content, or a formula's from
// its stored result, with its own fields kept. A cell under a format no formatter knows keeps the
// text it was saved with, and a filled cell waits for the engine that wrote it.
export function redrawn(cell, fmt, derive) {
  if (cell.spill === true || fmtKind(fmt) === "unknown") return cell;
  const result = cell.f !== undefined ? typed(cell.v ?? cell.text, cell.t === true) : undefined;
  const next = { ...(derive(contentOf(cell), fmt, result) ?? { text: "" }) };
  for (const key of ["fmt", "colspan", "rowspan", "style"]) if (cell[key] !== undefined) next[key] = cell[key];
  return next;
}

// The saved fields of a cell: { text, n?, t?, v?, f? }. No fmt: the format field is the
// caller's. Returns null for empty content.
export function derive(content, fmt, result, locale = US) {
  if (content === null || content === undefined) return null;
  if (typeof content === "number") {
    const raw = shown(content);
    const text = formatValue(content, fmt, locale);
    const cell = { text: typeof text === "string" ? text : raw, n: true };
    if (cell.text !== raw) cell.v = raw;
    return cell;
  }
  if (typeof content === "boolean") return { text: content ? "TRUE" : "FALSE" };
  if (typeof content === "string") {
    if (content === "") return null;
    return typed(content) === content ? { text: content } : { text: content, t: true };
  }
  if (typeof content === "object" && typeof content.f === "string") {
    if (result === undefined) result = content.r;
    if (result === undefined) return { text: "", f: content.f };
    return { f: content.f, ...(derive(result, fmt, undefined, locale) ?? { text: "" }) };
  }
  throw new TypeError(`grid content: ${String(content)} is not a number, true, false, text or a formula`);
}

// Content read back from a saved cell (a codec cell object): null for a missing or hidden cell.
export function contentOf(cell) {
  if (!cell || cell.hidden || cell.spill) return null;
  if (cell.f !== undefined) return { f: cell.f };
  return cellValue(cell);
}

// The cell's own fmt, else the column's fmt, else null ("automatic").
export function effectiveFmt(cell, col) {
  if (cell && cell.fmt !== undefined) return cell.fmt;
  if (col && col.fmt !== undefined) return col.fmt;
  return null;
}

// Whether a cell shows a number as its plain value under a format no formatter knows: the text a
// host, or a write with no formatter for the code, leaves there until a formatter shows it.
export function waitsForFormatter(cell, fmt) {
  return cell?.n === true && cell.v === undefined && fmtKind(fmt) === "unknown";
}

// Whether a format brought by typed input is taken. Returns undefined (keep the cell's own fmt
// as it is), null (remove the cell's own fmt) or a format string (write it as the cell's own fmt).
export function adoptFmt(effective, columnFmt, brought) {
  if (brought === null || brought === undefined) return undefined;
  if (effective === null || effective === undefined || fmtKind(effective) !== fmtKind(brought)) {
    return brought === columnFmt ? null : brought;
  }
  return undefined;
}
