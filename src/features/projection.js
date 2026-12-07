// A bind inside an each= row or a detail panel is a projection: the pass paints the
// control from the record it shows, and the input layer writes edits back to it.

import { ownsField, recordElOf, isComposer, readDeclared, readTransient, transientBind } from "../dom.js";
import { readControl, writeControl, kindOf } from "../carrier.js";
import { holderOf } from "../scope.js";

function applyProjection(el, v) {
  if (el === el.ownerDocument.activeElement) return 0; // user is typing here
  if (el.type === "radio") {
    const want = v != null && String(el.value) === String(v);
    if (el.checked === want) return 0;
    el.checked = want;
    return 1;
  }
  const kind = kindOf(el);
  const cur = readControl(el, kind);
  const nv = v == null ? "" : v;
  if (String(cur) !== String(nv)) {
    writeControl(el, kind, nv);
    return 1;
  }
  return 0;
}

// The drawn copy is saved as it stands, so a control there keeps its saved attribute
// in step with what it shows; the file then opens showing the same thing.
function keepSaved(el) {
  if (el.tagName !== "INPUT" || transientBind(el)) return 0;
  if (el.type === "radio" || el.type === "checkbox") {
    if (el.hasAttribute("checked") === el.checked) return 0;
    el.toggleAttribute("checked", el.checked);
    return 1;
  }
  if (el.getAttribute("value") === el.value) return 0;
  el.setAttribute("value", el.value);
  return 1;
}

// A control that shows a from: field is never saved: the source holds the value, which
// may be private (a key kept in device storage).
function unsaved(el) {
  let n = 0;
  const drop = (c, a) => {
    if (c.hasAttribute(a)) {
      c.removeAttribute(a);
      n++;
    }
  };
  if (el.type === "checkbox" || el.type === "radio") drop(el, "checked");
  else if (el.tagName === "INPUT") drop(el, "value");
  else if (el.tagName === "TEXTAREA") {
    drop(el, "data-value");
    if (el.firstChild) {
      el.textContent = "";
      n++;
    }
  }
  for (const o of el.querySelectorAll("option")) drop(o, "selected");
  return n;
}

export const projectionFeature = {
  name: "projection",
  order: 60,
  collect(pass, el, plan, ctx) {
    // A bind in a drawn template shows whatever a write from it would reach: the host,
    // a scope or saved row around it, or the app. Found at paint, once every bind in
    // the app has been read.
    if (ctx.drawn && plan.bind != null && !isComposer(el)) {
      // A bind on a from: field of the host is the source's (sources.js).
      if (el._sapViewBind === "from" && ctx.ownerEl && ctx.ownerEl.hasAttribute("from:" + plan.bind)) return;
      el._sapViewBind = "host";
      pass.paints.push({ def: { kind: "projection", field: plan.bind, from: "host" }, el, ctx });
      return;
    }
    if (!(plan.bind != null && ((ctx.view && !ctx.owner) || ctx.projection) && !isComposer(el))) return false;
    if (ctx.ownerEl && ctx.ownerEl._sapFrom && ctx.ownerEl._sapFrom[plan.bind]) return false;
    const field = plan.bind;
    const paints = pass.paints;
    if (!ctx.view) {
      paints.push({ def: { kind: "projection", field, from: null }, el, ctx });
    } else if (ownsField(recordElOf(ctx.item, el), field)) {
      el._sapViewBind = "item";
      paints.push({ def: { kind: "projection", field, from: "item" }, el, ctx });
    } else if (field in ctx.state || field in ctx.root) {
      el._sapViewBind = "drawn";
      paints.push({ def: { kind: "projection", field, from: "drawn" }, el, ctx });
    } else {
      el._sapViewBind = null;
      pass.app.diag.error("E43", el, {
        attr: "bind", expr: field,
        problem: `bind="${field}" inside an each row matches no field of the row's record or of the scope the row is drawn in`,
        fix: "bind a field the record owns (bind, state= or items= on the [item]), or declare it with state= where the list is drawn",
      });
    }
  },
  paintKinds: {
    projection(p, app) {
      const def = p.def;
      if (def.from === "host") {
        const held = holderOf(p.ctx.ownerEl, app.root, def.field);
        if (held && held.from) return applyProjection(p.el, held.from.value) + unsaved(p.el);
        // A widget input: its value is what the pass computed for the widget.
        if (held && held.input) return applyProjection(p.el, held.el._sapScope ? held.el._sapScope[def.field] : "") + (transientBind(p.el) ? unsaved(p.el) : keepSaved(p.el));
        if (!held) {
          p.el._sapViewBind = null;
          app.diag.error("E43", p.el, {
            attr: "bind", expr: def.field,
            problem: `bind="${def.field}" inside a drawn template matches no field of the template or of the scopes around it`,
            fix: "declare it in the template's state=, or with state= on a scope around the element that uses it",
          });
          return 0;
        }
        p.el._sapViewBind = "host";
        const v = held.control ? readControl(held.control, kindOf(held.control))
          : held.decl.transient ? readTransient(held.el, held.decl) : readDeclared(held.el, held.decl);
        return applyProjection(p.el, v) + keepSaved(p.el);
      }
      if (def.from === "drawn") {
        const s = def.field in p.ctx.state ? p.ctx.state : p.ctx.root;
        return applyProjection(p.el, s[def.field]);
      }
      return applyProjection(p.el, p.ctx.item ? p.ctx.item[def.field] : "");
    },
  },
};
