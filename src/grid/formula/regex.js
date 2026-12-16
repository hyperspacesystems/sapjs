// The pattern functions, matched by RE2 as Google Sheets matches them: re2js is a port of RE2,
// which runs in time linear in the text, so no pattern can hold a page or a room host for minutes.
// Sheets reads text only (a number is #VALUE!), has no look-behind, back reference or \p{...}
// class, and gives #REF! for a pattern it cannot read. The matcher is larger than the rest of the
// pack together, so these functions are a plugin of their own (src/plugins/grid-regex.js), which a
// sheet loads only when a formula calls one of them.

import { RE2JS } from "re2js";
import { arrayOf, error, isError, isRange, single } from "./values.js";

// The longest pattern a function reads, and the longest text it reads or builds.
const MAX_PATTERN = 500;
const MAX_TEXT = 50000;

function textArg(value) {
  if (isError(value)) return value;
  if (value === null || value === undefined) return "";
  if (typeof value !== "string" || value.length > MAX_TEXT) return error("#VALUE!");
  return value;
}

function compile(value) {
  const source = textArg(value);
  if (isError(source)) return source;
  if (source.length > MAX_PATTERN) return error("#REF!");
  try {
    return RE2JS.compile(source, RE2JS.DISABLE_UNICODE_GROUPS);
  } catch {
    return error("#REF!");
  }
}

// A call of `count` arguments, each one value: the subject, the pattern compiled, then the rest.
const call = (count, body) => ({
  run(args) {
    if (args.length !== count) return error("#N/A");
    const values = args.map((arg) => (isRange(arg) ? single(arg) : arg));
    const subject = textArg(values[0]);
    if (isError(subject)) return subject;
    const pattern = compile(values[1]);
    if (isError(pattern)) return pattern;
    return body(subject, pattern, ...values.slice(2));
  },
});

// The first match, or its groups when the pattern has some: several groups fill a row.
function extract(subject, pattern) {
  const found = pattern.matcher(subject);
  if (!found.find()) return error("#N/A");
  const count = found.groupCount();
  if (count === 0) return found.group();
  const groups = Array.from({ length: count }, (_, i) => found.group(i + 1) ?? "");
  return count === 1 ? groups[0] : arrayOf([groups]);
}

// Every match replaced; in the replacement $0 is the match and $1 to $9 its groups.
function replace(subject, pattern, replacement) {
  const text = textArg(replacement === null || typeof replacement !== "number" ? replacement : String(replacement));
  if (isError(text)) return text;
  const count = pattern.groupCount();
  const out = pattern.matcher(subject).replaceAll((...parts) => text.replace(/\$(\d)/g, (whole, digit) => (Number(digit) <= count ? parts[Number(digit)] ?? "" : whole)));
  return out.length > MAX_TEXT ? error("#VALUE!") : out;
}

export const REGEX = [
  ["REGEXMATCH", call(2, (subject, pattern) => pattern.matcher(subject).find())],
  ["REGEXEXTRACT", call(2, extract)],
  ["REGEXREPLACE", call(3, replace)],
];
