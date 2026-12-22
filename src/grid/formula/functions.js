// The functions, by upper-case name in a fixed Map: a name taken from formula text never reaches a
// property of an object. Each is `{ run(args, ctx), areas? }`. An argument is a value or a range;
// a reference written straight into a call is a range of one cell, so SUM(A1) skips text in A1 as
// Sheets does while SUM("x") is #VALUE!. With `areas`, a reference argument comes as its place
// `{ isArea, top, left, height, width }` instead (ROW, COLUMN, ROWS, COLUMNS).
//
// S3 holds the first batches: math and totals, conditional totals, logic and information. S4 adds
// lookup, text, dates, the volatile functions and the rest of the 86.

import { ARRAY_FUNCTIONS } from "./array-functions.js";
import { DATE_FUNCTIONS } from "./date-functions.js";
import { LOOKUP_FUNCTIONS } from "./lookup.js";
import { TEXT_FUNCTIONS } from "./text-functions.js";
import { refused } from "./lift.js";
import { keyOf, lineOf, placesOf, scanned } from "./search.js";
import { typedNumber } from "./typed-number.js";
import { clean, eachNumber, fixed, numberArgs, numbers } from "./args.js";
import { ERRORS, arrayOf, asRange, compare, error, isBlank, wildcard, isError, isRange, single, toBool, toNumber } from "./values.js";

const isArea = (value) => value !== null && typeof value === "object" && value.isArea === true;


function roundTo(x, digits, mode) {
  const d = Math.trunc(digits);
  const factor = 10 ** d;
  const scaled = Number((Math.abs(x) * factor).toPrecision(15));
  const whole = mode === "up" ? Math.ceil(scaled) : mode === "down" ? Math.floor(scaled) : Math.floor(scaled + 0.5);
  const out = clean((Math.sign(x) * whole) / factor);
  return Object.is(out, -0) ? 0 : out;
}

const NUMERIC = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

// The number a criterion's text names, or null. A plain number reads the same in every region,
// because joining a number to a text (">"&B1) writes it with a dot.
function criterionNumber(text, ctx) {
  const plain = text.trim();
  if (plain === "") return null;
  return NUMERIC.test(plain) ? Number(plain) : typedNumber(plain, ctx?.locale, ctx?.now ? Math.floor(ctx.now()) : undefined);
}

// A criterion of SUMIF and its kin, as a test of one cell's value. A number or a boolean matches
// that value. A text may start with = <> < > <= >=; the rest is a number as a person would type it
// (30%, $15, 2/1/2026), TRUE or FALSE, or a text that = and <> match with wildcards and without
// case. "" and "=" match a blank cell, "<>" a cell that is not blank.
function criterion(raw, ctx) {
  raw = single(raw);
  if (isError(raw)) return raw;
  // A number matches the number and text that reads as it ("007" for 7); text that reads as a
  // number matches that number and the same text, so COUNTIF(A:A, A1) finds an ID like "007".
  const sameNumber = (value, number) => value === number || (typeof value === "string" && NUMERIC.test(value.trim()) && Number(value.trim()) === number);
  if (typeof raw === "boolean") return (value) => value === raw;
  if (typeof raw === "number") return (value) => sameNumber(value, raw);
  const text = isBlank(raw) ? "" : raw;
  const op = /^(<=|>=|<>|<|>|=)/.exec(text)?.[0] ?? "";
  const rest = text.slice(op.length);
  const operand = criterionNumber(rest, ctx) ?? (rest.toUpperCase() === "TRUE" ? true : rest.toUpperCase() === "FALSE" ? false : rest);
  if (op === "" || op === "=" || op === "<>") {
    let equal;
    // A criterion naming an error code matches the cells holding that error.
    if (ERRORS.includes(rest.toUpperCase())) equal = (value) => isError(value) && value.error === rest.toUpperCase();
    else if (operand === "") equal = (value) => isBlank(value) || value === "";
    else if (typeof operand === "number") {
      const text = rest.toLowerCase();
      equal = (value) => sameNumber(value, operand) || (typeof value === "string" && value.toLowerCase() === text);
    } else if (typeof operand === "string") {
      const pattern = wildcard(operand);
      equal = (value) => typeof value === "string" && pattern.test(value);
    } else equal = (value) => value === operand;
    return op === "<>" ? (value) => !equal(value) : equal;
  }
  const holds = (diff) => (op === "<" ? diff < 0 : op === ">" ? diff > 0 : op === "<=" ? diff <= 0 : diff >= 0);
  if (typeof operand === "number") return (value) => typeof value === "number" && holds(value - operand);
  if (typeof operand === "boolean") return (value) => typeof value === "boolean" && holds(compare(value, operand));
  return (value) => typeof value === "string" && holds(compare(value, operand));
}

