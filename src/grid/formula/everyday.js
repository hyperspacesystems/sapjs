// Everyday functions of the extended pack: time parts, text tests and building, and what a value
// is. Stateless, like the rest of the pack: each reads its arguments with the core's rules.

import { clock } from "../dates.js";
import { numberArgs } from "./args.js";
import { error, isError, isRange, single, toNumber, toText } from "./values.js";

// The longest text a function builds, and the longest pattern and text REGEXMATCH reads.
const MAX_TEXT = 50000;
const MAX_PATTERN = 500;
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
// Sheets matches with RE2, which has no look-behind and no back reference; a pattern that uses
// them is refused here as Sheets refuses it.
const NOT_RE2 = /\(\?<[=!]|\\[1-9]|\\k</;

// Whether a pattern repeats, a varying number of times, a group that itself repeats a part a varying
// number of times, such as ([a-z]+ ?)+: JavaScript's matcher tries every way to split the text
// between the two repeats, so a text that does not match takes time doubling with each character.
// Sheets matches with RE2, which runs in linear time; here such a pattern is refused.
function repeatsRepeat(source) {
  const open = [];
  let group = null;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    let varies = ch === "*" || ch === "+";
    if (ch === "{") {
      const count = /^\{(\d*)(,?)(\d*)\}/.exec(source.slice(i));
      if (count !== null) {
        const min = Number(count[1] || 0);
        const max = count[2] === "" ? min : count[3] === "" ? Infinity : Number(count[3]);
        varies = max > 1 && max > min;
        i += count[0].length - 1;
      }
    }
    if (varies) {
      if (group === true) return true;
      if (open.length > 0) open[open.length - 1] = true;
      group = null;
    } else if (ch === "(") {
      open.push(false);
      group = null;
    } else if (ch === ")") {
      group = open.pop() ?? false;
      if (group && open.length > 0) open[open.length - 1] = true;
    } else {
      if (ch === "\\") i += 1;
      else if (ch === "[") {
        i += source[i + 1] === "^" ? 2 : 1;
        while (i < source.length && source[i] !== "]") i += source[i] === "\\" ? 2 : 1;
      }
      group = null;
    }
  }
  return false;
}

const one = (count, body) => ({
  run(args) {
    if (args.length !== count) return error("#N/A");
    return body(...args.map(single));
  },
});

// A time argument: a number, or a text a person could type into a cell as a time or as a date with
// a time ("14:30", "2:30 PM"), read in the file's region. A formula with no engine reads only numbers.
function timeArg(value, ctx) {
  const number = toNumber(value);
  if (!isError(number) || typeof value !== "string") return number;
  return ctx?.time?.(value) ?? error("#VALUE!");
}

const part = (pick) => ({
  run(args, ctx) {
    if (args.length !== 1) return error("#N/A");
    const number = timeArg(single(args[0]), ctx);
    if (isError(number)) return number;
    return number < 0 ? error("#NUM!") : pick(clock(number));
  },
});

// The time of day a text names, as a fraction of a day; a text that names no time or date, and any
// value that is not text, is #VALUE!, as in Sheets.
function timeValue(args, ctx) {
  if (args.length !== 1) return error("#N/A");
  const value = single(args[0]);
  if (isError(value)) return value;
  const read = typeof value === "string" ? ctx?.time?.(value) ?? null : null;
  return read === null ? error("#VALUE!") : read - Math.floor(read);
}

function numberValue(args) {
  if (args.length < 1 || args.length > 3) return error("#N/A");
  const parts = args.map((arg) => toText(single(arg)));
  const failure = parts.find(isError);
  if (failure) return failure;
  const [text, point = ".", group = ","] = parts;
  if (point === "" || point[0] === group[0]) return error("#VALUE!");
  let body = text.replace(/\s/g, "");
  let percents = 0;
  while (body.endsWith("%")) {
    percents += 1;
    body = body.slice(0, -1);
  }
  if (group !== "") body = body.split(group[0]).join("");
  body = body.split(point[0]).join(".");
  if (body === "") return 0;
  return NUMBER.test(body) ? Number(body) / 100 ** percents : error("#VALUE!");
}

function regexMatch(text, pattern) {
  const subject = toText(text);
  if (isError(subject)) return subject;
  let source = toText(pattern);
  if (isError(source)) return source;
  let flags = "u";
  if (source.startsWith("(?i)")) {
    source = source.slice(4);
    flags += "i";
  }
  if (source.length > MAX_PATTERN || subject.length > MAX_TEXT || NOT_RE2.test(source)) return error("#REF!");
  if (repeatsRepeat(source)) return error("#VALUE!", "regex-repeat");
  let expression;
  try {
    expression = new RegExp(source, flags);
  } catch {
    return error("#REF!");
  }
  return expression.test(subject);
}

export const EVERYDAY = [
  ["TIME", { run(args) {
    if (args.length !== 3) return error("#N/A");
    const list = numberArgs(args, 3);
    if (isError(list)) return list;
    const [h, m, s] = list.map(Math.trunc);
    const seconds = h * 3600 + m * 60 + s;
    return seconds < 0 ? error("#NUM!") : (seconds % 86400) / 86400;
  } }],
  ["HOUR", part((c) => c.h)],
  ["MINUTE", part((c) => c.m)],
  ["SECOND", part((c) => c.s)],
  ["TIMEVALUE", { run: timeValue }],
  ["EXACT", one(2, (a, b) => {
    const left = toText(a);
    if (isError(left)) return left;
    const right = toText(b);
    return isError(right) ? right : left === right;
  })],
  ["CHAR", one(1, (value) => {
    const number = toNumber(value);
    if (isError(number)) return number;
    const code = Math.trunc(number);
    return code < 1 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? error("#VALUE!") : String.fromCodePoint(code);
  })],
  ["REPT", one(2, (text, times) => {
    const unit = toText(text);
    if (isError(unit)) return unit;
    const number = toNumber(times);
    if (isError(number)) return number;
    const count = Math.trunc(number);
    return count < 0 || unit.length * count > MAX_TEXT ? error("#VALUE!") : unit.repeat(count);
  })],
  ["NUMBERVALUE", { run: numberValue }],
  ["ISLOGICAL", one(1, (value) => typeof value === "boolean")],
  ["TYPE", { run(args) {
    if (args.length !== 1) return error("#N/A");
    const [arg] = args;
    if (isRange(arg) && (arg.height > 1 || arg.width > 1)) return 64;
    const value = single(arg);
    return isError(value) ? 16 : typeof value === "boolean" ? 4 : typeof value === "string" ? 2 : 1;
  } }],
  ["REGEXMATCH", one(2, regexMatch)],
];
