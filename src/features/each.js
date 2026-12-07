// each="expr": a keyed view of any array. Rows are reused, moved and removed, never
// rebuilt, so focus and scroll inside them survive. Rows are saved with the file, each
// marked sap-drawn="<fingerprint of its template>": a fresh open takes the saved rows
// back by data-key and draws again only a row whose template has changed since.

import { planOf, drainPlans } from "../plan.js";
import { compile, run, runWith } from "../compile.js";
import { useTemplate, tooDeep, fingerprint, rowProblem } from "./use.js";

function placeAfter(parent, node, ref) {
  const before = ref.nextSibling;
  if (node.isConnected && parent.moveBefore) {
    try { parent.moveBefore(node, before); return; } catch { /* fall through */ }
  }
  parent.insertBefore(node, before);
}

// The element whose scope an each= container's rows resolve non-record fields
// in: the nearest ancestor that owns ctx.state, skipping detail panels, whose
// _sapScope is the enclosing scope's object.
function drawnElFor(root, el, stateObj) {
  for (let cur = el.parentElement; cur; cur = cur.parentElement) {
    if (cur._sapScope === stateObj && !cur.hasAttribute("detail")) return cur;
    if (cur.hasAttribute("sap")) return cur;
  }
  return root;
}

// Reconcile one each= container against its array, by key. Returns how many
// structural changes it made.
function reconcileEach(pass, el, ctx) {
  const app = pass.app;
  el._sapDrawnEl = drawnElFor(pass.root, el, ctx.state);
  let tmpl = null;
  for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (c.tagName === "TEMPLATE") { tmpl = c; break; }
  // each with use draws its rows from a named template; a template with state= gives
  // every row its own scope of those fields.
  const named = el.getAttribute("use");
  let source = tmpl;
  let rowState = null;
  if (named) {
    if (tooDeep(pass, el, named)) return 0;
    source = useTemplate(pass, el, named);
    if (!source) return 0;
    rowState = source.getAttribute("state");
  }
  const blueprint = source && source.content.children.length === 1 ? source.content.firstElementChild : null;
  if (!blueprint) {
    app.diag.error("E42", el, { attr: "each", problem: "each needs one <template> child with exactly one element root" });
    return 0;
  }
  const kept = rowProblem(pass, source, named);
  if (kept) {
    app.diag.error("E61", el, {
      attr: named ? "use" : "each", expr: named || undefined,
      problem: `${kept}; rows of each are drawn again from their template, so a value kept in a row is never saved`,
      fix: "mark the field :transient, or keep the value on the record",
    });
    return 0;
  }
  const src = el.getAttribute("each");
  let list;
  try {
    list = run(compile(src), { state: ctx.state, item: ctx.item, el, root: ctx.root });
  } catch (err) {
    app.diag.error("E24", el, { attr: "each", expr: src, problem: String(err.message) });
    return 0;
  }
  if (!Array.isArray(list)) {
    app.diag.error("E40", el, { attr: "each", expr: src, problem: "each must evaluate to an array; the list keeps its last good rows" });
    return 0;
  }
  const keyEntry = compile(el.getAttribute("key") || "item.$key");
  const keys = [];
  const seen = new Set();
  for (const item of list) {
    let k;
    try {
      k = runWith(keyEntry, ctx.state, item, el, ctx.root);
    } catch {
      k = undefined;
    }
    const ks = k == null ? "" : String(k);
    if (ks === "" || seen.has(ks)) {
      app.diag.error("E41", el, {
        attr: "key", expr: keyEntry.src,
        problem: ks === "" ? "an item has no key; the list keeps its last good rows" : `duplicate key "${ks}"; the list keeps its last good rows`,
      });
      return 0;
    }
    seen.add(ks);
    keys.push(ks);
  }

  let changes = 0;
  const fp = fingerprint(pass, source);
  // A fresh open takes back the rows saved in the file, by key.
  if (!el._sapEach) {
    const saved = new Map();
    for (let c = el.firstElementChild, nx; c; c = nx) {
      nx = c.nextElementSibling;
      if (!c.hasAttribute("sap-drawn")) continue;
      const k = c.getAttribute("data-key");
      if (k == null || saved.has(k)) {
        c.remove();
        changes++;
        continue;
      }
      c._sapEachRow = true;
      saved.set(k, c);
    }
    if (saved.size) el._sapEach = saved;
  }
  // Rows drawn from a named template that has changed since are drawn again.
  if (named) {
    const sig = fingerprint(pass, source) + " " + (rowState || "");
    if (el._sapEachSig !== undefined && el._sapEachSig !== sig && el._sapEach) {
      for (const rowEl of el._sapEach.values()) if (rowEl.parentElement === el) { rowEl.remove(); changes++; }
      el._sapEach = null;
    }
    el._sapEachSig = sig;
  }
  const prev = el._sapEach || new Map();
  const next = new Map();
  let after = named ? null : tmpl;
  keys.forEach((k, i) => {
    let rowEl = prev.get(k);
    // A row drawn from another version of its template, or emptied since, is drawn again.
    if (rowEl && (rowEl.getAttribute("sap-drawn") !== fp || (blueprint.firstElementChild && !rowEl.firstElementChild))) rowEl = null;
    if (!rowEl || rowEl.parentElement !== el) {
      rowEl = el.ownerDocument.importNode(blueprint, true);
      rowEl.setAttribute("sap-drawn", fp);
      rowEl._sapEachRow = true;
      if (rowState) {
        const own = rowEl.getAttribute("state");
        if (!rowEl.hasAttribute("scope")) rowEl.setAttribute("scope", "");
        rowEl.setAttribute("state", own ? rowState + " " + own : rowState);
      }
      changes++;
    }
    if (rowEl.getAttribute("data-key") !== k) rowEl.setAttribute("data-key", k);
    if ((after ? after.nextElementSibling : el.firstElementChild) !== rowEl) {
      if (after) placeAfter(el, rowEl, after);
      else el.insertBefore(rowEl, el.firstChild);
      changes++;
    }
    rowEl._sapEachItem = list[i];
    next.set(k, rowEl);
    after = rowEl;
  });
  for (const [k, rowEl] of prev) {
    if (next.get(k) !== rowEl && rowEl.parentElement === el) {
      rowEl.remove();
      changes++;
    }
  }
  el._sapEach = next;
  // Placing a row can run page code (a custom element's connectedCallback) that
  // edits its attributes, so their plans are cleared before the rows are read.
  drainPlans();

  // A row whose template root carries scope gets its own state, read from the row
  // element, so unsaved fields follow the row through a reorder and end with it.
  keys.forEach((k, i) => {
    const rowEl = next.get(k);
    const plan = planOf(rowEl);
    const state = plan.scope ? Object.create(ctx.state) : ctx.state;
    const rctx = { root: ctx.root, state, item: list[i], ownerEl: rowEl, projection: false, view: true };
    if (plan.scope) {
      pass.readState(rowEl, plan, state, rctx);
      rowEl._sapScope = state;
    } else if (rowEl._sapScope) {
      rowEl._sapScope = null;
    }
    pass.collectEl(rowEl, plan, rctx);
    pass.walkScope(rowEl, plan.scope ? state : {}, rctx);
  });
  return changes;
}

export const eachFeature = {
  name: "each",
  order: 30,
  begin(pass) {
    pass.eachList = [];
  },
  boundary: {
    each(pass, el, plan, scopeObj, ctx) {
      pass.collectEl(el, plan, ctx);
      pass.eachList.push({ el, ctx });
    },
  },
  // Index loop: a nested each inside a row is pushed while the outer one is processed.
  reconcile(pass) {
    let changes = 0;
    for (let i = 0; i < pass.eachList.length; i++) changes += reconcileEach(pass, pass.eachList[i].el, pass.eachList[i].ctx);
    return changes;
  },
};
