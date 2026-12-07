// One full pass: rebuild state from the DOM, compute calc: in dependency order,
// paint write-if-changed, run effects, apply validation. Nothing is kept that the
// page does not hold: the compile cache and each element's directive plan are
// rebuilt from attributes whenever the page changes them.
//
// The pass runs in fixed phases: intake, afterIntake, materialize, compute,
// reconcile, paint, afterPaint. Intake and paint are the core. Everything else
// (detail panels, calc:, each= views, projections, effects, validation) is a
// feature the entry registers; the core entry registers none of them.

import {
  serializeTyped, parseTyped, keyOf, readTransient, isPresenceDecl, defaultRaw,
  inputThrough,
} from "./dom.js";
import { planOf, dropPlans, beginPlans, endPlans } from "./plan.js";
import { readAttr, readText, beginReads, endReads, dropReads, keepsRows, keptRow, keepRow, forgetRow } from "./read-cache.js";
import { runWith } from "./compile.js";
import { readControl, kindOf } from "./carrier.js";
import { applyFormat } from "./helpers.js";
import { NATIVE_BOOLEANS, setBeacon, clearBeacon } from "./errors.js";
import { withDomMutationPaused } from "./mutation-bridge.js";
import { capability } from "./platform.js";

const NATIVE_BOOLEAN_SET = new Set(NATIVE_BOOLEANS);
const NONE = Object.freeze([]);

const features = [];
const boundaries = {};
const paintKinds = {};
let host = null;

// Within each phase, features run in ascending `order` (100 when a feature gives none),
// then in the order they registered. A plugin that installs late still runs in its place.
export function registerFeature(feature) {
  if (features.includes(feature)) return;
  features.push(feature);
  features.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  if (feature.boundary) Object.assign(boundaries, feature.boundary);
  if (feature.paintKinds) Object.assign(paintKinds, feature.paintKinds);
}

export function unregisterFeature(feature) {
  const i = features.indexOf(feature);
  if (i < 0) return;
  features.splice(i, 1);
  for (const name of Object.keys(feature.boundary || {})) if (boundaries[name] === feature.boundary[name]) delete boundaries[name];
  for (const kind of Object.keys(feature.paintKinds || {})) if (paintKinds[kind] === feature.paintKinds[kind]) delete paintKinds[kind];
}

// The plugin host is told, after every pass, which plugins the app asked for and did
// not have.
export function setPassHost(fn) {
  host = fn;
}

export function runPass(app, opts = {}) {
  if (opts.breaker) {
    app.diag.error("E26", app.root, {
      problem: "recompute loop halted after 50 passes; recent triggers: " + (app._breakerRing || []).join(", "),
    });
    setBeacon(app.root, "loop");
    return;
  }
  // A pass the engine cannot attribute to specific elements (refresh, live sync,
  // undo, mount) re-reads every attribute: it drops every plan first. Every pass then
  // clears the plans of elements whose attributes changed since the last one.
  if (opts.full) {
    dropPlans();
    dropReads();
  }
  app._inPass = true;
  const plans = beginPlans(app.root);
  // The whole pass runs inside one DOM-mutation pause: every engine-derived write
  // (intake strips, id stamps, default materialization, paints, effects, validity,
  // beacons) is vacuumed away from the mutation bridge so it never schedules another
  // pass, and away from undo/autosave so a single user edit collapses to one entry.
  // No-op standalone with no hub/observer present. See mutation-bridge.js.
  let pass = null;
  try {
    // A copy for a save is not on the page: pausing would only stop the page's own hub.
    if (opts.trigger === "rest") pass = runPassBody(app, opts);
    else withDomMutationPaused(() => { pass = runPassBody(app, opts); });
  } finally {
    app._inPass = false;
    endPlans(plans);
  }
  if (host && pass) host(app, pass);
  if (app._viewsChanged) {
    app._viewsChanged = false;
    app.root.dispatchEvent(new CustomEvent("sap:views-updated", { bubbles: true }));
  }
}

