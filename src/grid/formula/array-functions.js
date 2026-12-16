// Functions whose result fills several cells: SEQUENCE, UNIQUE, FILTER, SORT, TRANSPOSE, SPLIT,
// and ARRAYFORMULA, whose argument compile reads element by element. Each returns an array
// (`arrayOf`) that the engine fills below and right of the formula's cell.

import { numberArgs } from "./args.js";
import { refused } from "./lift.js";
import { localeOf } from "../locales.js";
import { arrayOf, asRange, compare, error, isBlank, isError, rowsOf, single, toBool, toNumber, toText } from "./values.js";

// A number as SPLIT reads a part: the region's decimal mark, no group marks.
const numberIn = (point) => new RegExp(`^[+-]?(?:\\d+(?:\\${point}\\d*)?|\\${point}\\d+)(?:[eE][+-]?\\d+)?$`);
const NUMBERS = new Map([".", ","].map((point) => [point, numberIn(point)]));

const keyOf = (values) => JSON.stringify(values.map((value) => (isError(value) ? ["e", value.error] : [typeof value, value])));

const columnsOf = (rows) => (rows.length === 0 ? [] : rows[0].map((_, j) => rows.map((row) => row[j])));

// The #NUM! for reading a value of too many cells into rows, or null.
const tooMany = (value, ctx) => {
  const range = asRange(value);
  return refused(range.height * range.width, ctx);
};

// The rows that hold one cell each in a FILTER condition, or the columns; null when the condition
// has neither shape.
function kept(range, condition) {
  const test = asRange(condition);
  const along = test.width === 1 && test.height === range.height ? "rows" : test.height === 1 && test.width === range.width ? "cols" : null;
  if (along === null) return null;
  const out = [];
  const count = along === "rows" ? range.height : range.width;
  for (let k = 0; k < count; k++) {
    const value = along === "rows" ? test.get(k, 0) : test.get(0, k);
    if (isError(value)) return { along, failure: value };
    const bool = isBlank(value) ? false : toBool(value);
    out.push(bool === true);
  }
  return { along, out };
}

// Blanks sort last whichever way the column sorts, as in Sheets.
function byColumns(keys) {
  return (a, b) => {
    for (const { col, ascending } of keys) {
      const left = a[col];
      const right = b[col];
      const blankLeft = isBlank(left) || left === "";
      const blankRight = isBlank(right) || right === "";
      if (blankLeft || blankRight) {
        if (blankLeft !== blankRight) return blankLeft ? 1 : -1;
        continue;
      }
      const diff = compare(left, right);
      if (isError(diff)) {
        if (isError(left) !== isError(right)) return isError(left) ? 1 : -1;
        continue;
      }
      if (diff !== 0) return ascending ? diff : -diff;
    }
    return 0;
  };
}

