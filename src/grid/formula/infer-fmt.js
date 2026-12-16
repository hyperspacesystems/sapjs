// The format a typed formula brings to a cell with no format, as Sheets infers it: a date function
// shows a date, NOW a date and time, TIME and VALUE of a typed time a time, and a reference, a total (SUM, SUMIF, SUMIFS, SUBTOTAL and
// their kin), MIN, MAX, AVERAGE, ROUND, IF, an array function or arithmetic over cells shows the
// format of the cells it totals or returns, on any tab. A date minus a date is a count of days and
// brings none.
// fmtAt(sheet, row, col): the effective format of a referenced cell (sheet null for the formula's
// own tab; row and col 0-based), or null. codes: the file's region presets (`locale.codes`), whose
// date a date function brings, datetimeSeconds NOW, and timeSeconds TIME. Returns a format code or
// null.

import { colIndex } from "../a1.js";
import { fmtKind } from "../format.js";
import { parseInput } from "../input.js";
import { parse } from "./text.js";

const US_CODES = { date: "m/d/yyyy", datetimeSeconds: "m/d/yyyy h:mm:ss", timeSeconds: "h:mm:ss AM/PM" };
const DATE_CALLS = new Set(["TODAY", "DATE", "DATEVALUE", "EDATE", "EOMONTH", "WORKDAY"]);
const FIRST_ARG_CALLS = new Set(["SUM", "MIN", "MAX", "AVERAGE", "MEDIAN", "ROUND", "ROUNDUP", "ROUNDDOWN", "ABS", "SUMIFS", "AVERAGEIFS", "MAXIFS", "MINIFS", "FILTER", "SORT", "UNIQUE", "TRANSPOSE", "ARRAYFORMULA", "IFERROR", "IFNA"]);
// The arguments whose format the result takes, first found wins, for calls where it is not the first.
const PICKED = new Map([
  ["SUMIF", (args) => [args[2] ?? args[0]]],
  ["AVERAGEIF", (args) => [args[2] ?? args[0]]],
  ["SUBTOTAL", (args) => [args[1]]],
  ["IF", (args) => [args[1], args[2]]],
]);

const isDay = (fmt) => {
  const kind = fmtKind(fmt);
  return kind === "date" || kind === "datetime";
};

function cellFmt(sheet, end, fmtAt) {
  if (end.col === null || end.row === null) return null;
  const col = colIndex(end.col);
  return col === -1 ? null : fmtAt(sheet, end.row - 1, col) ?? null;
}

function fmtOf(node, fmtAt, codes) {
  switch (node.type) {
    case "ref":
      return cellFmt(node.sheet, node, fmtAt);
    case "range":
      return cellFmt(node.sheet, node.from, fmtAt);
    case "unary":
      return fmtOf(node.arg, fmtAt, codes);
    case "call": {
      const name = node.name.toUpperCase();
      if (name === "NOW") return codes.datetimeSeconds;
      if (DATE_CALLS.has(name)) return codes.date;
      if (name === "TIME" || (name === "VALUE" && node.args.length === 1 && node.args[0].type === "str" && fmtKind(parseInput(node.args[0].value).fmt) === "time")) return codes.timeSeconds;
      const pick = PICKED.get(name) ?? (FIRST_ARG_CALLS.has(name) ? (args) => [args[0]] : null);
      if (pick === null) return null;
      for (const arg of pick(node.args)) {
        const fmt = arg === undefined ? null : fmtOf(arg, fmtAt, codes);
        if (fmt !== null) return fmt;
      }
      return null;
    }
    case "binary": {
      const left = fmtOf(node.left, fmtAt, codes);
      const right = fmtOf(node.right, fmtAt, codes);
      if (node.op === "+") return left ?? right;
      if (node.op === "-") return isDay(left) && isDay(right) ? null : left ?? right;
      if (node.op === "*" || node.op === "/") {
        if (fmtKind(left) === "currency") return left;
        return node.op === "*" && fmtKind(right) === "currency" ? right : null;
      }
      return null;
    }
    default:
      return null;
  }
}

export function inferFmt(f, fmtAt, codes = US_CODES) {
  if (typeof f !== "string" || f[0] !== "=") return null;
  const parsed = parse(f.slice(1));
  if (parsed.error) return null;
  const fmt = fmtOf(parsed.ast, fmtAt, codes);
  return fmt === null || fmtKind(fmt) === "auto" || fmtKind(fmt) === "text" ? null : fmt;
}
