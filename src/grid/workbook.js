// The workbook apply: the one entry every replica calls (a tab over its DOM workbook, the room's
// admitted copy and the room on the host over model workbooks), so every replica writes the same
// bytes from the same step. A step is an action, or an inverse `{ action, restore }`.
//
// A set prints each formula's `refs` (the ids its author bound it to) in the frame it lands in. A
// structural action (rows or columns inserted, deleted, moved or changed, any tab action) runs, then
// every formula of every tab is bound in the frame before and printed in the frame after, by the
// floating reference rules (`00-design.md` section 3.2). The inverse is the reverse action plus a
// restore list for what the rewrite could not undo by itself: formulas of deleted records, ranges
// that lost an end, typed spellings, references a tab action bound by name or past the edge. A
// restore is guarded: it puts a formula back only while the formula still means what this action
// left there, judged before the inverse's own rewrite (rule 6). All or nothing: when the rewrite or
// a restore throws, every write is taken back and the step is refused.
// Rules (a tab's checkboxes, dropdowns and conditional formats) move with every structural or tab
// step as formulas do, and the inverse carries a guarded `rules` list beside `restore`
// (`settleRules`).

import { gridModel } from "./codec/read.js";
import { isKey, keysBetween } from "./codec/order-keys.js";
import { contentOf, derive as defaultDerive, effectiveFmt, redrawn, regionDerive } from "./content.js";
import { apply, cellExtra, GridRefused, inverseContent, mergeBoxes, remerges } from "./ops.js";
import { modelBacking } from "./backing-model.js";
import { areaOf, bind, cornersUnordered, frameFrom, fromIds, idForm, idsOf, lossy, moveAnchored, originalSlots, parse, print, restoreSlots, shiftRows, skeletonOf, slotsOf, topLeftOf } from "./formula/text.js";
import { COLOR, copyRule, MAX_BOX_COL, sameRule } from "./codec/rules.js";
import { colIndex, colName } from "./a1.js";
import { cleanSettings, settingsProblem } from "./settings.js";
import { localeOf, timeCodes } from "./locales.js";

const STRUCTURAL = new Set(["insertRows", "deleteRows", "changeRows", "insertCols", "deleteCols", "changeCols"]);
const TAB = new Set(["insertSheet", "deleteSheet", "renameSheet", "moveSheet"]);

const refusal = (code, detail) => ({ out: "refused", code, detail });
// A set that grows the sheet (typing past its edge) inserts rows or columns too.
const grows = (action) => action.t === "set" && ((action.rows?.length ?? 0) > 0 || (action.cols?.length ?? 0) > 0);
const structural = (action) => (action.t === "batch" ? action.actions.some(structural) : STRUCTURAL.has(action.t) || grows(action));
// Inserted and deleted rows and columns move a rule's ranges by their ends, as a formula's move. A
// row or column move carries each rule with its cells (`reorderRules`). A sort does neither: Sheets
// keeps a rule where it is when rows are sorted.
const RESIZES = new Set(["insertRows", "deleteRows", "insertCols", "deleteCols"]);
const resizes = (action) => (action.t === "batch" ? action.actions.some(resizes) : RESIZES.has(action.t) || grows(action));
// A row or column move: records given new places, none added or taken away.
const reorders = (action) => (action.t === "batch" ? action.actions.some(reorders) : (action.t === "changeRows" ? action.rows : action.t === "changeCols" ? action.cols : []).some((record) => record.pos !== undefined));
const sheetOf = (action) => (action.t === "batch" ? action.actions[0]?.sheet : action.sheet);
// A formula content is always `{ f }`; a string is text, even one that starts with "=" (the reducer's rule).
const formulaOf = (content) => (content && typeof content === "object" && typeof content.f === "string" ? content.f : null);

export function frameOf(wb) {
  return frameFrom(wb.sheets().map((tab) => ({ id: tab.id, name: tab.name, rows: tab.backing.rows().map((row) => row.id), cols: tab.backing.cols().map((col) => col.id) })));
}

// Every formula cell of these tabs: [tab, r, c, cell].
function* formulaCells(tabs) {
  for (const tab of tabs) {
    const rows = tab.backing.rows();
    for (let r = 0; r < rows.length; r++) {
      const cells = rows[r].cells;
      for (let c = 0; c < cells.length; c++) if (cells[c] && cells[c].f !== undefined) yield [tab, r, c, cells[c]];
    }
  }
}

// A formula's A1 text for `frame`, printed from the ids it carries. Text that already binds to those
// ids is kept as typed, so a spelling the printer would not write survives. `was` is the frame the
// ids were last true in, for the floating reference rules (an end past the edge, rule 2).
function printIds(f, refs, sheetId, frame, was = null) {
  const now = bind(f, sheetId, frame);
  if (now !== null && JSON.stringify(idsOf(now)) === JSON.stringify(refs)) return f;
  const bound = fromIds(f, refs);
  return bound === null ? null : print(bound, sheetId, was, frame);
}

// A set's formulas made into A1 for the frames `framesFor(entry)` gives: `[was, now]`.
function printSet(action, framesFor) {
  return {
    ...action,
    cells: action.cells.map((entry) => {
      const content = entry[2];
      if (content === null || typeof content !== "object" || content.refs === undefined) return entry;
      const [was, now] = framesFor(entry);
      const text = printIds(content.f, content.refs, action.sheet, now, was);
      if (text === null) throw new GridRefused("bad_action", "a formula's refs do not match its references");
      const { refs, ...rest } = content;
      return [entry[0], entry[1], { ...rest, f: text }, ...entry.slice(3)];
    }),
  };
}

const refsOf = (content) => (content !== null && typeof content === "object" && Array.isArray(content.refs) ? content.refs : null);
const setsOf = (action) => (action.t === "batch" ? action.actions : [action]).filter((one) => one.t === "set");

// The action with each set's formulas made into A1. A formula is printed in the frame before the
// action, and the rewrite after it moves the text to the frame after, like every other formula. A
// formula whose ids name a row or column that is not there before the action (an undo that brings
// a row back in one part of a batch and puts back a formula naming it in another), or an end past
// the sheet's edge (0), cannot be printed there, so it is printed in the frame after the action,
// found on a copy of the tab, and `late` tells the rewrite to leave that cell as it is.
function printSets(action, wb, tab) {
  const late = new Set();
  const before = frameOf(wb);
  const known = (ref) => {
    if (!Array.isArray(ref) || ref[0] === "~") return true;
    const one = wb.sheets().find((t) => t.id === ref[0]);
    if (!one) return true;
    const row = (id) => id === null || (typeof id === "string" && one.backing.rowIndex(id) >= 0);
    const col = (id) => id === null || (typeof id === "string" && one.backing.colIndex(id) >= 0);
    return row(ref[1]) && row(ref[3]) && col(ref[2]) && col(ref[4]);
  };
  for (const one of setsOf(action)) for (const entry of one.cells) if (refsOf(entry[2])?.some((ref) => !known(ref))) late.add(cellKey(one.sheet, entry[0], entry[1]));
  let after = before;
  if (late.size > 0 && structural(action)) {
    const scratch = modelBacking(tab.backing.sheet, { sheetId: tab.id });
    if (apply(scratch, withoutRefs(action), { derive: defaultDerive, formulas: {} }).out === "applied") {
      after = frameFrom(wb.sheets().map((one) => {
        const b = one.id === tab.id ? scratch : one.backing;
        return { id: one.id, name: one.name, rows: b.rows().map((row) => row.id), cols: b.cols().map((col) => col.id) };
      }));
    }
  }
  if (after === before) late.clear();
  const each = (one) => (one.t !== "set" ? one : printSet(one, (entry) => (late.has(cellKey(one.sheet, entry[0], entry[1])) ? [before, after] : [null, before])));
  return { printed: action.t === "batch" ? { ...action, actions: action.actions.map(each) } : each(action), late };
}

const withoutRefs = (action) => {
  const plain = (one) => (one.t !== "set" ? one : { ...one, cells: one.cells.map((entry) => (refsOf(entry[2]) === null ? entry : [entry[0], entry[1], (({ refs, ...rest }) => rest)(entry[2]), ...entry.slice(3)])) });
  return action.t === "batch" ? { ...action, actions: action.actions.map(plain) } : plain(action);
};

const cellKey = (sheet, row, col) => `${sheet}\u0000${row}\u0000${col}`;

// A set's inverse with each formula it puts back carried with the ids it means in `frame`, the
// frame before the set, so an undo delivered after a peer's structural edit means what was there.
function bindSetInverse(inverse, frame) {
  if (inverse.t === "batch") return { ...inverse, actions: inverse.actions.map((one) => bindSetInverse(one, frame)) };
  if (inverse.t !== "set") return inverse;
  return {
    ...inverse,
    cells: inverse.cells.map((entry) => {
      const f = formulaOf(entry[2]);
      if (f === null) return entry;
      const bound = bind(f, inverse.sheet, frame);
      if (bound === null) return entry;
      const base = typeof entry[2] === "object" ? entry[2] : { f };
      return [entry[0], entry[1], { ...base, refs: idsOf(bound) }, ...entry.slice(3)];
    }),
  };
}

// An outgoing set or batch for a room, with each formula content that carries no `refs` given the
// ids it means in the workbook as it is now, so a peer's insert or delete that the room orders first
// leaves it meaning the same cells. Applying it here gives the same result as the action without.
export function boundAction(wb, action) {
  if (!action || typeof action !== "object" || (action.t !== "set" && action.t !== "batch")) return action;
  const frame = frameOf(wb);
  const each = (one) => {
    if (one.t === "batch") return { ...one, actions: one.actions.map(each) };
    if (one.t !== "set") return one;
    const kept = one.cells.map((entry) => entry[2] !== null && typeof entry[2] === "object" && "refs" in entry[2]);
    const bound = bindSetInverse(one, frame);
    return { ...one, cells: bound.cells.map((entry, i) => (kept[i] ? one.cells[i] : entry)) };
  };
  return each(action);
}

// The formulas of the rows and columns an action deletes, before it runs: the reverse action brings
// their cells back as A1 text of the old frame, so the restore list holds them too.
function deletedFormulas(wb, action) {
  const out = [];
  const each = (one) => {
    if (one.t === "batch") return one.actions.forEach(each);
    const tab = wb.sheets().find((t) => t.id === one.sheet);
    if (!tab) return;
    const b = tab.backing;
    if (one.t === "deleteRows") {
      for (const id of one.rows) {
        const r = b.rowIndex(id);
        if (r < 0) continue;
        b.rows()[r].cells.forEach((cell, c) => {
          if (cell && cell.f !== undefined) out.push([tab.id, id, b.cols()[c].id, cell.f]);
        });
      }
    }
    if (one.t === "deleteCols") {
      for (const id of one.cols) {
        const c = b.colIndex(id);
        if (c < 0) continue;
        for (const row of b.rows()) if (row.cells[c] && row.cells[c].f !== undefined) out.push([tab.id, row.id, id, row.cells[c].f]);
      }
    }
  };
  each(action);
  return out;
}

