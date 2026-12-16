// The workbook backing of a page: the same tab actions as `modelWorkbook`, over live sections.

import { domBacking } from "./backing-dom.js";
import { tableHtml } from "./codec/write.js";
import { COLOR } from "./codec/rules.js";
import { byPos, tabLook } from "./workbook-backing.js";
import { parseSettings, settingsJson } from "./settings.js";

// The tabs of a page: the `<section item>` children of `root`, each holding an `<h2 bind="name">`
// and a `<table grid>`. `mount(table, sheetId)` gives a tab's grid backing (a Grid's own, on a
// page); with none, the workbook makes a DOM backing per table, with `write` for its writes that
// are not edits. A tab insert, delete, rename or move is an edit the page records and saves, so
// it is never wrapped in `write`.
export function domWorkbook(root, { write = (fn) => fn(), mount = null } = {}) {
  const doc = root.ownerDocument;
  const made = new WeakMap();
  const backingOf = (table, id) => {
    if (mount) return mount(table, id);
    if (!made.has(table)) made.set(table, domBacking(table, { write, sheetId: id }));
    return made.get(table);
  };
  const sections = () => [...root.children].filter((el) => el.localName === "section" && el.hasAttribute("item"));
  const sectionOf = (id) => sections().find((el) => el.getAttribute("data-id") === id) ?? null;
  const nameOf = (section) => section.querySelector(":scope > [bind='name']");
  const lookOf = (section) => {
    const color = section.getAttribute("tab-color");
    return tabLook({ color: color !== null && COLOR.test(color) ? color : undefined, hidden: section.hasAttribute("tab-hidden") });
  };
  const setLook = (section, look) => {
    section.removeAttribute("tab-color");
    section.removeAttribute("tab-hidden");
    if (look.color) section.setAttribute("tab-color", look.color);
    if (look.hidden) section.setAttribute("tab-hidden", "");
  };
  const tabOf = (section) => {
    const id = section.getAttribute("data-id");
    return { id, name: nameOf(section)?.textContent ?? "", pos: section.getAttribute("data-pos") ?? "", ...lookOf(section), backing: backingOf(section.querySelector(":scope > table[grid]"), id) };
  };
  const keyOf = (el) => ({ id: el.getAttribute("data-id"), pos: el.getAttribute("data-pos") ?? "" });
  const place = (section) => {
    const others = sections().filter((el) => el !== section);
    const next = others.find((el) => byPos(keyOf(el), keyOf(section)) > 0) ?? null;
    root.insertBefore(section, next ?? others.at(-1)?.nextSibling ?? null);
  };
  const settingsEl = () => [...root.children].find((el) => el.localName === "script" && el.hasAttribute("sheet-settings")) ?? null;
  return {
    sheets: () => sections().map(tabOf).sort(byPos),
    settings: () => {
      const el = settingsEl();
      return el === null ? {} : parseSettings(el.textContent);
    },
    setSettings(next) {
      const text = settingsJson(next);
      let el = settingsEl();
      if (text === null) {
        el?.remove();
        return;
      }
      if (el === null) {
        el = doc.createElement("script");
        el.setAttribute("type", "application/json");
        el.setAttribute("sheet-settings", "");
        const last = sections().at(-1) ?? null;
        root.insertBefore(el, last === null ? root.firstChild : last.nextSibling);
      }
      el.textContent = text;
    },
    insertSheet({ id, name, pos, html, ...look }) {
      const section = doc.createElement("section");
      section.setAttribute("item", "");
      section.setAttribute("data-id", id);
      section.setAttribute("data-pos", pos);
      setLook(section, tabLook(look));
      const title = doc.createElement("h2");
      title.setAttribute("bind", "name");
      title.textContent = name;
      const holder = doc.createElement("template");
      holder.innerHTML = html;
      section.append(title, holder.content.querySelector("table"));
      place(section);
    },
    deleteSheet(id) {
      const section = sectionOf(id);
      const tab = tabOf(section);
      const html = tableHtml(tab.backing.sheet);
      section.remove();
      return { id, name: tab.name, pos: tab.pos, ...lookOf(section), html };
    },
    changeSheet(id, { color, hidden }) {
      const section = sectionOf(id);
      const look = lookOf(section);
      setLook(section, tabLook({ color: color === undefined ? look.color : color, hidden: hidden === undefined ? look.hidden : hidden }));
    },
    renameSheet(id, name) {
      nameOf(sectionOf(id)).textContent = name;
    },
    moveSheet(id, pos) {
      const section = sectionOf(id);
      section.setAttribute("data-pos", pos);
      place(section);
    },
  };
}
