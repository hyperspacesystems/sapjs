// Everyday functions of the extended pack: time parts, text tests and building, and what a value
// is. Stateless, like the rest of the pack: each reads its arguments with the core's rules.

import { clock } from "../dates.js";
import { numberArgs } from "./args.js";
import { error, isError, isRange, single, toNumber, toText } from "./values.js";

// The longest text a function builds.
const MAX_TEXT = 50000;
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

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
];
