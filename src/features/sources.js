// from:FIELD="source" and mount:NAME="input": values and work that run over time.
//
// A from: field is set when the pass reads its element, from the source's current value,
// so everything in that pass (calcs, each=, rows, paints) sees one value. After paint the
// source's arguments are checked again with the pass's full state; a changed recipe stops
// the old source and starts a new one. A source runs while its element is on the page and
// shown. mount:NAME calls Sap.mounts.NAME(el, input) on the same lifetime.

import { compile, runWith, helperScope } from "../compile.js";
import { setBeacon, clearBeacon } from "../errors.js";
import { isScopeBoundary, isComposer } from "../dom.js";
import { engineDirective } from "../registry.js";
import { addLintSkip } from "../lint.js";
import { handlerOwnsInside } from "../ownership.js";
import { regionSkipsSave, capability, MODE_CHANGED, PLATFORM_READY } from "../platform.js";

engineDirective("from:", "froms", (name, src) => ({ name, src }));
engineDirective("mount:", "mounts", (name, src) => ({ name, src: src.trim() }));

// What a mount: handler draws is its own: text in it that looks like a moustache is not
// the page's markup.
addLintSkip((el) => [...el.attributes].some((a) => a.name.startsWith("mount:")) && handlerOwnsInside(el));

const RECIPE = Symbol("sap.source");
// A clock: a fresh copy of it at save time shows the time of the save, which is what the
// tab shows, so it never makes the tab differ from a fresh open.
export const sources = Object.create(null);
export const mounts = Object.create(null);
let schedule = () => {};
const live = new Set();

export function connectSources(fn) {
  schedule = fn;
}

// Stops every source and handler, for an engine reset.
export function stopAll() {
  for (const run of live) run.halt();
  live.clear();
  kept.clear();
}

// from: expressions call the registered sources by name. A call returns a recipe, not a
// value, so the engine decides when a source starts and stops.
const compiled = new Map();
// A name a function can take as a parameter; another (a reserved word) would stop every
// from: on the page from compiling, so it is skipped.
const paramNames = new Map();
function paramName(n) {
  if (!paramNames.has(n)) {
    let ok = /^[a-z_$][\w$]*$/i.test(n) && !["state", "item", "el", "root", "fmt", "num", "sum", "count", "avg", "min", "max", "plural", "days"].includes(n);
    try { if (ok) new Function(n, '"use strict"'); } catch { ok = false; }
    paramNames.set(n, ok);
  }
  return paramNames.get(n);
}

// They can use every helper other expressions can.
function recipeFn(src) {
  const [helperNames, helperValues] = helperScope();
  const names = Object.keys(sources).filter((n) => paramName(n) && !helperNames.includes(n));
  const key = names.join(",") + "\0" + helperNames.join(",") + "\0" + src;
  let entry = compiled.get(key);
  if (!entry) {
    try {
      const makers = names.map((name) => (...args) => ({ [RECIPE]: name, args }));
      const fn = new Function(...names, ...helperNames, `return function(state, item, el, root, fmt, num, sum, count, avg, min, max, plural, days) { "use strict"; return (${src}); }`)(...makers, ...helperValues);
      entry = { fn, error: null };
    } catch (err) {
      entry = { fn: null, error: err };
    }
    if (compiled.size > 256) compiled.clear();
    compiled.set(key, entry);
  }
  return entry;
}

// Two recipes ask for the same thing: the same source and arguments of equal value
// (functions by their source text, elements and class instances by identity).
const sameRecipe = (a, b) => a[RECIPE] === b[RECIPE] && sameValue(a.args, b.args, true);

// On the page and drawn: not hidden by an attribute, by a closed dialog, or by a style
// rule (show-when: under ClayJS hides with CSS).
export function shown(el) {
  if (!el.isConnected || el.closest("[hidden], dialog:not([open])")) return false;
  if (typeof el.checkVisibility !== "function" || el.checkVisibility()) return true;
  // display: contents has no box of its own, so checkVisibility says no: its children
  // are shown when its parent is.
  return getComputedStyle(el).display === "contents" && (!el.parentElement || shown(el.parentElement));
}