// The keys a criterion's matches are indexed under (search.js), or undefined when it needs a scan:
// an operator other than "=", a wildcard, a blank or an error code. A text such as "1/2" finds the
// date it reads as and the same text.
function criterionKeys(raw, ctx) {
  raw = single(raw);
  if (typeof raw === "number" || typeof raw === "boolean") return [keyOf(raw)];
  if (typeof raw !== "string") return undefined;
  const op = /^(<=|>=|<>|<|>|=)/.exec(raw)?.[0] ?? "";
  const rest = raw.slice(op.length);
  if ((op !== "" && op !== "=") || rest === "" || ERRORS.includes(rest.toUpperCase()) || /[*?~]/.test(rest)) return undefined;
  const number = criterionNumber(rest, ctx);
  if (number !== null) return NUMERIC.test(rest.trim()) ? [keyOf(number)] : [keyOf(number), keyOf(rest)];
  const upper = rest.toUpperCase();
  return [upper === "TRUE" || upper === "FALSE" ? upper === "TRUE" : keyOf(rest)];
}
const cellKeys = (value) => [keyOf(value), typeof value === "string" && NUMERIC.test(value.trim()) ? keyOf(Number(value.trim())) : undefined];

// The places of a line's values a criterion with these keys finds, in order.
function placesUnder(line, keys, test, ctx) {
  const lists = keys.map((key) => placesOf(line, "criteria", cellKeys, key, test, ctx));
  return lists.find(isError) ?? (lists.length === 1 ? lists[0] : lists.flat().sort((a, b) => a - b));
}

// COUNTIF, SUMIF and AVERAGEIF lifted on their criterion: the range is read once and indexed, and
// each criterion finds its cells from the index, or by a scan the budget pays for.
function liftedMatching(first, raw, test, ctx) {
  const cells = lineOf(first, "cells", () => {
    const out = [];
    for (let i = 0; i < first.innerHeight; i++) for (let j = 0; j < first.innerWidth; j++) out.push(first.get(i, j));
    return out;
  }, ctx);
  if (isError(cells)) return cells;
  const keys = criterionKeys(raw, ctx);
  const places = keys === undefined ? scanned(cells, test, ctx) : placesUnder(cells, keys, test, ctx);
  return isError(places) ? places : places.map((k) => [Math.floor(k / first.innerWidth), k % first.innerWidth]);
}

const cellsOf = (range) => () => {
  const out = [];
  for (let i = 0; i < range.innerHeight; i++) for (let j = 0; j < range.innerWidth; j++) out.push(range.get(i, j));
  return out;
};

// The cells where every pair holds, found through the shared index of the first criterion that has a
// key and tried against the others, or null when no range is shared.
function sharedMatching(pairs, tests, ctx) {
  for (let n = 0; n < tests.length; n++) {
    const keys = criterionKeys(pairs[2 * n + 1], ctx);
    if (keys === undefined) continue;
    const [range, test] = tests[n];
    const cells = ctx?.shared?.(range, "cells", cellsOf(range));
    if (cells?.indexes === undefined) continue;
    return placesUnder(cells, keys, test, ctx)
      .map((k) => [Math.floor(k / range.innerWidth), k % range.innerWidth])
      .filter(([i, j]) => tests.every(([other, holds], m) => m === n || holds(other.get(i, j))));
  }
  return null;
}

