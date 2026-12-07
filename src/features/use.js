// use="NAME": draws <template name="NAME"> inside an element, the host. The host is a
// scope of its own: its fields are the template's state= declarations, read from the
// host's attributes, so every use keeps its own values. The drawn root carries
// sap-drawn="<fingerprint of the template>" and is saved with the file, so the page
// shows the widget before any script runs. It is drawn again only when it is missing,
// empty, or the template changed since the save.

import { parseStateDecl, isUseHost, declsOf, inputThrough, parseTyped, defaultRaw } from "../dom.js";
import { drainPlans } from "../plan.js";
import { didYouMean, setBeacon } from "../errors.js";
import { compile, runWith } from "../compile.js";
import { engineDirective } from "../registry.js";

// What a use host gives its template. bind:FIELD="outer" links the widget's field to a
// field around the host, in both directions, and a bare bind is bind:value. with:FIELD
// gives it a value the caller computes on every pass. Attribute names arrive lowercased,
// so field is matched to the template's declarations without case.
export function inputsOf(host) {
  const out = [];
  for (const a of host.attributes) {
    if (a.name === "bind") out.push({ field: "value", kind: "link", outer: a.value.trim(), attr: "bind" });
    else if (a.name.startsWith("bind:")) out.push({ field: a.name.slice(5), kind: "link", outer: a.value.trim(), attr: a.name });
    else if (a.name.startsWith("with:")) out.push({ field: a.name.slice(5), kind: "with", src: a.value, attr: a.name });
  }
  return out;
}

// The input a use host gives for field, or null.
export function inputOn(el, field) {
  if (!isUseHost(el)) return null;
  const f = field.toLowerCase();
  return inputsOf(el).find((i) => i.field === f) || null;
}

// The inputs a host gives its template. Read from the host's attributes when it is
// drawn; registered so a plan knows an element carries one.
engineDirective("bind:", "inputs", (name) => ({ name }));
engineDirective("with:", "inputs", (name) => ({ name }));
const FIELD_NAME = /^[A-Za-z_$][\w$]*$/;

const MAX_DEPTH = 100;
const NO_DRAW = /^(AREA|BASE|BR|COL|EMBED|HR|IMG|INPUT|LINK|META|SOURCE|TRACK|WBR|TEXTAREA|SELECT|OPTION|SCRIPT|STYLE|TITLE|TEMPLATE|IFRAME)$/;

// FNV-1a, base 36, over the template's nodes: tag names, attribute names and values
// in order, text and comments. Read from the nodes rather than innerHTML, so browsers
// that escape attribute values differently agree. Once per template per pass.
export function fingerprint(pass, tmpl) {
  const seen = pass.useFp || (pass.useFp = new Map());
  if (seen.has(tmpl)) return seen.get(tmpl);
  let h = 0x811c9dc5;
  const add = (s) => {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  };
  const walk = (n) => {
    if (n.nodeType === 1) {
      add("<" + n.tagName);
      for (const a of n.attributes) add(" " + a.name + "=" + a.value);
      add(">");
      // A <template> keeps its children in .content, such as an each= row template.
      for (let c = (n.content || n).firstChild; c; c = c.nextSibling) walk(c);
      add("</>");
    } else if (n.nodeType === 3) add("#" + n.data);
    else if (n.nodeType === 8) add("!" + n.data);
  };
  // A row template's state= gives each row its fields, so it is part of what was drawn.
  if (tmpl.hasAttribute("state")) add("state=" + tmpl.getAttribute("state"));
  if (tmpl.content.firstElementChild) walk(tmpl.content.firstElementChild);
  const fp = (h >>> 0).toString(36);
  seen.set(tmpl, fp);
  return fp;
}

// The template's state= declarations, parsed once per value.
export function templateDecls(tmpl) {
  const src = tmpl.getAttribute("state") || "";
  if (tmpl._sapDeclSrc !== src) {
    tmpl._sapDeclSrc = src;
    tmpl._sapDecls = parseStateDecl(src);
  }
  return tmpl._sapDecls;
}

