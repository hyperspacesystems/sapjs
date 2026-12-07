// The Sap(el) accessor. Returns a live write-through proxy onto the scope or row
// that owns `el`. Reads come from the DOM (carrier or last pass); writes go through
// the one write path (carrier property + synthetic input/change) and schedule a pass.
// $-verbs ($add/$reset/$remove/$move) expose the row/list machinery to handlers.

import {
  nearestScopeEl, nearestItemEl, isInsideDetail, keyOf, mintId,
  ownedBind, ownedItems, rowsOf, templateOf, resolveListEl,
  parseStateDecl, readTransient, writeTransient, readDeclared, writeDeclared,
  declaredDefault, nearestViewRow, ownsField, nearestPlainScope, recordElOf, isComposer,
  isUseHost, declsOf, isBindControl,
} from "./dom.js";
import { inputOn } from "./features/use.js";
import { writeSource } from "./features/sources.js";
import { carrierFor } from "./carrier.js";
import { walkOwned } from "./dom.js";
import { RESERVED, HTML_GLOBALS, didYouMean } from "./errors.js";
import { mayWriteRecord } from "./platform.js";

const ID_REF_ATTRS = [
  "for", "form", "list", "headers", "popovertarget", "commandfor", "anchor",
  "aria-activedescendant", "aria-controls", "aria-describedby", "aria-details",
  "aria-errormessage", "aria-flowto", "aria-labelledby", "aria-owns",
];

function ownedScope(scopeEl, name) {
  if (!name) return null;
  let found = null;
  walkOwned(scopeEl, (el) => {
    if (!found && el.getAttribute("scope") === name) found = el;
  });
  return found;
}

function declOn(el, field) {
  for (const d of declsOf(el)) if (d.name === field) return d;
  return null;
}

// A row's root scope and a use host hold only their declared fields: the binds inside
// them are projections. A scope inside a drawn widget does the same for a field the
// widget has; a bind of any other field there is the scope's own.
function projects(el, field) {
  if (el._sapEachRow || isUseHost(el)) return true;
  if (!el._sapInDrawn) return false;
  const host = el.parentElement && el.parentElement.closest("[use]:not([each])");
  return !!host && declsOf(host).some((d) => d.name === field);
}

function declarerOf(fromEl, appRoot, field) {
  let cur = nearestScopeEl(fromEl) || appRoot;
  while (cur) {
    const decl = declOn(cur, field);
    if (decl) return { el: cur, decl };
    if (cur.hasAttribute("sap")) break;
    cur = nearestScopeEl(cur.parentElement);
  }
  return null;
}

// Where a field lives: the nearest scope or row, from fromEl up to the app, that binds
// a control to it or declares it in state=. A detail panel looks in the record it shows
// first. Leaving an each= row looks in the record the row stands for, then goes on from
// the scope the list is drawn in. The root scope of an each= row holds only its state=
// fields: the binds inside the row are projections of the record.
export function holderOf(fromEl, appRoot, field) {
  let viewRow = nearestViewRow(fromEl);
  let cur = nearestScopeEl(fromEl) || appRoot;
  while (cur) {
    if (viewRow && !viewRow.contains(cur)) {
      const src = recordElOf(viewRow._sapEachItem, appRoot);
      if (src && ownsField(src, field)) return holderOf(src, appRoot, field);
      const drawn = viewRow.parentElement && viewRow.parentElement._sapDrawnEl;
      if (!drawn || drawn.getRootNode() !== appRoot.getRootNode()) return null;
      viewRow = nearestViewRow(drawn);
      cur = nearestScopeEl(drawn) || appRoot;
      continue;
    }
    if (fromOn(cur, field)) return { el: cur, from: cur._sapFrom[field] };
    const input = inputOn(cur, field);
    if (input) return { el: cur, input };
    if (cur._sapDetailRow && cur.hasAttribute("detail")) {
      const shown = holderOf(cur._sapDetailRow, appRoot, field);
      if (shown) return shown;
    }
    const control = projects(cur, field) ? null : ownedBind(cur, field);
    if (control && !isComposer(control)) return { control };
    const decl = declOn(cur, field);
    if (decl) return { el: cur, decl };
    if (cur.hasAttribute("sap")) break;
    cur = nearestScopeEl(cur.parentElement);
  }
  return null;
}