// The cells of `first` where every criterion pair holds: pairs is [range, criterion, ...]. Each
// range must have the shape of the first one. Returns a list of [i, j], or an error. Ranges on tabs of
// different sizes are read to the end of the longest, `target` (what is totalled) among them.
function matching(pairs, ctx, target = null) {
  if (pairs.length === 0 || pairs.length % 2 !== 0) return error("#N/A");
  // A range that is an error (a deleted tab's #REF!) is that error, never zero matches.
  for (let k = 0; k < pairs.length; k += 2) if (isError(pairs[k])) return pairs[k];
  const tests = [];
  const first = asRange(pairs[0]);
  for (let k = 0; k < pairs.length; k += 2) {
    const range = asRange(pairs[k]);
    if (range.height !== first.height || range.width !== first.width) return error("#VALUE!");
    const test = criterion(pairs[k + 1], ctx);
    if (isError(test)) return test;
    tests.push([range, test]);
  }
  const shared = ctx?.lifted === true ? null : sharedMatching(pairs, tests, ctx);
  const found = shared ?? (ctx?.lifted === true && tests.length === 1 ? liftedMatching(first, pairs[1], tests[0][1], ctx) : []);
  if (isError(found)) return found;
  const read = [...tests.map(([range]) => range), ...(isRange(target) ? [target] : [])];
  const innerHeight = Math.min(first.height, Math.max(...read.map((range) => range.innerHeight)));
  const innerWidth = Math.min(first.width, Math.max(...read.map((range) => range.innerWidth)));
  if (shared === null && !(ctx?.lifted === true && tests.length === 1)) {
    for (let i = 0; i < innerHeight; i++) {
      for (let j = 0; j < innerWidth; j++) {
        if (tests.every(([range, test]) => test(range.get(i, j)))) found.push([i, j]);
      }
    }
  }
  // The places past the tab's edge are blank in every range of the same shape.
  const outside = first.height * first.width - innerHeight * innerWidth;
  found.outside = outside > 0 && tests.every(([, test]) => test(null)) ? outside : 0;
  return found;
}

// The total and count of the numbers at these cells of `range`; an error there stops it.
function totalAt(range, cells) {
  let total = 0;
  let count = 0;
  for (const [i, j] of cells) {
    const value = range.get(i, j);
    if (isError(value)) return value;
    if (typeof value === "number") {
      total += value;
      count += 1;
    }
  }
  return { total: clean(total), count };
}

// The range totalled must have the criteria's shape. For SUMIF and AVERAGEIF the engine hands a sum
// range of another shape already stretched from its first cell, as Sheets does, with the stretched
// cells in its graph; SUMIFS and AVERAGEIFS show #VALUE! for one, as Sheets does.
const ifs = (target, pairs, average, ctx) => {
  const cells = matching(pairs, ctx, target);
  if (isError(cells)) return cells;
  if (isError(target)) return target;
  const totalled = asRange(target);
  const first = asRange(pairs[0]);
  if (totalled.height !== first.height || totalled.width !== first.width) return error("#VALUE!");
  const sum = totalAt(totalled, cells);
  if (isError(sum)) return sum;
  if (!average) return sum.total;
  return sum.count === 0 ? error("#DIV/0!") : clean(sum.total / sum.count);
};

// MAXIFS and MINIFS: the largest or smallest number in `target` where every criterion pair holds,
// or 0 when none does, as Sheets shows.
function extreme(args, pick, ctx) {
  if (args.length < 3 || args.length % 2 === 0) return error("#N/A");
  const cells = matching(args.slice(1), ctx, args[0]);
  if (isError(cells)) return cells;
  if (isError(args[0])) return args[0];
  const target = asRange(args[0]);
  const first = asRange(args[1]);
  if (target.height !== first.height || target.width !== first.width) return error("#VALUE!");
  let best = null;
  for (const [i, j] of cells) {
    const value = target.get(i, j);
    if (isError(value)) return value;
    if (typeof value === "number") best = best === null ? value : pick(best, value);
  }
  return best ?? 0;
}