// Every <template name> this app can use: its own, then those outside every app. Two
// with one name at the same level are E62; the first one counts.
function templatesOf(pass) {
  if (pass.useTemplates) return pass.useTemplates;
  const found = new Map();
  const twice = [];
  // The app's own tree, or the document it is in. A copy of the page that is in no
  // document (a save) is searched from its root.
  const top = pass.root.getRootNode();
  const places = [top.querySelectorAll ? top : pass.root];
  // A copy of one app takes the templates outside every app from the page it came from.
  const doc = pass.root.ownerDocument;
  if (top.nodeType === 1 && doc) places.push(doc);
  for (const t of places.flatMap((p) => [...p.querySelectorAll("template[name]")])) {
    const up = t.parentElement;
    if (up && up.closest("[sap-ignore], [template], [cms-template]")) continue;
    const app = up ? up.closest("[sap]") : null;
    if (app && app !== pass.root) continue;
    const name = t.getAttribute("name");
    const local = app === pass.root;
    const prev = found.get(name);
    if (!prev || (local && !prev.local)) found.set(name, { t, local });
    else if (prev.local === local) twice.push({ t, name, local });
  }
  // Two shared templates with one name matter only when the app has none of its own.
  for (const { t, name, local } of twice) {
    if (local || !found.get(name).local) {
      pass.app.diag.error("E62", t, { attr: "name", problem: `two <template name="${name}"> in one app; the first one is used`, fix: "rename one of them" });
    }
  }
  pass.useTemplates = new Map([...found].map(([name, v]) => [name, v.t]));
  return pass.useTemplates;
}

// The template a use="NAME" names, checked once per pass. Reports E60 or E61 on el and
// returns null when there is none to draw.
export function useTemplate(pass, el, name) {
  const all = templatesOf(pass);
  const tmpl = all.get(name);
  if (!tmpl) {
    pass.app.diag.error("E60", el, {
      attr: "use", expr: name,
      problem: `no <template name="${name}"> found; the element keeps what it holds`,
      didYouMean: didYouMean(name, [...all.keys()]),
    });
    return null;
  }
  const checked = pass.useChecked || (pass.useChecked = new Map());
  if (!checked.has(tmpl)) checked.set(tmpl, problemOf(tmpl, all));
  const problem = checked.get(tmpl);
  if (problem) {
    pass.app.diag.error("E61", el, { attr: "use", expr: name, problem, fix: `give <template name="${name}"> exactly one element root` });
    return null;
  }
  return tmpl;
}

function problemOf(tmpl, all) {
  const content = tmpl.content;
  for (const n of content.childNodes) {
    if (n.nodeType === 3 && n.textContent.trim()) return "text sits at the root of the template";
  }
  if (content.children.length !== 1) return `a named template needs exactly one element root, found ${content.children.length}`;
  for (const el of [content.firstElementChild, ...content.firstElementChild.querySelectorAll("*")]) {
    const kept = keptInside(el, all);
    if (kept) return `<${el.tagName.toLowerCase()}> inside the template ${kept}; drawn insides are drawn again from the template, so a value kept there is never saved`;
  }
  return null;
}

const saves = (decls) => decls.some((d) => !d.transient);

// Why the rows drawn from source would keep a saved value, or null. A row of each is
// drawn again whenever its record comes back, so a value kept in it is never saved.
export function rowProblem(pass, source, named) {
  const checked = pass.rowChecked || (pass.rowChecked = new Map());
  if (checked.has(source)) return checked.get(source);
  let problem = null;
  if (named && saves(templateDecls(source))) problem = `<template name="${named}"> declares saved fields`;
  const root = source.content.firstElementChild;
  for (const el of problem || !root ? [] : [root, ...root.querySelectorAll("*")]) {
    const kept = keptInside(el, templatesOf(pass), root);
    if (kept) { problem = `<${el.tagName.toLowerCase()}> in the row ${kept}`; break; }
  }
  checked.set(source, problem);
  return problem;
}

