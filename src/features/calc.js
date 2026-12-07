// calc: fields. Collected during intake, computed deepest scopes first and in
// dependency order within each scope, before lists reconcile and paints run.

import { runWith, topoSort } from "../compile.js";
import { setBeacon, clearBeacon } from "../errors.js";

function depth(el) {
  let d = 0;
  let c = el;
  while (c) {
    if (c.hasAttribute && c.hasAttribute("sap")) break;
    c = c.parentElement;
    d++;
  }
  return d;
}

// The group of the nearest scope around owner that computes field, unless a field
// declared in between hides it.
function outerCalcGroup(groups, owner, field) {
  for (let o = Object.getPrototypeOf(owner); o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
    const g = groups.get(o);
    if (g && g.names.has(field)) return g;
    if (Object.prototype.hasOwnProperty.call(o, field)) return null;
  }
  return null;
}

// Deepest owner first, so a parent's calc sees its rows' calcs. A group that reads a
// calc of a scope around it runs after that scope's group.
function orderGroups(groups) {
  const list = [...groups.values()].sort((a, b) => depth(b.ownerEl) - depth(a.ownerEl));
  const needs = new Map();
  for (const [owner, g] of groups) {
    for (const c of g.list) {
      const need = (src) => src && src !== g && (needs.get(g) || needs.set(g, new Set()).get(g)).add(src);
      // A row's calc reads state from the scope around the row, which is not in its
      // owner's chain.
      const around = c.ctx && c.ctx.state !== owner ? c.ctx.state : null;
      for (const dep of c.entry.deps.state) {
        if (!c.input && g.names.has(dep)) continue;
        const here = around && groups.get(around);
        need(outerCalcGroup(groups, owner, dep) || (here && here.names.has(dep) ? here : around && outerCalcGroup(groups, around, dep)));
      }
      // A widget input reads the caller's row too.
      if (c.input && c.ctx.item) {
        const row = groups.get(c.ctx.item);
        if (row && [...c.entry.deps.item].some((d) => row.names.has(d))) need(row);
      }
    }
  }
  if (!needs.size) return list;
  const out = [];
  const seen = new Set();
  const visit = (g) => {
    if (seen.has(g)) return;
    seen.add(g);
    for (const d of needs.get(g) || []) visit(d);
    out.push(g);
  };
  for (const g of list) visit(g);
  return out;
}

export const calcFeature = {
  name: "calc",
  order: 20,
  begin(pass) {
    pass.calcs = [];
  },
  collect(pass, el, plan, ctx) {
    if (!plan.calcs) return false;
    // calc: inside an each= row is not evaluated; a scope there must not show an outer
    // field of the same name instead.
    const owner = ctx.owner || (ctx.drawn && ctx.state) || ctx.item || ctx.state;
    if (ctx.view && (ctx.owner || ctx.drawn)) for (const def of plan.calcs) owner[def.name] = undefined;
    for (const def of plan.calcs) pass.calcs.push({ owner, ownerEl: ctx.ownerEl, name: def.name, entry: def.entry, def, el, ctx });
  },
  compute(pass) {
    const app = pass.app;
    const groups = new Map();
    for (const c of pass.calcs) {
      let g = groups.get(c.owner);
      if (!g) {
        g = { ownerEl: c.ownerEl, list: [], names: new Set() };
        groups.set(c.owner, g);
      }
      g.list.push(c);
      g.names.add(c.name);
    }
    const ordered = orderGroups(groups);
    for (const g of ordered) {
      let sorted;
      try {
        sorted = topoSort(g.list);
      } catch (err) {
        app.diag.error("E07", g.list[0].el, { problem: err.message });
        sorted = g.list;
      }
      for (const c of sorted) {
        try {
          const v = runWith(c.entry, c.ctx.state, c.ctx.item, c.el, c.ctx.root);
          c.owner[c.name] = c.settle ? c.settle(v) : v;
          clearBeacon(c.el);
        } catch (err) {
          c.owner[c.name] = undefined;
          app.diag.error("E24", c.el, { attr: c.attr || "calc:" + c.name, expr: c.entry.src, problem: String(err.message) });
          setBeacon(c.el, err.sapCode || "E24");
        }
      }
    }
    pass.calcsDone = true;
    pass.stats.calcs = pass.calcs.length;
    pass.stats.lists = groups.size;
  },
};
