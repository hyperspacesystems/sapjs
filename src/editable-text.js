// A text= paint that is editable and shows one field as it is (text="item.title",
// "state.note" or "root.heading") writes what the person types back to that field. The
// next pass then paints the new value everywhere the field shows, instead of painting
// the old value over the typing. The write happens when the mutation bridge reports the
// change, before the pass it schedules, and outside any pause, so undo records it.

import { planOf } from "./plan.js";
import { mayWriteRecord } from "./platform.js";

const FIELD = /^\s*(item|state|root)\.([A-Za-z_$][\w$]*)\s*$/;

function isEditable(el) {
  if (typeof el.isContentEditable === "boolean") return el.isContentEditable;
  const host = el.closest("[contenteditable]");
  return !!host && host.getAttribute("contenteditable") !== "false";
}

// The field an edit in el writes, or null when el is not an editable text= paint of one.
export function editedField(el) {
  const paintEl = el && el.closest ? el.closest("[text]") : null;
  if (!paintEl || !isEditable(paintEl)) return null;
  const paint = (planOf(paintEl).paints || []).find((p) => p.kind === "text" && p.fmt == null);
  const m = paint && FIELD.exec(paint.entry.src);
  return m ? { el: paintEl, scope: m[1], name: m[2] } : null;
}

export function createEditableText(accessor) {
  return function routeChanges(app, changes) {
    const done = new Set();
    for (const c of changes) {
      if (c.type !== "characterData") continue;
      const field = editedField(c.element);
      if (!field || done.has(field.el) || !app.root.contains(field.el)) continue;
      done.add(field.el);
      if (!mayWriteRecord(field.el)) continue;
      const value = field.el.textContent;
      if (field.scope === "item") {
        const record = accessor.rowProxy(field.el);
        if (record && record[field.name] !== value) record[field.name] = value;
      } else {
        accessor.writeField(field.scope === "root" ? app.root : field.el, app, field.name, value);
      }
    }
  };
}
