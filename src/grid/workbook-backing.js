// Workbook backings: the tabs of a sheet file, each with its own grid backing, so tab actions
// are written once and run on the model (the room, the admitted copy, tests) and on the page
// (`workbook-dom.js`, the one that touches the DOM).
// A tab's `pos` is an order key (`codec/order-keys.js`); keys compare as plain strings.

import { modelBacking } from "./backing-model.js";
import { gridModel } from "./codec/read.js";
import { tableHtml } from "./codec/write.js";
import { cleanSettings } from "./settings.js";

// Tabs order by key, then by id, so two tabs given one key (two people adding a tab at the end at
// the same moment) keep one order on every replica.
export const byPos = (a, b) => (a.pos < b.pos ? -1 : a.pos > b.pos ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// A tab's color and hidden mark, each present only when set.
export const tabLook = ({ color, hidden }) => ({ ...(color ? { color } : {}), ...(hidden ? { hidden: true } : {}) });

// sheets: [{ id, name, pos, color?, hidden?, sheet }] with `sheet` a grid model; `settings` the
// workbook's settings (`settings.js`).
export function modelWorkbook(sheets, settings = {}) {
  let held = cleanSettings(settings);
  const tabs = sheets.map(({ id, name, pos, sheet, ...look }) => ({ id, name, pos, ...tabLook(look), backing: modelBacking(sheet, { sheetId: id }) })).sort(byPos);
  const find = (id) => tabs.find((tab) => tab.id === id) ?? null;
  const place = (tab) => {
    const at = tabs.findIndex((one) => byPos(one, tab) > 0);
    tabs.splice(at === -1 ? tabs.length : at, 0, tab);
  };
  return {
    sheets: () => tabs.map(({ id, name, pos, backing, ...look }) => ({ id, name, pos, ...tabLook(look), backing })),
    settings: () => ({ ...held }),
    setSettings(next) {
      held = cleanSettings(next);
    },
    insertSheet({ id, name, pos, html, ...look }) {
      place({ id, name, pos, ...tabLook(look), backing: modelBacking(gridModel(html, 0), { sheetId: id }) });
    },
    deleteSheet(id) {
      const tab = find(id);
      tabs.splice(tabs.indexOf(tab), 1);
      return { id: tab.id, name: tab.name, pos: tab.pos, ...tabLook(tab), html: tableHtml(tab.backing.sheet) };
    },
    changeSheet(id, { color, hidden }) {
      const tab = find(id);
      if (color !== undefined) {
        if (color === null) delete tab.color;
        else tab.color = color;
      }
      if (hidden !== undefined) {
        if (hidden) tab.hidden = true;
        else delete tab.hidden;
      }
    },
    renameSheet(id, name) {
      find(id).name = name;
    },
    moveSheet(id, pos) {
      const tab = find(id);
      tabs.splice(tabs.indexOf(tab), 1);
      tab.pos = pos;
      place(tab);
    },
  };
}
