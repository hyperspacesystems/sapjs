// Notes, on every pass, whether the page shows a value a fresh open would not: an
// unsaved field away from its default, or an unsaved control that was changed. A save
// runs the pass at rest (at-rest.js) only then.

import { defaultRaw, parseTyped, declsOf, isUseHost, transientBind } from "../dom.js";
import { controlAtRest, noteRest } from "../at-rest.js";
import { sameValue } from "./sources.js";

export const restFeature = {
  name: "rest",
  order: 46,
  begin(pass) {
    pass.restless = false;
  },
  collect(pass, el, plan) {
    if (pass.restless || pass.trigger === "rest") return false;
    if (el._sapTransient) {
      // declsOf: a use host's fields come from its template as well as its own state=.
      for (const d of isUseHost(el) ? declsOf(el) : plan.decls || []) {
        if (d.transient && d.name in el._sapTransient && !sameValue(el._sapTransient[d.name], parseTyped(defaultRaw(d), d.type))) pass.restless = true;
      }
    }
    if (plan.bind != null && !controlAtRest(el) && transientBind(el)) pass.restless = true;
    return false;
  },
  afterPaint(pass) {
    if (pass.trigger !== "rest") noteRest(pass.app, pass.restless);
  },
};