function runPassBody(app, opts) {
  const root = app.root;
  const rootObj = {};
  const paints = [];
  const pending = [];        // declared defaults missing from the DOM (candidates to materialize)
  const whenFields = new Set(); // field names a show-when/option visibility verb reads
  app.diag.errors = [];

  // What the mutation bridge reported inside this app since its last pass. null means
  // the pass cannot say what changed: every reader must read everything again.
  const changes = opts.full || app._changes === false ? null : app._changes || NONE;
  app._changes = null;
  const waiting = new Set(); // plugins an expression in this app waits for
  const wanted = new Map(); // plugin -> the elements that ask for it while it is not installed
  const want = (names, el) => names.map((name) => wanted.get(name)?.push(el) ?? wanted.set(name, [el]));

  const rootCtx = { root: rootObj, state: rootObj, item: null, ownerEl: root, projection: false };
  let recording = null;

  // Read a declared field's value, falling back to its default. When the bare
  // attribute is absent, record the default so it can be materialized to the DOM
  // after intake — but only if a visibility verb references the field, so the CSS
  // floor and show-when can match it before any write. Non-visibility fields are
  // never materialized, keeping this purely additive for existing apps.
  function resolveDefault(el, d, cacheRecord = false) {
    const attr = d.attr || d.name;
    let raw = cacheRecord ? readAttr(el, attr) : el.getAttribute(attr);
    if (raw == null) {
      raw = defaultRaw(d);
      pending.push({ el, name: d.name, attr, value: serializeTyped(parseTyped(raw, d.type), d.type) });
    }
    return parseTyped(raw, d.type);
  }

  function readState(el, plan, obj, ctx) {
    const decls = plan.decls;
    if (!decls) return;
    const cacheRecord = !!ctx.item && !ctx.owner && !ctx.projection && !ctx.view;
    for (const d of decls) {
      if (d.transient) {
        if (recording) recording.pure = false;
        obj[d.name] = readTransient(el, d); // runtime-only; never serialized
        continue;
      }
      if (isPresenceDecl(el, d)) {
        obj[d.name] = el.hasAttribute(d.attr); // presence: <details open>, data-done
        continue;
      }
      obj[d.name] = resolveDefault(el, d, cacheRecord);
    }
  }

  function readBindInto(el, plan, ctx) {
    const field = plan.bind;
    const owner = ctx.owner || ctx.item || ctx.state;
    const kind = kindOf(el);
    if (recording && (kind !== "leaf" || plan.transient)) recording.pure = false;
    if (kind === "radio") {
      if (!Object.prototype.hasOwnProperty.call(owner, field)) owner[field] = "";
      if (el.checked) owner[field] = el.value;
    } else if (kind === "leaf" && ctx.item && !ctx.owner && !ctx.projection && !ctx.view) {
      owner[field] = readText(el);
    } else {
      owner[field] = readControl(el, kind);
    }
    if (plan.transient) {
      el.removeAttribute("value"); // the live property carries it; the file never does
      el.removeAttribute("checked");
    }
  }

  function collectEl(el, plan, ctx) {
    let kept = false;
    if (plan.waits) waiting.add(plan.waits);
    if (plan.wants) {
      want(plan.wants, el);
      kept = true;
    }
    if (recording && plan.impure) recording.pure = false;
    if (plan.paints) {
      kept = true;
      for (const def of plan.paints) {
        if (def.kind === "when") whenFields.add(def.field);
        paints.push({ def, el, ctx });
      }
    }
    for (const f of features) if (f.collect && f.collect(pass, el, plan, ctx) !== false) kept = true;
    if (recording && kept) {
      if (plan.calcs) recording.pure = false;
      recording.collects.push(el, plan);
    }
  }

  function defineRowMeta(rowObj, rowEl, i) {
    Object.defineProperty(rowObj, "$key", { value: keyOf(rowEl, "row"), enumerable: false });
    Object.defineProperty(rowObj, "$index", { value: i, enumerable: false, configurable: true });
    Object.defineProperty(rowObj, "$el", { value: rowEl, enumerable: false });
  }

  function enterScope(el, obj, ctx) {
    const plan = planOf(el);
    readState(el, plan, obj, ctx);
    el._sapScope = obj;
    if (!ctx.projection && plan.bind != null) readBindInto(el, plan, ctx);
    collectEl(el, plan, ctx);
    if (plan.items) handleItems(el, obj, ctx);
    else walkScope(el, obj, ctx);
  }

  function walkScope(scopeEl, scopeObj, ctx) {
    for (let el = scopeEl.firstElementChild; el; el = el.nextElementSibling) visitOwned(el, scopeObj, ctx);
  }

  // Visit one element that belongs to the enclosing scope. Descent stops at nested
  // boundaries (scope/items/detail/each and plugin boundaries) and skips inert subtrees
  // (sap-ignore/template/cms-template).
  function visitOwned(el, scopeObj, ctx) {
    const plan = planOf(el);
    if (plan.inert) return;
    if (plan.boundary) {
      if (recording) recording.pure = false;
      if (plan.boundary === "scope") handleScope(el, scopeObj, ctx);
      else if (plan.boundary === "items") {
        collectEl(el, plan, ctx);
        handleItems(el, scopeObj, ctx);
      } else if (plan.waits) {
        waiting.add(plan.waits);
      } else {
        // A plugin boundary whose plugin has not installed stays exactly as the file holds it.
        const enter = boundaries[plan.boundary];
        if (enter) enter(pass, el, plan, scopeObj, ctx);
        else if (plan.wants) want(plan.wants, el);
      }
      return;
    }
    if (!ctx.projection && !ctx.drawn && (!ctx.view || ctx.owner) && plan.bind != null) readBindInto(el, plan, ctx);
    collectEl(el, plan, ctx);
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) visitOwned(c, scopeObj, ctx);
  }

  // A scope reads its own fields first, then those of every scope around it, and
  // keeps the nearest row as item. The fields read inside it belong to it (owner).
  // A bare scope adds no field to the scope around it.
  function handleScope(el, parentObj, ctx) {
    const name = el.getAttribute("scope");
    if (ctx.drawn) el._sapInDrawn = true;
    const childObj = Object.create(ctx.state);
    if (name) parentObj[name] = childObj;
    const cctx = { root: ctx.root, state: childObj, item: ctx.item, owner: childObj, ownerEl: el, projection: ctx.projection, view: ctx.view, drawn: ctx.drawn };
    enterScope(el, childObj, cctx);
  }

  function handleItems(listEl, parentObj, ctx) {
    if (recording) recording.pure = false;
    const name = listEl.getAttribute("items");
    const arr = [];
    parentObj[name] = arr;
    listEl._sapList = arr;
    const keep = !ctx.projection && !ctx.view && keepsRows();
    let i = 0;
    for (let rowEl = listEl.firstElementChild; rowEl; rowEl = rowEl.nextElementSibling) {
      const rp = planOf(rowEl);
      if (!rp.item || rp.template || rp.cms) continue;
      const kept = keep ? keptRow(rowEl) : undefined;
      arr.push((kept && kept.plan === rp && Object.isExtensible(kept.obj) && reuseRow(kept, rowEl, i, ctx)) || readRow(rowEl, rp, i, ctx, keep));
      i++;
    }
  }

  function readRow(rowEl, rp, i, ctx, keep) {
    const rowObj = {};
    defineRowMeta(rowObj, rowEl, i);
    const rctx = { root: ctx.root, state: ctx.state, item: rowObj, ownerEl: rowEl, projection: ctx.projection };
    if (!keep) {
      enterScope(rowEl, rowObj, rctx);
      return rowObj;
    }
    const outer = recording;
    const rec = { plan: rp, obj: rowObj, fields: null, presence: NONE, pending: NONE, collects: [], pure: true };
    const p0 = pending.length;
    const e0 = app.diag.errors.length;
    recording = rec;
    try {
      enterScope(rowEl, rowObj, rctx);
    } finally {
      recording = outer;
    }
    if (!rec.pure || app.halted || app.diag.errors.length !== e0) return rowObj;
    const fields = [];
    for (const k of Object.keys(rowObj)) {
      const v = rowObj[k];
      if (v !== null && typeof v === "object") return rowObj;
      fields.push(k, v);
    }
    if (rp.decls) for (const d of rp.decls) if (isPresenceDecl(rowEl, d)) (rec.presence === NONE ? (rec.presence = []) : rec.presence).push(d.name, d.attr);
    if (pending.length > p0) rec.pending = pending.slice(p0);
    if (!rec.collects.length) rec.collects = NONE;
    rec.fields = fields;
    keepRow(rowEl, rec);
    return rowObj;
  }

  function reuseRow(rec, rowEl, i, ctx) {
    const obj = rec.obj;
    // A format may have made a field or $index read-only; then this row is read again.
    try {
      if (obj.$index !== i) Object.defineProperty(obj, "$index", { value: i, enumerable: false, configurable: true });
      const live = rec.presence;
      for (let k = 0; k < live.length; k += 2) obj[live[k]] = rowEl.hasAttribute(live[k + 1]);
      const f = rec.fields;
      for (let k = 0; k < f.length; k += 2) obj[f[k]] = f[k + 1];
    } catch {
      forgetRow(rowEl);
      return null;
    }
    rowEl._sapScope = obj;
    const p = rec.pending;
    for (let k = 0; k < p.length; k++) pending.push(p[k]);
    const c = rec.collects;
    if (c.length) {
      const rctx = { root: ctx.root, state: ctx.state, item: obj, ownerEl: rowEl, projection: ctx.projection };
      for (let k = 0; k < c.length; k += 2) collectEl(c[k], c[k + 1], rctx);
    }
    return obj;
  }

  const pass = {
    app, root, rootObj, paints, stats: { calcs: 0, lists: 0 },
    resolveDefault, readState, collectEl, walkScope,
    changes, full: changes === null, trigger: opts.cause || opts.trigger || "refresh",
    waiting, wanted, draws: 0, viewDraws: 0,
  };

  for (const f of features) if (f.begin) f.begin(pass);

  // --- intake ---
  const reads = opts.cacheReads === false ? null : beginReads(root);
  try {
    enterScope(root, rootObj, rootCtx);
  } finally {
    if (opts.cacheReads !== false) endReads(reads);
  }

  // Collection can halt the app: the core flags full-only markup it meets here. A
  // halted pass writes nothing, so stop before defaults, calcs, views or any paint.
  if (app.halted) return pass;

  // An expression that calls a helper of a plugin still on its way would compute from a
  // value that is not there yet, and a calc: doing so feeds expressions that do not. So
  // the whole app keeps what the file holds until that plugin installs: its records are
  // read and its inputs work, and nothing is computed or painted.
  if (waiting.size) return pass;

  for (const f of features) if (f.afterIntake) f.afterIntake(pass);

  // --- materialize defaults a visibility verb references, so the CSS floor
  // (hyperclayjs optionVisibility) and our own show-when can match them before any
  // write. Not counted as paints: this completes the file, it is not a user edit.
  // Only whenFields are touched, so apps without show-when/option see no DOM change.
  // (The whole-pass mutation pause keeps these writes off undo/autosave.) ---
  if (pending.length && whenFields.size) {
    for (const w of pending) {
      if (whenFields.has(w.attr) && w.el.getAttribute(w.attr) == null) {
        w.el.setAttribute(w.attr, w.value);
      }
    }
  }

  for (const f of features) if (f.compute) f.compute(pass);
  for (const f of features) if (f.afterCompute) f.afterCompute(pass);

  let viewChanges = 0;
  for (const f of features) if (f.reconcile) viewChanges += f.reconcile(pass);

  // --- paint ---
  // Engine-derived output (text/hidden/attr/class/css), effects, and validity
  // complete the file from current state; they are not user edits. The whole-pass
  // mutation pause (runPass) keeps these writes off the bridge, undo, and autosave,
  // so one user edit does not spawn N undoable/dirtying derived writes: undo restores
  // the source attribute and we re-derive on undo/redo (platform.js), so a single
  // undo reverts the action and its derived effects together.
  let writes = pass.draws;
  let viewWrites = viewChanges + pass.viewDraws;
  for (const p of paints) {
    const n = paintOne(p, app);
    if (p.ctx.view) viewWrites += n;
    else writes += n;
  }
  for (const f of features) if (f.afterPaint) f.afterPaint(pass);

  app._state = rootObj;
  app._stats = {
    fields: Object.keys(rootObj).filter((k) => typeof rootObj[k] !== "function").length,
    calcs: pass.stats.calcs,
    paints: paints.length,
    lists: pass.stats.lists,
    writes,
    viewWrites,
  };
  app._viewsChanged = viewWrites > 0;
  app._lastPass = { trigger: opts.trigger || "refresh", writes };
  if (app._debug) {
    console.log(`sap pass · trigger: ${pass.trigger} · writes ${writes}/${paints.length}`);
  }
  return pass;
}