// The rows and columns an action brings in, by tab and id (two tabs may hold the same row id, as a
// copied tab does): their cells come with the action.
const recordKey = (sheet, id) => `${sheet}\u0000${id}`;
function insertedIds(action) {
  const out = new Set();
  const walk = (one) => {
    if (one.t === "batch") return one.actions.forEach(walk);
    if (one.t === "insertRows" || one.t === "set") (one.rows ?? []).forEach((row) => out.add(recordKey(one.sheet, row.id)));
    if (one.t === "insertCols" || one.t === "set") (one.cols ?? []).forEach((col) => out.add(recordKey(one.sheet, col.id)));
  };
  walk(action);
  return out;
}

export function applyWorkbook(wb, step, { derive = defaultDerive, engine = null } = {}) {
  const inverseStep = step.action !== undefined && step.t === undefined;
  const action = inverseStep ? step.action : step;
  const restore = inverseStep ? step.restore ?? [] : [];
  const ruleRestore = inverseStep ? step.rules ?? [] : [];
  // Each tab's stale mark before the step: the reducer marks a tab stale on a formula write, and a
  // refused step leaves every tab as it was, the mark too.
  const stale = new Map(wb.sheets().map((tab) => [tab.id, tab.backing.sheet.stale === true]));
  const run = { wb, derive: regionDerive(derive, wb.settings()), base: derive, computed: engine !== null, stale, journal: [], ruleJournal: [], undo: null, changed: { sheets: [], looks: [], settings: [], cells: [], rows: [], cols: [], table: [], formulas: [], results: [], structure: false, sorted: [] } };
  // Rules are judged and moved only when a tab has one or the step puts one back.
  const rulesBefore = ruleRestore.length > 0 || wb.sheets().some((tab) => tab.backing.rules().length > 0) ? rulesOf(wb) : null;
  const ruleFrame = rulesBefore !== null && (TAB.has(action.t) || resizes(action) || reorders(action)) ? frameOf(wb) : null;
  let out;
  try {
    out = action.t === "sort" ? applySort(run, action, restore) : action.t === "move" ? applyMove(run, action, restore, inverseStep) : action.t === "changeSheet" ? applyChangeSheet(run, action) : action.t === "settings" ? applySettings(run, action, inverseStep ? restore : null) : TAB.has(action.t) ? applyTab(run, action, restore) : applySheet(run, action, restore);
    if (out.out === "applied" && rulesBefore !== null && action.t !== "rules") settleRules(run, action, ruleRestore, rulesBefore, ruleFrame, out.inverse);
  } catch (err) {
    takeBack(run);
    if (err instanceof GridRefused) return refusal(err.code, err.detail);
    return refusal("rewrite_failed", String(err?.message ?? err));
  }
  // The engine computes after the step, outside all or nothing: its writes are results, which a
  // later step or a reload computes again, never content.
  if (out.out === "applied" && engine !== null) out.changed.results = engine.update(remerges(action) ? { ...out.changed, structure: true } : out.changed);
  return out;
}

// Every rewrite and restore write goes through here, so a failure can take it back.
function put(run, tab, r, c, next) {
  const b = tab.backing;
  const row = b.rows()[r].id;
  const col = b.cols()[c].id;
  const old = b.cell(r, c);
  b.putCell(r, c, next);
  run.journal.push({ sheet: tab.id, row, col, old });
  run.changed.cells.push({ sheet: tab.id, row, col, before: contentOf(old), after: contentOf(next) });
  run.changed.formulas.push({ sheet: tab.id, row, col });
}

function takeBack(run) {
  for (const { sheet, old } of run.ruleJournal.reverse()) run.wb.sheets().find((t) => t.id === sheet)?.backing.setRules(old);
  run.ruleJournal = [];
  for (const { sheet, row, col, old } of run.journal.reverse()) {
    const tab = run.wb.sheets().find((t) => t.id === sheet);
    const r = tab?.backing.rowIndex(row) ?? -1;
    const c = tab?.backing.colIndex(col) ?? -1;
    if (r >= 0 && c >= 0) tab.backing.putCell(r, c, old);
  }
  run.journal = [];
  if (run.undo) run.undo();
  run.undo = null;
  for (const tab of run.wb.sheets()) {
    const was = run.stale.get(tab.id);
    if (was !== undefined && (tab.backing.sheet.stale === true) !== was) tab.backing.setStale(was);
  }
}

const ruleKey = (sheet, id) => `${sheet}\u0000${id}`;

function rulesOf(wb) {
  const out = new Map();
  for (const tab of wb.sheets()) for (const rule of tab.backing.rules()) out.set(ruleKey(tab.id, rule.id), { sheet: tab.id, rule });
  return out;
}

// Every rule write goes through here, so a failure can take it back.
function putRules(run, tab, list) {
  const old = tab.backing.rules();
  run.ruleJournal.push({ sheet: tab.id, old });
  tab.backing.setRules(list);
  run.changed.table.push({ sheet: tab.id, field: "rules", before: JSON.stringify(old), after: JSON.stringify(tab.backing.rules()) });
}

// A rule's formula text in the frame after a step, as a formula cell's is printed.
function moveFormula(f, sid, before, after) {
  const bound = bind(f, sid, before);
  return bound === null ? f : print(bound, sid, before, after);
}

// Whether a reference's text names other records after the step than before it: a deleted end
// that the next row took over, an end past the edge that now lands on a row, a tab name that now
// names a tab. The undo cannot get those back by moving the text again, so the inverse keeps them.
function rebinds(text, sid, before, after, next) {
  const was = bind(`=${text}`, sid, before);
  const now = bind(`=${next}`, sid, after);
  if (was === null || now === null) return text !== next;
  return JSON.stringify(idsOf(was)) !== JSON.stringify(idsOf(now));
}

const BOX_ROWS = 9999999;
const BOX_CELL = /^([A-Z]{1,3})([1-9][0-9]{0,6})$/;
const endsOf = (box) => {
  const cells = box.split(":");
  if (cells.length > 2) return null;
  const ends = [];
  for (const cell of cells) {
    const m = BOX_CELL.exec(cell);
    const col = m === null ? -1 : colIndex(m[1]);
    if (col < 0 || col > MAX_BOX_COL) return null;
    ends.push({ row: Number(m[2]) - 1, col });
  }
  return ends;
};
const cellAt = (row, col) => `${colName(Math.min(Math.max(col, 0), MAX_BOX_COL))}${Math.min(Math.max(row, 0), BOX_ROWS - 1) + 1}`;

// The index in `now` of the last record that was also in `was`, or -1.
function lastStaying(ids, other) {
  let i = ids.length - 1;
  while (i >= 0 && !other.has(ids[i])) i -= 1;
  return i;
}

// How far a step moved the places past a tab's last row (or column): back one for each row it
// removed before a row that stays, on one for each it put before a row that stays. Rows added or
// removed after the last row that stays only change where the sheet's records end, so they move
// nothing, and a step and its undo move the same distance.
function edgeShift(was, wasAt, now, nowAt) {
  let shift = 0;
  for (let i = lastStaying(was, nowAt) - 1; i >= 0; i--) if (!nowAt.has(was[i])) shift -= 1;
  for (let i = lastStaying(now, wasAt) - 1; i >= 0; i--) if (!wasAt.has(now[i])) shift += 1;
  return shift;
}

// Where one end of a box lands on one axis. An end past the last record moves by the edge shift.
// An end on a record follows the formula move, except when that record and every record after it
// went: then it is past the edge after the step, and moves by the edge shift as such an end does.
function placeEnd(index, moved, ids, nowAt, shift) {
  if (index >= ids.length) return index + shift;
  if (ids.slice(index).every((id) => !nowAt.has(id))) return index + shift;
  return moved;
}

// A chart's box is a picture over the cells, kept the same size when rows or columns come or go
// outside it. An end past the tab's last row or column has no record to follow, so it moves by
// the step's shift of the places past the edge. The box stays within XFD and row 9999999 and its
// top-left end stays first.
function moveBox(box, moved, was, now) {
  const old = endsOf(box);
  const ends = endsOf(moved);
  if (!was || !now || old === null || ends === null || old.length !== ends.length) return moved;
  const rows = edgeShift(was.rows, was.rowAt, now.rows, now.rowAt);
  const cols = edgeShift(was.cols, was.colAt, now.cols, now.colAt);
  const out = ends.map((end, i) => ({
    row: placeEnd(old[i].row, end.row, was.rows, now.rowAt, rows),
    col: placeEnd(old[i].col, end.col, was.cols, now.colAt, cols),
  }));
  if (out.length === 1) return cellAt(out[0].row, out[0].col);
  const [top, bottom] = [Math.min(out[0].row, out[1].row), Math.max(out[0].row, out[1].row)];
  const [left, right] = [Math.min(out[0].col, out[1].col), Math.max(out[0].col, out[1].col)];
  return `${cellAt(top, left)}:${cellAt(bottom, right)}`;
}

// A rule moved by a step that inserted or deleted rows or columns, or by a tab action: null when its
// range is gone. A source or a formula that lost what it named keeps #REF!, as a formula cell would.
// The formula is written for the range's top-left cell, so after rows or columns came or went it
// moves with that corner (`moveAnchored`); a tab action renames or cuts the tabs it names.

function moveRule(rule, sid, before, after, tabStep) {
  const moved = moveFormula(`=${rule.range}`, sid, before, after).slice(1);
  if (moved.includes("#REF!")) return { rule: null, rebound: true };
  const range = rule.kind === "chart" ? moveBox(rule.range, moved, before.get(sid), after.get(sid)) : moved;
  const out = { ...rule, range };
  if (rule.source !== undefined) out.source = moveFormula(`=${rule.source}`, sid, before, after).slice(1);
  if (rule.f !== undefined) {
    const was = topLeftOf(rule.range);
    const now = topLeftOf(range);
    out.f = tabStep ? moveFormula(rule.f, sid, before, after) : moveAnchored(rule.f, sid, before, after, now.row - was.row, now.col - was.col);
  }
  const rebound = rule.kind === "chart" || rebinds(rule.range, sid, before, after, range) || (rule.source !== undefined && rebinds(rule.source, sid, before, after, out.source)) || (rule.f !== undefined && rebinds(rule.f.slice(1), sid, before, after, out.f.slice(1)));
  const same = out.range === rule.range && out.source === rule.source && out.f === rule.f;
  return { rule: same ? rule : out, rebound };
}

// Moves every rule of every tab (a source or formula can name another tab). A tab the step brought
// in already has its rules in the new frame. Returns the keys of the rules the step rebound.
function rewriteRules(run, before, after, tabStep) {
  const rebound = new Set();
  for (const tab of run.wb.sheets()) {
    const rules = tab.backing.rules();
    if (rules.length === 0 || !before.has(tab.id)) continue;
    const next = [];
    let changed = false;
    for (const rule of rules) {
      const moved = moveRule(rule, tab.id, before, after, tabStep);
      if (moved.rebound) rebound.add(ruleKey(tab.id, rule.id));
      if (moved.rule !== rule) changed = true;
      if (moved.rule !== null) next.push(moved.rule);
    }
    if (changed) putRules(run, tab, next);
  }
  return rebound;
}