// Why el would keep a saved value inside drawn insides, or null. Only the host keeps
// values: unsaved (transient) fields are fine anywhere.
// True when the named template el sits in declares field.
function templateHolds(el, all, field) {
  const root = el.getRootNode();
  for (const t of all.values()) if (t.content === root) return templateDecls(t).some((d) => d.name === field);
  return false;
}

function keptInside(el, all, rowRoot = null) {
  if (el.hasAttribute("items")) return "is a saved list (items=)";
  if (el.hasAttribute("item")) return "is a saved row (item)";
  if (saves(parseStateDecl(el.getAttribute("state") || ""))) return "declares saved fields; mark them :transient or declare them on the template";
  if (el.hasAttribute("persist")) return "has persist";
  const ce = el.getAttribute("contenteditable");
  if (((ce !== null && ce !== "false") || el.hasAttribute("edit-mode-contenteditable")) && !el.hasAttribute("bind")) return "is editable text with no bind";
  if (isUseHost(el)) {
    // A field given by bind: is saved in the field around the host, and one given by
    // with: is never written: neither keeps a value in the host.
    const linked = new Set(inputsOf(el).map((i) => i.field));
    const inner = all.get(el.getAttribute("use"));
    if (inner && saves(templateDecls(inner).filter((d) => !linked.has(d.name.toLowerCase())))) return `uses "${el.getAttribute("use")}", which keeps saved fields`;
    return null;
  }
  if (el.hasAttribute("bind") && !el.hasAttribute("transient")) {
    // A bind belongs to the nearest scope around it that has its field; with none, it
    // starts a saved field on the nearest scope. Under the root scope of a row of each,
    // it shows the row's record.
    const field = el.getAttribute("bind");
    const SCOPE = "[scope], [use]:not([each])";
    let first = null;
    for (let scope = el.parentElement && el.parentElement.closest(SCOPE); scope; scope = scope.parentElement && scope.parentElement.closest(SCOPE)) {
      if (scope === rowRoot) return null;
      if (scope.hasAttribute("from:" + field)) return null;
      const decl = parseStateDecl(scope.getAttribute("state") || "").find((d) => d.name === field);
      if (decl) return decl.transient ? null : `binds "${field}", which a scope in the row saves`;
      first = first || scope;
    }
    if (first && !templateHolds(el, all, field)) return `binds "${field}" in a scope of its own; add transient to the control`;
  }
  return null;
}

// How many hosts or lists around el draw from the template called name.
function drawsAbove(el, name, each) {
  let n = 0;
  for (let cur = el.parentElement; cur; cur = cur.parentElement) {
    // Hosts drawn inside different each= rows are recursion through data, which
    // tooDeep bounds; only a host inside a host of the same row is a cycle.
    if (!each && cur._sapEachRow) break;
    if (cur.getAttribute("use") === name && (each ? cur.hasAttribute("each") : isUseHost(cur))) n++;
    if (cur.hasAttribute("sap")) break;
  }
  return n;
}

// True when an each= list drawn from the template called name sits too deep in itself.
export function tooDeep(pass, el, name) {
  if (drawsAbove(el, name, true) < MAX_DEPTH) return false;
  pass.app.diag.error("E63", el, { attr: "use", expr: name, problem: `each with use="${name}" is nested more than ${MAX_DEPTH} levels deep; the list keeps its last good rows` });
  return true;
}

function paintsText(el) {
  for (const a of el.attributes) if (a.name === "text" || a.name.startsWith("text:")) return true;
  return false;
}

function hasOwnContent(host, drawn) {
  for (let n = host.firstChild; n; n = n.nextSibling) {
    if (n === drawn) continue;
    if (n.nodeType === 1 || (n.nodeType === 3 && n.textContent.trim())) return true;
  }
  return false;
}

