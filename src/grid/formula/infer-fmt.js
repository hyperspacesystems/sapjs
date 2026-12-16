// The format a typed formula brings to a cell with no format, as Sheets infers it: a date function
// shows a date, NOW a date and time, and a reference, SUM, MIN, MAX, AVERAGE, ROUND or arithmetic
// over cells shows those cells' format. A date minus a date is a count of days and brings none.
// fmtAt(sheet, row, col): the effective format of a referenced cell (sheet null for the formula's
// own tab; row and col 0-based), or null. Returns a format code or null.

import { colIndex } from "../a1.js";
import { fmtKind } from "../format.js";
import { parse } from "./text.js";

const DATE = "m/d/yyyy";
const DATETIME = "m/d/yyyy h:mm:ss";
const DATE_CALLS = new Set(["TODAY", "DATE", "DATEVALUE", "EDATE", "EOMONTH", "WORKDAY"]);
const FIRST_ARG_CALLS = new Set(["SUM", "MIN", "MAX", "AVERAGE", "MEDIAN", "ROUND", "ROUNDUP", "ROUNDDOWN", "ABS"]);

const isDay = (fmt) => {
  const kind = fmtKind(fmt);
  return kind === "date" || kind === "datetime";
};

function cellFmt(sheet, end, fmtAt) {
  if (end.col === null || end.row === null) return null;
  const col = colIndex(end.col);
  return col === -1 ? null : fmtAt(sheet, end.row - 1, col) ?? null;
}

function fmtOf(node, fmtAt) {
  switch (node.type) {
    case "ref":
      return cellFmt(node.sheet, node, fmtAt);
    case "range":
      return cellFmt(node.sheet, node.from, fmtAt);
    case "unary":
      return fmtOf(node.arg, fmtAt);
    case "call": {
      const name = node.name.toUpperCase();
      if (name === "NOW") return DATETIME;
      if (DATE_CALLS.has(name)) return DATE;
      if (FIRST_ARG_CALLS.has(name) && node.args.length > 0) return fmtOf(node.args[0], fmtAt);
      return null;
    }
    case "binary": {
      const left = fmtOf(node.left, fmtAt);
      const right = fmtOf(node.right, fmtAt);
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

export function inferFmt(f, fmtAt) {
  if (typeof f !== "string" || f[0] !== "=") return null;
  const parsed = parse(f.slice(1));
  if (parsed.error) return null;
  const fmt = fmtOf(parsed.ast, fmtAt);
  return fmt === null || fmtKind(fmt) === "auto" || fmtKind(fmt) === "text" ? null : fmt;
}