function restoreRule(run, sheet, id, back) {
  const tab = run.wb.sheets().find((t) => t.id === sheet);
  if (!tab) return;
  const rules = tab.backing.rules();
  if (sameRule(rules.find((rule) => rule.id === id), back)) return;
  putRules(run, tab, [...rules.filter((rule) => rule.id !== id), ...(back === null ? [] : [back])]);
}

// One axis of a formula's range after a move, as its two end records: the box around the records it
// covered, where that box takes in no record that stayed outside it; else the box around the ones
// that stayed, so cells the move carried far away leave the rule there. A record the move puts
// between them takes the rule, as an inserted one does. An open or past-the-edge end keeps the range
// as it was.
function carriedEnds(first, last, axis, moved) {
  const { was, wasAt, now, nowAt } = axis;
  if (typeof first !== "string" || typeof last !== "string" || !wasAt.has(first) || !wasAt.has(last)) return [first, last];
  const [lo, hi] = [wasAt.get(first), wasAt.get(last)].sort((x, y) => x - y);
  const covered = was.slice(lo, hi + 1).filter((id) => nowAt.has(id));
  const staying = covered.filter((id) => !moved.has(id));
  const box = (ids) => [Math.min(...ids.map((id) => nowAt.get(id))), Math.max(...ids.map((id) => nowAt.get(id)))];
  if (covered.length === 0) return [first, last];
  const held = new Set(covered);
  let [top, bottom] = box(covered);
  if (staying.length > 0 && now.slice(top, bottom + 1).some((id) => !held.has(id) && !moved.has(id))) [top, bottom] = box(staying);
  return wasAt.get(first) <= wasAt.get(last) ? [now[top], now[bottom]] : [now[bottom], now[top]];
}

// A formula's references after a move, each range carried as a rule's range is; the same object when
// no reference covers other records than following its ends would.
function carriedRefs(bound, before, after, carry) {
  let changed = false;
  const refs = bound.refs.map((ref) => {
    const was = before.get(ref.s);
    const now = after.get(ref.s);
    const moved = carry(ref.s);
    if (ref.unbound || ref.dead || !was || !now || moved.size === 0) return ref;
    const [r0, r1] = carriedEnds(ref.r0, ref.r1, { was: was.rows, wasAt: was.rowAt, now: now.rows, nowAt: now.rowAt }, moved);
    const [c0, c1] = carriedEnds(ref.c0, ref.c1, { was: was.cols, wasAt: was.colAt, now: now.cols, nowAt: now.colAt }, moved);
    if (r0 === ref.r0 && r1 === ref.r1 && c0 === ref.c0 && c1 === ref.c1) return ref;
    changed = true;
    return { ...ref, r0, r1, c0, c1 };
  });
  return changed ? { ...bound, refs } : bound;
}

// One axis of a rule's range after a move, as runs of covered records in the order they now stand,
// so a rule splits as Google Sheets splits it: covered records the move left side by side, or with
// only records the move put there between them (those take the rule, as an inserted one does), make
// one run, and covered records the move carried away start runs of their own. `home` is the run that
// holds the first covered record that stayed. An open or past-the-edge end keeps the range as it was.
function carriedRuns(first, last, axis, moved) {
  const { was, wasAt, now, nowAt } = axis;
  if (typeof first !== "string" || typeof last !== "string" || !wasAt.has(first) || !wasAt.has(last)) return { runs: [[first, last]], home: 0 };
  const [lo, hi] = [wasAt.get(first), wasAt.get(last)].sort((x, y) => x - y);
  const covered = was.slice(lo, hi + 1).filter((id) => nowAt.has(id));
  if (covered.length === 0) return { runs: [[first, last]], home: 0 };
  const spans = [];
  for (const at of covered.map((id) => nowAt.get(id)).sort((x, y) => x - y)) {
    const run = spans.at(-1);
    if (run && now.slice(run[1] + 1, at).every((id) => moved.has(id))) run[1] = at;
    else spans.push([at, at]);
  }
  const anchor = nowAt.get(covered.find((id) => !moved.has(id)) ?? covered[0]);
  const forward = wasAt.get(first) <= wasAt.get(last);
  return {
    runs: spans.map(([top, bottom]) => (forward ? [now[top], now[bottom]] : [now[bottom], now[top]])),
    home: spans.findIndex(([top, bottom]) => anchor >= top && anchor <= bottom),
  };
}

// A rule's ranges on its own tab after a move, one for each row run and column run, the home one
// first; null for one this cannot read (another tab's). `moved` holds the rows and columns the move
// gave new places.
function carriedRanges(range, sid, before, after, moved) {
  const bound = bind(`=${range}`, sid, before);
  const ref = bound?.refs.length === 1 ? bound.refs[0] : null;
  if (!ref || ref.unbound || ref.dead || ref.s !== sid) return null;
  const was = before.get(sid);
  const now = after.get(sid);
  const rows = carriedRuns(ref.r0, ref.r1, { was: was.rows, wasAt: was.rowAt, now: now.rows, nowAt: now.rowAt }, moved);
  const cols = carriedRuns(ref.c0, ref.c1, { was: was.cols, wasAt: was.colAt, now: now.cols, nowAt: now.colAt }, moved);
  const text = ([r0, r1], [c0, c1]) => {
    const printed = print({ ...bound, refs: [{ ...ref, r0, r1, c0, c1 }] }, sid, before, after).slice(1);
    const [from, to] = printed.split(":");
    return typeof r0 === "string" && r0 === r1 && typeof c0 === "string" && c0 === c1 && from === to ? from : printed;
  };
  const out = [text(rows.runs[rows.home], cols.runs[cols.home])];
  rows.runs.forEach((r, i) => cols.runs.forEach((c, j) => {
    if (i !== rows.home || j !== cols.home) out.push(text(r, c));
  }));
  return out;
}

// A move carries each rule with its cells, as Sheets carries a checkbox, a dropdown or a conditional
// format, in pieces when the move parts its cells (`carriedRuns`): the home piece first, then the
// others, which still need ids. Each piece's formula is written for its own top-left cell, a list's or
// a chart's source moves as a formula's reference does, and a chart stays where it is drawn.
function carriedPieces(rule, sid, before, after, moved) {
  const ranges = rule.kind === "chart" ? [rule.range] : carriedRanges(rule.range, sid, before, after, moved) ?? [rule.range];
  const source = rule.source === undefined ? undefined : moveFormula(`=${rule.source}`, sid, before, after).slice(1);
  const was = rule.f === undefined ? null : topLeftOf(rule.range);
  return ranges.map((range) => {
    const out = { ...rule, range };
    if (source !== undefined) out.source = source;
    if (was !== null) {
      const now = topLeftOf(range);
      out.f = moveAnchored(rule.f, sid, before, after, now.row - was.row, now.col - was.col);
    }
    return out.range === rule.range && out.source === rule.source && out.f === rule.f ? rule : out;
  });
}

// The first `<id>-<n>` no rule in `taken` has, which it then takes: the id of a piece split off a rule.
function freeRuleId(taken, id) {
  let n = 1;
  while (taken.has(`${id}-${n}`)) n += 1;
  taken.add(`${id}-${n}`);
  return `${id}-${n}`;
}

// The ids of the rows and columns a move gives new places on a tab.
function movedIds(action, sheet) {
  const out = new Set();
  const walk = (one) => {
    if (one.t === "batch") return one.actions.forEach(walk);
    if (one.sheet !== sheet || (one.t !== "changeRows" && one.t !== "changeCols")) return;
    for (const record of one.t === "changeRows" ? one.rows : one.cols) if (record.pos !== undefined) out.add(record.id);
  };
  walk(action);
  return out;
}

// A tab's rules carried through a move: each rule in pieces where the move parts its cells, the new
// pieces named `<id>-<n>`, then every piece the move sets back against its rule joined to it again.
// A tab the move gave no record a new place keeps its rules as they are.
function carryRules(rules, sid, before, after, moved) {
  if (moved.size === 0) return rules;
  const taken = new Set(rules.map((rule) => rule.id));
  const next = [];
  for (const rule of rules) {
    const [home, ...rest] = carriedPieces(rule, sid, before, after, moved);
    next.push(home, ...rest.map((piece) => ({ ...piece, id: freeRuleId(taken, rule.id) })));
  }
  return joinPieces(next, sid, after, moved);
}

// A rule's range as a box of places, an open end at Infinity, or null for one on another tab.
function boxOf(range) {
  const area = areaOf(range);
  return area === null || area.sheet !== null ? null : { top: area.top, bottom: area.bottom ?? Infinity, left: area.left, right: area.right ?? Infinity };
}

// A box as one A1 range, open ends written as whole rows or columns, or null for one A1 cannot write.
function areaText({ top, bottom, left, right }) {
  if (right === Infinity) return left === 0 && bottom !== Infinity ? `${top + 1}:${bottom + 1}` : null;
  if (bottom === Infinity) return top === 0 ? `${colName(left)}:${colName(right)}` : `${colName(left)}${top + 1}:${colName(right)}`;
  return top === bottom && left === right ? cellAt(top, left) : `${cellAt(top, left)}:${cellAt(bottom, right)}`;
}

// A piece `<id>-<n>` (or `<id>-<n>-<m>`, a piece of a piece) joins the nearest rule up its id that
// is still there, when the two are the same rule but for where they are, its formula written for its
// own corner, together they cover one rectangle, and one of them holds a record this move placed:
// moving a row out of a rule and back, by hand or by undo, leaves one rule, as it began, and pieces
// a cut split off, which no move touched, stay as they are.
function joinPieces(rules, sid, frame, moved) {
  const at = frame.get(sid);
  const plain = (rule) => JSON.stringify({ ...copyRule(rule), id: "", range: "", f: "" });
  const contains = (a, b) => a.top <= b.top && a.bottom >= b.bottom && a.left <= b.left && a.right >= b.right;
  const touches = (box) => [...moved].some((id) => {
    const row = at.rowAt.get(id);
    if (row !== undefined) return row >= box.top && row <= box.bottom;
    const col = at.colAt.get(id);
    return col !== undefined && col >= box.left && col <= box.right;
  });
  const joined = (parent, piece) => {
    if (parent.kind === "chart" || plain(parent) !== plain(piece)) return null;
    const [a, b] = [boxOf(parent.range), boxOf(piece.range)];
    if (a === null || b === null || (!touches(a) && !touches(b))) return null;
    const stacked = a.left === b.left && a.right === b.right && b.top <= a.bottom + 1 && a.top <= b.bottom + 1;
    const beside = a.top === b.top && a.bottom === b.bottom && b.left <= a.right + 1 && a.left <= b.right + 1;
    if (!stacked && !beside && !contains(a, b) && !contains(b, a)) return null;
    if (parent.f !== undefined && piece.f !== moveAnchored(parent.f, sid, frame, frame, b.top - a.top, b.left - a.left)) return null;
    const box = { top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom), left: Math.min(a.left, b.left), right: Math.max(a.right, b.right) };
    const range = areaText(box);
    if (range === null) return null;
    const out = { ...parent, range };
    if (parent.f !== undefined) out.f = moveAnchored(parent.f, sid, frame, frame, box.top - a.top, box.left - a.left);
    return out;
  };
  const parentOf = (list, id) => {
    for (let up = /^(.+)-\d+$/.exec(id); up !== null; up = /^(.+)-\d+$/.exec(up[1])) {
      const parent = list.find((rule) => rule.id === up[1]);
      if (parent) return parent;
    }
    return undefined;
  };
  let list = rules;
  for (let again = true; again; ) {
    again = false;
    for (const piece of list) {
      const parent = parentOf(list, piece.id);
      const whole = parent ? joined(parent, piece) : null;
      if (whole === null) continue;
      list = list.filter((rule) => rule !== piece).map((rule) => (rule === parent ? whole : rule));
      again = true;
      break;
    }
  }
  return list;
}