function threw(app, el, attr, err) {
  app.diag.error("E74", el, { attr, problem: String(err && err.message || err), fix: "the last good value is kept" });
  setBeacon(el, "E74");
}

// One running source for one from: field.
// `last` is the value to keep when the source cannot be made (E74).
function sourceRun(recipe, app, el, attr, last) {
  const run = { recipe, app, el, value: last, rest: last, def: {}, stop: null, token: 0, running: false, started: false };
  try {
    run.def = sources[recipe[RECIPE]](...recipe.args) || {};
    run.value = run.def.initial;
    // What a save writes: a source does not run on the copy being saved.
    run.rest = "rest" in run.def ? run.def.rest : run.def.initial;
    run.ok = true;
  } catch (err) {
    threw(app, el, attr, err);
  }
  run.start = () => {
    const token = ++run.token;
    const push = (v) => {
      if (run.token !== token) return;
      if (!run.el.isConnected) return run.halt();
      if (Object.is(run.value, v)) return;
      run.value = v;
      schedule(run.app, attr);
    };
    run.running = true;
    run.started = true;
    live.add(run);
    try {
      run.stop = run.def.start ? run.def.start(push) || null : null;
    } catch (err) {
      threw(app, el, attr, err);
    }
  };
  run.halt = () => {
    run.token++;
    run.running = false;
    live.delete(run);
    const stop = run.stop;
    run.stop = null;
    if (stop) try { stop(); } catch { /* a stop that throws changes nothing */ }
  };
  return run;
}

// A write from set:, bind or Sap(el) to a from: field.
export function writeSource(run, value, app, el, field) {
  if (!run.def.set) {
    app.diag.error("E71", el, { key: field, problem: `"${field}" comes from a source that cannot be written`, fix: "write a field the source reads instead, or use a source with set" });
    return;
  }
  let read;
  try {
    // A source may give back the value as it will read it (a number from typed text).
    read = run.def.set(value);
  } catch (err) {
    return threw(app, el, "from:" + field, err);
  }
  run.value = read === undefined ? value : read;
  schedule(app, "set:" + field);
}

function recipeOf(pass, f, quiet) {
  const out = runWith(recipeFn(f.def.src), f.ctx.state, f.ctx.item, f.el, f.ctx.root);
  if (!out || !out[RECIPE] || !sources[out[RECIPE]]) {
    if (!quiet) pass.app.diag.error("E70", f.el, {
      attr: "from:" + f.def.name, expr: f.def.src,
      problem: "from: needs a source, such as url(), storage(), now(), json() or task()",
      fix: `use calc:${f.def.name} for a value worked out from other fields`,
    });
    return null;
  }
  return out;
}

// Plain data: an object made by a literal, JSON or Object.create of one (a scope's
// fields), not an instance of a class.
const plain = (o) => !o.constructor || o.constructor === Object;

// `fns` compares functions by their source text, for a source's arguments. A value that
// refers back to itself is compared by identity below the point where it does.
export function sameValue(a, b, fns = false, path = []) {
  if (Object.is(a, b)) return true;
  if (fns && typeof a === "function" && typeof b === "function") return String(a) === String(b);
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || path.includes(a) || path.length > 50) return false;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  const inner = [...path, a];
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => sameValue(x, b[i], fns, inner));
  if (!plain(a) || !plain(b)) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && sameValue(a[k], b[k], fns, inner));
}

// A from: taken off the element while the page is open stops, and writes go elsewhere.
function dropRemoved(el, plan) {
  for (const name of Object.keys(el._sapFrom)) {
    if (plan.froms && plan.froms.some((d) => d.name === name)) continue;
    el._sapFrom[name].halt();
    delete el._sapFrom[name];
  }
}

// Stops what an app that has left the page still runs.
export function stopDetached() {
  for (const run of [...live]) if (!run.app.root.isConnected) run.halt();
}