// The running source of a from: field on el, while the attribute is still there.
const fromOn = (el, field) => !!(el._sapFrom && el._sapFrom[field] && el.hasAttribute("from:" + field));

// A scope inside an each= row, up to and including the row's own root, that holds
// field in a bound control or a state= declaration.
function rowScopeHolding(el, viewRow, field) {
  for (let cur = el; cur && cur !== viewRow.parentElement; cur = cur.parentElement) {
    if ((cur.hasAttribute("scope") || isUseHost(cur)) && (fromOn(cur, field) || declOn(cur, field) || (!projects(cur, field) && ownedBind(cur, field)))) return cur;
  }
  return null;
}

function inferType(v) {
  if (typeof v === "number") return "num";
  if (typeof v === "boolean") return "bool";
  return "string";
}

export function createAccessor(runtime) {
  // runtime: { appFor(el), schedule(app, trigger), moveInto(parent, el) }

  // The nearest scope or row: a scope inside a row is nearer than the row.
  function contextElFor(el) {
    const own = nearestPlainScope(el);
    if (own) {
      const appRec = runtime.appFor(el);
      return appRec ? { ctxEl: own, appRec, isRow: false } : null;
    }
    return rowContextFor(el);
  }

  // The row el sits in (a saved row, the record an each= row stands for, or the record
  // a detail panel shows), passing over any scope inside it; outside a row, the
  // nearest scope. Row actions (remove, add, move) act here.
  function rowContextFor(el) {
    const appRec = runtime.appFor(el);
    if (!appRec) return null;
    const viewRow = nearestViewRow(el);
    const source = viewRow && viewRow._sapEachItem && viewRow._sapEachItem.$el;
    if (source && source.isConnected) return { ctxEl: source, appRec, isRow: true };
    const detailEl = isInsideDetail(el);
    if (detailEl) {
      if (detailEl._sapDetailRow) return { ctxEl: detailEl._sapDetailRow, appRec, isRow: true };
      const sEl = nearestScopeEl(detailEl.parentElement) || appRec.root;
      return { ctxEl: sEl, appRec, isRow: false };
    }
    const itemEl = nearestItemEl(el);
    if (itemEl && itemEl.hasAttribute("item")) return { ctxEl: itemEl, appRec, isRow: true };
    const scopeEl = nearestScopeEl(el) || appRec.root;
    return { ctxEl: scopeEl, appRec, isRow: scopeEl.hasAttribute("item") };
  }

  function Sap(elOrSel) {
    const el = typeof elOrSel === "string" ? document.querySelector(elOrSel) : elOrSel;
    if (!el || el.nodeType !== 1) return null;
    const res = contextElFor(el);
    if (!res) return null;
    return makeProxy(res.ctxEl, res.appRec, res.isRow);
  }

  function rowProxy(el) {
    const res = rowContextFor(el);
    return res ? makeProxy(res.ctxEl, res.appRec, res.isRow) : null;
  }

  // The proxy a bind or set: inside an each= row writes through. A field the row's
  // record owns goes to the record (nothing, if the record was just removed);
  // anything else goes to the scope the list is drawn in, the same place the pass
  // paints it from.
  function writeTargetFor(el, field) {
    const viewRow = nearestViewRow(el);
    if (!viewRow) return Sap(el);
    const appRec = runtime.appFor(el);
    const own = rowScopeHolding(el, viewRow, field);
    if (own) return makeProxy(own, appRec, false);
    const source = viewRow._sapEachItem && viewRow._sapEachItem.$el;
    if (source && source.nodeType === 1 && source.hasAttribute("item") && ownsField(source, field)) {
      return source.isConnected ? makeProxy(source, appRec, true) : null;
    }
    const drawn = viewRow.parentElement && viewRow.parentElement._sapDrawnEl;
    if (!drawn || !drawn.isConnected) return null;
    return makeProxy(drawn, appRec, drawn.hasAttribute("item"));
  }

  function readField(ctxEl, appRec, field) {
    // A control bound to a from: field shows the source; the source holds the value.
    if (fromOn(ctxEl, field)) return ctxEl._sapFrom[field].value;
    const control = projects(ctxEl, field) ? null : ownedBind(ctxEl, field);
    if (control) return carrierFor(control).read();
    const listEl = ownedItems(ctxEl, field);
    if (listEl) return rowsOf(listEl).map((r) => makeProxy(r, appRec, true));
    const sub = ownedScope(ctxEl, field);
    if (sub) return makeProxy(sub, appRec, false);
    const held = holderOf(ctxEl, appRec.root, field);
    if (held && held.from) return held.from.value;
    if (held && held.input) return inputValue(held, appRec, field);
    if (held && held.control) return carrierFor(held.control).read();
    if (held) {
      if (held.decl.transient) return readTransient(held.el, held.decl);
      return readDeclared(held.el, held.decl);
    }
    const snap = ctxEl._sapScope;
    return snap ? snap[field] : undefined;
  }

  // A linked input reads the field around the host now; a with: reads the last pass.
  // A widget's linked field reads and writes where a set: of the outer field at the
  // host would.
  function linkTarget(held) {
    return writeTargetFor(held.el.parentElement, held.input.outer);
  }

  function inputValue(held, appRec, field) {
    if (held.input.kind === "link") {
      const t = linkTarget(held);
      return t ? t[held.input.outer] : undefined;
    }
    const snap = held.el._sapScope;
    return snap ? snap[field] : undefined;
  }

  function setStateAttr(el, field, value, decl, appRec) {
    if (decl.transient) writeTransient(el, decl, value);
    else writeDeclared(el, decl, value);
    runtime.schedule(appRec, "set:" + field);
  }

  // Writable field names a typo could have meant: state declarations up the scope
  // chain plus controls bound in the current scope.
  function knownFieldsFor(ctxEl, appRoot) {
    const names = new Set();
    let cur = nearestScopeEl(ctxEl) || appRoot;
    while (cur) {
      for (const d of declsOf(cur)) names.add(d.name);
      for (const a of cur.attributes) if (a.name.startsWith("from:")) names.add(a.name.slice(5));
      if (cur.hasAttribute("sap")) break;
      cur = nearestScopeEl(cur.parentElement);
    }
    walkOwned(ctxEl, (el) => {
      const b = el.getAttribute("bind");
      if (b) names.add(b);
    });
    return names;
  }

  function writeField(ctxEl, appRec, field, value) {
    const held = holderOf(ctxEl, appRec.root, field);
    if (held && held.from) return writeSource(held.from, value, appRec, ctxEl, field);
    // A widget's linked field is saved once, in the field around the host.
    if (held && held.input) {
      if (held.input.kind === "with") {
        appRec.diag.error("E68", ctxEl, { attr: held.input.attr, problem: `"${field}" is given by ${held.input.attr}, which the widget only reads`, fix: `link it with bind:${held.input.field} to let the widget change it` });
        return;
      }
      const t = linkTarget(held);
      if (t) t[held.input.outer] = value;
      return;
    }
    if (held && held.control) {
      if (!mayWriteRecord(held.control)) return;
      carrierFor(held.control).write(value);
      return;
    }
    // A calc: of that name between here and the field's holder makes it read-only; an
    // inner declaration hides an outer calc:.
    const holderEl = held && held.el;
    let probe = ctxEl;
    while (probe) {
      for (const attr of probe.attributes) {
        if (attr.name === "calc:" + field) {
          appRec.diag.error("E16", probe, { attr: "calc:" + field, problem: `"${field}" is a computed field; computed fields are read-only` });
          return;
        }
      }
      if (probe === holderEl || probe.hasAttribute("sap")) break;
      probe = probe.parentElement;
    }
    const decl = held;
    if (decl) {
      if (!mayWriteRecord(decl.el, { transient: decl.decl.transient })) return;
      setStateAttr(decl.el, field, value, decl.decl, appRec);
      return;
    }
    // Undeclared field. A near-match to a known field is almost certainly a typo,
    // so fail loud (E12) instead of auto-declaring a phantom field. A reserved or
    // global HTML name can never be a valid state field (E15). Anything else is a
    // genuinely new field: auto-declare on the app root (DOM-as-truth).
    const known = knownFieldsFor(ctxEl, appRec.root);
    known.delete(field);
    // Short names are inherently ambiguous (x, qty), so only flag a likely typo
    // when the name is long enough for an edit-distance match to mean something.
    const guess = field.length >= 4 ? didYouMean(field, [...known]) : null;
    if (guess) {
      appRec.diag.error("E12", ctxEl, { key: field, problem: `unknown state key "${field}"`, didYouMean: guess });
      return;
    }
    if (RESERVED.has(field) || HTML_GLOBALS.has(field)) {
      appRec.diag.error("E15", ctxEl, {
        key: field,
        problem: `cannot write undeclared field "${field}" — it is a reserved/global name and cannot become state`,
        fix: "pick a different field name, or declare it explicitly in a state= attribute",
      });
      return;
    }
    // Inside a drawn template a new field would land on the app root and be shared by
    // every copy of the widget, so it must be declared.
    const host = ctxEl.closest("[use]");
    if (host && isUseHost(host) && appRec.root.contains(host)) {
      appRec.diag.error("E12", ctxEl, {
        key: field, problem: `unknown state key "${field}" inside the template "${host.getAttribute("use")}"`,
        fix: `declare it in the template's state=, such as state="${field}:transient"`,
      });
      return;
    }
    const root = appRec.root;
    if (!mayWriteRecord(root)) return;
    const type = inferType(value);
    const decls = root.getAttribute("state") || "";
    const token = type === "string" ? field : `${field}:${type}`;
    root.setAttribute("state", decls ? `${decls} ${token}` : token);
    setStateAttr(root, field, value, { name: field, attr: field, type, transient: false }, appRec);
  }

  // Clone hygiene for $add: every id and data-id in the clone is re-minted so two
  // rows never share an identity (live sync pairs elements by data-id), and
  // attributes that point at an id inside the clone follow it to the new id.
  function freshIds(rootClone) {
    const doc = rootClone.ownerDocument;
    const renamed = new Map();
    const remint = (el, attr) => {
      const id = mintId(doc);
      const old = el.getAttribute(attr);
      if (old && attr === "id") renamed.set(old, id);
      el.setAttribute(attr, id);
    };
    rootClone.querySelectorAll("[id]").forEach((el) => remint(el, "id"));
    rootClone.querySelectorAll("[data-id]").forEach((el) => remint(el, "data-id"));
    rootClone.querySelectorAll("[sap-error]").forEach((el) => el.removeAttribute("sap-error"));
    rootClone.removeAttribute("sap-error");
    if (rootClone.hasAttribute("data-id")) {
      rootClone.removeAttribute("id");
      remint(rootClone, "data-id");
    } else {
      remint(rootClone, "id");
    }
    for (const el of [rootClone, ...rootClone.querySelectorAll("*")]) {
      for (const attr of ID_REF_ATTRS) {
        const v = el.getAttribute(attr);
        if (v == null) continue;
        const next = v.split(/\s+/).map((t) => renamed.get(t) || t).join(" ");
        if (next !== v) el.setAttribute(attr, next);
      }
    }
  }

  function doAdd(ctxEl, appRec, name) {
    const listEl = resolveListEl(appRec.root, ctxEl, name);
    if (!listEl) {
      appRec.diag.error("E17", ctxEl, { problem: `cannot resolve a list named "${name}" from here` });
      return null;
    }
    if (!mayWriteRecord(listEl)) return null;
    const tmpl = templateOf(listEl);
    if (!tmpl) {
      appRec.diag.error("E17", listEl, { problem: `items="${name}" has no [item template] to clone` });
      return null;
    }
    const clone = listEl.ownerDocument.importNode(tmpl, true);
    clone.removeAttribute("template");
    freshIds(clone);
    listEl.appendChild(clone);
    runtime.schedule(appRec, "trigger-add:" + name);
    return makeProxy(clone, appRec, true);
  }

  function doReset(ctxEl, appRec) {
    const decls = declsOf(ctxEl);
    let admitted = true;
    walkOwned(ctxEl, (el) => {
      if (isBindControl(el) && el._sapViewBind === undefined && !mayWriteRecord(el)) admitted = false;
    });
    for (const d of decls) {
      if (!mayWriteRecord(ctxEl, { transient: d.transient })) admitted = false;
    }
    if (!admitted) return;
    walkOwned(ctxEl, (el) => {
      if (isBindControl(el) && el._sapViewBind === undefined) {
        const c = carrierFor(el);
        const def = el.getAttribute("default");
        if (c.kind === "checkbox" || c.kind === "radio") {
          c.write(def != null ? def === "" || def === "true" || el.value === def : el.hasAttribute("checked"));
        } else {
          c.write(def != null ? def : el.getAttribute("value") || "");
        }
      }
    });
    for (const d of decls) {
      const value = declaredDefault(ctxEl, d);
      // A widget's linked field resets the field it links to; a with: field is the caller's.
      const input = isUseHost(ctxEl) && inputOn(ctxEl, d.name);
      if (input) {
        if (input.kind === "link") writeField(ctxEl, appRec, d.name, value);
        continue;
      }
      if (d.transient) writeTransient(ctxEl, d, value);
      else writeDeclared(ctxEl, d, value);
    }
    runtime.schedule(appRec, "trigger-reset");
  }

  function doRemove(ctxEl, appRec) {
    if (!ctxEl.isConnected) throw new Error("stale row handle: $remove() on a removed row");
    if (!mayWriteRecord(ctxEl)) return;
    ctxEl.remove();
    runtime.schedule(appRec, "trigger-remove");
  }

  function doMove(ctxEl, appRec, target) {
    if (!ctxEl.isConnected) throw new Error("stale row handle: $move() on a removed row");
    let listEl = null;
    if (target && target.nodeType === 1) listEl = target;
    else if (typeof target === "string") listEl = resolveListEl(appRec.root, ctxEl, target);
    if (!listEl) {
      appRec.diag.error("E17", ctxEl, { problem: `$move() cannot resolve target "${target}"` });
      return;
    }
    if (!mayWriteRecord(ctxEl) || !mayWriteRecord(listEl)) return;
    runtime.moveInto(listEl, ctxEl);
    runtime.schedule(appRec, "trigger-move");
  }

  function rowIndex(ctxEl) {
    const list = ctxEl.parentElement;
    if (!list) return -1;
    return rowsOf(list).indexOf(ctxEl);
  }

  function makeProxy(ctxEl, appRec, isRow) {
    // The scope on an each= row's root holds that row's state; its row verbs act on
    // the record the row stands for.
    const record = ctxEl._sapEachRow ? recordElOf(ctxEl._sapEachItem) : null;
    const rowEl = record || ctxEl;
    const verbs = {
      get $el() { return ctxEl; },
      get $key() { return keyOf(rowEl, isRow || record ? "row" : "scope"); },
      get $index() { return rowIndex(rowEl); },
      $add(name) { return doAdd(rowEl, appRec, name); },
      $reset() { doReset(ctxEl, appRec); return proxy; },
      $remove() { doRemove(rowEl, appRec); },
      $move(target) { doMove(rowEl, appRec, target); },
      get $appRec() { return appRec; },
    };
    const proxy = new Proxy(verbs, {
      get(t, prop) {
        if (typeof prop === "symbol") return t[prop];
        if (prop[0] === "$") return t[prop];
        return readField(ctxEl, appRec, prop);
      },
      set(t, prop, value) {
        if (typeof prop === "string" && prop[0] === "$") { t[prop] = value; return true; }
        writeField(ctxEl, appRec, prop, value);
        return true;
      },
      has(t, prop) {
        if (typeof prop === "string" && prop[0] === "$") return prop in t;
        return readField(ctxEl, appRec, prop) !== undefined;
      },
    });
    return proxy;
  }

  return { Sap, rowProxy, contextElFor, readField, writeField, makeProxy, writeTargetFor };
}