// Carries every rule of every tab through a row or column move (`carryRules`). A move binds nothing
// again, so no rule is rebound.
function reorderRules(run, action, before, after) {
  for (const tab of run.wb.sheets()) {
    const rules = tab.backing.rules();
    if (rules.length === 0 || !before.has(tab.id)) continue;
    const next = carryRules(rules, tab.id, before, after, movedIds(action, tab.id));
    if (next.length !== rules.length || next.some((rule, i) => rule !== rules[i])) putRules(run, tab, next);
  }
  return new Set();
}

// After a step: a step that inserted or deleted rows or columns, or a tab action, moves every rule,
// and a row or column move carries every rule with its cells; each rule the inverse puts back comes
// back only while it still is what the undone step left (no coworker changed it since); and the
// inverse gets one entry [sheet, id, back, left] for every rule the whole step changed or rebound,
// with `back` the rule before the step and `left` the rule after it (null where there was none).
// A rule the move back carries home by itself gets no entry, so a coworker's later change to it, or
// to the rows around it, goes home with it.
function settleRules(run, action, ruleRestore, rulesBefore, before, inverse) {
  const reorder = before !== null && !TAB.has(action.t) && !resizes(action);
  const frame = before === null ? null : frameOf(run.wb);
  const rebound = before === null ? new Set() : reorder ? reorderRules(run, action, before, frame) : rewriteRules(run, before, frame, TAB.has(action.t));
  for (const [sheet, id, back, left] of ruleRestore) {
    if (sameRule(rulesBefore.get(ruleKey(sheet, id))?.rule, left)) restoreRule(run, sheet, id, back);
  }
  const after = rulesOf(run.wb);
  // After a move, each tab's rules as the move back would carry them: a rule, or a piece the move
  // split off, that the move back puts as it was needs no entry, and one the move back would put
  // otherwise, or make (a piece it splits off), gets one, even when this step left it as it was.
  const home = new Map();
  if (reorder) {
    for (const tab of run.wb.sheets()) {
      if (!before.has(tab.id)) continue;
      for (const rule of carryRules(tab.backing.rules(), tab.id, frame, before, movedIds(action, tab.id))) home.set(ruleKey(tab.id, rule.id), { sheet: tab.id, rule });
    }
  }
  const changes = [];
  for (const key of new Set([...rulesBefore.keys(), ...after.keys(), ...home.keys()])) {
    const was = rulesBefore.get(key);
    const now = after.get(key);
    if (reorder ? sameRule(home.get(key)?.rule, was?.rule) : sameRule(was?.rule, now?.rule) && !rebound.has(key)) continue;
    const { sheet, rule } = was ?? now ?? home.get(key);
    changes.push([sheet, rule.id, was?.rule ?? null, now?.rule ?? null]);
  }
  if (changes.length > 0) inverse.rules = changes;
}

function applySheet(run, action, restore) {
  const { wb, derive, computed } = run;
  const tab = wb.sheets().find((t) => t.id === sheetOf(action));
  if (!tab) return refusal("missing_sheet", `no tab ${JSON.stringify(sheetOf(action))}`);
  const before = frameOf(wb);
  const { printed, late } = printSets(action, wb, tab);
  const moves = structural(action);
  const gone = moves ? deletedFormulas(wb, action) : [];
  const out = apply(tab.backing, printed, { derive, formulas: {}, computed });
  if (out.out !== "applied") return out;
  run.undo = () => apply(tab.backing, out.inverse, { derive, formulas: {}, computed });
  for (const change of out.changes.cells) run.changed.cells.push({ ...change, sheet: tab.id });
  for (const change of out.changes.rows ?? []) run.changed.rows.push({ ...change, sheet: tab.id });
  for (const change of out.changes.cols ?? []) run.changed.cols.push({ ...change, sheet: tab.id });
  for (const change of out.changes.table ?? []) run.changed.table.push({ ...change, sheet: tab.id });
  run.changed.structure = moves;
  const own = new Set(setsOf(action).flatMap((one) => one.cells.map((entry) => cellKey(one.sheet, entry[0], entry[1]))));
  const carry = reorders(action) ? (sheet) => movedIds(action, sheet) : null;
  const back = moves || restore.length > 0 ? rewriteAll(run, before, frameOf(wb), gone, insertedIds(action), restore, { late, own, carry }) : [];
  return { out: "applied", inverse: { action: bindSetInverse(out.inverse, before), restore: back }, changed: run.changed };
}

// Tab actions live at the workbook level; the per-sheet reducer never sees them. Their inverse is the
// opposite tab action plus a restore list. A deleted tab's formulas are restored whole from ids,
// since peers may have moved what they point at while it was gone.
function applyTab(run, action, restore) {
  const { wb } = run;
  const tabs = wb.sheets();
  const id = action.t === "insertSheet" ? action.sheet?.id : action.sheet;
  const tab = tabs.find((t) => t.id === id) ?? null;
  const taken = (name) => tabs.some((t) => t !== tab && t.name.toLowerCase() === String(name).toLowerCase());
  const bad = tabProblem(action);
  if (bad !== null) return refusal("bad_action", bad);
  const before = frameOf(wb);
  const gone = [];
  const inserted = new Set();
  let inverse;
  if (action.t === "insertSheet") {
    if (tab) return refusal("sheet_exists", `a tab ${JSON.stringify(id)} exists`);
    if (taken(action.sheet.name)) return refusal("name_taken", `a tab is named ${JSON.stringify(action.sheet.name)}`);
    wb.insertSheet(action.sheet);
    run.undo = () => wb.deleteSheet(id);
    inserted.add(id);
    inverse = { v: 1, t: "deleteSheet", sheet: id };
  } else {
    if (!tab) return refusal("missing_sheet", `no tab ${JSON.stringify(id)}`);
    if (action.t === "renameSheet") {
      if (taken(action.name)) return refusal("name_taken", `a tab is named ${JSON.stringify(action.name)}`);
      inverse = { v: 1, t: "renameSheet", sheet: id, name: tab.name };
      run.renamed = true;
      wb.renameSheet(id, action.name);
      run.undo = () => wb.renameSheet(id, inverse.name);
    } else if (action.t === "moveSheet") {
      inverse = { v: 1, t: "moveSheet", sheet: id, pos: tab.pos };
      wb.moveSheet(id, action.pos);
      run.undo = () => wb.moveSheet(id, inverse.pos);
    } else {
      if (tabs.length === 1) return refusal("last_sheet", "a workbook keeps one tab");
      if (!tab.hidden && tabs.every((one) => one === tab || one.hidden)) return lastVisible();
      for (const [one, r, c, cell] of formulaCells([tab])) gone.push([one.id, one.backing.rows()[r].id, one.backing.cols()[c].id, cell.f]);
      const removed = wb.deleteSheet(id);
      run.undo = () => wb.insertSheet(removed);
      inverse = { v: 1, t: "insertSheet", sheet: removed };
    }
  }
  run.changed.sheets.push(id);
  run.changed.structure = true;
  return { out: "applied", inverse: { action: inverse, restore: rewriteAll(run, before, frameOf(wb), gone, inserted, restore) }, changed: run.changed };
}

const lastVisible = () => refusal("last_visible", "a workbook shows at least one tab");

// A tab's color and hidden mark. The inverse is a changeSheet with the old values of the fields the
// action names. A tab is hidden only while another tab is shown. The tab is listed in `looks`, not
// in `sheets`: no formula reads a tab's look, so the engine binds nothing again.
function applyChangeSheet(run, action) {
  const bad = tabProblem(action);
  if (bad !== null) return refusal("bad_action", bad);
  const { wb } = run;
  const tabs = wb.sheets();
  const tab = tabs.find((t) => t.id === action.sheet) ?? null;
  if (!tab) return refusal("missing_sheet", `no tab ${JSON.stringify(action.sheet)}`);
  if (action.hidden === true && !tab.hidden && tabs.every((one) => one === tab || one.hidden)) return lastVisible();
  const was = {};
  const next = {};
  if (action.color !== undefined) {
    was.color = tab.color ?? null;
    next.color = action.color;
  }
  if (action.hidden !== undefined) {
    was.hidden = tab.hidden === true;
    next.hidden = action.hidden;
  }
  wb.changeSheet(tab.id, next);
  run.undo = () => wb.changeSheet(tab.id, was);
  run.changed.looks.push(tab.id);
  return { out: "applied", inverse: { action: { v: 1, t: "changeSheet", sheet: tab.id, ...was }, restore: [] }, changed: run.changed };
}

// The workbook's settings. The inverse sets each named setting back, null for its default. A region
// change gives each cell and column format that is one of the old region's date and time codes the
// new region's code in the same place, as Sheets redraws its default date formats on a locale
// change, and draws every cell again; a code a person chose stays. The inverse's restore list holds
// each code the step replaced, [sheet, row, col, fmt] with row null for a column's format, and an
// inverse puts those codes back exactly instead of recoding.
function applySettings(run, action, restore) {
  const bad = settingsProblem(action);
  if (bad !== null) return refusal("bad_action", bad);
  const { wb } = run;
  const was = wb.settings();
  const next = { ...was };
  const back = {};
  for (const key of Object.keys(action.set)) {
    back[key] = was[key] ?? null;
    if (action.set[key] === null) delete next[key];
    else next[key] = action.set[key];
  }
  const clean = cleanSettings(next);
  wb.setSettings(clean);
  const colsBefore = [];
  run.undo = () => {
    for (const { tab, c, fmt } of colsBefore.reverse()) tab.backing.putCol(c, { fmt });
    wb.setSettings(was);
  };
  for (const key of Object.keys(action.set)) if (was[key] !== clean[key]) run.changed.settings.push(key);
  const replaced = [];
  if (run.changed.settings.includes("locale")) {
    const recode = restore === null ? presetRecode(was.locale, clean.locale) : restoredRecode(restore);
    const recorded = (sheet, row, col, fmt) => {
      const to = recode(sheet, row, col, fmt);
      if (to !== fmt) replaced.push([sheet, row, col, fmt ?? null]);
      return to;
    };
    redrawAll(run, regionDerive(run.base, clean), recorded, colsBefore);
  }
  return { out: "applied", inverse: { action: { v: 1, t: "settings", set: back }, restore: replaced }, changed: run.changed };
}