// The first run of a from: field. Its arguments may read a field this pass has not read
// yet (a bind further down), so a recipe that fails is tried again after intake.
function firstRun(pass, f) {
  let recipe = null;
  try {
    recipe = recipeOf(pass, f, true);
  } catch {
    return;
  }
  if (!recipe) return;
  const run = f.map[f.def.name] = sourceRun(recipe, pass.app, f.el, f.attr);
  // The copy a save paints never runs its source.
  if (pass.trigger === "rest") run.value = run.rest;
}

function start(pass, f) {
  if (f.map[f.def.name]) return;
  firstRun(pass, f);
  const run = f.map[f.def.name];
  if (!run) return;
  f.owner[f.def.name] = run.value;
  if (!sameValue(run.value, run.rest)) pass.restless = true;
}

// True when a source's arguments read a calc: or a widget input of a scope around it,
// which has no value until the calcs ran.
function readsCalc(pass, def, ctx, plan) {
  let deps;
  try {
    deps = new Set(compile(def.src).deps.state);
  } catch {
    return false;
  }
  if (!deps.size) return false;
  if (plan.calcs && plan.calcs.some((c) => deps.has(c.name))) return true;
  return pass.calcs.some((c) => deps.has(c.name) && (c.owner === ctx.state || Object.prototype.isPrototypeOf.call(c.owner, ctx.state)));
}

function ownerOf(el, ctx) {
  return ctx.owner || (el.hasAttribute("item") ? ctx.item : ctx.state);
}