// The host's drawn root, drawn now when it is missing, empty or from another version
// of the template. Null when the host holds content of its own.
function drawnRootOf(pass, host, tmpl, ctx) {
  let drawn = null;
  for (let c = host.firstElementChild; c; c = c.nextElementSibling) if (c.hasAttribute("sap-drawn")) { drawn = c; break; }
  if (hasOwnContent(host, drawn)) {
    pass.app.diag.error("E65", host, {
      attr: "use", expr: host.getAttribute("use"),
      problem: "this element holds content of its own, which the template would draw over",
      fix: "move that content out of the element, or into the template",
    });
    return null;
  }
  const fp = fingerprint(pass, tmpl);
  const blueprint = tmpl.content.firstElementChild;
  // Kept when it carries this template's fingerprint, unless a merge relabelled it
  // (the element was accepted under another fingerprint) or emptied it (a root that
  // paints its own text may be empty on purpose).
  const emptied = blueprint.firstChild && !drawn?.firstChild && !paintsText(blueprint);
  if (drawn && drawn.getAttribute("sap-drawn") === fp && (drawn._sapFp === undefined || drawn._sapFp === fp) && !emptied) {
    drawn._sapFp = fp;
    return drawn;
  }
  const fresh = host.ownerDocument.importNode(blueprint, true);
  fresh.setAttribute("sap-drawn", fp);
  fresh._sapFp = fp;
  if (drawn) drawn.replaceWith(fresh);
  else host.appendChild(fresh);
  // Placing it can run page code (a custom element's connectedCallback) that edits
  // attributes, so their plans are cleared before it is read.
  drainPlans();
  if (ctx.view) pass.viewDraws++;
  else pass.draws++;
  return fresh;
}

// Each input becomes a calc on the widget's scope that runs in the caller's scope: a
// with: runs its expression, a bind: reads the field around the host (the row's record
// first, as a bind there would), so the widget sees it in the same pass. A write to a
// linked field goes to the field around the host (scope.js), never to the host.
function addInputs(pass, host, decls, obj, ctx) {
  const diag = pass.app.diag;
  const given = new Set();
  for (const input of inputsOf(host)) {
    const decl = decls.find((d) => d.name.toLowerCase() === input.field);
    if (!decl) {
      diag.error("E67", host, {
        attr: input.attr,
        problem: `<template name="${host.getAttribute("use")}"> declares no field "${input.field}"`,
        didYouMean: didYouMean(input.field, decls.map((d) => d.name)),
        fix: "give an input only for a field the template declares in state=",
      });
      continue;
    }
    if (given.has(decl.name) || host.hasAttribute(decl.attr)) {
      diag.error("E69", host, { attr: input.attr, problem: `"${decl.name}" is given more than once on this element`, fix: "give each field one value: a fixed attribute, bind: or with:" });
      if (given.has(decl.name)) continue;
    }
    given.add(decl.name);
    let entry;
    if (input.kind === "link") {
      if (!FIELD_NAME.test(input.outer)) {
        diag.error("E67", host, { attr: input.attr, expr: input.outer, problem: `${input.attr} takes the name of a field around the element, such as ${input.attr}="nights"` });
        continue;
      }
      const q = JSON.stringify(input.outer);
      entry = compile(rowFirst(host, input.outer, ctx) ? `typeof item === "object" && ${q} in item ? item.${input.outer} : state.${input.outer}` : `state.${input.outer}`);
    } else {
      entry = compile(input.src);
    }
    const c = { owner: obj, ownerEl: host, name: decl.name, entry, def: { name: decl.name, entry }, el: host, ctx, input: true, attr: input.attr, settle: settler(diag, host, input, decl, ctx) };
    // Rows of each are drawn after the calcs ran, once every value around them is known.
    if (pass.calcsDone) inputNow(pass, c);
    else {
      obj[decl.name] = undefined;
      pass.calcs.push(c);
    }
  }
}

// What an input's value becomes in the widget: the template's type and default, as a
// fixed attribute would give it. A link to a field nothing around the host has is E67.
function settler(diag, host, input, decl, ctx) {
  return (v) => {
    if (input.kind === "link" && !(input.outer in ctx.state) && !(ctx.item && typeof ctx.item === "object" && input.outer in ctx.item)) {
      const names = [];
      for (const k in ctx.state) names.push(k);
      diag.error("E67", host, {
        attr: input.attr, expr: input.outer,
        problem: `no field "${input.outer}" around this element`,
        didYouMean: didYouMean(input.outer, names),
        fix: "declare the field with state= on a scope around the element, or link a field that is there",
      });
    }
    if (v === undefined) return parseTyped(defaultRaw(decl), decl.type);
    return typeof v === "string" && decl.type && decl.type !== "string" ? parseTyped(v, decl.type) : v;
  };
}