// Each of the old region's date and time codes as the new region's code in the same place.
function presetRecode(from, to) {
  const next = timeCodes(localeOf(to ?? ""));
  const map = new Map(timeCodes(localeOf(from ?? "")).map((code, i) => [code, next[i]]));
  return (sheet, row, col, fmt) => map.get(fmt) ?? fmt;
}

// The codes an inverse puts back: each named cell's and column's code as it was, undefined for none.
function restoredRecode(restore) {
  const key = (sheet, row, col) => `${sheet}\u0000${row ?? ""}\u0000${col}`;
  const map = new Map(restore.map(([sheet, row, col, fmt]) => [key(sheet, row, col), fmt ?? undefined]));
  return (sheet, row, col, fmt) => {
    const at = key(sheet, row, col);
    return map.has(at) ? map.get(at) : fmt;
  };
}

const withFmt = (cell, fmt) => {
  const next = { ...cell };
  if (fmt === undefined) delete next.fmt;
  else next.fmt = fmt;
  return next;
};

// A new region draws again every shown cell whose text it changes, under the code `recode(sheet,
// row, col, fmt)` gives each cell's and column's format (row null for a column). No value changes,
// only the text and format beside it, so each cell is heard as changed with the same content before
// and after; a cell whose text and format stay is left as it is. `colsBefore` collects each
// column's old code, for a failed step to put back.
function redrawAll(run, derive, recode, colsBefore) {
  for (const tab of run.wb.sheets()) {
    const b = tab.backing;
    b.cols().forEach((col, c) => {
      const fmt = recode(tab.id, null, col.id, col.fmt);
      if (fmt === col.fmt) return;
      colsBefore.push({ tab, c, fmt: col.fmt });
      b.putCol(c, { fmt });
      run.changed.cols.push({ sheet: tab.id, col: col.id, kind: "fmt" });
    });
    const cols = b.cols();
    b.rows().forEach((row, r) => {
      row.cells.forEach((cell, c) => {
        if (!cell || cell.hidden === true) return;
        const fmt = recode(tab.id, row.id, cols[c].id, cell.fmt);
        const held = fmt === cell.fmt ? cell : withFmt(cell, fmt);
        const next = derive.plain === true ? held : redrawn(held, effectiveFmt(held, cols[c]), derive);
        if (next === cell || (held === cell && next.text === cell.text)) return;
        b.putCell(r, c, next);
        run.journal.push({ sheet: tab.id, row: row.id, col: cols[c].id, old: cell });
        run.changed.cells.push({ sheet: tab.id, row: row.id, col: cols[c].id, before: contentOf(cell), after: contentOf(next) });
      });
    });
    if (derive.plain === true) b.setStale(true);
  }
}

// What is wrong with a tab action's shape, or null. Both workbooks take only what both read the same
// way: a tab's bytes must be the codec's (the strict reader takes them), its key an order key, its
// id not the mark of an unknown tab name in ids.
// Text a tab's id or name may hold: not empty, no NUL or CR (the strict reader refuses both, and a
// page's parser reads CR as LF), and no half of a surrogate pair, which has no UTF-8 bytes and makes
// `encodeURIComponent` throw.
function cleanText(value) {
  if (typeof value !== "string" || value === "" || value.includes("\0") || value.includes("\r")) return false;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && (value.charCodeAt(i + 1) & 0xfc00) === 0xdc00) i += 1;
    else if (c >= 0xd800 && c <= 0xdfff) return false;
  }
  return true;
}

export function tabProblem(action) {
  const text = cleanText;
  const id = action.t === "insertSheet" ? action.sheet?.id : action.sheet;
  if (action.v !== 1 || !text(id) || id === "~") return "a tab action names a tab by a non-empty id";
  if (action.t === "renameSheet" && !text(action.name)) return "a tab's name is a non-empty text";
  if (action.t === "moveSheet" && !isKey(action.pos)) return "a tab's place is an order key";
  if (action.t === "changeSheet") {
    if (action.color === undefined && action.hidden === undefined) return "a changeSheet changes a color or a hidden mark";
    if (action.color !== undefined && action.color !== null && !COLOR.test(action.color)) return "a tab's color is written #rrggbb, or null for none";
    if (action.hidden !== undefined && typeof action.hidden !== "boolean") return "a tab's hidden mark is true or false";
  }
  if (action.t === "insertSheet") {
    if (action.sheet === null || typeof action.sheet !== "object" || Array.isArray(action.sheet)) return "a new tab is a record";
    const { name, pos, html } = action.sheet;
    if (!text(name) || !isKey(pos) || typeof html !== "string") return "a new tab has a name, an order key and its table's bytes";
    if (action.sheet.color !== undefined && !COLOR.test(action.sheet.color)) return "a new tab's color is written #rrggbb";
    if (action.sheet.hidden !== undefined && action.sheet.hidden !== true) return "a new tab's hidden mark is true or absent";
    try {
      gridModel(html, 0);
    } catch {
      return "a new tab's bytes are not a table the codec reads";
    }
  }
  return null;
}

// Rewrites every formula of the workbook from the frame before to the frame after, then applies a
// step's restore list. Returns the restore list of the inverse, whose entries are:
//   [sheet, row, col, f, ids, null]         a formula of a deleted record, put back printed from ids
//   [sheet, row, col, f, ids, { ids }]      a whole-text restore: f comes back while the cell means
//                                           `{ ids }` (the meaning this action left), and f means `ids`
//   [sheet, row, col, f, slots, keys]       a slot restore: the references a lossy rewrite cut or
//                                           shrank come back, each while its slot still holds `keys`
// A cell a set of this step wrote gets no restore entry (`own`): the inverse's set writes it back
// whole, and an entry would put this step's formula back over it. A row or column move (`carry`
// names the records it moves on a tab) carries each range as a rule's range is carried: a cell
// whose range now covers other records is written again, even with the same text, and every cell
// the move rewrote gets a whole-text restore, because the move back does not always carry it home.
function rewriteAll(run, before, after, deleted, inserted, restore, { late = new Set(), own = new Set(), carry = null } = {}) {
  const { wb } = run;
  const tabs = wb.sheets();
  const tabById = (id) => tabs.find((t) => t.id === id) ?? null;
  const back = deleted.map(([sid, rid, cid, f]) => {
    const bound = bind(f, sid, before);
    return [sid, rid, cid, f, bound ? idsOf(bound) : null, null];
  });

  const judged = judgeRestore(run, before, restore);

  for (const [tab, r, c, cell] of formulaCells(tabs)) {
    const rid = tab.backing.rows()[r].id;
    const cid = tab.backing.cols()[c].id;
    if (inserted.has(recordKey(tab.id, rid)) || inserted.has(recordKey(tab.id, cid)) || inserted.has(tab.id) || late.has(cellKey(tab.id, rid, cid))) continue;
    const bound = bind(cell.f, tab.id, before);
    if (bound === null) continue;
    const mine = own.has(cellKey(tab.id, rid, cid));
    const push = (entry) => mine || back.push(entry);
    const carried = carry === null ? bound : carriedRefs(bound, before, after, carry);
    const text = print(carried, tab.id, before, after);
    const was = idsOf(bound);
    if (carry !== null && (carried !== bound || text !== cell.f)) {
      const now = bind(text, tab.id, after);
      if (now !== null) push([tab.id, rid, cid, cell.f, was, { ids: idsOf(now) }]);
      put(run, tab, r, c, { ...cell, f: text });
      continue;
    }
    // A reference a tab action bound by name, or a floating end that now binds a record, comes back
    // whole on undo while the cell still means what this step left.
    const named = bound.refs.some((ref) => ref.unbound);
    const floating = was.some((ref) => Array.isArray(ref) && ref[0] !== "~" && ref.includes(0));
    if (named || floating) {
      const now = bind(text, tab.id, after);
      const is = now === null ? null : idsOf(now);
      const nameBinds = named && now !== null && now.refs.some((ref, i) => bound.refs[i].unbound && !ref.unbound);
      const endBinds = floating && is !== null && was.some((ref, i) => Array.isArray(ref) && ref[0] !== "~" && ref.some((id, k) => id === 0 && Array.isArray(is[i]) && is[i][k] !== 0));
      if (nameBinds || endBinds) push([tab.id, rid, cid, cell.f, was, { ids: is }]);
    }
    const loses = lossy(bound, after);
    // Rule 7: a rewrite that loses a record keeps its restore entry even when the text is the same.
    // A rename leaves a typed spelling of the old name as it is, but the rename back prints the name
    // as the tab spells it, so that text comes back whole.
    if (text === cell.f && !loses) {
      if (run.renamed && print(bound, tab.id, before, before) !== cell.f) push([tab.id, rid, cid, cell.f, was, { ids: was }]);
      continue;
    }
    if (!loses && print(bound, tab.id, before, before) !== cell.f) {
      const now = bind(text, tab.id, after);
      if (now !== null) push([tab.id, rid, cid, cell.f, was, { ids: idsOf(now) }]);
    }
    if (loses) {
      const forward = slotsOf(text, tab.id, after);
      push([tab.id, rid, cid, cell.f, originalSlots(cell.f, tab.id, before), forward ? forward.keys : null]);
    }
    if (text !== cell.f) put(run, tab, r, c, { ...cell, f: text });
  }

  // The inverse undoes what the restore put back before it undoes the rewrite.
  return [...undoRestores(runRestore(run, after, restore, judged), after), ...back];
}

// Whether a whole-text restore's cell still holds the formula it left: the same references, and the
// same text around them, so a coworker's edit to the rest of the formula is never put back over.
const holdsWhole = (bound, f, ids) => bound !== null && cornersUnordered(idsOf(bound)) === cornersUnordered(ids) && skeletonOf(bound.f) === skeletonOf(f);

// Rule 6: a restore is judged against what its cell meant right before this step's own rewrite.
// A step that moves cells between rows (a sort inside some columns) judges a whole-text restore on
// a cell it fills at the cell whose content it moves there (`from` names that row), by the whole
// formula: it holds while that formula is still `f` but for its references, each naming the
// records in `ids` (a one-cell reference to a deleted record as #REF!), so a coworker's change to
// the rest of the formula is not undone.
function judgeRestore(run, before, restore, from = () => null) {
  const tabById = (id) => run.wb.sheets().find((t) => t.id === id) ?? null;
  const meantBefore = new Map();
  const keysBefore = new Map();
  // A one-cell reference to a record a coworker deleted since reads #REF!, as their rewrite left it.
  const cut = (ref) => {
    if (!Array.isArray(ref) || ref[0] === "~" || ref[1] !== ref[3] || ref[2] !== ref[4]) return false;
    const one = before.get(ref[0]);
    return !one || (typeof ref[1] === "string" && !one.rowAt.has(ref[1])) || (typeof ref[2] === "string" && !one.colAt.has(ref[2]));
  };
  for (const entry of restore) {
    const [sid, rid, cid, f, , guard] = entry;
    if (!guard) continue;
    const source = guard.ids === undefined ? null : from(sid, rid, cid);
    const tab = tabById(sid);
    const r = tab ? tab.backing.rowIndex(source ?? rid) : -1;
    const c = tab ? tab.backing.colIndex(cid) : -1;
    if (r < 0 || c < 0) continue;
    const cell = tab.backing.cell(r, c);
    if (!cell || cell.f === undefined) continue;
    if (guard.ids === undefined) {
      const slots = slotsOf(cell.f, sid, before);
      keysBefore.set(entry, slots === null || slots.keys.length !== guard.length ? null : slots.keys);
      continue;
    }
    const pre = bind(cell.f, sid, before);
    if (source !== null) {
      const left = fromIds(f, guard.ids.map((ref) => (cut(ref) ? null : ref)));
      meantBefore.set(entry, pre !== null && left !== null && idForm(pre) === idForm(left));
      continue;
    }
    meantBefore.set(entry, holdsWhole(pre, f, guard.ids));
  }

  return { meantBefore, keysBefore };
}