export const sourcesFeature = {
  name: "sources",
  order: 45,
  begin(pass) {
    pass.froms = [];
    pass.mountsSeen = [];
  },
  collect(pass, el, plan, ctx) {
    let kept = false;
    if (plan.froms) {
      kept = true;
      const isScope = el.hasAttribute("sap") || el.hasAttribute("item") || isScopeBoundary(el);
      const owner = ownerOf(el, ctx);
      const map = el._sapFrom || (el._sapFrom = Object.create(null));
      dropRemoved(el, plan);
      for (const def of plan.froms) {
        const attr = "from:" + def.name;
        if (!isScope) {
          pass.app.diag.error("E70", el, { attr, problem: "from: belongs on a scope: the app root, a scope, a row or an element with use", fix: "move it to the scope that should hold the field" });
          continue;
        }
        if ((Object.prototype.hasOwnProperty.call(owner, def.name) && !map[def.name]) || (plan.calcs && plan.calcs.some((c) => c.name === def.name))) {
          pass.app.diag.error("E72", el, { attr, problem: `"${def.name}" is declared on this scope already`, fix: "give the source's field a name of its own" });
          continue;
        }
        const f = { def, el, ctx, owner, map, attr, waits: readsCalc(pass, def, ctx, plan) };
        // The copy a save paints makes its runs after intake, once every bind is read;
        // rows of each are read after intake, so theirs start here. A source whose
        // arguments read a calc: or a widget input starts once the calcs ran.
        if (!map[def.name] && !f.waits && (pass.trigger !== "rest" || pass.intakeDone)) firstRun(pass, f);
        const run = map[def.name];
        owner[def.name] = run ? run.value : undefined;
        if (run && !sameValue(run.value, run.rest)) pass.restless = true;
        pass.froms.push(f);
      }
    }
    // A bind on a from: field shows the source and writes to it.
    if (plan.bind != null && ctx.ownerEl && ctx.ownerEl.hasAttribute("from:" + plan.bind) && !isComposer(el)) {
      kept = true;
      const run = ctx.ownerEl._sapFrom && ctx.ownerEl._sapFrom[plan.bind];
      if (run) ownerOf(ctx.ownerEl, ctx)[plan.bind] = run.value;
      el._sapViewBind = "from";
      pass.paints.push({ def: { kind: "projection", field: plan.bind, from: "host" }, el, ctx });
    }
    if (!plan.froms && el._sapFrom) dropRemoved(el, plan);
    if (plan.mounts) {
      kept = true;
      pass.mountsSeen.push({ el, ctx, defs: plan.mounts });
    }
    return kept ? undefined : false;
  },
  afterIntake(pass) {
    for (const f of pass.froms) if (!f.waits) start(pass, f);
    pass.intakeDone = true;
  },
  afterCompute(pass) {
    for (const f of pass.froms) if (f.waits) start(pass, f);
  },
  afterPaint(pass) {
    if (pass.trigger === "rest") return;
    const app = pass.app;
    const seen = new Set();
    let again = false;
    for (const f of pass.froms) {
      let run = f.map[f.def.name];
      let recipe;
      try {
        recipe = recipeOf(pass, f);
      } catch (err) {
        app.diag.error("E24", f.el, { attr: f.attr, expr: f.def.src, problem: String(err.message) });
        setBeacon(f.el, "E24");
        // The running source keeps going until its arguments read again.
        if (run) seen.add(run);
        continue;
      }
      if (!recipe) continue;
      const on = shown(f.el);
      // A changed recipe, or a source shown again after it stopped, starts fresh, so a
      // panel opened again never shows what it held when it was closed.
      if (!run || !sameRecipe(run.recipe, recipe) || (on && !run.running && run.started)) {
        if (run) run.halt();
        run = f.map[f.def.name] = sourceRun(recipe, app, f.el, f.attr, run && run.value);
        if (run.ok && f.el.getAttribute("sap-error") === "E74") clearBeacon(f.el);
        if (!Object.is(f.owner[f.def.name], run.value)) again = true;
      }
      seen.add(run);
      if (on && !run.running) run.start();
      else if (!on && run.running) run.halt();
    }
    for (const m of pass.mountsSeen) {
      const recs = m.el._sapMounts || (m.el._sapMounts = Object.create(null));
      for (const def of m.defs) {
        const attr = "mount:" + def.name;
        const handler = mounts[def.name];
        if (typeof handler !== "function") {
          app.diag.error("E73", m.el, { attr, problem: `Sap.mounts.${def.name} is not defined`, fix: `register Sap.mounts.${def.name} = (el, value) => ... before the page mounts` });
          continue;
        }
        let input;
        try {
          input = def.src ? runWith(compile(def.src), m.ctx.state, m.ctx.item, m.el, m.ctx.root) : undefined;
        } catch (err) {
          app.diag.error("E24", m.el, { attr, expr: def.src, problem: String(err.message) });
          setBeacon(m.el, "E24");
          // The handler keeps what it has until its input reads again.
          if (recs[def.name] && shown(m.el)) seen.add(recs[def.name]);
          continue;
        }
        let rec = recs[def.name];
        const on = shown(m.el);
        if (rec && (!on || rec.handler !== handler)) {
          rec.halt();
          rec = null;
        }
        if (on && rec && !sameValue(rec.input, input)) {
          rec.input = input;
          if (rec.handle && typeof rec.handle.update === "function") {
            try { rec.handle.update(input); clearBeacon(m.el); } catch (err) { threw(app, m.el, attr, err); }
          } else {
            rec.halt();
            rec = null;
          }
        }
        if (on && !rec) {
          rec = recs[def.name] = { app, input, handler, handle: null, halt: null };
          rec.halt = () => {
            live.delete(rec);
            if (recs[def.name] === rec) delete recs[def.name];
            const h = rec.handle;
            rec.handle = null;
            try {
              if (typeof h === "function") h();
              else if (h && typeof h.destroy === "function") h.destroy();
            } catch { /* a teardown that throws changes nothing */ }
          };
          live.add(rec);
          // A handler that starts on an empty element draws all of it: the element is marked,
          // its drawing is saved with the file, and an open clears it so the handler draws
          // it again from nothing. Authored children, and a frozen region, stay as they are.
          if (!regionSkipsSave(m.el)) {
            if (m.el.hasAttribute("sap-mounted")) m.el.replaceChildren();
            else if (handlerOwnsInside(m.el) && !m.el.firstElementChild && !m.el.textContent.trim()) m.el.setAttribute("sap-mounted", "");
          }
          try {
            rec.handle = handler(m.el, input);
            clearBeacon(m.el);
          } catch (err) {
            threw(app, m.el, attr, err);
          }
        }
        if (rec) seen.add(rec);
      }
    }
    // Anything this app runs that the pass no longer read has left the page.
    for (const run of [...live]) if (run.app === app && !seen.has(run)) run.halt();
    if (again) schedule(app, "from");
  },
};

