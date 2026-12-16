// Samples for the room codec's laws (check-codec.js): a two-tab workbook the codec's own actions can
// reach, and actions on it. Most actions come from the grid fuzzer's generator (test/grid/support/
// gen-actions.js) on the tab they are aimed at; the rest are tab actions, sorts and reverts of
// earlier actions, taken in any order so a revert meets a coworker's later change.
//
// The actions are worked out on a copy of the document in order, as checkCodec applies them. An
// action the reducer refuses for a reason its needs do not say is left out and counted under its
// refusal code, but only for the codes RESIDUAL names: any other such refusal stays in the list,
// and checkCodec reports it as a broken C8.

import { sheetCodec as codec } from "../../../src/grid/room-codec.js";
import { modelBacking } from "../../../src/grid/backing-model.js";
import { gridModel } from "../../../src/grid/codec/read.js";
import { tableHtml } from "../../../src/grid/codec/write.js";
import { keyBetween, keysBetween } from "../../../src/grid/codec/order-keys.js";
import { genAction } from "../../grid/support/gen-actions.js";

// Reducer refusals the codec's needs cannot name (the plan's Deferred list says why each is
// left): an insert whose cells land inside a merge, a record landing among frozen rows, a merge
// that an insert would grow across the frozen line, and a batch whose later part meets what an
// earlier part made.
export const RESIDUAL = new Set(["covered_cell", "bad_action", "merge_cut", "merge_stale", "exists", "merge_overlap"]);
// A batch's later part can name a row or column its earlier part deletes; the needs name only what
// the batch needs from the document, so that refusal is left out for a batch alone.
const BATCH_RESIDUAL = new Set(["missing_row", "missing_col"]);

export const tally = new Map();
const count = (key) => tally.set(key, (tally.get(key) ?? 0) + 1);

const RECORD = { v: 2, doc: "doc0123456789abc", gen: "1.00000001", commit: "c<1" };
const TEXTS = ["ink", "paper", "café 🐈", "a<b & c", '</td><td data-col="x">', "</script>", "  padded  "];
const FORMULAS = ["=A1+1", "=SUM(B1:B3)", "=B2*2+B$1", "=Notes!A1", "=SUM(Budget!B1:B4)", "=$A$1", "=Missing!A1"];

const pick = (random, list) => list[Math.floor(random() * list.length)];

// Rules on the sample tabs: moves carry, replace or leave them, and every other action moves them.
const RULES = {
  s1: [
    { id: "ka", pos: "G", kind: "list", range: "B2:B3", items: ["ink", "paper"] },
    { id: "kb", pos: "H", kind: "when", range: "C1:C2", test: "formula", f: "=$A1>B1", style: "background-color:#fde2e1" },
    { id: "kc", pos: "I", kind: "check", range: "A4" },
  ],
  s2: [{ id: "kd", pos: "G", kind: "list", range: "A1:A2", source: "Budget!A1:A3" }],
};

function sheetOf(random, rows, cols, prefix, rules = []) {
  const rk = keysBetween(null, null, rows);
  const ck = keysBetween(null, null, cols);
  const sheet = { cols: ck.map((pos, i) => ({ id: `${prefix}c${i}`, pos })), rows: rk.map((pos, i) => ({ id: `${prefix}r${i}`, pos, cells: [] })), rules };
  for (const row of sheet.rows) {
    for (let c = 0; c < cols; c++) {
      const roll = random();
      row.cells.push(roll < 0.35 ? { text: String(Math.floor(random() * 100)), n: true } : roll < 0.55 ? { text: pick(random, TEXTS) } : roll < 0.7 ? { f: pick(random, FORMULAS), text: "" } : null);
    }
    while (row.cells.length && row.cells.at(-1) === null) row.cells.pop();
  }
  return gridModel(tableHtml(sheet), 0);
}

const retag = (action, sheet) => (action.t === "batch" ? { ...action, actions: action.actions.map((one) => retag(one, sheet)) } : { ...action, sheet });

function sortOf(random, tab, narrow) {
  const rows = tab.sheet.rows.map((row) => row.id).filter(() => random() < 0.6);
  if (rows.length < 2) return null;
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  if (!narrow) return { v: 1, t: "sort", sheet: tab.id, rows, cols: null };
  const cols = tab.sheet.cols.map((col) => col.id).filter(() => random() < 0.5);
  return cols.length === 0 ? null : { v: 1, t: "sort", sheet: tab.id, rows, cols };
}