export const ARRAY_FUNCTIONS = new Map([
  ["ARRAYFORMULA", { run: (args) => (args.length !== 1 ? error("#N/A") : args[0]) }],
  ["SEQUENCE", { run: (args, ctx) => {
    if (args.length < 1 || args.length > 4) return error("#N/A");
    const list = numberArgs(args, 4, [undefined, 1, 1, 1]);
    if (isError(list)) return list;
    const [height, width, start, step] = [Math.trunc(list[0]), Math.trunc(list[1]), list[2], list[3]];
    if (height < 1 || width < 1) return error("#VALUE!");
    const failure = refused(height * width, ctx);
    if (failure !== null) return failure;
    return arrayOf(Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => start + (i * width + j) * step)));
  } }],
  ["UNIQUE", { run: (args, ctx) => {
    if (args.length < 1 || args.length > 3) return error("#N/A");
    if (isError(args[0])) return args[0];
    const big = tooMany(args[0], ctx);
    if (big !== null) return big;
    const flags = args.slice(1).map((arg) => toBool(single(arg)));
    const failure = flags.find(isError);
    if (failure) return failure;
    const [byColumn = false, once = false] = flags;
    const lines = byColumn ? columnsOf(rowsOf(args[0])) : rowsOf(args[0]);
    const counts = new Map();
    for (const line of lines) counts.set(keyOf(line), (counts.get(keyOf(line)) ?? 0) + 1);
    const seen = new Set();
    const out = lines.filter((line) => {
      const key = keyOf(line);
      if (seen.has(key) || (once && counts.get(key) > 1)) return false;
      seen.add(key);
      return true;
    });
    if (out.length === 0) return error("#N/A");
    return arrayOf(byColumn ? columnsOf(out) : out);
  } }],
  ["FILTER", { run: (args, ctx) => {
    if (args.length < 2) return error("#N/A");
    if (isError(args[0])) return args[0];
    const range = asRange(args[0]);
    const big = tooMany(range, ctx);
    if (big !== null) return big;
    let along = null;
    let keep = null;
    for (const condition of args.slice(1)) {
      if (isError(condition)) return condition;
      const got = kept(range, condition);
      if (got === null || (along !== null && got.along !== along)) return error("#VALUE!");
      if (got.failure) return got.failure;
      along = got.along;
      keep = keep === null ? got.out : keep.map((one, k) => one && got.out[k]);
    }
    const rows = rowsOf(range);
    const out = along === "rows" ? rows.filter((_, i) => keep[i]) : rows.map((row) => row.filter((_, j) => keep[j]));
    if (out.length === 0 || out[0].length === 0) return error("#N/A");
    return arrayOf(out);
  } }],
  ["SORT", { run: (args, ctx) => {
    if (args.length < 1 || args.length % 2 === 0) return error("#N/A");
    if (isError(args[0])) return args[0];
    const big = tooMany(args[0], ctx);
    if (big !== null) return big;
    const rows = rowsOf(args[0]);
    const width = rows[0]?.length ?? 0;
    const keys = [];
    for (let k = 1; k < args.length; k += 2) {
      const col = toNumber(single(args[k]));
      if (isError(col)) return col;
      const ascending = toBool(single(args[k + 1]));
      if (isError(ascending)) return ascending;
      if (Math.trunc(col) < 1 || Math.trunc(col) > width) return error("#VALUE!");
      keys.push({ col: Math.trunc(col) - 1, ascending });
    }
    if (keys.length === 0) keys.push({ col: 0, ascending: true });
    return arrayOf([...rows].sort(byColumns(keys)));
  } }],
  ["TRANSPOSE", { run: (args, ctx) => {
    if (args.length !== 1) return error("#N/A");
    if (isError(args[0])) return args[0];
    return tooMany(args[0], ctx) ?? arrayOf(columnsOf(rowsOf(args[0])));
  } }],
  ["SPLIT", { run: (args, ctx) => {
    if (args.length < 2 || args.length > 4) return error("#N/A");
    const text = toText(single(args[0]));
    if (isError(text)) return text;
    const delimiter = toText(single(args[1]));
    if (isError(delimiter)) return delimiter;
    if (delimiter === "") return error("#VALUE!");
    const flags = args.slice(2).map((arg) => toBool(single(arg)));
    const failure = flags.find(isError);
    if (failure) return failure;
    const [each = true, dropEmpty = true] = flags;
    let parts = [text];
    for (const mark of each ? [...delimiter] : [delimiter]) parts = parts.flatMap((part) => part.split(mark));
    if (dropEmpty) parts = parts.filter((part) => part !== "");
    if (parts.length === 0) return error("#VALUE!");
    const tooLong = refused(parts.length, ctx);
    if (tooLong !== null) return tooLong;
    const point = localeOf(ctx?.locale).point;
    const number = NUMBERS.get(point);
    return arrayOf([parts.map((part) => (number.test(part.trim()) ? Number(part.trim().replace(point, ".")) : part))]);
  } }],
]);
