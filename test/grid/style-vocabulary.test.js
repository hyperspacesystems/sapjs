import { backing, bytesOf, rowLine, S } from "./support/ops-fixture.js";
import { derive } from "../../src/grid/content.js";
import { apply } from "../../src/grid/ops.js";
import { cleanStyle } from "../../src/grid/styles.js";

// Guards: the five properties Sheet's format menus write (font size, vertical alignment, font,
// rotation) are kept, in one spelling. Bug: a vocabulary without them drops each one when a cell
// is formatted or pasted.
test.each([
  ["font-size:10pt", "font-size:10pt"],
  ["font-size:10.4pt", "font-size:10pt"],
  ["font-size:16px", "font-size:12pt"],
  ["font-size:5pt", undefined],
  ["font-size:97pt", undefined],
  ["font-size:large", undefined],
  ["vertical-align:MIDDLE", "vertical-align:middle"],
  ["vertical-align:baseline", undefined],
  ["font-family:arial", "font-family:Arial"],
  ["font-family:Times New Roman, serif", "font-family:Times New Roman"],
  ["font-family:Comic Sans MS", undefined],
  ["writing-mode:sideways-lr", "writing-mode:sideways-lr"],
  ["writing-mode:vertical-rl", "writing-mode:vertical-rl"],
  ["writing-mode:vertical-lr", undefined],
  ["text-orientation:upright", "text-orientation:upright"],
  ["text-orientation:mixed", undefined],
])("cleanStyle writes %s as %s", (input, expected) => {
  expect(cleanStyle(input)).toBe(expected);
});

// Guards: the new properties come after every property a file already holds, so a cell styled
// before this change keeps its exact bytes. Bug: new names put first reorder every saved style.
test("the new properties are written after the ones files already hold", () => {
  expect(cleanStyle("text-orientation:upright;writing-mode:vertical-rl;vertical-align:top;font-size:14pt;font-family:Georgia;font-weight:bold;color:#cc0000")).toBe(
    "font-weight:bold;color:#cc0000;font-family:Georgia;font-size:14pt;vertical-align:top;writing-mode:vertical-rl;text-orientation:upright",
  );
});

// Guards: a format step stores them in the cell and its undo takes them back out. Bug: the reducer
// filters them out of a format action, so the menu's choice never reaches the file.
test("a format action writes a font size and a vertical alignment, and its undo removes them", () => {
  const store = backing();
  const before = bytesOf(store);
  const step = { v: 1, t: "format", sheet: S, cells: [["r1", "ca", { style: { "font-size": "14pt", "vertical-align": "bottom" } }]] };
  const out = apply(store, step, { derive });
  expect(out.out).toBe("applied");
  expect(rowLine(bytesOf(store), "r1")).toEqual(expect.stringContaining('style="font-size:14pt;vertical-align:bottom"'));
  expect(apply(store, out.inverse, { derive }).out).toBe("applied");
  expect(bytesOf(store)).toBe(before);
});

// Guards: border color and weight already travel as border lines through the format action, and lane
// B writes widths of 1, 2 and 3 px in #rrggbb colors. Bug: a style vocabulary that bounds borders
// drops a colored or heavy border when a cell is formatted or pasted.
test.each([1, 2, 3])("a %ipx colored border line is kept as written", (width) => {
  const css = `border-top:${width}px solid #4a90e2;border-right:${width}px solid #333333;border-bottom:${width}px solid #4a90e2;border-left:${width}px solid #000000`;
  expect(cleanStyle(css)).toBe(css);
});
