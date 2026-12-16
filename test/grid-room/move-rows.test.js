/**
 * @jest-environment node
 */
// A row move in a room is one changeRows action with new order keys; its undo gives the rows their
// old keys back, and the rules and formulas go home with the rows even after a coworker's edits.
import { sheetCodec as codec } from "../../src/grid/room-codec.js";
import { gridModel } from "../../src/grid/codec/read.js";

const table = (rows, cols = [["a", "G"], ["b", "V"]]) =>
  gridModel(
    `<table grid><colgroup>${cols.map(([id, pos]) => `<col data-id="${id}" data-pos="${pos}">`).join("")}</colgroup>\n<tbody>\n${rows.map(([id, pos, cells]) => `<tr data-id="${id}" data-pos="${pos}">${cells}</tr>\n`).join("")}</tbody></table>`,
    0,
  );
const book = () => ({
  tabs: [
    {
      id: "s1",
      name: "Budget",
      pos: "V",
      sheet: table([
        ["r1", "B", "<td>Cost</td><td>Status</td>"],
        ["r2", "G", "<td n>10</td><td>Done</td>"],
        ["r3", "V", "<td n>20</td><td>Todo</td>"],
        ["r4", "l", "<td n>30</td><td>Done</td>"],
        ["r5", "t", "<td n>40</td>"],
        ["r6", "x", '<td n f="=SUM(A1:A5)">100</td><td n f="=A2">10</td>'],
      ]),
    },
  ],
});
const RULES = [
  { id: "k1", pos: "V", kind: "list", range: "B2:B5", items: ["Done", "Todo"] },
  { id: "k2", pos: "l", kind: "when", range: "A3:B3", test: "formula", f: '=$B3="Todo"', style: "color:#c00000" },
];
const ruledBook = () => {
  const doc = book();
  expect(codec.apply(doc, { v: 1, t: "rules", sheet: "s1", set: RULES, remove: [] }).out).toBe("applied");
  return doc;
};
const order = (doc) => doc.tabs[0].sheet.rows.map((row) => row.id);
const rules = (doc) => doc.tabs[0].sheet.rules.map((rule) => [rule.id, rule.range, rule.f]);
const cur = (doc, r, c) => codec.current(doc, `s1/${r}/${c}`);
const MOVE = { v: 1, t: "changeRows", sheet: "s1", rows: [{ id: "r2", pos: "W" }] };

// Bug: a move left the rules by place, so row 3's highlight stayed on row 3 while its row moved up.
test("a row move carries the rules and the formulas that name its cells with its row", () => {
  const doc = ruledBook();
  const move = codec.apply(doc, MOVE);
  expect(move.out).toBe("applied");
  expect(order(doc)).toEqual(["r1", "r3", "r2", "r4", "r5", "r6"]);
  expect(rules(doc)).toEqual([["k1", "B2:B5", undefined], ["k2", "A2:B2", '=$B2="Todo"']]);
  expect([cur(doc, "r6", "a").f, cur(doc, "r6", "b").f]).toEqual(["=SUM(A1:A5)", "=A3"]);
});

// Bug: the undo's rule entry, written by place, met the coworker's inserted row and was skipped as a
// coworker's change, naming a rule nobody touched.
test("undoing a row move after a coworker edited a moved row and inserted a row above puts the rows back and keeps the coworker's work", () => {
  const doc = ruledBook();
  const move = codec.apply(doc, MOVE);
  expect(codec.apply(doc, { v: 1, t: "set", sheet: "s1", cells: [["r2", "a", 99]] }).out).toBe("applied");
  expect(codec.apply(doc, { v: 1, t: "insertRows", sheet: "s1", rows: [{ id: "r0", pos: "A" }] }).out).toBe("applied");
  const undo = codec.apply(doc, move.inverse);
  expect(undo.out).toBe("applied");
  expect(undo.skipped).toEqual([]);
  expect(order(doc)).toEqual(["r0", "r1", "r2", "r3", "r4", "r5", "r6"]);
  expect(cur(doc, "r2", "a")).toBe(99);
  expect(rules(doc)).toEqual([["k1", "B3:B6", undefined], ["k2", "A4:B4", '=$B4="Todo"']]);
  expect([cur(doc, "r6", "a").f, cur(doc, "r6", "b").f]).toEqual(["=SUM(A2:A6)", "=A3"]);
  const redo = codec.apply(doc, undo.inverse);
  expect(redo.out).toBe("applied");
  expect(order(doc)).toEqual(["r0", "r1", "r3", "r2", "r4", "r5", "r6"]);
  expect(rules(doc)).toEqual([["k1", "B3:B6", undefined], ["k2", "A3:B3", '=$B3="Todo"']]);
});

test("a rule a coworker changed after the move goes home with its row, changed, on undo", () => {
  const doc = ruledBook();
  const move = codec.apply(doc, MOVE);
  const edited = { ...RULES[1], range: "A2:B2", f: '=$B2="Todo"', style: "color:#1f6f43" };
  expect(codec.apply(doc, { v: 1, t: "rules", sheet: "s1", set: [edited], remove: [] }).out).toBe("applied");
  const undo = codec.apply(doc, move.inverse);
  expect(undo.out).toBe("applied");
  expect(undo.skipped).toEqual([]);
  expect(doc.tabs[0].sheet.rules[1]).toEqual({ ...edited, range: "A3:B3", f: '=$B3="Todo"' });
});

// Bug: undoing a move put back the text every rewritten formula had before it, over a coworker's later
// edit to the rest of that formula, so their *2 and their AVERAGE were lost with no notice.
test("undoing a row move keeps a coworker's later edit to a formula the move rewrote", () => {
  const doc = book();
  const move = codec.apply(doc, MOVE);
  expect([cur(doc, "r6", "a").f, cur(doc, "r6", "b").f]).toEqual(["=SUM(A1:A5)", "=A3"]);
  expect(codec.apply(doc, { v: 1, t: "set", sheet: "s1", cells: [["r6", "a", { f: "=AVERAGE(A1:A5)" }], ["r6", "b", { f: "=A3*2" }]] }).out).toBe("applied");
  expect([cur(doc, "r6", "a").f, cur(doc, "r6", "b").f]).toEqual(["=AVERAGE(A1:A5)", "=A3*2"]);
  const undo = codec.apply(doc, move.inverse);
  expect(undo.out).toBe("applied");
  expect(order(doc)).toEqual(["r1", "r2", "r3", "r4", "r5", "r6"]);
  expect([cur(doc, "r6", "a").f, cur(doc, "r6", "b").f]).toEqual(["=AVERAGE(A1:A5)", "=A2*2"]);
});