// A reference in text, as INDIRECT reads it in the neutral (en-US) form: A1 or A1:B2, with a tab
// name before "!", quoted when it needs quotes. Returns { sheet, top, left, height, width } with
// 0-based indexes and the tab's name (null for the formula's own tab), or null.
const A1_TEXT = /^(?:(?:'((?:[^']|'')+)'|([A-Za-z0-9_.]+))!)?\$?([A-Za-z]{1,3})\$?(\d{1,7})(?::\$?([A-Za-z]{1,3})\$?(\d{1,7}))?$/;
const lettersAt = (letters) => [...letters.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
function referenceText(text) {
  const match = A1_TEXT.exec(text.trim());
  if (match === null) return null;
  const [, quoted, bare, c0, r0, c1 = c0, r1 = r0] = match;
  const rows = [Number(r0) - 1, Number(r1) - 1];
  const cols = [lettersAt(c0), lettersAt(c1)];
  if (rows[0] < 0 || rows[1] < 0) return null;
  return { sheet: quoted !== undefined ? quoted.replaceAll("''", "'") : bare ?? null, top: Math.min(...rows), left: Math.min(...cols), height: Math.abs(rows[1] - rows[0]) + 1, width: Math.abs(cols[1] - cols[0]) + 1 };
}

// AND and OR: booleans and numbers count, in a range text and blanks are left out, and a call with
// nothing to count is #VALUE!; a call with no arguments is #N/A.
function logical(args, all) {
  if (args.length === 0) return error("#N/A");
  let seen = 0;
  let result = all;
  const take = (value) => {
    seen += 1;
    const bool = typeof value === "number" ? value !== 0 : value;
    result = all ? result && bool : result || bool;
  };
  for (const arg of args) {
    if (isRange(arg)) {
      let failure = null;
      arg.forEach((value) => {
        if (failure !== null) return;
        if (isError(value)) failure = value;
        else if (typeof value === "number" || typeof value === "boolean") take(value);
      });
      if (failure !== null) return failure;
      continue;
    }
    const bool = toBool(arg);
    if (isError(bool)) return bool;
    take(bool);
  }
  return seen === 0 ? error("#VALUE!") : result;
}

const place = (pick, along) => ({
  areas: true,
  run(args, ctx) {
    if (args.length > 1) return error("#N/A");
    if (args.length === 0) return pick({ top: ctx.home.row, left: ctx.home.col, height: 1, width: 1 }) + 1;
    const [area] = args;
    if (isError(area)) return area;
    if (!isArea(area)) return error("#VALUE!");
    const count = ctx.lifted === true ? area[along] : 1;
    if (count === 1) return pick(area) + 1;
    const failure = refused(count, ctx);
    if (failure !== null) return failure;
    const list = Array.from({ length: count }, (_, k) => pick(area) + 1 + k);
    return arrayOf(along === "height" ? list.map((n) => [n]) : [list]);
  },
});

const size = (pick) => ({
  areas: true,
  run(args) {
    if (args.length !== 1) return error("#N/A");
    const [area] = args;
    if (isError(area)) return area;
    if (isArea(area)) return pick(area);
    return isRange(area) ? pick(area) : 1;
  },
});

const FUNCTIONS = new Map([
  ["SUM", { run: (args) => { const list = numbers(args); return isError(list) ? list : clean(list.reduce((a, b) => a + b, 0)); } }],
  ["AVERAGE", { run: (args) => { const list = numbers(args); return isError(list) ? list : list.length === 0 ? error("#DIV/0!") : clean(list.reduce((a, b) => a + b, 0) / list.length); } }],
  ["MIN", { run: (args) => { const list = numbers(args); return isError(list) ? list : list.length === 0 ? 0 : list.reduce((a, b) => (b < a ? b : a)); } }],
  ["MAX", { run: (args) => { const list = numbers(args); return isError(list) ? list : list.length === 0 ? 0 : list.reduce((a, b) => (b > a ? b : a)); } }],
  ["COUNT", { run: (args) => {
    let count = 0;
    for (const arg of args) {
      if (isRange(arg)) arg.forEach((value) => { if (typeof value === "number") count += 1; });
      else if (!isBlank(arg) && arg !== "" && !isError(arg) && !isError(toNumber(arg))) count += 1;
    }
    return count;
  } }],
  ["COUNTA", { run: (args) => {
    let count = 0;
    for (const arg of args) {
      if (isRange(arg)) arg.forEach((value) => { if (!isBlank(value)) count += 1; });
      else if (!isBlank(arg)) count += 1;
    }
    return count;
  } }],
  ["COUNTBLANK", { run: (args) => {
    if (args.length !== 1) return error("#N/A");
    if (isError(args[0])) return args[0];
    let count = 0;
    const range = asRange(args[0]);
    range.forEach((value) => { if (isBlank(value) || value === "") count += 1; });
    return count + range.outside;
  } }],
  ["PRODUCT", { run: (args) => { const list = numbers(args); return isError(list) ? list : list.length === 0 ? 0 : clean(list.reduce((a, b) => a * b, 1)); } }],
  ["SUMPRODUCT", { run: (args) => {
    if (args.length === 0) return error("#N/A");
    const ranges = args.map(asRange);
    const { height, width } = ranges[0];
    if (ranges.some((range) => range.height !== height || range.width !== width)) return error("#VALUE!");
    // Past the edge of every range's tab there is nothing to add.
    const innerHeight = Math.max(...ranges.map((range) => range.innerHeight));
    const innerWidth = Math.max(...ranges.map((range) => range.innerWidth));
    let total = 0;
    for (let i = 0; i < innerHeight; i++) {
      for (let j = 0; j < innerWidth; j++) {
        let product = 1;
        for (const range of ranges) {
          const value = range.get(i, j);
          if (isError(value)) return value;
          product *= typeof value === "number" ? value : 0;
        }
        total += product;
      }
    }
    return clean(total);
  } }],
  ["MEDIAN", { run: (args) => {
    const list = numbers(args);
    if (isError(list)) return list;
    if (list.length === 0) return error("#NUM!");
    list.sort((a, b) => a - b);
    const mid = list.length >> 1;
    return list.length % 2 === 1 ? list[mid] : clean((list[mid - 1] + list[mid]) / 2);
  } }],
  ["ROUND", fixed(2, (x, d) => roundTo(x, d, "near"), [undefined, 0])],
  ["ROUNDUP", fixed(2, (x, d) => roundTo(x, d, "up"), [undefined, 0])],
  ["ROUNDDOWN", fixed(2, (x, d) => roundTo(x, d, "down"), [undefined, 0])],
  ["INT", fixed(1, (x) => Math.floor(x), [undefined])],
  ["ABS", fixed(1, (x) => Math.abs(x), [undefined])],
  ["MOD", fixed(2, (a, b) => (b === 0 ? error("#DIV/0!") : clean(a - b * Math.floor(a / b))), [undefined, undefined])],
  ["POWER", fixed(2, (a, b) => (a === 0 && b < 0 ? error("#DIV/0!") : Number.isFinite(a ** b) ? a ** b : error("#NUM!")), [undefined, undefined])],
  ["SQRT", fixed(1, (x) => (x < 0 ? error("#NUM!") : Math.sqrt(x)), [undefined])],
  ["CEILING", fixed(2, (x, f) => (f === 0 ? 0 : x > 0 && f < 0 ? error("#NUM!") : clean(Math.ceil(clean(x / f)) * f)), [undefined, 1])],
  ["FLOOR", fixed(2, (x, f) => (f === 0 ? error("#DIV/0!") : x > 0 && f < 0 ? error("#NUM!") : clean(Math.floor(clean(x / f)) * f)), [undefined, 1])],
  ["SUMIF", { run: (args, ctx) => (args.length < 2 || args.length > 3 ? error("#N/A") : ifs(args[2] ?? args[0], [args[0], args[1]], false, ctx)) }],
  ["SUMIFS", { run: (args, ctx) => (args.length < 3 ? error("#N/A") : ifs(args[0], args.slice(1), false, ctx)) }],
  ["COUNTIF", { run: (args, ctx) => { if (args.length !== 2) return error("#N/A"); const cells = matching(args, ctx); return isError(cells) ? cells : cells.length + cells.outside; } }],
  ["COUNTIFS", { run: (args, ctx) => { const cells = matching(args, ctx); return isError(cells) ? cells : cells.length + cells.outside; } }],
  ["AVERAGEIF", { run: (args, ctx) => (args.length < 2 || args.length > 3 ? error("#N/A") : ifs(args[2] ?? args[0], [args[0], args[1]], true, ctx)) }],
  ["AVERAGEIFS", { run: (args, ctx) => (args.length < 3 ? error("#N/A") : ifs(args[0], args.slice(1), true, ctx)) }],
  ["IF", { run: (args) => {
    if (args.length < 2 || args.length > 3) return error("#N/A");
    const condition = toBool(args[0]);
    if (isError(condition)) return condition;
    return condition ? args[1] : args.length === 3 ? args[2] : false;
  } }],
  ["IFS", { run: (args) => {
    if (args.length === 0 || args.length % 2 !== 0) return error("#N/A");
    for (let k = 0; k < args.length; k += 2) {
      const condition = toBool(args[k]);
      if (isError(condition)) return condition;
      if (condition) return args[k + 1];
    }
    return error("#N/A");
  } }],
  ["AND", { run: (args) => logical(args, true) }],
  ["OR", { run: (args) => logical(args, false) }],
  ["NOT", { run: (args) => { if (args.length !== 1) return error("#N/A"); const bool = toBool(args[0]); return isError(bool) ? bool : !bool; } }],
  ["IFERROR", { run: (args) => (args.length < 1 || args.length > 2 ? error("#N/A") : isError(single(args[0])) ? args[1] ?? null : args[0]) }],
  ["IFNA", { run: (args) => { if (args.length !== 2) return error("#N/A"); const value = single(args[0]); return isError(value) && value.error === "#N/A" ? args[1] : args[0]; } }],
  ["SWITCH", { run: (args) => {
    if (args.length < 3) return error("#N/A");
    const subject = single(args[0]);
    if (isError(subject)) return subject;
    let k = 1;
    for (; k + 1 < args.length; k += 2) {
      const option = single(args[k]);
      if (isError(option)) return option;
      if (typeof option === typeof subject && compare(subject, option) === 0) return args[k + 1];
    }
    return k < args.length ? args[k] : error("#N/A");
  } }],
  ["ISBLANK", { run: (args) => (args.length !== 1 ? error("#N/A") : isBlank(single(args[0]))) }],
  ["ISNUMBER", { run: (args) => (args.length !== 1 ? error("#N/A") : typeof single(args[0]) === "number") }],
  ["ISTEXT", { run: (args) => (args.length !== 1 ? error("#N/A") : typeof single(args[0]) === "string") }],
  ["ISERROR", { run: (args) => (args.length !== 1 ? error("#N/A") : isError(single(args[0]))) }],
  ["ISNA", { run: (args) => { if (args.length !== 1) return error("#N/A"); const value = single(args[0]); return isError(value) && value.error === "#N/A"; } }],
  ["ISEVEN", fixed(1, (x) => Math.trunc(x) % 2 === 0, [undefined])],
  ["ISODD", fixed(1, (x) => Math.abs(Math.trunc(x) % 2) === 1, [undefined])],
  ["NA", { run: (args) => error("#N/A") }],
  ["MAXIFS", { run: (args, ctx) => extreme(args, Math.max, ctx) }],
  ["MINIFS", { run: (args, ctx) => extreme(args, Math.min, ctx) }],
  ["ISFORMULA", { run: (args, ctx) => {
    if (args.length !== 1) return error("#N/A");
    const [ref] = args;
    if (isError(ref)) return ref;
    return isRange(ref) && typeof ref.sheet === "string" ? ctx.formulaAt(ref.sheet, ref.top, ref.left) : error("#N/A");
  } }],
  ["OFFSET", { dynamic: true, run: (args, ctx) => {
    if (args.length < 3 || args.length > 5) return error("#N/A");
    const [ref] = args;
    if (isError(ref)) return ref;
    if (!isRange(ref) || typeof ref.sheet !== "string") return error("#VALUE!");
    const list = numberArgs(args.slice(1), 4, [undefined, undefined, ref.height, ref.width]);
    if (isError(list)) return list;
    const [rows, cols, height, width] = list.map(Math.trunc);
    return ctx.cells(ref.sheet, ref.top + rows, ref.left + cols, height, width);
  } }],
  ["INDIRECT", { dynamic: true, run: (args, ctx) => {
    if (args.length < 1 || args.length > 2) return error("#N/A");
    const text = single(args[0]);
    if (isError(text)) return text;
    if (args.length === 2) {
      const a1 = toBool(single(args[1]));
      if (isError(a1)) return a1;
      if (a1 === false) return error("#REF!");
    }
    const place = typeof text === "string" ? referenceText(text) : null;
    if (place === null) return error("#REF!");
    const sheet = place.sheet === null ? ctx.sheet : ctx.sheetNamed(place.sheet);
    return sheet === null ? error("#REF!") : ctx.cells(sheet, place.top, place.left, place.height, place.width);
  } }],
  ["ROW", place((area) => area.top, "height")],
  ["COLUMN", place((area) => area.left, "width")],
  ["ROWS", size((area) => area.height)],
  ["COLUMNS", size((area) => area.width)],
  ["RAND", { volatile: true, run: (args, ctx) => (args.length > 0 ? error("#N/A") : ctx.random()) }],
  ["RANDBETWEEN", { volatile: true, run: (args, ctx) => {
    if (args.length !== 2) return error("#N/A");
    const list = numberArgs(args, 2);
    if (isError(list)) return list;
    const low = Math.ceil(list[0]);
    const high = Math.floor(list[1]);
    return low > high ? error("#NUM!") : low + Math.floor(ctx.random() * (high - low + 1));
  } }],
  ...LOOKUP_FUNCTIONS,
  ...TEXT_FUNCTIONS,
  ...DATE_FUNCTIONS,
  ...ARRAY_FUNCTIONS,
]);

// SUBTOTAL's codes: 1 to 11, and 101 to 111 that in Sheets also skip hidden rows (a sheet here has
// none to skip).
const SUBTOTALS = [null, "AVERAGE", "COUNT", "COUNTA", "MAX", "MIN", "PRODUCT", "STDEV", "STDEVP", "SUM", "VAR", "VARP"];
// A range as SUBTOTAL reads it: a cell holding its own SUBTOTAL is blank, so a grand total over
// subtotalled rows counts each value once, as in Sheets.
function withoutSubtotals(range, shownOnly) {
  const skips = (i, j) => range.subtotal(i, j) || (shownOnly && range.hiddenRow(i));
  return {
    ...range,
    get: (i, j) => (skips(i, j) ? null : range.get(i, j)),
    forEach: (visit) => range.forEach((value, i, j) => visit(skips(i, j) ? null : value, i, j)),
  };
}

FUNCTIONS.set("SUBTOTAL", { run: (args, ctx) => {
  if (args.length < 2) return error("#N/A");
  const code = toNumber(single(args[0]));
  if (isError(code)) return code;
  const skip = (range) => (isRange(range) && range.subtotal ? withoutSubtotals(range, code > 100) : range);
  const name = SUBTOTALS[Math.trunc(code) % 100];
  const fn = name ? lookupFunction(name) : null;
  if (Math.trunc(code) > 111 || fn === null) return error("#VALUE!");
  return fn.run(args.slice(1).map(skip), ctx);
} });

// The names SUBTOTAL's codes call, so a formula with SUBTOTAL counts them among its calls.
export const SUBTOTAL_NAMES = SUBTOTALS.filter((name) => name !== null);
export const subtotalName = (code) => SUBTOTALS[Math.trunc(code) % 100] ?? null;

// Functions added after load, such as the extended pack: a name the core has cannot be replaced.
// Listeners hear the names that arrived or left, so an engine computes the formulas calling them.
const added = new Map();
const listeners = new Set();

export const lookupFunction = (name) => {
  const key = name.toUpperCase();
  return FUNCTIONS.get(key) ?? added.get(key) ?? null;
};

// Adds `[name, { run, volatile? }]` entries and returns what removes them.
export function addFunctions(entries) {
  const names = [];
  for (const [name, spec] of entries) {
    const key = String(name).toUpperCase();
    if (FUNCTIONS.has(key) || added.has(key) || typeof spec?.run !== "function") continue;
    added.set(key, { run: spec.run, volatile: spec.volatile === true });
    names.push(key);
  }
  const tell = () => {
    if (names.length > 0) for (const listen of [...listeners]) listen(names);
  };
  tell();
  return () => {
    for (const key of names) added.delete(key);
    tell();
  };
}

export const isAddedFunction = (name) => added.has(name.toUpperCase());

export const onFunctionsAdded = (listen) => {
  listeners.add(listen);
  return () => listeners.delete(listen);
};

export const functionNames = () => [...FUNCTIONS.keys()];

