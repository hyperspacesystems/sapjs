// The values a formula works with: a number, a text, true or false, null for a blank, an error
// `{ error: code }` (with a `reason` only where the engine names one, such as a cycle), and a range
// (`isRange`) that only a function takes whole. Coercion follows Google Sheets; a text that is not a
// number never silently becomes 0.

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

// A character as a match without case compares it: the lower case of its upper case, so "ſ" and "s",
// "ẞ" and "ß", and a final "ς" and "σ" fall together.
export const foldChar = (ch) => {
  if (ch <= "\x7f") return ch.toLowerCase();
  if (ch === "ı") return ch;
  const upper = ch.toUpperCase();
  return [...upper].length === 1 ? upper.toLowerCase() : ch.toLowerCase();
};

export const ERRORS = ["#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A", "#ERROR!"];

export const error = (code, reason) => (reason === undefined ? { error: code } : { error: code, reason });

export const isError = (value) => value !== null && typeof value === "object" && typeof value.error === "string";

export const isBlank = (value) => value === null || value === undefined;

export const isRange = (value) => value !== null && typeof value === "object" && value.isRange === true;

// A number, or #VALUE! for a text that is not one. A blank and the empty text are 0, true is 1; a
// text of only spaces is not a number, as in Sheets.
export function toNumber(value) {
  if (isError(value)) return value;
  if (isRange(value)) return value.height === 1 && value.width === 1 ? toNumber(value.get(0, 0)) : error("#VALUE!");
  if (isBlank(value)) return 0;
  if (typeof value === "number") return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value === "") return 0;
  const text = value.trim();
  if (text !== "" && NUMBER.test(text)) return Number(text);
  return error("#VALUE!");
}

export function toText(value) {
  if (isError(value)) return value;
  if (isRange(value)) return value.height === 1 && value.width === 1 ? toText(value.get(0, 0)) : error("#VALUE!");
  if (isBlank(value)) return "";
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  return numberText(value);
}

export function toBool(value) {
  if (isError(value)) return value;
  if (isRange(value)) return value.height === 1 && value.width === 1 ? toBool(value.get(0, 0)) : error("#VALUE!");
  if (isBlank(value)) return false;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const text = value.trim().toUpperCase();
  if (text === "TRUE") return true;
  if (text === "FALSE") return false;
  return error("#VALUE!");
}

// A single value from a range that stands where one value goes (an operand, an argument): its only
// cell, else #VALUE!. A formula's own range result is an array the engine fills before this runs.
export const single = (value) => (isRange(value) ? (value.height === 1 && value.width === 1 ? value.get(0, 0) : error("#VALUE!")) : value);

// A number as a formula's text shows it: up to 15 significant digits, no exponent below 1e21.
export function numberText(value) {
  if (!Number.isFinite(value)) return "#NUM!";
  if (Object.is(value, -0) || value === 0) return "0";
  return String(Number(value.toPrecision(15)));
}

// A blank takes the kind of the value it is compared with.
const blankAs = (other) => (typeof other === "string" ? "" : typeof other === "boolean" ? false : 0);

const rank = (value) => (typeof value === "number" ? 0 : typeof value === "string" ? 1 : 2);

// Negative when left sorts before right. Text compares without case; numbers sort before text and
// text before booleans, as in Sheets.
export function compare(left, right) {
  left = single(left);
  right = single(right);
  if (isError(left)) return left;
  if (isError(right)) return right;
  const a = isBlank(left) ? blankAs(right) : left;
  const b = isBlank(right) ? blankAs(left) : right;
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  // Numbers compare at 15 significant digits, as SUM rounds and Sheets compares: 0.1+0.2 = 0.3.
  if (ra === 0) return Number(a.toPrecision(15)) - Number(b.toPrecision(15));
  if (ra === 1) {
    const la = a.toLowerCase();
    const lb = b.toLowerCase();
    return la < lb ? -1 : la > lb ? 1 : 0;
  }
  return (a ? 1 : 0) - (b ? 1 : 0);
}

// A number that left the finite range is #NUM!, as Sheets shows it.
export const finite = (value) => (typeof value === "number" && !Number.isFinite(value) ? error("#NUM!") : value);

// A sum or difference smaller than the rounding noise of its operands is 0, as Sheets shows
// =0.1+0.2-0.3.
const cancel = (out, a, b) => (out !== 0 && Math.abs(out) < Math.max(Math.abs(a), Math.abs(b)) * 1e-15 ? 0 : out);

// The longest text a formula may make, as in Sheets: checked before the text is built, because a few
// chained SUBSTITUTE calls otherwise ask for more memory than the process has, which ends it.
export const MAX_TEXT = 50000;
export const tooLong = (length) => (length > MAX_TEXT ? error("#VALUE!") : null);

function arithmetic(op, left, right) {
  const a = toNumber(left);
  if (isError(a)) return a;
  const b = toNumber(right);
  if (isError(b)) return b;
  switch (op) {
    case "+":
      return finite(cancel(a + b, a, b));
    case "-":
      return finite(cancel(a - b, a, b));
    case "*":
      return finite(a * b);
    case "/":
      return b === 0 ? error("#DIV/0!") : finite(a / b);
    case "^":
      return a === 0 && b < 0 ? error("#NUM!") : finite(Math.pow(a, b));
    default:
      return error("#VALUE!");
  }
}