// Puts back each restore entry whose guard still holds, in the frame after the step's own writes.
// Returns what it changed, [sheet, row, col, old text, new text], so the caller's inverse can put
// those cells back byte for byte even when coworkers moved rows in between.
function runRestore(run, after, restore, { meantBefore, keysBefore }) {
  const tabById = (id) => run.wb.sheets().find((t) => t.id === id) ?? null;
  const changes = [];
  for (const entry of restore) {
    const [sid, rid, cid, f, refs, guard] = entry;
    const tab = tabById(sid);
    const r = tab ? tab.backing.rowIndex(rid) : -1;
    const c = tab ? tab.backing.colIndex(cid) : -1;
    if (r < 0 || c < 0) continue;
    const cell = tab.backing.cell(r, c);
    if (!cell || cell.f === undefined) continue;
    let text;
    if (guard === null) {
      text = refs === null ? f : printIds(f, refs, sid, after) ?? f;
    } else if (guard.ids !== undefined) {
      // The text comes back printed from the ids it meant, so a coworker's insert of another row or
      // column since then shifts it as it shifted the cell; with no such shift it is f as typed.
      const now = bind(cell.f, sid, after);
      const stillMeans = holdsWhole(now, f, guard.ids) || meantBefore.get(entry) === true;
      if (!stillMeans) continue;
      text = printIds(f, refs, sid, after);
      if (text === null) continue;
    } else {
      const whole = refs !== null ? slotsOf(f, sid, after) : null;
      const current = whole ? slotsOf(cell.f, sid, after) : null;
      const pre = keysBefore.get(entry) ?? null;
      const leftAsIs = current && (JSON.stringify(current.keys) === JSON.stringify(guard) || (pre !== null && JSON.stringify(pre) === JSON.stringify(guard)));
      text = whole && leftAsIs && JSON.stringify(whole.keys) === JSON.stringify(refs.keys) ? f : refs === null ? null : restoreSlots(cell.f, sid, after, refs, guard, pre);
      if (text === null) continue;
    }
    if (text === cell.f) continue;
    changes.push([sid, rid, cid, cell.f, text]);
    put(run, tab, r, c, { ...cell, f: text });
  }
  return changes;
}

// Whole-text restores that undo what `runRestore` changed: each old text comes back while its
// cell still means what the restore left. `home` says where the inverse finds the cell and what
// text it had (a sort moves cells and shifts their text; any other step leaves both).
// The undo of restores that ran in order runs them back in the reverse order: two on one cell undo the later one first.
function undoRestores(changes, frame, home = (sid, rid, cid, old, text) => ({ row: rid, f: old, now: text })) {
  const out = [];
  for (const change of changes) {
    const [sid, , cid] = change;
    const { row, f, now } = home(...change);
    const was = bind(f, sid, frame);
    const left = bind(now, sid, frame);
    if (was !== null && left !== null) out.push([sid, row, cid, f, idsOf(was), { ids: idsOf(left) }]);
  }
  return out.reverse();
}