function moveOf(random, doc) {
  const from = pick(random, doc.tabs);
  const into = random() < 0.7 ? from : pick(random, doc.tabs);
  const some = (list, most) => {
    const n = 1 + Math.floor(random() * Math.min(most, list.length));
    const start = Math.floor(random() * (list.length - n + 1));
    return list.slice(start, start + n);
  };
  const rows = some(from.sheet.rows.map((row) => row.id), 3);
  const cols = some(from.sheet.cols.map((col) => col.id), 2);
  const toRows = into.sheet.rows.map((row) => row.id);
  const toCols = into.sheet.cols.map((col) => col.id);
  if (rows.length === 0 || cols.length === 0 || toRows.length < rows.length || toCols.length < cols.length) return null;
  const r0 = Math.floor(random() * (toRows.length - rows.length + 1));
  const c0 = Math.floor(random() * (toCols.length - cols.length + 1));
  return { v: 1, t: "move", sheet: from.id, rows, cols, to: { sheet: into.id, rows: toRows.slice(r0, r0 + rows.length), cols: toCols.slice(c0, c0 + cols.length) } };
}

let made = 0;
function tabActionOf(random, doc, looks) {
  const tab = pick(random, doc.tabs);
  const last = doc.tabs.at(-1).pos;
  switch (Math.floor(random() * (looks ? 8 : 5))) {
    case 0: {
      made += 1;
      const name = random() < 0.2 ? "notes" : `Tab ${made}`;
      return { v: 1, t: "insertSheet", sheet: { id: `t${made}`, name, pos: keyBetween(last, null), html: tableHtml(sheetOf(random, 3, 2, `t${made}`)) } };
    }
    case 1:
      return { v: 1, t: "deleteSheet", sheet: tab.id };
    case 2:
      return { v: 1, t: "renameSheet", sheet: tab.id, name: random() < 0.3 ? pick(random, ["Budget", "NOTES"]) : `Named ${Math.floor(random() * 9)}` };
    case 5:
      return random() < 0.5 ? { v: 1, t: "changeSheet", sheet: tab.id, color: pick(random, ["#4a90e2", "#e94e77", null]) } : { v: 1, t: "changeSheet", sheet: tab.id, hidden: random() < 0.6, ...(random() < 0.3 ? { color: "#33aa66" } : {}) };
    case 6:
      return { v: 1, t: "settings", set: { locale: pick(random, ["en-GB", "de", "pt-BR", "en-US", null]) } };
    case 7: {
      const axis = random() < 0.5 && tab.sheet.rows.length ? "rows" : "cols";
      const list = tab.sheet[axis];
      if (list.length === 0) return null;
      return { v: 1, t: axis === "rows" ? "changeRows" : "changeCols", sheet: tab.id, [axis]: [{ id: pick(random, list).id, hidden: random() < 0.7 }] };
    }
    default:
      return { v: 1, t: "moveSheet", sheet: tab.id, pos: random() < 0.5 ? keyBetween(null, doc.tabs[0].pos) : keyBetween(last, null) };
  }
}

function actionOf(random, doc, inverses, looks) {
  const roll = random();
  if (roll < 0.15 && inverses.length) return pick(random, inverses);
  if (roll < 0.25) return tabActionOf(random, doc, looks);
  const tab = pick(random, doc.tabs);
  if (roll < 0.35) return sortOf(random, tab, random() < 0.5);
  if (roll < 0.47 && random() < 0.6) return moveOf(random, doc);
  if (roll < 0.42 && tab.sheet.rows.length && tab.sheet.cols.length) {
    const row = pick(random, tab.sheet.rows);
    const col = pick(random, tab.sheet.cols);
    return { v: 1, t: "set", sheet: tab.id, cells: [[row.id, col.id, { f: pick(random, FORMULAS) }]] };
  }
  return retag(genAction(random, modelBacking(structuredClone(tab.sheet), { sheetId: null }), { invalidRate: 0 }), tab.id);
}

export function sample(random, { length = 8, looks = false } = {}) {
  made = 0;
  const doc = { tabs: [{ id: "s1", name: "Budget", pos: "V", sheet: sheetOf(random, 6, 4, "a", RULES.s1) }, { id: "s2", name: "Notes", pos: "l", sheet: sheetOf(random, 5, 3, "b", RULES.s2) }] };
  const scratch = structuredClone(doc);
  const actions = [];
  const inverses = [];
  // A room delivers a coworker's action built on the document as that coworker saw it, so about a
  // third of the actions are built on the document a few actions back.
  const history = [];
  for (let tries = 0; actions.length < length && tries < length * 20; tries++) {
    const stale = history.length > 0 && random() < 0.34;
    const action = actionOf(random, stale ? pick(random, history.slice(-3)) : scratch, inverses, looks);
    if (action === null) continue;
    const placed = codec.needs(action).every((id) => codec.has(scratch, id)) && codec.creates(action).every((id) => !codec.has(scratch, id));
    const out = codec.apply(scratch, action);
    if (out.out !== "applied" && placed && (RESIDUAL.has(out.code) || (action.t === "batch" && BATCH_RESIDUAL.has(out.code)))) {
      count(`${action.t}:${out.code}`);
      continue;
    }
    count(`${action.t}:${out.out}${out.skipped?.length ? ":skipped" : ""}`);
    actions.push(action);
    history.push(structuredClone(scratch));
    if (out.out === "applied") inverses.push(out.inverse);
  }
  return { doc, record: RECORD, actions };
}