// The built in sources. Each takes its default directly, so the first pass has a value.

// Text from the address or storage as the default's type; text that is no number reads
// as the default.
function cast(v, def) {
  if (typeof def === "boolean") return v === "true";
  if (typeof def !== "number") return v;
  const n = v === "" ? NaN : Number(v);
  return Number.isNaN(n) ? def : n;
}

// Every running field that reads one address key or storage key, so a write through one
// reaches the others in this tab (the browser tells only other tabs).
const peers = new Map();
function joinPeers(id, push, read) {
  const set = peers.get(id) || peers.set(id, new Set()).get(id);
  set.add(push);
  // A source started again (its element shown again) reads what changed meanwhile.
  push(read());
  return () => set.delete(push);
}
const tellPeers = (id, read) => { for (const push of peers.get(id) || []) push(read()); };

// url('q', '') reads ?q=, url('#tab', 'all') reads #tab=, url('#', '') the whole hash.
// Writing replaces the address (opts.history: "push" adds an entry) and drops the key
// when it is set back to its default.
sources.url = (key, def = "", opts = {}) => {
  const inHash = key[0] === "#";
  const name = inHash ? key.slice(1) : key;
  const params = () => new URLSearchParams(inHash ? location.hash.slice(1) : location.search);
  const read = () => {
    if (typeof location === "undefined") return def;
    if (inHash && !name) {
      if (!location.hash) return def;
      try { return decodeURIComponent(location.hash.slice(1)); } catch { return location.hash.slice(1); }
    }
    const v = params().get(name);
    return v == null ? def : cast(v, def);
  };
  return {
    initial: read(),
    rest: def,
    start(push) {
      const on = () => push(read());
      addEventListener("popstate", on);
      addEventListener("hashchange", on);
      const leave = joinPeers("url " + key, push, read);
      return () => {
        leave();
        removeEventListener("popstate", on);
        removeEventListener("hashchange", on);
      };
    },
    set(v) {
      const u = new URL(location.href);
      const gone = v == null || Object.is(v, def) || String(v) === String(def);
      if (inHash && !name) u.hash = gone ? "" : encodeURIComponent(v);
      else {
        const p = params();
        if (gone) p.delete(name);
        else p.set(name, String(v));
        if (inHash) u.hash = p.toString();
        else u.search = p.toString();
      }
      history[opts.history === "push" ? "pushState" : "replaceState"](history.state, "", u);
      tellPeers("url " + key, read);
      return read();
    },
  };
};

// storage('key', def) reads and writes localStorage (sessionStorage with { session: true }).
// A default that is not a string makes the value JSON. Blocked storage keeps the value
// for this tab only.
const kept = new Map();
sources.storage = (key, def = "", opts = {}) => {
  const id = (opts.session ? "session " : "local ") + key;
  const area = () => {
    try { return opts.session ? sessionStorage : localStorage; } catch { return null; }
  };
  // A string default stores text as it is; any other default stores JSON.
  const json = typeof def !== "string";
  const read = () => {
    if (kept.has(id)) return kept.get(id);
    try {
      const raw = area() && area().getItem(key);
      if (raw != null) return json ? JSON.parse(raw) : raw;
    } catch { /* not JSON: the default */ }
    return def;
  };
  return {
    initial: read(),
    rest: def,
    start(push) {
      // Another tab's change, or storage cleared (key null).
      const on = (e) => { if ((e.key === key || e.key === null) && (!e.storageArea || e.storageArea === area())) push(read()); };
      addEventListener("storage", on);
      const leave = joinPeers("storage " + id, push, read);
      return () => {
        leave();
        removeEventListener("storage", on);
      };
    },
    set(v) {
      // Typed text becomes the default's type, so a number field stays a number.
      if (typeof v === "string" && json) v = cast(v, def);
      try {
        if (v === undefined || sameValue(v, def)) area().removeItem(key);
        else area().setItem(key, json ? JSON.stringify(v) : String(v));
        kept.delete(id);
      } catch {
        // Storage is blocked: the value lasts for this tab.
        kept.set(id, v);
      }
      tellPeers("storage " + id, read);
      return read();
    },
  };
};