// A move (cut and paste): the block of cells at rows x cols goes to the same shape at to.rows x
// to.cols, on the same tab or another. A reference whose ends all lie inside the block follows it;
// one whose ends all lie inside the cells the block lands on, outside the block, loses them (#REF!).
// The cells the block leaves become empty, or take fill's contents when an undo gives them back.
// A rule (not a chart) wholly inside the block goes with it; one wholly inside the place goes.
// The inverse is the move back with the cells it covered as fill, each formula carrying the ids it
// meant as a set's undo does, plus a whole-text restore for each formula the move back would not
// give its text again.
function applyMove(run, action, restore, inverseStep) {
  const { wb, derive, computed } = run;
  const to = action.to ?? {};
  const src = wb.sheets().find((t) => t.id === action.sheet);
  const dst = wb.sheets().find((t) => t.id === to.sheet);
  if (!src || !dst) return refusal("missing_sheet", "a move names tabs that are not in the workbook");
  if (!distinctIds(action.rows) || !distinctIds(action.cols) || !distinctIds(to.rows ?? []) || !distinctIds(to.cols ?? [])) return refusal("bad_action", "a move names distinct rows and columns");
  if (action.rows.length === 0 || action.cols.length === 0 || to.rows.length !== action.rows.length || to.cols.length !== action.cols.length) return refusal("bad_action", "a move's block and its place have the same shape");
  const sb = src.backing;
  const db = dst.backing;
  const sr = action.rows.map((id) => sb.rowIndex(id));
  const sc = action.cols.map((id) => sb.colIndex(id));
  const dr = to.rows.map((id) => db.rowIndex(id));
  const dc = to.cols.map((id) => db.colIndex(id));
  if ([...sr, ...dr].some((at) => at < 0)) return refusal("missing_row", "a moved row is not in the sheet");
  if ([...sc, ...dc].some((at) => at < 0)) return refusal("missing_col", "a moved column is not in the sheet");
  // A merge the block holds whole goes with it, spans and all, as Google Sheets moves it. One the
  // block's edge cuts, or one on the place that is not going, is refused.
  const boxesIn = (b, rows, cols) => {
    const rowIds = new Set(rows);
    const colIds = new Set(cols);
    return mergeBoxes(b).flatMap((box) => {
      const spanRows = b.rows().slice(box.row, box.bottom + 1).map((row) => row.id);
      const spanCols = b.cols().slice(box.col, box.right + 1).map((col) => col.id);
      const rowsIn = spanRows.filter((id) => rowIds.has(id)).length;
      const colsIn = spanCols.filter((id) => colIds.has(id)).length;
      if (rowsIn === 0 || colsIn === 0) return [];
      return [{ anchor: [spanRows[0], spanCols[0]], end: [spanRows.at(-1), spanCols.at(-1)], whole: rowsIn === spanRows.length && colsIn === spanCols.length }];
    });
  };
  const goingBoxes = boxesIn(sb, action.rows, action.cols);
  const alsoGoing = (one) => src.id === dst.id && goingBoxes.some((box) => box.anchor[0] === one.anchor[0] && box.anchor[1] === one.anchor[1]);
  if (goingBoxes.some((box) => !box.whole) || boxesIn(db, to.rows, to.cols).some((box) => !alsoGoing(box))) return refusal("merge_cut", "Cut and paste moves a merged cell only whole, and can't paste onto one.");
  const before = frameOf(wb);
  const judged = judgeRestore(run, before, restore);
  const key = (sid, rid, cid) => `${sid}\u0000${rid}\u0000${cid}`;
  const block = new Set(action.rows.flatMap((rid) => action.cols.map((cid) => key(src.id, rid, cid))));
  const landing = new Set(to.rows.flatMap((rid) => to.cols.map((cid) => key(dst.id, rid, cid))));
  // One side of the move: where each of its rows and columns is, and whether two of them have only
  // rows or columns of the side between them. A cut under a filter leaves the hidden rows it passes.
  const lines = (ids, places) => {
    const at = new Map(ids.map((id, i) => [id, places[i]]));
    const order = new Map([...places].sort((a, b) => a - b).map((place, i) => [place, i]));
    const nth = (id) => order.get(at.get(id));
    return { ids, at: (id) => at.get(id), whole: (a, b) => at.has(a) && at.has(b) && nth(b) - nth(a) === at.get(b) - at.get(a) };
  };
  const leaving = { sheet: src.id, rows: lines(action.rows, sr), cols: lines(action.cols, sc) };
  const arriving = { sheet: dst.id, rows: lines(to.rows, dr), cols: lines(to.cols, dc) };
  const covered = ({ sheet, rows, cols }) => (ref) => Array.isArray(ref) && ref[0] === sheet && rows.whole(ref[1], ref[3]) && cols.whole(ref[2], ref[4]);
  // Where a range goes with the move, or null when it stays: all of it has to move, and its lines
  // have to land side by side.
  const follow = (from, onto) => {
    const inBlock = covered(from);
    const row = (id) => onto.rows.ids[from.rows.ids.indexOf(id)];
    const col = (id) => onto.cols.ids[from.cols.ids.indexOf(id)];
    const apart = (side, a, b) => side.at(b) - side.at(a);
    return (ref) => {
      if (!inBlock(ref)) return null;
      const moved = [onto.sheet, row(ref[1]), col(ref[2]), row(ref[3]), col(ref[4])];
      return apart(onto.rows, moved[1], moved[3]) === apart(from.rows, ref[1], ref[3]) && apart(onto.cols, moved[2], moved[4]) === apart(from.cols, ref[2], ref[4]) ? moved : null;
    };
  };
  // The ids a formula means after a move from one side to the other.
  const mover = (from, onto) => {
    const followed = follow(from, onto);
    const inPlace = covered(onto);
    return (ids) => ids.map((ref) => followed(ref) ?? (inPlace(ref) ? null : ref));
  };
  const forward = mover(leaving, arriving);
  const backward = mover(arriving, leaving);
  const following = follow(leaving, arriving);
  const goes = (ref) => following(ref) !== null;
  const rewrite = (f, sid, map, home = sid) => {
    const bound = bind(f, sid, before);
    if (bound === null) return f;
    const ids = idsOf(bound);
    const next = map(ids);
    if (home === sid && JSON.stringify(next) === JSON.stringify(ids)) return f;
    const moved = fromIds(f, next);
    return moved === null ? f : print(moved, home, before, before);
  };
  // A data check, dropdown list or conditional format whose range lies wholly inside the block goes
  // with it, its range, source and formula rewritten as a moved formula's are. One wholly inside the
  // place goes, as the look the place's cells had does, and the undo puts it back. One partly inside
  // the block splits, as Google Sheets splits it: the part inside goes with the block under the
  // rule's id, and each rectangle of the rest stays as a rule of its own, `<id>-<n>` with the first
  // free n, unless it lies wholly inside the place. A rule that one A1 range per piece cannot write
  // keeps its range. An undo or redo splits nothing: its rule entries put each rule back as it was.
  // One only partly inside the place keeps its range. Charts stay where they are.
  const inside = (sheet, holds) => (rule) => {
    if (rule.kind === "chart") return false;
    const bound = bind(`=${rule.range}`, sheet, before);
    const ids = bound === null ? [] : idsOf(bound);
    return ids.length > 0 && ids.every(holds);
  };
  // Between tabs, a formula rule that reads cells outside its block stays on its tab, whether on the
  // block or on the place: a rule formula reads only its own tab, so carried away it would match
  // nothing. Holding both ends keeps the undo, a move back, from dropping the rule left behind.
  const anchored = (sheet, holds) => (rule) => {
    if (src.id === dst.id || rule.f === undefined) return false;
    const bound = bind(rule.f, sheet, before);
    return bound === null || !idsOf(bound).every(holds);
  };
  const span = (list) => (Math.max(...list) - Math.min(...list) === list.length - 1 ? [Math.min(...list), Math.max(...list)] : null);
  const boxOf = (rows, cols) => {
    const [r, c] = [span(rows), span(cols)];
    return r === null || c === null ? null : { top: r[0], bottom: r[1], left: c[0], right: c[1] };
  };
  const blockBox = inverseStep || boxOf(dr, dc) === null ? null : boxOf(sr, sc);
  const placeBox = src.id === dst.id ? boxOf(dr, dc) : null;
  const within = (piece, box) => box !== null && piece.top >= box.top && piece.bottom <= box.bottom && piece.left >= box.left && piece.right <= box.right;
  const taken = new Set([...sb.rules(), ...db.rules()].map((rule) => rule.id));
  const piece = (rule, whole, area) => ({ ...rule, range: areaText(area), ...(rule.f !== undefined ? { f: moveAnchored(rule.f, src.id, before, before, area.top - whole.top, area.left - whole.left) } : {}) });
  const split = (rule) => {
    const area = blockBox === null || rule.kind === "chart" ? null : areaOf(rule.range);
    if (area === null || area.sheet !== null) return null;
    const whole = { top: area.top, bottom: area.bottom ?? Infinity, left: area.left, right: area.right ?? Infinity };
    const cut = { top: Math.max(whole.top, blockBox.top), bottom: Math.min(whole.bottom, blockBox.bottom), left: Math.max(whole.left, blockBox.left), right: Math.min(whole.right, blockBox.right) };
    if (cut.top > cut.bottom || cut.left > cut.right) return null;
    const rest = [
      { ...whole, bottom: cut.top - 1 },
      { ...whole, top: cut.bottom + 1 },
      { ...cut, left: whole.left, right: cut.left - 1 },
      { ...cut, left: cut.right + 1, right: whole.right },
    ].filter((one) => one.top <= one.bottom && one.left <= one.right);
    if (rest.length === 0 || rest.some((one) => areaText(one) === null)) return null;
    const part = piece(rule, whole, cut);
    if (anchored(src.id, goes)(part)) return null;
    return { part, rest: rest.filter((one) => !within(one, placeBox)).map((one) => ({ ...piece(rule, whole, one), id: freeRuleId(taken, rule.id) })) };
  };
  const splits = sb.rules().map(split).filter((one) => one !== null);
  const going = [...sb.rules().filter((rule) => inside(src.id, goes)(rule) && !anchored(src.id, goes)(rule)), ...splits.map((one) => one.part)];
  const goingIds = new Set(going.map((rule) => rule.id));
  const ending = db.rules().filter((rule) => !(src.id === dst.id && goingIds.has(rule.id)) && inside(dst.id, covered(arriving))(rule) && !anchored(dst.id, covered(arriving))(rule));
  const endingIds = new Set(ending.map((rule) => rule.id));
  if (src.id !== dst.id && db.rules().some((rule) => goingIds.has(rule.id) && !endingIds.has(rule.id))) return refusal("exists", "a rule the move carries has the id of a rule on the tab it goes to");
  const carried = going.map((rule) => ({
    ...rule,
    range: rewrite(`=${rule.range}`, src.id, forward, dst.id).slice(1),
    ...(rule.source !== undefined ? { source: rewrite(`=${rule.source}`, src.id, forward, dst.id).slice(1) } : {}),
    ...(rule.f !== undefined ? { f: rewrite(rule.f, src.id, forward, dst.id) } : {}),
  }));
  const extraOf = (cell, col) => { const extra = cell ? cellExtra(cell, col) : { fmt: null }; return { ...extra, css: extra.css ?? "" }; };
  // A moved cell looks the same at its place: the format it shows, its own or its column's, comes
  // with it, written as its own only where the place's column shows another ("" is automatic).
  // Between two columns that show the same format it keeps its own format as it is.
  // A cell `fmt` lists (an undo's) takes the format it shows as its own while it still shows it.
  const lookOf = (cell, from, into, kept) => {
    const extra = extraOf(cell, from);
    const was = from.fmt ?? "";
    const now = into.fmt ?? "";
    if (!cell) return extra;
    const shows = cell.fmt ?? was;
    if (shows === kept) return { ...extra, fmt: shows };
    if (was === now) return extra;
    return { ...extra, fmt: shows === now ? null : shows };
  };
  const own = new Map((action.fmt ?? []).map(([row, col, fmt]) => [key(src.id, row, col), fmt]));
  const cells = { [src.id]: [], [dst.id]: [] };
  const kept = [];
  const traced = [];
  action.rows.forEach((rid, i) => action.cols.forEach((cid, j) => {
    const cell = sb.cell(sr[i], sc[j]);
    let content = inverseContent(cell);
    if (content !== null && typeof content === "object") {
      const text = rewrite(content.f, src.id, forward, dst.id);
      traced.push({ sid: src.id, rid, cid, f: content.f, at: [dst.id, to.rows[i], to.cols[j]], text });
      content = { ...content, f: text };
    }
    const from = sb.cols()[sc[j]];
    const into = db.cols()[dc[j]];
    cells[dst.id].push([to.rows[i], to.cols[j], content, lookOf(cell, from, into, own.get(key(src.id, rid, cid)))]);
    if (cell?.fmt !== undefined && cell.fmt === (from.fmt ?? "") && cell.fmt !== (into.fmt ?? "")) kept.push([to.rows[i], to.cols[j], cell.fmt]);
  }));
  const fill = new Map(printSet({ v: 1, t: "set", sheet: src.id, cells: action.fill ?? [] }, () => [null, before]).cells.map((entry) => [key(src.id, entry[0], entry[1]), entry]));
  const covers = [];
  to.rows.forEach((rid, i) => to.cols.forEach((cid, j) => {
    if (block.has(key(dst.id, rid, cid))) return;
    const cell = db.cell(dr[i], dc[j]);
    covers.push([rid, cid, inverseContent(cell), extraOf(cell, db.cols()[dc[j]])]);
  }));
  action.rows.forEach((rid, i) => action.cols.forEach((cid, j) => {
    if (landing.has(key(src.id, rid, cid))) return;
    const given = fill.get(key(src.id, rid, cid));
    cells[src.id].push(given ? [rid, cid, given[2], given[3]] : [rid, cid, null, { fmt: null, css: "" }]);
  }));
  for (const tab of wb.sheets()) {
    const b = tab.backing;
    b.rows().forEach((row, r) => b.cols().forEach((col, c) => {
      const cell = b.cell(r, c);
      if (!cell || cell.f === undefined) return;
      const where = key(tab.id, row.id, col.id);
      if (block.has(where) || landing.has(where)) return;
      const text = rewrite(cell.f, tab.id, forward);
      if (text !== cell.f) traced.push({ sid: tab.id, rid: row.id, cid: col.id, f: cell.f, at: [tab.id, row.id, col.id], text, r, c });
    }));
  }
  const undos = [];
  const step = (tab, one) => {
    const out = apply(tab.backing, one, { derive, formulas: {}, computed });
    if (out.out !== "applied") return out;
    undos.push(() => apply(tab.backing, out.inverse, { derive, formulas: {}, computed }));
    for (const change of out.changes.cells) run.changed.cells.push({ ...change, sheet: tab.id });
    return null;
  };
  const placeOf = ([rid, cid]) => [to.rows[action.rows.indexOf(rid)], to.cols[action.cols.indexOf(cid)]];
  const steps = [
    ...goingBoxes.map((box) => [src, { v: 1, t: "unmerge", sheet: src.id, row: box.anchor[0], col: box.anchor[1] }]),
    ...(src.id === dst.id ? [dst] : [dst, src]).filter((tab) => cells[tab.id].length > 0).map((tab) => [tab, { v: 1, t: "set", sheet: tab.id, cells: cells[tab.id] }]),
    ...goingBoxes.map((box) => [dst, { v: 1, t: "merge", sheet: dst.id, from: placeOf(box.anchor), to: placeOf(box.end), clears: [] }]),
  ];
  for (const [tab, one] of steps) {
    const refused = step(tab, one);
    if (refused !== null) {
      for (const undo of undos.reverse()) undo();
      return refused;
    }
  }
  if (goingBoxes.length > 0) run.changed.structure = true;
  run.undo = () => { for (const undo of undos.slice().reverse()) undo(); };
  for (const one of traced) {
    if (one.r === undefined) continue;
    const tab = wb.sheets().find((t) => t.id === one.sid);
    put(run, tab, one.r, one.c, { ...tab.backing.cell(one.r, one.c), f: one.text });
  }
  if (going.length > 0 || ending.length > 0) {
    const leave = (tab, ids) => tab.backing.rules().filter((rule) => !ids.has(rule.id));
    const rest = splits.flatMap((one) => one.rest);
    if (src.id === dst.id) putRules(run, dst, [...leave(dst, new Set([...goingIds, ...endingIds])), ...carried, ...rest]);
    else {
      if (going.length > 0) putRules(run, src, [...leave(src, goingIds), ...rest]);
      putRules(run, dst, [...leave(dst, endingIds), ...carried]);
    }
  }
  const restored = runRestore(run, frameOf(wb), restore, judged);
  const back = [];
  for (const one of traced) {
    const [sid, rid, cid] = one.at;
    const tab = wb.sheets().find((t) => t.id === sid);
    const cell = tab.backing.cell(tab.backing.rowIndex(rid), tab.backing.colIndex(cid));
    if (!cell || cell.f === undefined) continue;
    const again = rewrite(cell.f, sid, backward, one.sid);
    if (again === one.f) continue;
    const meant = bind(one.f, one.sid, before);
    const left = bind(again, one.sid, before);
    if (meant !== null && left !== null) back.push([one.sid, one.rid, one.cid, one.f, idsOf(meant), { ids: idsOf(left) }]);
  }
  const landedHere = new Set(traced.map((one) => key(...one.at)));
  const undo = undoRestores(restored.filter(([sid, rid, cid]) => !landedHere.has(key(sid, rid, cid))), before);
  const inverse = { v: 1, t: "move", sheet: dst.id, rows: to.rows.slice(), cols: to.cols.slice(), to: { sheet: src.id, rows: action.rows.slice(), cols: action.cols.slice() }, ...(covers.length > 0 ? { fill: bindSetInverse({ v: 1, t: "set", sheet: dst.id, cells: covers }, before).cells } : {}), ...(kept.length > 0 ? { fmt: kept } : {}) };
  return { out: "applied", inverse: { action: inverse, restore: [...undo, ...back] }, changed: run.changed };
}

