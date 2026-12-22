// A lifted call (ARRAYFORMULA or FILTER over VLOOKUP, HLOOKUP, MATCH, XLOOKUP or COUNTIF, SUMIF
// and AVERAGEIF on their criterion) runs once per key against the same range. That range is read
// once per call, and kept with an index of its values, so N keys against M values cost about N + M
// where a scan per key cost N * M. The engine's budget (`ctx.spend`) pays for every value read
// and every place tried, so a search the index cannot answer (a wildcard, a nearest match, a "<"
// criterion) still counts each scan and stops at the budget with #NUM!.

import { compare, error } from "./values.js";

const OVER = error("#NUM!", "workbook-size");
const ASCII = /^[\x00-\x7f]*$/;

// Text as a search without case compares it: each character as the lower case of its upper case,
// so "ſ" and "s", "ẞ" and "ß", and a final "ς" and "σ" fall together, as a case-blind pattern
// matches them. Places that fall together are tried with the search's own test.
export function fold(text) {
  if (ASCII.test(text)) return text.toLowerCase();
  let out = "";
  for (const ch of text) {
    const upper = ch.toUpperCase();
    out += [...upper].length === 1 ? upper.toLowerCase() : ch.toLowerCase();
  }
  return out;
}

// The key a value is indexed under: a number at the 15 digits `compare` reads, a boolean as it is,
// text folded; undefined for a blank or an error, which no indexed search finds.
export const keyOf = (value) => (typeof value === "number" ? Number(value.toPrecision(15)) : typeof value === "boolean" ? value : typeof value === "string" ? `s${fold(value)}` : undefined);

const spent = (ctx, cells) => ctx?.spend?.(cells) !== false;
const lines = new WeakMap();

// The values `read()` gives for `range`, read once per lifted call and paid for once, as
// { values, lifted: true }; outside a lifted call, where one scan costs less than an index, the
// values as { values }. A refused read is the budget's #NUM!.
export function lineOf(range, tag, read, ctx) {
  if (ctx?.lifted !== true) return ctx?.shared?.(range, tag, read) ?? { values: read() };
  let tags = lines.get(range);
  if (tags === undefined) lines.set(range, (tags = new Map()));
  let line = tags.get(tag);
  if (line === undefined) {
    const values = read();
    line = values === null ? { values } : spent(ctx, values.length) ? { values, lifted: true, indexes: new Map() } : OVER;
    tags.set(tag, line);
  }
  return line;
}

// The searched ranges of one recalculation, kept from their third reader on: every VLOOKUP and
// COUNTIF down a column reads one list and one index instead of scanning the range again. Two
// readers scan, because IF(ISNA(VLOOKUP(...)),"",VLOOKUP(...)) over a range of its own in every row
// would build an index per row for one search each.
// `stampOf(range)` changes when a result is written into the range, and then its readers scan as
// before. Together the lists hold `limit` values: past it the ones used longest ago go, and their
// readers scan, so a range of its own in every row does not add up to a gigabyte.
export function keptLines(stampOf, limit = 500000) {
  const seen = new Map();
  const held = new Map();
  let size = 0;
  const drop = (key) => {
    if (!held.has(key)) return;
    size -= held.get(key).values?.length ?? 0;
    held.delete(key);
    seen.get(key).spoiled = true;
  };
  return {
    // The kept list of this range, or null when the caller scans.
    shared(range, tag, read) {
      if (range.sheet === undefined || range.height * range.width < 64) return null;
      const key = `${range.sheet}\u0000${range.top},${range.left},${range.height},${range.width}\u0000${tag}`;
      const stamp = stampOf(range);
      const before = seen.get(key);
      if (before === undefined || before.stamp !== stamp) {
        drop(key);
        seen.set(key, { stamp, spoiled: before !== undefined, readers: 1 });
        return null;
      }
      before.readers += 1;
      if (before.spoiled || before.readers < 3) return null;
      let line = held.get(key);
      if (line === undefined) {
        const values = read();
        line = values === null ? { values } : { values, lifted: true, free: true, indexes: new Map() };
        size += values?.length ?? 0;
      }
      held.delete(key);
      held.set(key, line);
      for (const oldest of held.keys()) {
        if (size <= limit) break;
        drop(oldest);
      }
      return line;
    },
    clear() {
      seen.clear();
      held.clear();
      size = 0;
    },
  };
}

// Every value's places by key, built once per line: `keys(value)` names the keys a value is found
// under.
function indexOf(line, name, keys) {
  let index = line.indexes.get(name);
  if (index === undefined) {
    index = new Map();
    line.values.forEach((value, k) => {
      for (const key of keys(value)) {
        if (key === undefined) continue;
        const places = index.get(key);
        if (places === undefined) index.set(key, [k]);
        else if (places.at(-1) !== k) places.push(k);
      }
    });
    line.indexes.set(name, index);
  }
  return index;
}

// The places of a lifted line's values under `key` that pass `test`, in order (the first one only
// with `first`, the last with `last`), paid for by the places tried; the budget's #NUM! past it.
export function placesOf(line, name, keys, key, test, ctx, { first = false, last = false } = {}) {
  const places = indexOf(line, name, keys).get(key) ?? [];
  const found = [];
  let tried = 0;
  for (let n = 0; n < places.length; n++) {
    const k = places[last ? places.length - 1 - n : n];
    tried += 1;
    if (!test(line.values[k])) continue;
    found.push(k);
    if (first || last) break;
  }
  return line.free === true || spent(ctx, tried) ? found : OVER;
}

// The places of a line's values that pass `test`, in order, with the scan paid for when the line
// was read for a lifted call.
export function scanned(line, test, ctx, { first = false, last = false } = {}) {
  if (line.lifted === true && line.free !== true && !spent(ctx, line.values.length)) return OVER;
  const found = [];
  const { values } = line;
  for (let n = 0; n < values.length; n++) {
    const k = last ? values.length - 1 - n : n;
    if (!test(values[k])) continue;
    found.push(k);
    if (first || last) break;
  }
  return found;
}

// A sorted search over a lifted line: mode 1 keeps the last place of the key's kind before the
// first value of that kind past the key, mode -1 before the first value under it, as the scan in
// lookup.js does. The running largest (or smallest) of those values never turns back, so the first
// place past the key is a binary search over it, and the answer is the same on unsorted data too.
export function sortedPlace(line, key, kind, mode) {
  const want = kind(key);
  const name = `sorted${String(want)}${mode}`;
  let run = line.indexes.get(name);
  if (run === undefined) {
    run = { at: [], edge: [] };
    line.values.forEach((value, k) => {
      if (kind(value) !== want) return;
      const before = run.edge.at(-1);
      const turns = before !== undefined && (mode === 1 ? compare(value, before) <= 0 : compare(value, before) >= 0);
      run.edge.push(turns ? before : value);
      run.at.push(k);
    });
    line.indexes.set(name, run);
  }
  let low = 0;
  let high = run.edge.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    const diff = compare(run.edge[middle], key);
    if (mode === 1 ? diff > 0 : diff < 0) high = middle;
    else low = middle + 1;
  }
  return low === 0 ? -1 : run.at[low - 1];
}
