// Saving at rest. A save writes the page as a fresh open would paint it, never as one
// tab happens to show it: an open accordion, a typed search or a filter picked in this
// tab stay out of the file. This runs one pass over the copy of the page that is about
// to be saved. A copy carries no run time property, so every unsaved field reads its
// default, and no source runs on it, so every from: field reads its rest value. Effects
// and mount: handlers do not run on the copy: what they drew is saved as the tab shows it.

import { Diagnostics } from "./errors.js";
import { lintApp } from "./lint.js";
import { runPass } from "./pass.js";
import { rehydrateControlFromAttributes, finalizeControlForSave } from "./control-serialize.js";
import { insideClosedBoundary } from "./registry.js";
import { capability, MODE_CHANGED, PLATFORM_READY } from "./platform.js";
import { transientBind, withCopyKeys, isBindControl, isComposer } from "./dom.js";

const CHOICE = /^(checkbox|radio)$/;

// The option a single select with no selected option opens on: the first one enabled.
function firstEnabled(el) {
  return [...el.options].findIndex((o) => !o.disabled && !(o.parentElement && o.parentElement.localName === "optgroup" && o.parentElement.disabled));
}

// True when a control shows what its attributes say, which is what a fresh open shows.
export function controlAtRest(el) {
  if (el.localName === "select") {
    if (!el.multiple && !el.querySelector("option[selected]")) return el.selectedIndex === Math.max(firstEnabled(el), 0) || el.selectedIndex === -1;
    return [...el.options].every((o) => o.selected === o.defaultSelected);
  }
  if (el.localName === "input" && CHOICE.test(el.type)) return el.checked === el.defaultChecked;
  if (el.localName === "input" || el.localName === "textarea") return el.value === el.defaultValue;
  return true;
}

function resetControl(el) {
  if (el.localName === "select") {
    for (const o of el.options) o.selected = o.defaultSelected;
    if (!el.multiple && !el.querySelector("option[selected]") && el.options.length) el.selectedIndex = Math.max(firstEnabled(el), 0);
  } else if (el.localName === "input" && CHOICE.test(el.type)) el.checked = el.defaultChecked;
  else if (el.localName === "input" || el.localName === "textarea") el.value = el.defaultValue;
}

// Parts of an app the pass never paints: kept exactly as the copy holds them.
const KEPT = '[sap-ignore],template,[template],[cms-template],[clay~="freeze"],[freeze],[save-freeze]';
export const kept = (el) => !!el.closest(KEPT) || !!insideClosedBoundary(el);

// What a closed detail panel shows on the copy: no control keeps the last record's value.
function blankControl(el) {
  if (el.localName === "textarea") el.textContent = "";
  for (const a of ["value", "checked", "data-value"]) el.removeAttribute(a);
  for (const o of el.querySelectorAll("option[selected]")) o.removeAttribute("selected");
}

function paintRoot(root, lint) {
  const diag = new Diagnostics("at-rest", true);
  if (lint && !lintApp(root, diag)) return;
  for (const el of root.querySelectorAll("[bind]")) if (!kept(el) && transientBind(el)) resetControl(el);
  for (const ta of root.querySelectorAll("textarea[data-value]")) if (!kept(ta)) rehydrateControlFromAttributes(ta);
  withCopyKeys(() => runPass({ root, name: "at-rest", diag, _state: null, _stats: null, _passes: 0, _changes: false }, { trigger: "rest" }));
  for (const panel of root.querySelectorAll("[detail]")) {
    if (!panel._sapEmptied) continue;
    // A composer keeps its authored default: it shows no record.
    // Only the panel's own controls show the record; a scope or widget inside keeps its own.
    for (const el of panel.querySelectorAll("[bind]")) {
      if (isBindControl(el) && !isComposer(el) && !kept(el) && el.parentElement.closest("[detail], [scope], [use]") === panel) blankControl(el);
    }
  }
  // A paint the copy cannot work out keeps nothing of what the tab showed.
  for (const el of root.querySelectorAll("[sap-error]")) {
    if (kept(el)) continue;
    if ([...el.attributes].some((a) => a.name === "text" || a.name.startsWith("text:"))) el.textContent = "";
    el.removeAttribute("sap-error");
  }
  // The file holds a textarea's text, never the attribute it is kept in while editing.
  for (const ta of root.querySelectorAll("textarea[data-value]")) {
    if (!kept(ta)) finalizeControlForSave(ta, { value: ta.getAttribute("data-value") });
  }
}

// Paints every [sap] root in target (an element or a document copy) at rest, in place.
// Never call it on the live page.
export function paintAtRest(target) {
  const roots = target.matches && target.matches("[sap]") ? [target] : [...target.querySelectorAll("[sap]")];
  for (const root of roots) if (!insideClosedBoundary(root)) paintRoot(root, true);
  return target;
}

// The apps whose last pass saw a value a fresh open would not show. When there is none,
// the copy is at rest already and the save skips the pass.
const restless = new Set();
let unhook = null;
let waiting = null;

// The copy of the page ClayJS saves holds the same [sap] roots as the page, in the same
// order. Only the apps that differ from a fresh open are painted, and without lint: they
// passed it when they mounted, and the copy may hold what ClayJS rewrote for the save.
function transform(clone) {
  for (const a of restless) if (!a.root.isConnected) restless.delete(a);
  if (!restless.size) return;
  // A copy of one app rather than of the page.
  if (clone.matches && clone.matches("[sap]")) return void paintRoot(clone, false);
  const live = [...document.querySelectorAll("[sap]")];
  const copies = [...clone.querySelectorAll("[sap]")];
  if (live.length !== copies.length) return void paintAtRest(clone);
  for (const app of restless) {
    const copy = copies[live.indexOf(app.root)];
    if (copy && !insideClosedBoundary(copy)) paintRoot(copy, false);
  }
}

function hook() {
  if (unhook) return true;
  const add = capability("addDocumentTransform");
  if (typeof add !== "function") return false;
  // A signal that never aborts: without one, ClayJS removes the hook when the app version
  // that happened to be starting stops, and saves would write the tab's view.
  const off = add(transform, { signal: new AbortController().signal });
  unhook = typeof off === "function" ? off : () => {};
  return true;
}

// ClayJS loads its save step only in edit mode, so a page opened to view gets the hook
// when it switches to editing.
function hookLater() {
  if (waiting || typeof document === "undefined") return;
  const names = [...MODE_CHANGED, ...PLATFORM_READY];
  const retry = () => { if (hook()) stopWaiting(); };
  waiting = () => names.forEach((n) => document.removeEventListener(n, retry));
  names.forEach((n) => document.addEventListener(n, retry));
}

function stopWaiting() {
  if (waiting) waiting();
  waiting = null;
}

export function noteRest(app, isRestless) {
  if (isRestless) restless.add(app);
  else restless.delete(app);
  if (!hook()) hookLater();
}

export function forgetRest() {
  restless.clear();
  stopWaiting();
  if (unhook) unhook();
  unhook = null;
}