// A sort: `rows` in their new order, `cols` null for the whole width (the row records move, to the
// keys of the places they fill) or a list of columns (the cells of those columns move between the
// same row records). A formula inside the block keeps its relative shape, as a copy keeps it; a
// formula outside keeps its text, so it reads what now sits at its address, and after a whole-width
// sort the engine scans the tab again (`changed.sorted`). The inverse is the sort back, plus a
// whole-text restore for each formula whose shift there and back does not give its text again (a
// row above row 1, a spelling). A frozen row is not sorted whole width. A merge the sort would cut
// is refused, by the row move of a whole-width sort and here for a sort inside some columns (the room
// codec's `#flat` places say the same), and so is a column that is not there, by the cell write.
const distinctIds = (list) => Array.isArray(list) && list.length > 0 && list.every((id) => typeof id === "string") && new Set(list).size === list.length;
// Two rows can share one order key (two people adding a row at the end at the same moment). A sort
// that copied its slots' keys would leave such rows in id order, so a run of slots sharing one key,
// or a slot sharing its key with the row beside it, gets fresh keys between its neighbours, when the
// run's rows sit together and the neighbours' keys leave room.
function freshTies(rows, slots, pos) {
  const out = pos.slice();
  for (let start = 0; start < out.length; ) {
    let end = start;
    while (end + 1 < out.length && out[end + 1] === out[start]) end++;
    const together = slots[end] - slots[start] === end - start;
    const lo = start > 0 && slots[start - 1] === slots[start] - 1 ? out[start - 1] : rows[slots[start] - 1]?.pos ?? null;
    const hi = rows[slots[end] + 1]?.pos ?? null;
    const tied = end > start || lo === out[start] || hi === out[end];
    if (tied && together && (lo === null || hi === null || lo < hi)) out.splice(start, end - start + 1, ...keysBetween(lo, hi, end - start + 1));
    start = end + 1;
  }
  return out;
}
// A sort's kept keys put its rows back only when they land in the places the rows hold now: a row a
// coworker inserted among them since would otherwise take another row number under its formulas.
function keepsSlots(rows, slots, ids, pos) {
  const keyOf = new Map(ids.map((id, i) => [id, pos[i]]));
  const order = rows.map((row) => ({ id: row.id, pos: keyOf.get(row.id) ?? row.pos, sorted: keyOf.has(row.id) }));
  order.sort((x, y) => (x.pos !== y.pos ? (x.pos < y.pos ? -1 : 1) : x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return order.flatMap((one, at) => (one.sorted ? [at] : [])).every((at, i) => at === slots[i]);
}

// The ids each reference of `f` names in `left`, the text a sort wrote when it moved `f` by `d`
// rows: null for a reference the shift cut (#REF!). Null when `left` is not `f` so moved.
function landedIds(f, left, sid, frame, d) {
  const now = bind(left, sid, frame);
  const parsed = parse(f.slice(1));
  if (now === null || parsed.error) return null;
  const live = idsOf(now);
  const ids = parsed.refs.map((node) => (shiftRows(`=${f.slice(1).slice(node.span[0], node.span[1])}`, d) === "=#REF!" ? null : live.shift() ?? null));
  const then = fromIds(f, ids);
  return then !== null && idForm(then) === idForm(now) ? ids : null;
}

function applySort(run, action, restore) {
  const { wb, derive, computed } = run;
  if (!distinctIds(action.rows) || (action.cols !== null && !distinctIds(action.cols))) return refusal("bad_action", "a sort names distinct rows and columns");
  const tab = wb.sheets().find((t) => t.id === action.sheet);
  if (!tab) return refusal("missing_sheet", `no tab ${JSON.stringify(action.sheet)}`);
  if (action.pos !== undefined && (action.cols !== null || !Array.isArray(action.pos) || action.pos.length !== action.rows.length || !action.pos.every(isKey))) return refusal("bad_action", "a sort's pos is one order key per row, for a whole-width sort");
  if (action.to !== undefined && (action.cols === null || !distinctIds(action.to) || action.to.length !== action.rows.length || !action.to.every((id) => action.rows.includes(id)))) return refusal("bad_action", "a sort's to is a reordering of its rows, for a sort inside some columns");
  const b = tab.backing;
  const before = frameOf(wb);
  const fromRow = action.cols !== null && action.to !== undefined ? new Map(action.to.map((id, i) => [id, action.rows[i]])) : null;
  const judged = judgeRestore(run, before, restore, (sid, rid, cid) => (fromRow !== null && sid === tab.id && action.cols.includes(cid) ? fromRow.get(rid) ?? null : null));
  const was = action.rows.map((id) => b.rowIndex(id));
  if (was.some((at) => at < 0)) return refusal("missing_row", "a sorted row is not in the sheet");
  if (action.cols === null && was.some((at) => b.rows()[at].frozen)) return refusal("bad_action", "a frozen row is not sorted");
  const slots = was.slice().sort((x, y) => x - y);
  const shifted = [];
  const narrowMoved = [];
  let step;
  let inverse;
  if (action.cols === null) {
    const pos = action.pos !== undefined && keepsSlots(b.rows(), slots, action.rows, action.pos) ? action.pos : freshTies(b.rows(), slots, slots.map((at) => b.rows()[at].pos));
    const minted = pos.some((key, i) => key !== b.rows()[slots[i]].pos);
    const old = action.rows.map((id, i) => ({ id, at: was[i], pos: b.rows()[was[i]].pos }));
    for (const one of old) {
      b.rows()[one.at].cells.forEach((cell, c) => {
        if (cell && cell.f !== undefined) shifted.push({ row: one.id, back: one.id, col: b.cols()[c].id, f: cell.f, from: one.at });
      });
    }
    step = { v: 1, t: "changeRows", sheet: tab.id, rows: action.rows.map((id, i) => ({ id, pos: pos[i] })) };
    const home = old.slice().sort((x, y) => x.at - y.at);
    inverse = { v: 1, t: "sort", sheet: tab.id, rows: home.map((one) => one.id), cols: null, ...(minted ? { pos: home.map((one) => one.pos) } : {}) };
  } else {
    const cells = [];
    const places = action.to !== undefined ? action.to.map((id) => b.rowIndex(id)) : slots;
    if (places.some((at) => at < 0)) return refusal("missing_row", "a sort's target row is not in the sheet");
    const within = action.cols.map((id) => b.colIndex(id));
    if (action.to === undefined && mergeBoxes(b).some((box) => was.some((at) => box.row <= at && box.bottom >= at) && within.some((c) => box.col <= c && box.right >= c))) {
      return refusal("merge_cut", "a sort inside some columns does not move a merged cell");
    }
    action.rows.forEach((id, i) => {
      const target = b.rows()[places[i]].id;
      for (const colId of action.cols) {
        const c = b.colIndex(colId);
        const cell = b.cell(was[i], c);
        let content = inverseContent(cell);
        if (content !== null && typeof content === "object") {
          narrowMoved.push({ src: id, dst: target, col: colId, d: places[i] - was[i], f: content.f });
          content = { ...content, f: shiftRows(content.f, places[i] - was[i]) };
        }
        const extra = cell ? cellExtra(cell, b.cols()[c]) : { fmt: null };
        cells.push([target, colId, content, { ...extra, css: extra.css ?? "" }]);
      }
    });
    step = { v: 1, t: "set", sheet: tab.id, cells };
  }
  const out = apply(b, step, { derive, formulas: {}, computed });
  if (out.out !== "applied") return out;
  // A narrow sort is undone by the sort back along the same rows: each row's cells go back to the
  // row they came from, by id, so rows a coworker moved, added or deleted since do not misdirect it.
  if (action.cols !== null) {
    const to = action.to ?? slots.map((at) => b.rows()[at].id);
    inverse = { v: 1, t: "sort", sheet: tab.id, rows: to.slice(), cols: action.cols.slice(), to: action.rows.slice() };
  }
  run.undo = () => apply(b, out.inverse, { derive, formulas: {}, computed });
  for (const change of out.changes.cells) run.changed.cells.push({ ...change, sheet: tab.id });
  for (const change of out.changes.rows ?? []) run.changed.rows.push({ ...change, sheet: tab.id });
  run.changed.structure = action.cols === null;
  if (action.cols === null) run.changed.sorted.push(tab.id);
  const back = [];
  for (const one of shifted) {
    const delta = one.delta ?? b.rowIndex(one.row) - one.from;
    one.d = delta;
    const text = shiftRows(one.f, delta);
    if (one.delta === undefined && text !== one.f) {
      const r = b.rowIndex(one.row);
      const c = b.colIndex(one.col);
      put(run, tab, r, c, { ...b.cell(r, c), f: text });
    }
    const home = shiftRows(text, -delta);
    if (home === one.f) continue;
    const meant = bind(one.f, tab.id, before);
    const left = bind(home, tab.id, before);
    if (meant !== null && left !== null) back.push([tab.id, one.back, one.col, one.f, idsOf(meant), { ids: idsOf(left) }]);
  }
  // A sort is undone by the sort back, which moves each cell home and shifts its text by the same
  // rows the other way; a cell the restore changed comes back to its old text in that frame.
  const moved = new Map(shifted.map((one) => [`${one.row}\u0000${one.col}`, one]));
  const home = (sid, rid, cid, old, text) => {
    const one = sid === tab.id ? moved.get(`${rid}\u0000${cid}`) : undefined;
    return one ? { row: one.back, f: one.f, now: shiftRows(text, -one.d) } : { row: rid, f: old, now: text };
  };
  const restored = runRestore(run, frameOf(wb), restore, judged);
  const landed = new Set(narrowMoved.map((one) => `${one.dst}\u0000${one.col}`));
  const undo = undoRestores(restored.filter(([, rid, cid]) => !landed.has(`${rid}\u0000${cid}`)), before, home);
  // A moved formula comes home on undo printed from the ids it meant, while the formula the undo
  // moves home is still the one this sort left there: a shift by the rows between its two places
  // would misread rows a coworker inserted or deleted between them since. A formula a coworker
  // changed goes home shifted, as a copy moves it. Where this step's own restore wrote another
  // formula, it comes back while the shift back means what it means now.
  const narrowBack = [];
  for (const one of narrowMoved) {
    const cell = b.cell(b.rowIndex(one.dst), b.colIndex(one.col));
    if (!cell || cell.f === undefined) continue;
    const meant = bind(one.f, tab.id, before);
    if (meant === null) continue;
    const arrived = shiftRows(one.f, one.d) === one.f ? null : landedIds(one.f, cell.f, tab.id, before, one.d);
    if (arrived !== null) {
      narrowBack.push([tab.id, one.src, one.col, one.f, idsOf(meant), { ids: arrived }]);
      continue;
    }
    const again = shiftRows(cell.f, -one.d);
    if (again === one.f) continue;
    const left = bind(again, tab.id, before);
    if (left !== null) narrowBack.push([tab.id, one.src, one.col, one.f, idsOf(meant), { ids: idsOf(left) }]);
  }
  return { out: "applied", inverse: { action: inverse, restore: [...undo, ...back, ...narrowBack] }, changed: run.changed };
}