const nextDay = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); };
const isoDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// now(ms) is the time, pushed every ms milliseconds while its element is shown, and
// now("day") is this tab's calendar day, "YYYY-MM-DD". Both read null on a saved copy,
// unless { rest } names another value.
sources.now = (every = 1000, opts = {}) => {
  const day = every === "day";
  const read = () => (day ? isoDay(Date.now()) : Date.now());
  return {
    initial: read(),
    rest: "rest" in opts ? opts.rest : null,
    start(push) {
      if (day) {
        let id;
        let stopped = false;
        // A push to an element that left the page stops the run, and a stopped run arms no next midnight.
        const arm = () => { id = setTimeout(() => { push(read()); if (!stopped) arm(); }, Math.max(1000, nextDay(Date.now()) - Date.now() + 50)); };
        const seen = () => { if (document.visibilityState === "visible") push(read()); };
        // A run made while its element was hidden holds the day it was made on.
        push(read());
        arm();
        document.addEventListener("visibilitychange", seen);
        return () => { stopped = true; clearTimeout(id); document.removeEventListener("visibilitychange", seen); };
      }
      if (!(every > 0 && every < 2 ** 31)) return null;
      const id = setInterval(() => push(Date.now()), every);
      return () => clearInterval(id);
    },
  };
};

const PEOPLE_CHANGED = ["clay:people", ...MODE_CHANGED, ...PLATFORM_READY];
function personSource(read, rest) {
  return {
    initial: read(),
    rest,
    start(push) {
      let last = read();
      push(last);
      const on = () => { const next = read(); if (!sameValue(next, last)) push(last = next); };
      PEOPLE_CHANGED.forEach((n) => document.addEventListener(n, on));
      return () => PEOPLE_CHANGED.forEach((n) => document.removeEventListener(n, on));
    },
  };
}
// me() is the person editing this tab, or null. people() is everyone the file names.
// Both read empty on a saved copy: nobody is looking at it.
let warnedNoPeople = false;
function warnWithoutPeople() {
  if (warnedNoPeople || typeof window === "undefined" || !window.clay || capability("people")) return;
  warnedNoPeople = true;
  console.warn("Sap: me() and people() read ClayJS's people plugin, and this page does not load it. Add people to the plugins in the clay.js script tag.");
}
function peopleSource(read, rest) {
  if (typeof window !== "undefined") window.clay?.ready?.then?.(warnWithoutPeople, () => {});
  return personSource(read, rest);
}
sources.me = () => peopleSource(() => capability("me") || null, null);
sources.people = () => peopleSource(() => capability("people")?.list?.() || [], []);

// task(input, (input, signal) => promise, initial, { debounce }) gives { data, waiting,
// error }. It runs when input is not null, undefined, false or "". A new input aborts the
// running call, and its late answer is dropped.
sources.task = (input, fn, initial = null, opts = {}) => {
  const idle = input == null || input === false || input === "";
  if (idle) return { initial: { data: initial, waiting: false, error: null } };
  return {
    initial: { data: initial, waiting: true, error: null },
    start(push) {
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      let over = false;
      const go = () => {
        Promise.resolve()
          .then(() => fn(input, ctl && ctl.signal))
          .then(
            (data) => { if (!over) push({ data, waiting: false, error: null }); },
            (err) => { if (!over) push({ data: initial, waiting: false, error: String((err && err.message) || err) }); },
          );
      };
      const timer = opts.debounce > 0 ? setTimeout(go, opts.debounce) : (go(), null);
      return () => {
        over = true;
        clearTimeout(timer);
        if (ctl) ctl.abort();
      };
    },
  };
};

// json(url, initial, { debounce, method, headers, body }) is task() over fetch.
sources.json = (url, initial = null, opts = {}) =>
  sources.task(url, (u, signal) =>
    fetch(u, { signal, method: opts.method, headers: opts.headers, body: opts.body }).then((r) => {
      if (!r.ok) throw new Error(`${r.status} ${r.statusText}`.trim());
      return r.json();
    }), initial, opts);