// True when a link reads the record of the row around the host first, as a bind there
// would: no scope or widget between the host and the row holds the field.
function rowFirst(host, outer, ctx) {
  if (!ctx.item || typeof ctx.item !== "object") return false;
  for (let cur = host.parentElement; cur; cur = cur.parentElement) {
    const holds = declsOf(cur).some((d) => d.name === outer) || !!inputThrough(cur, outer);
    if (cur.hasAttribute("item")) return true;
    if (cur._sapEachRow) return !(cur.hasAttribute("scope") && holds);
    if ((cur.hasAttribute("scope") || isUseHost(cur)) && holds) return false;
    if (cur.hasAttribute("sap")) return false;
  }
  return false;
}

function inputNow(pass, c) {
  try {
    c.owner[c.name] = c.settle(runWith(c.entry, c.ctx.state, c.ctx.item, c.el, c.ctx.root));
  } catch (err) {
    c.owner[c.name] = undefined;
    pass.app.diag.error("E24", c.el, { attr: c.attr, expr: c.entry.src, problem: String(err.message) });
    setBeacon(c.el, "E24");
  }
}

function cannotHold(pass, el, name) {
  pass.app.diag.error("E66", el, {
    attr: "use", expr: name,
    problem: "use needs an element that can hold a drawn copy: not a saved row, saved list, detail panel or app root, and not an element such as <input>, <textarea> or <img>",
    fix: "put use on an element inside it, or on a <div> or <span>",
  });
}

export const useFeature = {
  name: "use",
  order: 25,
  collect(pass, el, plan) {
    if (plan.use != null && !plan.each && !isUseHost(el)) cannotHold(pass, el, plan.use);
    if (plan.inputs && !isUseHost(el)) {
      const attr = [...el.attributes].find((a) => a.name.startsWith("bind:") || a.name.startsWith("with:")).name;
      pass.app.diag.error("E67", el, { attr, problem: `${attr} gives a value to a widget, so it belongs on an element with use="NAME"`, fix: "move it to the element with use, or use bind or calc: here" });
    }
    return false;
  },
  boundary: {
    use(pass, el, plan, parentObj, ctx) {
      if (NO_DRAW.test(el.tagName)) return cannotHold(pass, el, plan.use);
      const name = el.getAttribute("use");
      if (drawsAbove(el, name, false)) {
        pass.app.diag.error("E63", el, { attr: "use", expr: name, problem: `<template name="${name}"> draws itself; it is not drawn again here` });
        return;
      }
      const tmpl = useTemplate(pass, el, name);
      if (!tmpl) return;
      const drawn = drawnRootOf(pass, el, tmpl, ctx);
      if (!drawn) return;
      el._sapUseDecls = templateDecls(tmpl);
      const obj = Object.create(ctx.state);
      const scopeName = el.getAttribute("scope");
      if (scopeName) parentObj[scopeName] = obj;
      const own = declsOf(el);
      const cctx = { root: ctx.root, state: obj, item: ctx.item, owner: obj, ownerEl: el, projection: ctx.projection, view: ctx.view };
      // A field an input gives is never read from the host or written onto it.
      const given = new Set(inputsOf(el).map((i) => i.field));
      pass.readState(el, { decls: own.filter((d) => !given.has(d.name.toLowerCase())) }, obj, cctx);
      addInputs(pass, el, own, obj, ctx);
      el._sapScope = obj;
      pass.collectEl(el, plan, cctx);
      // Drawn insides are a view of the host: a bind there paints the host's field and
      // writes back to it.
      pass.walkScope(el, obj, { root: ctx.root, state: obj, item: ctx.item, ownerEl: el, projection: ctx.projection, view: ctx.view, drawn: true });
    },
  },
};
