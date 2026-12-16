// The model backing: a store over a codec sheet model (GRAMMAR.md) that works by
// position and holds no rules. The reducer puts the rules on top.

import { byRule, copyRule } from "./codec/rules.js";

const trim = (cells) => {
  while (cells.length > 0 && cells[cells.length - 1] === null) cells.pop();
};

const copyCell = (cell) => (cell ? { ...cell } : null);

function copySheet(sheet) {
  const copy = { ...sheet };
  copy.cols = (sheet.cols ?? []).map((col) => ({ ...col }));
  copy.rows = (sheet.rows ?? []).map((row) => ({ ...row, cells: (row.cells ?? []).map(copyCell) }));
  if (sheet.rules) copy.rules = sheet.rules.map(copyRule);
  return copy;
}

const formulasIn = (cells) => cells.filter((cell) => cell && cell.f !== undefined).length;

export function modelBacking(sheet, { sheetId = null } = {}) {
  const store = copySheet(sheet);
  const rowIds = new Map();
  const colIds = new Map();
  let formulas = 0;
  // While no row id repeats, rowIds is put right only as far as a lookup asks. Every row before
  // `settled` is at the index rowIds holds for it. A later row is there too when the row at that
  // index has its id, and the lookup that finds otherwise puts the rows from `settled` right, up
  // to the row it wants. A table with a repeated id gets the whole map again after every change,
  // as every table once did.
  let settled = 0;
  let distinct = true;

  const indexRows = () => {
    rowIds.clear();
    store.rows.forEach((row, i) => rowIds.set(row.id, i));
    settled = store.rows.length;
    distinct = rowIds.size === settled;
  };
  const indexCols = () => {
    colIds.clear();
    store.cols.forEach((col, i) => colIds.set(col.id, i));
  };
  indexRows();
  indexCols();
  formulas = store.rows.reduce((sum, row) => sum + formulasIn(row.cells), 0);

  const rowIndex = (id) => {
    const at = rowIds.get(id);
    if (at === undefined) return -1;
    if (store.rows[at]?.id === id) return at;
    while (settled < store.rows.length) {
      const row = store.rows[settled];
      rowIds.set(row.id, settled);
      settled += 1;
      if (row.id === id) break;
    }
    return rowIds.get(id);
  };

  const putFields = (record, fields, keys) => {
    for (const key of keys) {
      if (!(key in fields)) continue;
      if (fields[key] === undefined) delete record[key];
      else record[key] = fields[key];
    }
  };

  return {
    sheetId,
    sheet: store,
    rows: () => store.rows,
    cols: () => store.cols,
    rowIndex,
    colIndex: (id) => colIds.get(id) ?? -1,
    frozen: () => ({
      rows: store.rows.filter((row) => row.frozen).length,
      cols: store.freezeCols ?? 0,
    }),
    hasFormula: () => formulas > 0,
    cell: (r, c) => store.rows[r].cells[c] ?? null,

    putCell(r, c, cell) {
      const cells = store.rows[r].cells;
      const before = cells[c] ?? null;
      while (cells.length <= c) cells.push(null);
      cells[c] = cell ?? null;
      trim(cells);
      const had = before && before.f !== undefined;
      const has = cell != null && cell.f !== undefined;
      if (had && !has) formulas -= 1;
      if (!had && has) formulas += 1;
    },

    insertRow(r, record) {
      const row = { id: record.id, pos: record.pos, cells: (record.cells ?? []).map(copyCell) };
      if (record.frozen !== undefined) row.frozen = record.frozen;
      if (record.hidden === true) row.hidden = true;
      if (record.style !== undefined) row.style = record.style;
      trim(row.cells);
      const fresh = distinct && !rowIds.has(row.id);
      store.rows.splice(r, 0, row);
      if (fresh) {
        rowIds.set(row.id, r);
        if (settled >= r) settled = r + 1;
      } else indexRows();
      formulas += formulasIn(row.cells);
      return row;
    },

    removeRow(r) {
      const [record] = store.rows.splice(r, 1);
      formulas -= formulasIn(record.cells);
      rowIds.delete(record.id);
      if (distinct) settled = Math.min(settled, r);
      else for (let i = r; i < store.rows.length; i++) rowIds.set(store.rows[i].id, i);
      return record;
    },

    putRow(r, fields) {
      putFields(store.rows[r], fields, ["id", "pos", "frozen", "hidden", "style"]);
      if ("id" in fields || !distinct) indexRows();
    },

    moveRow(from, to) {
      const [row] = store.rows.splice(from, 1);
      store.rows.splice(to, 0, row);
      if (distinct) settled = Math.min(settled, from, to);
      else indexRows();
    },

    // Puts the rows in the order of `ids`, which names every row once.
    reorderRows(ids) {
      const byId = new Map(store.rows.map((row) => [row.id, row]));
      ids.forEach((id, i) => {
        store.rows[i] = byId.get(id);
      });
      indexRows();
    },

    // A column added after the last one moves no cell, as the DOM backing's does.
    insertCol(c, record) {
      const col = { id: record.id, pos: record.pos };
      if (record.fmt !== undefined) col.fmt = record.fmt;
      if (record.hidden === true) col.hidden = true;
      if (record.width !== undefined) col.width = record.width;
      store.cols.splice(c, 0, col);
      indexCols();
      if (c < store.cols.length - 1) for (const row of store.rows) if (row.cells.length > c) row.cells.splice(c, 0, null);
      return col;
    },

    removeCol(c) {
      const [record] = store.cols.splice(c, 1);
      indexCols();
      for (const row of store.rows) {
        if (c >= row.cells.length) continue;
        const [cell] = row.cells.splice(c, 1);
        if (cell && cell.f !== undefined) formulas -= 1;
        trim(row.cells);
      }
      return record;
    },

    putCol(c, fields) {
      putFields(store.cols[c], fields, ["id", "pos", "fmt", "hidden", "width"]);
      indexCols();
    },

    moveCol(from, to) {
      const [col] = store.cols.splice(from, 1);
      store.cols.splice(to, 0, col);
      indexCols();
      for (const row of store.rows) {
        const cells = row.cells;
        while (cells.length <= Math.max(from, to)) cells.push(null);
        const [cell] = cells.splice(from, 1);
        cells.splice(to, 0, cell);
        trim(cells);
      }
    },

    setFrozen({ rows, cols } = {}) {
      if (rows !== undefined) {
        store.rows.forEach((row, i) => {
          if (i < rows) row.frozen = true;
          else delete row.frozen;
        });
      }
      if (cols !== undefined) {
        if (cols) store.freezeCols = cols;
        else delete store.freezeCols;
      }
    },

    rules: () => store.rules ?? [],

    // The rules are replaced whole and kept in the file's order. A stored rule is never changed in
    // place, so a list `rules()` returned stays what it was.
    setRules(list) {
      const next = list.map(copyRule).sort(byRule);
      if (next.length > 0) store.rules = next;
      else delete store.rules;
    },

    setStale(flag) {
      if (flag) store.stale = true;
      else delete store.stale;
    },
  };
}