// The attribute a failed paint is reported under. Only a paint that runs an expression
// can fail: text, show, attr:, class: and css:.
function paintAttrName(def) {
  const tail = def.kind === "text" ? def.fmt || null : def.arg;
  return tail == null ? def.kind : def.kind + ":" + tail;
}

// Walk self + ancestors for an element carrying `field`, matching optionVisibility's
// "inside a matching scope" semantics. notMode flips to "present but not a value".
// The scope key of the field a use host gives its widget through an input, named by
// the attribute show-when: reads (data-max-nights reads maxNights).
function inputField(host, attr) {
  const flat = attr.replace(/^data-/, "").replace(/-/g, "");
  if (!inputThrough(host, flat)) return null;
  return Object.keys(host._sapScope).find((k) => k.toLowerCase() === flat) || null;
}

function nearestMode(el, field, values, notMode) {
  let cur = el;
  while (cur && cur.nodeType === 1) {
    // A field a widget is given lives in the widget's scope, not in an attribute.
    const given = cur._sapScope && inputField(cur, field);
    if (given) {
      const v = cur._sapScope[given];
      const inList = values.includes(v == null ? "" : String(v));
      if (notMode ? !inList : inList) return true;
      cur = cur.parentElement;
      continue;
    }
    if (cur.hasAttribute && cur.hasAttribute(field)) {
      const inList = values.includes(cur.getAttribute(field));
      if (notMode ? !inList : inList) return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function paintOne(p, app) {
  const def = p.def;
  const el = p.el;
  const custom = paintKinds[def.kind];
  if (custom) return custom(p, app);
  if (def.kind === "when") {
    return applyPaint(def, el, null); // visibility is read from the DOM, not an expression
  }
  try {
    const value = runWith(def.entry, p.ctx.state, p.ctx.item, el, p.ctx.root);
    const n = applyPaint(def, el, value);
    clearBeacon(el);
    return n;
  } catch (err) {
    app.diag.error(err.sapCode === "E22" ? "E22" : "E24", el, {
      attr: paintAttrName(def),
      expr: def.entry && def.entry.src,
      problem: String(err.message),
    });
    setBeacon(el, err.sapCode || "E24");
    return 0;
  }
}

function applyPaint(def, el, value) {
  switch (def.kind) {
    case "text": {
      const s = def.fmt != null ? applyFormat(def.fmt, value) : value == null ? "" : String(value);
      if (el.textContent !== s) {
        el.textContent = s;
        return 1;
      }
      return 0;
    }
    case "show": {
      const hide = !value;
      if (el.hidden !== hide) {
        el.hidden = hide;
        return 1;
      }
      return 0;
    }
    case "when": {
      const ov = capability("optionVisibility");
      if (ov && ov._started) {
        // The CSS floor owns visibility now; clear any hidden we set pre-floor.
        if (el._sapWhen && el.hidden) { el.hidden = false; el._sapWhen = false; return 1; }
        return 0;
      }
      el._sapWhen = true;
      const hide = nearestMode(el, def.field, def.values, def.match === "show-not") === (def.match === "hide");
      if (el.hidden !== hide) {
        el.hidden = hide;
        return 1;
      }
      return 0;
    }
    case "attr": {
      const a = def.arg;
      if ((a === "checked" || a === "selected") && typeof el[a] === "boolean" && !el.hasAttribute("bind") && !el.closest("select[bind]")) {
        let n = 0;
        if (el[a] !== !!value) {
          el[a] = !!value;
          n = 1;
        }
        if (!!value !== el.hasAttribute(a)) {
          if (value) el.setAttribute(a, "");
          else el.removeAttribute(a);
          n = 1;
        }
        return n;
      }
      if (NATIVE_BOOLEAN_SET.has(a)) {
        const has = el.hasAttribute(a);
        if (value && !has) {
          el.setAttribute(a, "");
          return 1;
        }
        if (!value && has) {
          el.removeAttribute(a);
          return 1;
        }
        return 0;
      }
      const s = typeof value === "boolean" ? String(value) : value == null ? "" : String(value);
      if (el.getAttribute(a) !== s) {
        el.setAttribute(a, s);
        return 1;
      }
      return 0;
    }
    case "class": {
      const on = !!value;
      if (el.classList.contains(def.arg) !== on) {
        el.classList.toggle(def.arg, on);
        return 1;
      }
      return 0;
    }
    case "css": {
      const s = value == null ? "" : String(value);
      if (el.style.getPropertyValue("--" + def.arg) !== s) {
        el.style.setProperty("--" + def.arg, s);
        return 1;
      }
      return 0;
    }
    default:
      return 0;
  }
}