function concatenate(left, right) {
  const a = toText(left);
  if (isError(a)) return a;
  const b = toText(right);
  if (isError(b)) return b;
  return tooLong(a.length + b.length) ?? a + b;
}

function comparison(op, left, right) {
  const diff = compare(left, right);
  if (isError(diff)) return diff;
  switch (op) {
    case "=":
      return diff === 0;
    case "<>":
      return diff !== 0;
    case "<":
      return diff < 0;
    case ">":
      return diff > 0;
    case "<=":
      return diff <= 0;
    case ">=":
      return diff >= 0;
    default:
      return error("#VALUE!");
  }
}

export function applyBinary(op, left, right) {
  if (op === "&") return concatenate(left, right);
  if (op === "+" || op === "-" || op === "*" || op === "/" || op === "^") return arithmetic(op, left, right);
  return comparison(op, left, right);
}

export function negate(value) {
  const number = toNumber(value);
  return isError(number) ? number : -number;
}

export function percent(value) {
  const number = toNumber(value);
  return isError(number) ? number : number / 100;
}

// The same value: errors by code and reason, numbers by Object.is.
export const sameValue = (left, right) =>
  Object.is(left, right) || (isError(left) && isError(right) && left.error === right.error && left.reason === right.reason);

// An array a function returns: rows of values, read as a range is.
export function arrayOf(rows) {
  const height = rows.length;
  const width = height === 0 ? 0 : rows[0].length;
  return {
    isRange: true,
    height,
    width,
    innerHeight: height,
    innerWidth: width,
    outside: 0,
    top: 0,
    left: 0,
    get: (i, j) => (i < height && j < width ? rows[i][j] ?? null : null),
    subtotal: () => false,
    hiddenRow: () => false,
    forEach(visit) {
      for (let i = 0; i < height; i++) for (let j = 0; j < width; j++) visit(rows[i][j] ?? null, i, j);
    },
  };
}

// The rows of a range or value, each a list of its values.
export function rowsOf(value) {
  const range = asRange(value);
  return Array.from({ length: range.height }, (_, i) => Array.from({ length: range.width }, (_, j) => range.get(i, j)));
}

// A value as a range of one cell, so a function that walks ranges takes a plain value too.
export const asRange = (value) =>
  isRange(value) ? value : { isRange: true, height: 1, width: 1, innerHeight: 1, innerWidth: 1, outside: 0, get: () => value, forEach: (visit) => visit(value, 0, 0) };

// Wildcards in a criterion or a SEARCH: * any run, ? one character, ~ takes the next one as it is.
// The pattern as the pieces between its stars, each a list of folded characters with null for ?, and
// as `word` when it has no ?.
function piecesOf(pattern) {
  const pieces = [[]];
  const chars = Array.from(pattern);
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] === "~" && i + 1 < chars.length) pieces.at(-1).push(foldChar(chars[++i]));
    else if (chars[i] === "*") pieces.push([]);
    else pieces.at(-1).push(chars[i] === "?" ? null : foldChar(chars[i]));
  }
  for (const piece of pieces) piece.word = piece.includes(null) ? null : piece.join("");
  return pieces;
}

// A text's folded characters: a string when each is one unit, which the string's own searches read
// fastest, or a list.
const ASCII = /^[\x00-\x7f]*$/;
const foldedText = (text) => (ASCII.test(text) ? text.toLowerCase() : Array.from(text, foldChar));

function sits(piece, text, at) {
  if (at < 0 || at + piece.length > text.length) return false;
  if (piece.word !== null && typeof text === "string") return text.startsWith(piece.word, at);
  for (let k = 0; k < piece.length; k++) if (piece[k] !== null && piece[k] !== text[at + k]) return false;
  return true;
}

function next(piece, text, from, end) {
  if (piece.word !== null && typeof text === "string") {
    const at = text.indexOf(piece.word, from);
    return at === -1 || at + piece.length > end ? -1 : at;
  }
  for (let at = from; at + piece.length <= end; at++) if (sits(piece, text, at)) return at;
  return -1;
}

// The first place at or after `from` where the pattern matches, in characters, or -1. Each piece
// takes its first place after the one before it, so the work grows with the text, never with the
// ways its stars could divide it.
export function wildcardAt(pattern, text, from = 0) {
  const [first, ...rest] = piecesOf(pattern);
  const chars = foldedText(text);
  const start = next(first, chars, from, chars.length);
  if (start === -1) return -1;
  let at = start + first.length;
  for (const piece of rest) {
    at = next(piece, chars, at, chars.length);
    if (at === -1) return -1;
    at += piece.length;
  }
  return start;
}

// A test of whole texts against a pattern.
export function wildcard(pattern) {
  const pieces = piecesOf(pattern);
  const first = pieces[0];
  const last = pieces.at(-1);
  return {
    test(value) {
      const text = foldedText(value);
      if (pieces.length === 1) return text.length === first.length && sits(first, text, 0);
      if (!sits(first, text, 0)) return false;
      const end = text.length - last.length;
      let at = first.length;
      for (const piece of pieces.slice(1, -1)) {
        at = next(piece, text, at, end);
        if (at === -1) return false;
        at += piece.length;
      }
      return at <= end && sits(last, text, end);
    },
  };
}
