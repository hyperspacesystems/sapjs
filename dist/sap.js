var Sap = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/sap.js
  var sap_exports = {};
  __export(sap_exports, {
    Sap: () => Sap,
    default: () => sap_default,
    mount: () => mount,
    mountAll: () => mountAll,
    runtime: () => runtime
  });

  // src/scheduler.js
  var MAX_PASSES = 50;
  function createScheduler(runPass2) {
    let queued = false;
    const dirty = /* @__PURE__ */ new Set();
    const ring = [];
    function note(trigger) {
      if (!trigger) return;
      ring.push(trigger);
      if (ring.length > 8) ring.shift();
    }
    function schedule2(app, trigger, changes) {
      note(trigger);
      if (changes) {
        if (app._broken || app.halted) app._changes = false;
        else if (app._changes !== false) {
          const list = app._changes || (app._changes = []);
          for (const c of changes) list.push(c);
        }
        if (app._inPass) return;
      }
      if (app._broken) {
        if (trigger === "mutation") return;
        rearm(app);
      }
      if (!dirty.has(app)) app._trigger = trigger;
      dirty.add(app);
      if (queued) return;
      queued = true;
      queueMicrotask(drain);
    }
    function drain() {
      queued = false;
      for (const app of [...dirty]) if (dirty.delete(app)) runWithBreaker(app, false, app._trigger);
    }
    function runWithBreaker(app, full, cause) {
      if (app._broken || app.halted) return;
      app._passes = (app._passes || 0) + 1;
      if (app._passes > MAX_PASSES) {
        app._broken = true;
        app._breakerRing = ring.slice();
        runPass2(app, { breaker: true });
        return;
      }
      if (!app._resetArmed) {
        app._resetArmed = true;
        setTimeout(() => {
          app._passes = 0;
          app._resetArmed = false;
        }, 0);
      }
      runPass2(app, full ? { full: true, cause } : { cause });
    }
    function runNow(app, trigger) {
      note(trigger);
      if (app._broken) rearm(app);
      runWithBreaker(app, true, trigger);
    }
    function rearm(app) {
      app._broken = false;
      app._passes = 0;
    }
    function flushNow() {
      const ran = queued;
      while (queued) drain();
      return ran;
    }
    return { schedule: schedule2, runNow, flushNow };
  }

  // src/errors.js
  var REGISTRY = {
    E01: { slug: "foreign-dialect", behavior: "HALT" },
    E02: { slug: "moustaches-in-text", behavior: "HALT" },
    E04: { slug: "duplicate-declaration", behavior: "HALT" },
    E05: { slug: "reserved-name", behavior: "HALT" },
    E06: { slug: "global-html-name", behavior: "HALT" },
    E07: { slug: "calc-cycle", behavior: "ERR" },
    E08: { slug: "expression-syntax", behavior: "HALT" },
    E10: { slug: "orphan-item", behavior: "HALT" },
    E12: { slug: "unknown-state-key", behavior: "ERR" },
    E15: { slug: "write-to-undeclared-key", behavior: "ERR" },
    E16: { slug: "write-to-computed-field", behavior: "ERR" },
    E17: { slug: "unresolvable-action-target", behavior: "HALT" },
    E18: { slug: "paint-on-form-control", behavior: "HALT" },
    E20: { slug: "bind-on-non-control", behavior: "HALT" },
    E22: { slug: "format-type", behavior: "ERR" },
    E24: { slug: "runtime-expression-throw", behavior: "ERR" },
    E26: { slug: "circuit-breaker", behavior: "HALT" },
    E30: { slug: "attr-on-bound-control", behavior: "HALT" },
    E31: { slug: "password-without-transient", behavior: "HALT" },
    E32: { slug: "file-bind", behavior: "HALT" },
    E33: { slug: "dialog-state-open", behavior: "HALT" },
    E34: { slug: "transient-persist-collision", behavior: "HALT" },
    E35: { slug: "presence-state-misuse", behavior: "HALT" },
    E40: { slug: "each-not-array", behavior: "ERR" },
    E41: { slug: "each-bad-key", behavior: "ERR" },
    E42: { slug: "each-template", behavior: "ERR" },
    E43: { slug: "bind-in-each-row", behavior: "ERR" },
    E50: { slug: "needs-full-sapjs", behavior: "HALT" },
    E60: { slug: "unknown-template", behavior: "ERR" },
    E61: { slug: "bad-template", behavior: "ERR" },
    E62: { slug: "duplicate-template", behavior: "ERR" },
    E63: { slug: "template-cycle", behavior: "ERR" },
    E65: { slug: "use-host-content", behavior: "ERR" },
    E66: { slug: "use-on-record", behavior: "ERR" },
    E67: { slug: "unknown-input", behavior: "ERR" },
    E68: { slug: "write-to-input", behavior: "ERR" },
    E69: { slug: "input-twice", behavior: "ERR" },
    E70: { slug: "not-a-source", behavior: "ERR" },
    E71: { slug: "read-only-source", behavior: "ERR" },
    E72: { slug: "source-field-taken", behavior: "ERR" },
    E73: { slug: "unknown-mount", behavior: "ERR" },
    E74: { slug: "source-threw", behavior: "ERR" },
    E52: { slug: "plugin-not-loaded", behavior: "ERR" },
    W03: { slug: "unknown-colon-attribute", behavior: "WARN" },
    W04: { slug: "expression-in-when", behavior: "WARN" },
    W30: { slug: "nonzero-mount-writes", behavior: "WARN" }
  };
  var NATIVE_BOOLEANS = [
    "disabled",
    "readonly",
    "required",
    "checked",
    "selected",
    "multiple",
    "open",
    "inert",
    "autofocus",
    "novalidate",
    "hidden"
  ];
  var HTML_GLOBALS = /* @__PURE__ */ new Set([
    "title",
    "style",
    "hidden",
    "lang",
    "dir",
    "translate",
    "class",
    "id",
    "nonce",
    "autofocus",
    "tabindex",
    "contenteditable",
    "spellcheck",
    "draggable",
    "role",
    "slot",
    "part",
    "name",
    "value",
    "type",
    "itemscope",
    "itemtype",
    "itemid",
    "itemprop",
    "itemref"
  ]);
  var RESERVED = /* @__PURE__ */ new Set([
    "sap",
    "scope",
    "items",
    "item",
    "template",
    "bind",
    "calc",
    "text",
    "show",
    "attr",
    "set",
    "trigger",
    "move",
    "sort",
    "detail",
    "each",
    "effect",
    "invalid",
    "confirm",
    "transient",
    "default",
    "persist",
    "sortable",
    // editmode is a hyperclayjs platform prefix (editmode:onclick), reserved so a
    // co-loaded admin attribute never collides with a Sap state field name.
    "editmode"
  ]);
  function cssPath(el) {
    if (!el || el.nodeType !== 1) return "?";
    if (el.id) return `${el.tagName.toLowerCase()}#${el.id}`;
    const parts = [];
    let cur = el;
    let depth2 = 0;
    while (cur && cur.nodeType === 1 && depth2 < 4) {
      let seg = cur.tagName.toLowerCase();
      if (cur.hasAttribute("sap")) seg += "[sap]";
      else if (cur.parentElement) {
        let count2 = 0;
        let index = 0;
        for (let c = cur.parentElement.firstElementChild; c; c = c.nextElementSibling) {
          if (c.tagName !== cur.tagName) continue;
          count2++;
          if (c === cur) index = count2;
        }
        if (count2 > 1) seg += `:nth-of-type(${index})`;
      }
      parts.unshift(seg);
      if (cur.hasAttribute("sap")) break;
      cur = cur.parentElement;
      depth2++;
    }
    return parts.join(" > ");
  }
  var Diagnostics = class {
    // quiet: nothing reaches the console (the copy a save paints reports nothing new).
    constructor(appName, quiet = false) {
      this.appName = appName;
      this.quiet = quiet;
      this.errors = [];
      this.warnings = [];
      this.halted = false;
      this.haltReason = null;
    }
    block(code, el, info = {}) {
      const slug = (REGISTRY[code] || {}).slug || "error";
      const rec = {
        code,
        slug,
        el: cssPath(el),
        attr: info.attr || null,
        expr: info.expr || null,
        key: info.key || null,
        problem: info.problem || "",
        didYouMean: info.didYouMean || null,
        fix: info.fix || null,
        phase: info.phase || "runtime"
      };
      const out = ["\n" + (code[0] === "W" ? "sap \u26A0 " : "sap \u2717 ") + code + " " + slug];
      out.push(`  at ${rec.el}${rec.attr ? ` \u2014 ${rec.attr}="${rec.expr ?? ""}"` : ""}`);
      if (rec.problem) out.push(`  problem: ${rec.problem}`);
      if (rec.didYouMean) out.push(`  did you mean: ${rec.didYouMean}`);
      if (rec.fix) out.push(`  fix: ${rec.fix}`);
      if (!this.quiet) (code[0] === "W" ? console.warn : console.error)(out.join("\n"));
      return rec;
    }
    error(code, el, info = {}) {
      const rec = this.block(code, el, info);
      this.errors.push(rec);
      return rec;
    }
    warn(code, el, info = {}) {
      const rec = this.block(code, el, info);
      this.warnings.push(rec);
      return rec;
    }
  };
  function setBeacon(el, code) {
    if (el && el.getAttribute("sap-error") !== code) el.setAttribute("sap-error", code);
  }
  function clearBeacon(el) {
    if (el && el.hasAttribute("sap-error")) el.removeAttribute("sap-error");
  }
  function didYouMean(name, candidates) {
    let best = null;
    let bestD = 3;
    for (const c of candidates) {
      const d = lev(name, c);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }
  function lev(a, b) {
    const m = a.length;
    const n2 = b.length;
    const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...new Array(n2).fill(0)]);
    for (let j = 0; j <= n2; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++)
      for (let j = 1; j <= n2; j++)
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
        );
    return dp[m][n2];
  }

  // src/registry.js
  var OWN = ["sap", "item", "scope", "items", "detail", "each", "use"];
  var boundaries = /* @__PURE__ */ new Map();
  var directives = /* @__PURE__ */ new Map();
  var selector = "";
  var boundaryAttrs = /* @__PURE__ */ new Set();
  function declareFacts(facts) {
    for (const [name, b] of Object.entries(facts.boundaries || {})) {
      if (claimable(name)) boundaries.set(name, { name, plugin: facts.name, opaque: !!b.opaque, on: b.on || null, installed: false });
      for (const attr of b.attrs || []) boundaryAttrs.add(attr);
    }
    for (const [name, d] of Object.entries(facts.directives || {})) {
      if (claimable(name)) directives.set(name, { name, plugin: facts.name, key: d.key, impure: !!d.impure, parse: null });
    }
    selector = [...boundaries.values()].map((b) => `${b.on || ""}[${b.name}]`).join(",");
  }
  function claimable(name, plugin) {
    return !OWN.includes(name) && (ownerOf(name) || plugin) === plugin;
  }
  function setInstalled(plugin, parsers) {
    for (const b of boundaries.values()) if (b.plugin === plugin) b.installed = !!parsers;
    for (const d of directives.values()) if (d.plugin === plugin) d.parse = parsers && parsers[d.name] || null;
  }
  function ownerOf(name) {
    return (boundaries.get(name) || directives.get(name) || {}).plugin;
  }
  function engineDirective(name, key, parse) {
    directives.set(name, { name, plugin: "sap", key, impure: true, parse });
  }
  function directiveFor(name) {
    return directives.get(name);
  }
  function declaredAttr(name) {
    return !!ownerOf(name) || boundaryAttrs.has(name) || directives.has(name.slice(0, name.indexOf(":") + 1));
  }
  function boundaryOf(el) {
    if (!selector) return null;
    for (const b of boundaries.values()) {
      if (b.on && el.localName !== b.on || !el.hasAttribute(b.name)) continue;
      return OWN.some((own) => el.hasAttribute(own)) ? null : b;
    }
    return null;
  }
  function closedBoundary(el) {
    const b = boundaryOf(el);
    return !!b && (b.opaque || !b.installed);
  }
  function insideClosedBoundary(el) {
    if (!selector) return null;
    for (let cur = el.parentElement; cur; cur = cur.parentElement) {
      cur = cur.closest(selector);
      if (!cur || closedBoundary(cur)) return cur;
    }
    return null;
  }
  function closedOwner(el) {
    return closedBoundary(el) ? el : insideClosedBoundary(el);
  }
  function walkVisible(root, visit) {
    if (visit(root) === false || closedBoundary(root)) return;
    for (let c = root.firstElementChild; c; c = c.nextElementSibling) walkVisible(c, visit);
  }

  // src/dom.js
  var NATIVE_BOOLEAN_SET = new Set(NATIVE_BOOLEANS);
  var NATIVE_PROPS = { readonly: "readOnly", novalidate: "noValidate" };
  var idSeq = 0;
  var runtimeKeys = /* @__PURE__ */ new WeakMap();
  var copyKeys = null;
  function withCopyKeys(fn) {
    const outer = copyKeys;
    copyKeys = { seq: 0, keys: /* @__PURE__ */ new WeakMap() };
    try {
      return fn();
    } finally {
      copyKeys = outer;
    }
  }
  function keyOf(el, prefix = "sap") {
    const dataId = el.getAttribute("data-id");
    if (dataId) return dataId;
    if (el.id) return el.id;
    const store = copyKeys ? copyKeys.keys : runtimeKeys;
    let key = store.get(el);
    if (!key) {
      key = `${prefix}-${(copyKeys ? copyKeys.seq++ : idSeq++).toString(36)}`;
      store.set(el, key);
    }
    return key;
  }
  function mintId(doc, prefix = "row") {
    for (; ; ) {
      const id = `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
      if (!doc.getElementById(id) && !doc.querySelector(`[data-id="${id}"]`)) return id;
    }
  }
  function isUseHost(el) {
    return el.hasAttribute("use") && !el.hasAttribute("each") && !el.hasAttribute("item") && !el.hasAttribute("items") && !el.hasAttribute("detail") && !el.hasAttribute("sap");
  }
  function isBindControl(el) {
    return el.hasAttribute("bind") && !isUseHost(el);
  }
  function templateFor(host2) {
    const name = host2.getAttribute("use");
    const app = host2.closest("[sap]");
    let shared = null;
    const top = host2.getRootNode();
    for (const scope of top === host2.ownerDocument ? [top] : [top, host2.ownerDocument]) {
      if (!scope.querySelectorAll) continue;
      for (const t of scope.querySelectorAll("template[name]")) {
        if (t.getAttribute("name") !== name) continue;
        const owner = t.parentElement && t.parentElement.closest("[sap]");
        if (owner === app) return t;
        if (!owner && !shared) shared = t;
      }
      if (shared) return shared;
    }
    return shared;
  }
  function isScopeBoundary(el) {
    return el.hasAttribute("scope") || isUseHost(el) || el.hasAttribute("items") || el.hasAttribute("detail") || el.hasAttribute("each") || boundaryOf(el) !== null;
  }
  function isInert(el) {
    return el.tagName === "TEMPLATE" || el.hasAttribute("sap-ignore") || el.hasAttribute("template") || el.hasAttribute("cms-template");
  }
  function walkOwned(scopeEl, visit) {
    for (let child = scopeEl.firstElementChild; child; child = child.nextElementSibling) descend(child);
    function descend(el) {
      if (isInert(el)) return;
      const boundary = isScopeBoundary(el);
      visit(el, boundary);
      if (!boundary) for (let c = el.firstElementChild; c; c = c.nextElementSibling) descend(c);
    }
  }
  function nearestScopeEl(el) {
    let cur = el;
    while (cur) {
      if (cur.hasAttribute("sap") || cur.hasAttribute("scope") || cur.hasAttribute("item") || cur.hasAttribute("detail") || isUseHost(cur)) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }
  function nearestViewRow(el) {
    for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) {
      if (cur._sapEachRow) return cur;
      if (cur.hasAttribute("item") || cur.hasAttribute("sap")) return null;
    }
    return null;
  }
  function nearestPlainScope(el) {
    for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) {
      if (cur.hasAttribute("item") || cur.hasAttribute("sap") || cur.hasAttribute("detail")) return null;
      if (cur.hasAttribute("scope") || isUseHost(cur)) return cur;
      if (cur._sapEachRow) return null;
    }
    return null;
  }
  function nearestItemEl(el) {
    let cur = el;
    while (cur) {
      if (cur.hasAttribute("detail")) return cur;
      if (cur.hasAttribute("item")) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  function isInsideDetail(el) {
    let cur = el;
    while (cur) {
      if (cur.hasAttribute("detail")) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  function ownedBind(scopeEl, field) {
    if (scopeEl.hasAttribute("item") && scopeEl.getAttribute("bind") === field) return scopeEl;
    let found = null;
    walkOwned(scopeEl, (el) => {
      if (!found && el.getAttribute("bind") === field && !isUseHost(el)) found = el;
    });
    return found;
  }
  function ownedItems(scopeEl, name) {
    let found = null;
    walkOwned(scopeEl, (el) => {
      if (!found && el.getAttribute("items") === name) found = el;
    });
    return found;
  }
  function ownsField(rowEl, field) {
    if (!rowEl || rowEl.nodeType !== 1 || !rowEl.hasAttribute("item")) return false;
    if (ownedBind(rowEl, field) || ownedItems(rowEl, field) || rowEl.hasAttribute("from:" + field)) return true;
    return parseStateDecl(rowEl.getAttribute("state") || "").some((d) => d.name === field);
  }
  function recordElOf(item, near = null) {
    const el = item && item.$el;
    if (!el || el.nodeType !== 1 || !el.hasAttribute("item")) return null;
    return (near ? el.getRootNode() === near.getRootNode() : el.isConnected) ? el : null;
  }
  var FORM_CONTROL = /^(input|select|textarea)$/;
  function inputThrough(host2, field) {
    if (!isUseHost(host2)) return null;
    const f = field.toLowerCase();
    if (host2.hasAttribute("with:" + f)) return { with: true };
    const outer = host2.getAttribute("bind:" + f) ?? (f === "value" ? host2.getAttribute("bind") : null);
    return outer != null ? { outer } : null;
  }
  function transientBind(el) {
    if (isUseHost(el)) return false;
    if (el.hasAttribute("transient")) return true;
    let field = el.getAttribute("bind");
    for (let cur = el.parentElement; cur; cur = cur.parentElement) {
      const through = inputThrough(cur, field);
      if (through) {
        if (through.with) return true;
        field = through.outer;
        continue;
      }
      const d = declsOf(cur).find((x) => x.name === field);
      if (d) return d.transient;
      if (cur.hasAttribute("item") || cur.hasAttribute("detail")) return false;
      if (cur.hasAttribute("sap-drawn") && cur.parentElement && cur.parentElement.hasAttribute("each")) return false;
      if (cur.hasAttribute("sap")) break;
    }
    return FORM_CONTROL.test(el.localName) && !el.hasAttribute("persist");
  }
  function unsavedBind(el) {
    if (el.hasAttribute("transient")) return true;
    let field = el.getAttribute("bind");
    for (let cur = el.parentElement; cur; cur = cur.parentElement) {
      const through = inputThrough(cur, field);
      if (through) {
        if (through.with) return true;
        field = through.outer;
        continue;
      }
      if (cur.hasAttribute("from:" + field)) return true;
      const d = declsOf(cur).find((x) => x.name === field);
      if (d) return d.transient;
      if (cur.hasAttribute("item") || cur.hasAttribute("detail") || cur.hasAttribute("sap")) break;
    }
    return false;
  }
  function isComposer(el) {
    return !!el.closest("form[trigger-add]");
  }
  function rowsOf(listEl) {
    const rows2 = [];
    for (let c = listEl.firstElementChild; c; c = c.nextElementSibling) {
      if (c.hasAttribute("item") && !c.hasAttribute("template") && !c.hasAttribute("cms-template")) rows2.push(c);
    }
    return rows2;
  }
  function sharedTemplate(appRoot, name) {
    if (!appRoot || !name) return null;
    const t = [...appRoot.querySelectorAll(`template[items="${name}"]`)].find((x) => x.closest("[sap]") === appRoot);
    const blueprint = t && t.content.firstElementChild;
    return blueprint && blueprint.hasAttribute("item") ? blueprint : null;
  }
  function templateOf(listEl) {
    for (let c = listEl.firstElementChild; c; c = c.nextElementSibling) {
      if (c.hasAttribute("item") && c.hasAttribute("template")) return c;
    }
    return sharedTemplate(listEl.closest("[sap]"), listEl.getAttribute("items"));
  }
  function declsOf(el) {
    const own = parseStateDecl(el.getAttribute("state") || "");
    if (!isUseHost(el)) return own;
    let fromTemplate = el._sapUseDecls;
    if (!fromTemplate) {
      const t = templateFor(el);
      fromTemplate = t ? parseStateDecl(t.getAttribute("state") || "") : [];
    }
    return [...fromTemplate.filter((d) => !own.some((o) => o.name === d.name)), ...own];
  }
  function parseStateDecl(str) {
    const out = [];
    if (!str) return out;
    for (const raw of str.trim().split(/\s+/)) {
      if (!raw) continue;
      let token = raw;
      let def;
      const eq = token.indexOf("=");
      if (eq >= 0) {
        def = token.slice(eq + 1);
        token = token.slice(0, eq);
      }
      const parts = token.split(":");
      const name = parts[0];
      let type = "string";
      let transient = false;
      for (const p of parts.slice(1)) {
        if (p === "num") type = "num";
        else if (p === "bool") type = "bool";
        else if (p === "presence") type = "presence";
        else if (p === "transient") transient = true;
      }
      const attr = name;
      const key = attr.startsWith("data-") && attr.length > 5 ? attr.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()) : attr;
      out.push({ name: key, attr, type, default: def, transient });
    }
    return out;
  }
  function parseTyped(value, type) {
    if (type === "num") {
      if (value == null || value === "") return 0;
      const n2 = Number(value);
      return Number.isNaN(n2) ? 0 : n2;
    }
    if (type === "bool") return value === "true" || value === "" || value === "1";
    return value == null ? "" : value;
  }
  function serializeTyped(value, type) {
    if (type === "bool") return value ? "true" : "false";
    return value == null ? "" : String(value);
  }
  function isNativeBoolean(el, attr) {
    return NATIVE_BOOLEAN_SET.has(attr) && typeof el[NATIVE_PROPS[attr] || attr] === "boolean";
  }
  function isPresenceDecl(el, d) {
    return d.type === "presence" || d.type !== "num" && isNativeBoolean(el, d.attr || d.name);
  }
  function defaultRaw(d) {
    return d.default != null ? d.default : d.type === "num" ? "0" : d.type === "bool" ? "false" : "";
  }
  function readDeclared(el, d) {
    const attr = d.attr || d.name;
    if (isPresenceDecl(el, d)) return el.hasAttribute(attr);
    const raw = el.getAttribute(attr);
    return parseTyped(raw != null ? raw : defaultRaw(d), d.type);
  }
  function declaredDefault(el, d) {
    if (isPresenceDecl(el, d)) return d.default != null ? parseTyped(d.default, "bool") : false;
    return parseTyped(defaultRaw(d), d.type);
  }
  function writeDeclared(el, d, value) {
    const attr = d.attr || d.name;
    if (isPresenceDecl(el, d)) {
      if (value) {
        if (!el.hasAttribute(attr)) el.setAttribute(attr, "");
      } else if (el.hasAttribute(attr)) {
        el.removeAttribute(attr);
      }
      return;
    }
    el.setAttribute(attr, serializeTyped(value, d.type));
  }
  function readTransient(el, decl) {
    const attr = decl.attr || decl.name;
    const store = el._sapTransient || (el._sapTransient = {});
    if (!(decl.name in store)) {
      let raw = el.getAttribute(attr);
      if (raw == null) raw = defaultRaw(decl);
      store[decl.name] = parseTyped(raw, decl.type);
    }
    if (el.hasAttribute(attr)) el.removeAttribute(attr);
    return store[decl.name];
  }
  function writeTransient(el, decl, value) {
    const attr = decl.attr || decl.name;
    (el._sapTransient || (el._sapTransient = {}))[decl.name] = value;
    if (el.hasAttribute(attr)) el.removeAttribute(attr);
  }
  function resolveListEl(appRoot, fromEl, path) {
    const segs = String(path).split(".");
    const listName = segs[segs.length - 1];
    if (segs.length === 1) {
      const up = findItemsUp(fromEl, listName);
      if (up) return up;
      if (appRoot.getAttribute("items") === listName) return appRoot;
      return appRoot.querySelector(`[items="${listName}"]:not(template)`);
    }
    const scopeName = segs[segs.length - 2];
    const scopeEl = [...appRoot.querySelectorAll(`[scope="${scopeName}"]`)].find(
      (s) => ownedItems(s, listName)
    );
    return scopeEl ? ownedItems(scopeEl, listName) : null;
  }
  function findItemsUp(fromEl, name) {
    let scope = nearestScopeEl(fromEl);
    while (scope) {
      if (scope.getAttribute("items") === name) return scope;
      const found = ownedItems(scope, name);
      if (found) return found;
      scope = nearestScopeEl(scope.parentElement);
    }
    return null;
  }

  // src/helpers.js
  function num(v) {
    if (typeof v === "number") return v;
    if (v == null || v === "") return 0;
    const n2 = Number(typeof v === "string" ? v.replace(/[$,%\s]/g, "") : v);
    return Number.isNaN(n2) ? 0 : n2;
  }
  function values(rows2, k) {
    if (!Array.isArray(rows2)) return [];
    if (k == null) return rows2;
    return rows2.map((r) => typeof k === "function" ? k(r) : r == null ? void 0 : r[k]);
  }
  function sum(rows2, k) {
    return values(rows2, k).reduce((a, v) => a + num(v), 0);
  }
  function count(rows2, pred) {
    if (!Array.isArray(rows2)) return 0;
    if (pred == null) return rows2.length;
    return rows2.reduce((a, r) => a + (pred(r) ? 1 : 0), 0);
  }
  function avg(rows2, k) {
    const v = values(rows2, k);
    if (!v.length) return 0;
    return sum(rows2, k) / v.length;
  }
  function min(rows2, k) {
    const v = values(rows2, k).filter((x) => x != null && x !== "");
    if (!v.length) return 0;
    if (v.every((x) => typeof x === "number" || !Number.isNaN(Number(x)))) {
      return Math.min(...v.map(Number));
    }
    return v.reduce((a, b) => String(a) <= String(b) ? a : b);
  }
  function max(rows2, k) {
    const v = values(rows2, k).filter((x) => x != null && x !== "");
    if (!v.length) return 0;
    if (v.every((x) => typeof x === "number" || !Number.isNaN(Number(x)))) {
      return Math.max(...v.map(Number));
    }
    return v.reduce((a, b) => String(a) >= String(b) ? a : b);
  }
  function plural(n2, singular, pluralForm) {
    const word = num(n2) === 1 ? singular : pluralForm != null ? pluralForm : singular + "s";
    return `${n2} ${word}`;
  }
  function days(a, b) {
    const da = new Date(a);
    const db = new Date(b);
    if (Number.isNaN(+da) || Number.isNaN(+db)) return 0;
    return Math.round((db - da) / 864e5);
  }
  function n(v) {
    return typeof v === "number" ? v : Number(v);
  }
  function money(v, digits) {
    const x = n(v);
    const shown2 = Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    return (x < 0 && /[1-9]/.test(shown2) ? "-$" : "$") + shown2;
  }
  var formats = {
    usd: (v) => money(v, 0),
    usd2: (v) => money(v, 2),
    pct: (v) => Math.round(n(v)) + "%",
    pct1: (v) => n(v).toFixed(1) + "%",
    int: (v) => Math.round(n(v)).toLocaleString("en-US"),
    num: (v) => n(v).toLocaleString("en-US"),
    num2: (v) => n(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    compact: (v) => n(v).toLocaleString("en-US", { notation: "compact" }),
    date: (v) => {
      const d = new Date(v);
      return Number.isNaN(+d) ? String(v) : d.toLocaleDateString("en-US");
    },
    clock: (v) => {
      const ms = n(v);
      const total = Math.floor(ms / 100);
      const tenths = total % 10;
      const secs = Math.floor(total / 10) % 60;
      const mins = Math.floor(total / 600);
      return `${mins}:${String(secs).padStart(2, "0")}.${tenths}`;
    }
  };
  var NUMERIC = /* @__PURE__ */ new Set(["usd", "usd2", "pct", "pct1", "int", "num", "num2", "compact", "clock"]);
  function applyFormat(name, v) {
    if (!name) return v == null ? "" : String(v);
    const f = formats[name];
    if (typeof f !== "function") {
      const e = new Error(`unknown format "${name}"`);
      e.sapCode = "E22";
      throw e;
    }
    if (NUMERIC.has(name)) {
      const x = typeof v === "number" ? v : Number(v);
      if (!Number.isFinite(x)) {
        const e = new Error(`format "${name}" received ${typeof v === "string" ? `"${v}"` : v}`);
        e.sapCode = "E22";
        throw e;
      }
    }
    return f(v);
  }

  // src/compile.js
  var ARGS = ["state", "item", "el", "root", "fmt", "num", "sum", "count", "avg", "min", "max", "plural", "days"];
  var cache = /* @__PURE__ */ new Map();
  var helperNames = [];
  var helperValues = [];
  var awaited = null;
  var owners = null;
  var TEXT = /'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[`}](?:\\.|[^`\\])*?(?:`|\$\{)|[{}]/.source;
  function setHelpers(installed2, pending) {
    helperNames = Object.keys(installed2);
    helperValues = Object.values(installed2);
    const names = [...pending.keys()].filter((name) => unclaimed(name) && !(name in installed2));
    owners = pending;
    awaited = names.length ? new RegExp(`${TEXT}|\\.{3}|(${names.join("|")})\\s*\\(|[\\w$.]+`, "g") : null;
    cache.clear();
  }
  function isGlobal(name) {
    return name in globalThis && globalThis[name]?.nodeType !== 1;
  }
  function unclaimed(name) {
    return /^[a-z_]\w*$/i.test(name) && !ARGS.includes(name) && !isGlobal(name);
  }
  function isHelperName(name) {
    try {
      return unclaimed(name) && !!new Function(name, '"use strict"');
    } catch {
      return false;
    }
  }
  function waitsFor(src) {
    const open = [];
    let m;
    if (awaited) for (awaited.lastIndex = 0; m = awaited.exec(src); ) {
      const [token, name] = m;
      if (name && unclaimed(name)) return owners.get(name);
      if (token[0] === "}" && !open.pop()?.[1]) awaited.lastIndex = m.index + 1;
      else if (token.endsWith("{")) open.push(token);
    }
    return null;
  }
  var STATE_REF = /\bstate\.([A-Za-z_$][\w$]*)/g;
  var ITEM_REF = /\bitem\.([A-Za-z_$][\w$]*)/g;
  function extractDeps(src) {
    const named = (ref) => new Set([...(src || "").matchAll(ref)].map((m) => m[1]));
    return { state: named(STATE_REF), item: named(ITEM_REF) };
  }
  function compile(src, statement = false) {
    const key = (statement ? "!" : "") + src;
    let entry = cache.get(key);
    if (entry) return entry;
    if (cache.size > 512) cache.clear();
    try {
      const body = statement ? `"use strict";
${src}` : `"use strict"; return (${src});`;
      const fn = helperNames.length ? new Function(...helperNames, `return function(${ARGS}){${body}
}`)(...helperValues) : new Function(...ARGS, body);
      entry = { fn, src, statement, deps: extractDeps(src), error: null, waits: waitsFor(src) };
    } catch (err) {
      entry = { fn: null, src, statement, deps: { state: /* @__PURE__ */ new Set(), item: /* @__PURE__ */ new Set() }, error: err, waits: null };
    }
    if (!entry.waits) cache.set(key, entry);
    return entry;
  }
  function run(entry, ctx) {
    return runWith(entry, ctx.state, ctx.item, ctx.el ?? null, ctx.root);
  }
  function runWith(entry, state, item, el, root) {
    if (entry.error) throw entry.error;
    return entry.fn(state, item, el, root, formats, num, sum, count, avg, min, max, plural, days);
  }
  var helperScope = () => [helperNames, helperValues];
  function topoSort(calcs) {
    const byName = /* @__PURE__ */ new Map();
    for (const c of calcs) byName.set(c.name, c);
    const out = [];
    const state = /* @__PURE__ */ new Map();
    const stack = [];
    function visit(c) {
      const s = state.get(c.name);
      if (s === 1) return;
      if (s === 0) {
        const cycle = [...stack.slice(stack.indexOf(c.name)), c.name].join(" -> ");
        const err = new Error(`calc: cycle: ${cycle}`);
        err.sapCode = "E07";
        err.cycle = cycle;
        throw err;
      }
      state.set(c.name, 0);
      stack.push(c.name);
      const deps = c.input ? [] : c.owner && c.ctx && c.owner === c.ctx.item ? c.entry.deps.item : c.entry.deps.state;
      for (const dep of deps) {
        const d = byName.get(dep);
        if (d && d !== c) visit(d);
      }
      stack.pop();
      state.set(c.name, 1);
      out.push(c);
    }
    for (const c of calcs) visit(c);
    return out;
  }

  // src/plan.js
  var planGen = {};
  var watcher = null;
  var canWatch = true;
  var cacheable = false;
  function dropPlans() {
    planGen = {};
  }
  function beginPlans(root) {
    const prev = cacheable;
    if (watcher) clearFromRecords(watcher.takeRecords());
    else if (canWatch) watchPlans();
    cacheable = !!watcher && root.getRootNode() === document;
    return prev;
  }
  function endPlans(prev) {
    cacheable = prev;
  }
  function drainPlans() {
    if (watcher) clearFromRecords(watcher.takeRecords());
  }
  function watchPlans() {
    if (typeof document === "undefined" || typeof MutationObserver !== "function") {
      canWatch = false;
      return;
    }
    watcher = new MutationObserver(clearFromRecords);
    watcher.observe(document, { attributes: true, childList: true, subtree: true });
  }
  function clearFromRecords(records) {
    for (const rec of records) {
      if (rec.type === "attributes") {
        clearPlan(rec.target);
      } else if (rec.addedNodes.length && !(rec.target.nodeType === 1 && closedOwner(rec.target))) {
        for (const node of rec.addedNodes) if (node.nodeType === 1) walkVisible(node, clearPlan);
      }
    }
  }
  function clearPlan(el) {
    if (el._sapPlan) el._sapPlan = null;
  }
  function planOf(el) {
    if (!cacheable) return buildPlan(el);
    const p = el._sapPlan;
    if (p && p.gen === planGen) return p;
    return el._sapPlan = buildPlan(el);
  }
  function expr(plan, src, statement) {
    const entry = compile(src, statement);
    if (entry.waits) plan.waits = entry.waits;
    return entry;
  }
  function buildPlan(el) {
    const plan = {
      gen: planGen,
      inert: el.tagName === "TEMPLATE",
      template: false,
      cms: false,
      item: false,
      scope: false,
      items: false,
      detail: false,
      each: false,
      boundary: null,
      bind: null,
      transient: false,
      decls: null,
      calcs: null,
      paints: null,
      effects: null,
      invalids: null,
      waits: null,
      wants: null,
      ext: false,
      impure: false,
      use: null
    };
    for (const attr of el.attributes) {
      const name = attr.name;
      const val = attr.value;
      const colon = name.indexOf(":");
      if (colon < 0) {
        switch (name) {
          case "sap-ignore":
            plan.inert = true;
            break;
          case "cms-template":
            plan.inert = true;
            plan.cms = true;
            break;
          case "template":
            plan.inert = true;
            plan.template = true;
            break;
          case "item":
            plan.item = true;
            break;
          case "scope":
            plan.scope = true;
            break;
          case "items":
            plan.items = true;
            break;
          case "detail":
            plan.detail = true;
            plan.waits = waitsFor(val) || plan.waits;
            break;
          case "use":
            plan.use = val;
            break;
          case "each":
            plan.each = true;
            plan.waits = waitsFor(val) || waitsFor(el.getAttribute("key")) || plan.waits;
            break;
          case "bind":
            plan.bind = val;
            break;
          case "transient":
            plan.transient = true;
            break;
          case "state":
            plan.decls = parseStateDecl(val);
            break;
          case "text":
            (plan.paints || (plan.paints = [])).push({ kind: "text", fmt: null, entry: expr(plan, val) });
            break;
          case "show":
            (plan.paints || (plan.paints = [])).push({ kind: "show", entry: expr(plan, val) });
            break;
          case "effect":
            (plan.effects || (plan.effects = [])).push({ entry: expr(plan, val, true) });
            break;
          case "invalid":
            (plan.invalids || (plan.invalids = [])).push({ entry: expr(plan, val) });
            break;
          default:
            pluginDirective(plan, name, "", val);
        }
        continue;
      }
      const head = name.slice(0, colon);
      const tail = name.slice(colon + 1);
      switch (head) {
        case "calc":
          (plan.calcs || (plan.calcs = [])).push({ name: tail, entry: expr(plan, val) });
          break;
        case "text":
          (plan.paints || (plan.paints = [])).push({ kind: "text", fmt: tail, entry: expr(plan, val) });
          break;
        case "attr":
          (plan.paints || (plan.paints = [])).push({ kind: "attr", arg: tail, entry: expr(plan, val) });
          break;
        case "class":
          (plan.paints || (plan.paints = [])).push({ kind: "class", arg: tail, entry: expr(plan, val) });
          break;
        case "css":
          (plan.paints || (plan.paints = [])).push({ kind: "css", arg: tail, entry: expr(plan, val) });
          break;
        case "show-when":
        case "option":
          (plan.paints || (plan.paints = [])).push({ kind: "when", match: "show", field: tail, values: val.split("|") });
          break;
        case "hide-when":
          (plan.paints || (plan.paints = [])).push({ kind: "when", match: "hide", field: tail, values: val.split("|") });
          break;
        case "option-not":
          (plan.paints || (plan.paints = [])).push({ kind: "when", match: "show-not", field: tail, values: val.split("|") });
          break;
        default:
          pluginDirective(plan, head + ":", tail, val);
      }
    }
    const pluginBoundary = boundaryOf(el);
    if (plan.use != null && isUseHost(el)) plan.bind = null;
    plan.boundary = plan.use != null && isUseHost(el) ? "use" : plan.scope ? "scope" : plan.items ? "items" : plan.detail ? "detail" : plan.each ? "each" : pluginBoundary ? pluginBoundary.name : null;
    if (pluginBoundary && !pluginBoundary.installed) (plan.wants ||= []).push(pluginBoundary.plugin);
    return isEmpty(plan) ? emptyPlan() : plan;
  }
  function pluginDirective(plan, name, tail, val) {
    const d = directiveFor(name);
    if (!d) return;
    if (!d.parse) {
      (plan.wants ||= []).push(d.plugin);
      return;
    }
    const def = d.parse(tail, val);
    if (def === void 0) return;
    (plan[d.key] || (plan[d.key] = [])).push(def);
    plan.ext = true;
    if (d.impure) plan.impure = true;
    if (def && def.entry && def.entry.waits) plan.waits = def.entry.waits;
  }
  var empty = null;
  function emptyPlan() {
    if (!empty || empty.gen !== planGen) {
      empty = Object.freeze({
        gen: planGen,
        inert: false,
        template: false,
        cms: false,
        item: false,
        scope: false,
        items: false,
        detail: false,
        each: false,
        boundary: null,
        bind: null,
        transient: false,
        decls: null,
        calcs: null,
        paints: null,
        effects: null,
        invalids: null,
        waits: null,
        wants: null,
        ext: false,
        impure: false,
        use: null
      });
    }
    return empty;
  }
  function isEmpty(plan) {
    return !plan.inert && !plan.item && plan.boundary === null && plan.bind === null && !plan.transient && !plan.decls && !plan.calcs && !plan.paints && !plan.effects && !plan.invalids && !plan.wants && !plan.ext && plan.use === null;
  }

  // src/read-cache.js
  var cells = /* @__PURE__ */ new WeakMap();
  var rows = /* @__PURE__ */ new WeakMap();
  var observer = null;
  var enabled = false;
  function dropReads() {
    cells = /* @__PURE__ */ new WeakMap();
    rows = /* @__PURE__ */ new WeakMap();
  }
  function invalidate(records) {
    for (const record of records) {
      const parent = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      for (let el = parent; el; el = el.parentElement) rows.delete(el);
      if (record.type === "attributes") {
        cells.delete(record.target);
        continue;
      }
      for (let el = parent; el; el = el.parentElement) cells.delete(el);
      const added = record.addedNodes;
      if (!added || !added.length || parent && closedOwner(parent)) continue;
      for (const node of added) if (node.nodeType === 1) walkVisible(node, forget);
    }
  }
  function forget(el) {
    cells.delete(el);
    rows.delete(el);
  }
  function keepsRows() {
    return enabled;
  }
  function keptRow(el) {
    return enabled ? rows.get(el) : void 0;
  }
  function keepRow(el, entry) {
    if (enabled) rows.set(el, entry);
  }
  function forgetRow(el) {
    rows.delete(el);
  }
  function beginReads(root) {
    const previous = enabled;
    if (!observer && typeof MutationObserver === "function") {
      observer = new MutationObserver(invalidate);
      observer.observe(document, {
        attributes: true,
        childList: true,
        characterData: true,
        subtree: true
      });
    }
    if (observer) invalidate(observer.takeRecords());
    enabled = !!observer && root.getRootNode() === document;
    return previous;
  }
  function endReads(previous) {
    enabled = previous;
  }
  function cell(el) {
    let value = cells.get(el);
    if (!value) cells.set(el, value = { attrs: /* @__PURE__ */ new Map(), hasText: false, text: "" });
    return value;
  }
  function readAttr(el, name) {
    if (!enabled) return el.getAttribute(name);
    const hit = cell(el);
    if (!hit.attrs.has(name)) hit.attrs.set(name, el.getAttribute(name));
    return hit.attrs.get(name);
  }
  function readText(el) {
    if (!enabled) return el.textContent;
    const hit = cell(el);
    if (!hit.hasText) {
      hit.text = el.textContent;
      hit.hasText = true;
    }
    return hit.text;
  }

  // src/control-serialize.js
  function inputType(el) {
    return (el.getAttribute("type") || "text").toLowerCase();
  }
  function serializeControlToAttributes(el) {
    const tag = el.tagName;
    if (tag === "INPUT") {
      const type = inputType(el);
      if (type === "checkbox" || type === "radio") {
        if (el.checked) el.setAttribute("checked", "");
        else el.removeAttribute("checked");
      } else {
        el.setAttribute("value", el.value);
      }
      return;
    }
    if (tag === "TEXTAREA") {
      el.setAttribute("data-value", el.value);
      return;
    }
    if (tag === "SELECT") {
      const opts = el.options;
      for (let i = 0; i < opts.length; i++) {
        if (opts[i].selected) opts[i].setAttribute("selected", "");
        else opts[i].removeAttribute("selected");
      }
    }
  }
  function finalizeControlForSave(target, source = target) {
    const tag = target.tagName;
    if (tag === "INPUT") {
      const type = inputType(target);
      if (type === "checkbox" || type === "radio") {
        if (!source.checked) target.removeAttribute("checked");
        else if (!target.hasAttribute("checked")) target.setAttribute("checked", "");
      } else if (source.value !== (target.getAttribute("value") ?? "")) {
        target.setAttribute("value", source.value);
      }
      return;
    }
    if (tag === "TEXTAREA") {
      const text = source.value.startsWith("\n") ? "\n" + source.value : source.value;
      if (target.textContent !== text) target.textContent = text;
      target.removeAttribute("data-value");
      return;
    }
    if (tag === "SELECT") {
      const tOpts = target.options;
      const sOpts = source.options;
      for (let i = 0; i < tOpts.length; i++) {
        if (!(sOpts[i] && sOpts[i].selected)) tOpts[i].removeAttribute("selected");
        else if (!tOpts[i].hasAttribute("selected")) tOpts[i].setAttribute("selected", "");
      }
    }
  }
  function rehydrateControlFromAttributes(el) {
    if (el.tagName !== "TEXTAREA" || !el.hasAttribute("data-value")) return;
    if (el === el.ownerDocument.activeElement) return;
    el.textContent = el.getAttribute("data-value");
    el.removeAttribute("data-value");
  }

  // src/platform.js
  function capability(name) {
    if (typeof window === "undefined") return null;
    const clay = window.clay, hyperclay = window.hyperclay;
    if (name === "consent") return clay?.confirm || hyperclay?.consent || null;
    return clay?.[name] || hyperclay?.[name] || null;
  }
  function draftsRestored() {
    const drafts = capability("visitorDrafts");
    return Boolean(drafts && typeof drafts.restored === "function" && drafts.restored()?.restored);
  }
  var MUTATION_READY = ["clay:mutation-ready", "hyperclay:mutation-ready"];
  var LIVESYNC_APPLIED = ["clay:sync-applied", "hyperclay:livesync-applied"];
  var PLATFORM_READY = ["clay:ready", "hyperclay:ready"];
  var ROUTE_CHANGED = ["clay:route"];
  var MODE_CHANGED = ["clay:modechange"];
  function onPlatformEvent(target, names, handler) {
    let claimedBy = null;
    const wrapped = (event) => {
      if (claimedBy !== null && claimedBy !== event.type) return;
      claimedBy = event.type;
      queueMicrotask(() => {
        claimedBy = null;
      });
      handler(event);
    };
    for (const name of names) target.addEventListener(name, wrapped);
    return () => {
      for (const name of names) target.removeEventListener(name, wrapped);
    };
  }
  function whenPlatformReady(fn) {
    const ready = typeof window !== "undefined" && window.clay && window.clay.ready;
    if (ready && typeof ready.then === "function") ready.then(() => fn(), () => fn());
    else fn();
  }
  function regionSkipsSave(el) {
    const region = capability("region");
    if (!region || typeof region.resolveRegionPolicy !== "function" || typeof region.skipForPolicy !== "function") {
      return false;
    }
    return region.skipForPolicy(region.resolveRegionPolicy(el), void 0, ["no-save", "freeze"]);
  }
  function modeSession() {
    if (typeof window === "undefined") return null;
    return window.clay?.modeLifecycle || null;
  }
  function mayWriteRecord(node, { transient = false } = {}) {
    if (transient) return true;
    const lifecycle = modeSession();
    if (typeof lifecycle?.canWrite !== "function") return true;
    const policy = capability("region")?.resolveRegionPolicy?.(node);
    if (policy?.persist === "none") return true;
    return lifecycle.canWrite();
  }
  function platformConsent() {
    const fn = capability("consent");
    return typeof fn === "function" ? fn : null;
  }
  function batch(label, fn) {
    if (typeof fn !== "function") throw new Error("Sap.batch(label, fn): fn must be a function");
    const u = capability("undo");
    if (u && u.flush) u.flush();
    const r = fn();
    if (r && typeof r.then === "function") throw new Error("Sap.batch fn must be synchronous (it returned a promise)");
    if (u && u.commitCaptured) u.commitCaptured(label);
    return r;
  }
  function installBridges(runtime2) {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const refreshConnected = () => {
      let disconnected = false;
      for (const app of runtime2.apps()) {
        if (app.root.isConnected) runtime2.runNow(app, "platform");
        else disconnected = true;
      }
      if (disconnected) runtime2.pruneDisconnected();
      runtime2.remountIfPresent();
    };
    const derived = capability("derived");
    const offDerived = derived && typeof derived.register === "function" ? derived.register(refreshConnected, { flush: runtime2.flush }) : null;
    const offApplied = typeof offDerived === "function" ? null : onPlatformEvent(document, LIVESYNC_APPLIED, refreshConnected);
    const offRoute = onPlatformEvent(document, ROUTE_CHANGED, refreshConnected);
    let undoHandles = null;
    let retired = false;
    const dropUndo = () => {
      const old = undoHandles;
      undoHandles = null;
      if (old) {
        old[2]();
        old[3]();
      }
    };
    const bindUndo = () => {
      if (retired) return false;
      const undo = capability("undo");
      const generation = modeSession()?.state?.generation;
      if (undoHandles && undoHandles[0] === undo && undoHandles[1] === generation) return true;
      dropUndo();
      if (!undo || typeof undo.on !== "function") return false;
      const offUndo = undo.on("undo", refreshConnected);
      if (typeof offUndo !== "function") return false;
      const offRedo = undo.on("redo", refreshConnected);
      if (typeof offRedo !== "function") {
        offUndo();
        return false;
      }
      undoHandles = [undo, generation, offUndo, offRedo];
      return true;
    };
    bindUndo();
    const offWake = [MUTATION_READY, PLATFORM_READY, MODE_CHANGED].map((names) => onPlatformEvent(document, names, bindUndo));
    const ready = capability("ready");
    if (ready && typeof ready.then === "function") ready.then(bindUndo, () => {
    });
    return () => {
      retired = true;
      if (typeof offDerived === "function") offDerived();
      if (offApplied) offApplied();
      offRoute();
      for (const off of offWake) off();
      dropUndo();
    };
  }

  // src/carrier.js
  function kindOf(el) {
    const tag = el.tagName;
    if (tag === "INPUT") {
      const t = (el.getAttribute("type") || "text").toLowerCase();
      if (t === "checkbox") return "checkbox";
      if (t === "radio") return "radio";
      if (t === "number" || t === "range") return "number";
      if (t === "hidden") return "hidden";
      return "text";
    }
    if (tag === "TEXTAREA") return "text";
    if (tag === "SELECT") return el.multiple ? "select-multiple" : "select-one";
    return "leaf";
  }
  function readNumber(el) {
    if (el.validity && el.validity.badInput) {
      if (el.hasAttribute("value")) return Number(el.getAttribute("value")) || 0;
      return el._sapLastGood ?? 0;
    }
    if (el.value === "") return 0;
    const n2 = Number(el.value);
    if (Number.isNaN(n2)) return el._sapLastGood ?? 0;
    el._sapLastGood = n2;
    return n2;
  }
  function readBy(el, kind) {
    switch (kind) {
      case "checkbox":
        return el.checked;
      case "radio":
        return el.checked ? el.value : void 0;
      case "number":
        return readNumber(el);
      case "select-one":
        return el.value;
      case "select-multiple":
        return [...el.selectedOptions].map((o) => o.value);
      case "hidden":
      case "text":
        return el.value;
      case "leaf":
        return el.textContent;
      default:
        return el.value;
    }
  }
  function writeBy(el, kind, v) {
    switch (kind) {
      case "checkbox":
        el.checked = !!v;
        break;
      case "radio":
        el.checked = String(el.value) === String(v);
        break;
      case "number":
      case "text":
      case "hidden":
        el.value = v == null ? "" : String(v);
        break;
      case "select-one":
        el.value = v == null ? "" : String(v);
        break;
      case "select-multiple": {
        const set = new Set((Array.isArray(v) ? v : [v]).map(String));
        for (const opt of el.options) opt.selected = set.has(opt.value);
        break;
      }
      case "leaf":
        el.textContent = v == null ? "" : String(v);
        break;
      default:
        el.value = v == null ? "" : String(v);
    }
  }
  function mirror(el) {
    if (el.hasAttribute("transient")) {
      el.removeAttribute("value");
      el.removeAttribute("checked");
      el.removeAttribute("data-value");
      return;
    }
    if (unsavedBind(el) || el.closest("[sap]") && transientBind(el)) return;
    if (regionSkipsSave(el)) return;
    serializeControlToAttributes(el);
  }
  function fire(el) {
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function readControl(el, kind) {
    return readBy(el, kind);
  }
  function writeControl(el, kind, v) {
    writeBy(el, kind, v);
    mirror(el);
  }
  function carrierFor(el) {
    const kind = kindOf(el);
    return {
      el,
      kind,
      read() {
        return readBy(el, kind);
      },
      write(v, opts = {}) {
        writeBy(el, kind, v);
        if (!opts.noMirror) mirror(el);
        if (!opts.silent) fire(el);
      },
      mirror() {
        mirror(el);
      }
    };
  }

  // src/mutation-bridge.js
  var NONE = [];
  var activeSource = null;
  var pausing = 0;
  var remount = null;
  var installed = false;
  var lateHubListener = null;
  var changeRouter = null;
  function setChangeRouter(fn) {
    changeRouter = fn;
  }
  function hubSource(M) {
    let unsub = null;
    return {
      kind: "hub",
      // The hub delivers what the browser has queued when a pause begins.
      flush() {
        M.pause();
        M.resume();
      },
      subscribe(onChanges) {
        const ret = M.onAnyChange({ debounce: 0, require: "observed" }, onChanges);
        if (typeof ret === "function") unsub = ret;
      },
      // The hub delivers on its own, and only when no pause is under way.
      suppress(fn) {
        M.pause();
        try {
          return fn();
        } finally {
          M.resume();
        }
      },
      teardown() {
        if (unsub) {
          try {
            unsub();
          } catch {
          }
          unsub = null;
        }
      }
    };
  }
  function nativeSource() {
    let observer2 = null;
    let deliver = null;
    function flush() {
      const queued = observer2 ? observer2.takeRecords() : NONE;
      if (queued.length) deliver(changesFromRecords(queued));
    }
    return {
      kind: "native",
      flush,
      subscribe(onChanges) {
        deliver = onChanges;
        observer2 = new MutationObserver((records) => onChanges(changesFromRecords(records)));
        const target = document.body || document.documentElement;
        if (target) {
          observer2.observe(target, { childList: true, subtree: true, attributes: true, characterData: true });
        }
      },
      suppress(fn, outer) {
        const u = capability("undo");
        if (outer) flush();
        if (u && u.pause) u.pause();
        try {
          return fn();
        } finally {
          if (observer2) observer2.takeRecords();
          if (u && u.resume) u.resume();
        }
      },
      teardown() {
        if (observer2) {
          observer2.disconnect();
          observer2 = null;
        }
      }
    };
  }
  function changesFromRecords(records) {
    const out = [];
    for (const rec of records) {
      if (rec.type === "attributes") {
        const el = rec.target;
        if (el && el.nodeType === 1 && !inertSubtree(el)) out.push({ type: "attribute", element: el, attribute: rec.attributeName });
      } else if (rec.type === "characterData") {
        const el = rec.target && rec.target.parentElement;
        if (el && !inertSubtree(el)) out.push({ type: "characterData", element: el });
      } else if (rec.type === "childList") {
        const parent = rec.target;
        if (parent.nodeType === 1 && [...rec.addedNodes, ...rec.removedNodes].some((node) => node.nodeType === 3) && !inertSubtree(parent)) {
          out.push({ type: "characterData", element: parent });
        }
        const closed = rec.addedNodes.length > 0 && parent.nodeType === 1 && closedOwner(parent);
        for (const node of rec.addedNodes) {
          if (node.nodeType !== 1 || inertSubtree(node)) continue;
          if (closed) out.push({ type: "add", element: node, parent });
          else walkVisible(node, (el) => {
            if (el === node || !inertSubtree(el)) out.push({ type: "add", element: el, parent });
          });
        }
        for (const node of rec.removedNodes) {
          if (node.nodeType !== 1) continue;
          out.push({ type: "remove", element: node, parent });
        }
      }
    }
    return out;
  }
  function inertSubtree(el) {
    return !!(el.closest && el.closest("[sap-ignore],[template],[cms-template]"));
  }
  function scheduleAffectedApps(runtime2, changes) {
    runtime2.pruneDisconnected();
    const affected = /* @__PURE__ */ new Map();
    let needRemount = false;
    for (const c of changes) {
      const target = c.type === "remove" ? c.parent : c.element;
      const app = target && runtime2.appFor(target);
      if (app) {
        const list = affected.get(app);
        if (list) list.push(c);
        else affected.set(app, [c]);
      }
      if (c.type === "add" && c.element && c.element.nodeType === 1 && c.element.hasAttribute && c.element.hasAttribute("sap") && !(runtime2.isRegistered && runtime2.isRegistered(c.element))) {
        needRemount = true;
      }
    }
    if (needRemount) {
      remount = runtime2.remountIfPresent;
      if (pausing) queueMicrotask(mountFound);
      else mountFound();
    }
    for (const [app, list] of affected) if (app.root.isConnected) {
      changeRouter?.(app, list);
      runtime2.schedule(app, "mutation", list);
    }
  }
  function mountFound() {
    const mount2 = remount;
    remount = null;
    mount2?.();
  }
  function withDomMutationPaused(fn) {
    if (activeSource) {
      const outer = !pausing++;
      try {
        return activeSource.suppress(fn, outer);
      } finally {
        pausing--;
      }
    }
    const u = capability("undo");
    if (u && u.pause && u.resume) {
      u.pause();
      try {
        return fn();
      } finally {
        u.resume();
      }
    }
    return fn();
  }
  function activate(source, runtime2) {
    installed = true;
    activeSource = source;
    source.subscribe((changes) => scheduleAffectedApps(runtime2, changes));
  }
  function installMutationBridge(runtime2) {
    if (installed) return;
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const M = capability("Mutation");
    if (M && typeof M.onAnyChange === "function") {
      activate(hubSource(M), runtime2);
      return;
    }
    if (typeof MutationObserver === "function") {
      activate(nativeSource(), runtime2);
      lateHubListener = onPlatformEvent(document, MUTATION_READY, function onLateHub() {
        const M2 = capability("Mutation");
        if (!M2) return;
        lateHubListener();
        lateHubListener = null;
        if (activeSource) activeSource.teardown();
        installed = false;
        activate(hubSource(M2), runtime2);
      });
    }
  }
  function resetMutationBridge() {
    if (activeSource) {
      try {
        activeSource.teardown();
      } catch {
      }
    }
    if (lateHubListener && typeof document !== "undefined") {
      lateHubListener();
    }
    activeSource = null;
    installed = false;
    lateHubListener = null;
  }
  function flushMutationBridge() {
    if (pausing) return;
    if (activeSource) activeSource.flush();
    mountFound();
  }

  // src/pass.js
  var NATIVE_BOOLEAN_SET2 = new Set(NATIVE_BOOLEANS);
  var NONE2 = Object.freeze([]);
  var features = [];
  var boundaries2 = {};
  var paintKinds = {};
  var host = null;
  function registerFeature(feature) {
    if (features.includes(feature)) return;
    features.push(feature);
    features.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    if (feature.boundary) Object.assign(boundaries2, feature.boundary);
    if (feature.paintKinds) Object.assign(paintKinds, feature.paintKinds);
  }
  function setPassHost(fn) {
    host = fn;
  }
  function runPass(app, opts = {}) {
    if (opts.breaker) {
      app.diag.error("E26", app.root, {
        problem: "recompute loop halted after 50 passes; recent triggers: " + (app._breakerRing || []).join(", ")
      });
      setBeacon(app.root, "loop");
      return;
    }
    if (opts.full) {
      dropPlans();
      dropReads();
    }
    app._inPass = true;
    const plans = beginPlans(app.root);
    let pass = null;
    try {
      if (opts.trigger === "rest") pass = runPassBody(app, opts);
      else withDomMutationPaused(() => {
        pass = runPassBody(app, opts);
      });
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
    const pending = [];
    const whenFields = /* @__PURE__ */ new Set();
    app.diag.errors = [];
    const changes = opts.full || app._changes === false ? null : app._changes || NONE2;
    app._changes = null;
    const waiting2 = /* @__PURE__ */ new Set();
    const wanted = /* @__PURE__ */ new Map();
    const want = (names, el) => names.map((name) => wanted.get(name)?.push(el) ?? wanted.set(name, [el]));
    const rootCtx = { root: rootObj, state: rootObj, item: null, ownerEl: root, projection: false };
    let recording = null;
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
          obj[d.name] = readTransient(el, d);
          continue;
        }
        if (isPresenceDecl(el, d)) {
          obj[d.name] = el.hasAttribute(d.attr);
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
        el.removeAttribute("value");
        el.removeAttribute("checked");
      }
    }
    function collectEl(el, plan, ctx) {
      let kept3 = false;
      if (plan.waits) waiting2.add(plan.waits);
      if (plan.wants) {
        want(plan.wants, el);
        kept3 = true;
      }
      if (recording && plan.impure) recording.pure = false;
      if (plan.paints) {
        kept3 = true;
        for (const def of plan.paints) {
          if (def.kind === "when") whenFields.add(def.field);
          paints.push({ def, el, ctx });
        }
      }
      for (const f of features) if (f.collect && f.collect(pass, el, plan, ctx) !== false) kept3 = true;
      if (recording && kept3) {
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
          waiting2.add(plan.waits);
        } else {
          const enter = boundaries2[plan.boundary];
          if (enter) enter(pass, el, plan, scopeObj, ctx);
          else if (plan.wants) want(plan.wants, el);
        }
        return;
      }
      if (!ctx.projection && !ctx.drawn && (!ctx.view || ctx.owner) && plan.bind != null) readBindInto(el, plan, ctx);
      collectEl(el, plan, ctx);
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) visitOwned(c, scopeObj, ctx);
    }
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
        const kept3 = keep ? keptRow(rowEl) : void 0;
        arr.push(kept3 && kept3.plan === rp && Object.isExtensible(kept3.obj) && reuseRow(kept3, rowEl, i, ctx) || readRow(rowEl, rp, i, ctx, keep));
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
      const rec = { plan: rp, obj: rowObj, fields: null, presence: NONE2, pending: NONE2, collects: [], pure: true };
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
      if (rp.decls) {
        for (const d of rp.decls) if (isPresenceDecl(rowEl, d)) (rec.presence === NONE2 ? rec.presence = [] : rec.presence).push(d.name, d.attr);
      }
      if (pending.length > p0) rec.pending = pending.slice(p0);
      if (!rec.collects.length) rec.collects = NONE2;
      rec.fields = fields;
      keepRow(rowEl, rec);
      return rowObj;
    }
    function reuseRow(rec, rowEl, i, ctx) {
      const obj = rec.obj;
      try {
        if (obj.$index !== i) Object.defineProperty(obj, "$index", { value: i, enumerable: false, configurable: true });
        const live2 = rec.presence;
        for (let k = 0; k < live2.length; k += 2) obj[live2[k]] = rowEl.hasAttribute(live2[k + 1]);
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
      app,
      root,
      rootObj,
      paints,
      stats: { calcs: 0, lists: 0 },
      resolveDefault,
      readState,
      collectEl,
      walkScope,
      changes,
      full: changes === null,
      trigger: opts.cause || opts.trigger || "refresh",
      waiting: waiting2,
      wanted,
      draws: 0,
      viewDraws: 0
    };
    for (const f of features) if (f.begin) f.begin(pass);
    const reads = opts.cacheReads === false ? null : beginReads(root);
    try {
      enterScope(root, rootObj, rootCtx);
    } finally {
      if (opts.cacheReads !== false) endReads(reads);
    }
    if (app.halted) return pass;
    if (waiting2.size) return pass;
    for (const f of features) if (f.afterIntake) f.afterIntake(pass);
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
    let writes = pass.draws;
    let viewWrites = viewChanges + pass.viewDraws;
    for (const p of paints) {
      const n2 = paintOne(p, app);
      if (p.ctx.view) viewWrites += n2;
      else writes += n2;
    }
    for (const f of features) if (f.afterPaint) f.afterPaint(pass);
    app._state = rootObj;
    app._stats = {
      fields: Object.keys(rootObj).filter((k) => typeof rootObj[k] !== "function").length,
      calcs: pass.stats.calcs,
      paints: paints.length,
      lists: pass.stats.lists,
      writes,
      viewWrites
    };
    app._viewsChanged = viewWrites > 0;
    app._lastPass = { trigger: opts.trigger || "refresh", writes };
    if (app._debug) {
      console.log(`sap pass \xB7 trigger: ${pass.trigger} \xB7 writes ${writes}/${paints.length}`);
    }
    return pass;
  }
  function paintAttrName(def) {
    const tail = def.kind === "text" ? def.fmt || null : def.arg;
    return tail == null ? def.kind : def.kind + ":" + tail;
  }
  function inputField(host2, attr) {
    const flat = attr.replace(/^data-/, "").replace(/-/g, "");
    if (!inputThrough(host2, flat)) return null;
    return Object.keys(host2._sapScope).find((k) => k.toLowerCase() === flat) || null;
  }
  function nearestMode(el, field, values2, notMode) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const given = cur._sapScope && inputField(cur, field);
      if (given) {
        const v = cur._sapScope[given];
        const inList = values2.includes(v == null ? "" : String(v));
        if (notMode ? !inList : inList) return true;
        cur = cur.parentElement;
        continue;
      }
      if (cur.hasAttribute && cur.hasAttribute(field)) {
        const inList = values2.includes(cur.getAttribute(field));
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
      return applyPaint(def, el, null);
    }
    try {
      const value = runWith(def.entry, p.ctx.state, p.ctx.item, el, p.ctx.root);
      const n2 = applyPaint(def, el, value);
      clearBeacon(el);
      return n2;
    } catch (err) {
      app.diag.error(err.sapCode === "E22" ? "E22" : "E24", el, {
        attr: paintAttrName(def),
        expr: def.entry && def.entry.src,
        problem: String(err.message)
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
          if (el._sapWhen && el.hidden) {
            el.hidden = false;
            el._sapWhen = false;
            return 1;
          }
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
          let n2 = 0;
          if (el[a] !== !!value) {
            el[a] = !!value;
            n2 = 1;
          }
          if (!!value !== el.hasAttribute(a)) {
            if (value) el.setAttribute(a, "");
            else el.removeAttribute(a);
            n2 = 1;
          }
          return n2;
        }
        if (NATIVE_BOOLEAN_SET2.has(a)) {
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

  // src/lint.js
  var NATIVE_BOOLEAN_SET3 = new Set(NATIVE_BOOLEANS);
  var COLON_PREFIXES = /* @__PURE__ */ new Set(["calc", "text", "attr", "class", "css", "set", "move", "sort", "option", "option-not", "show-when", "hide-when", "editmode", "viewmode", "ephemeral"]);
  var WHEN_PREFIXES = /* @__PURE__ */ new Set(["show-when", "hide-when", "option", "option-not"]);
  var EXPR_SHAPED = /\b(?:state|item|root)\.|===|!==|&&|\|\||[()]|^\s*!/;
  var KNOWN_BARE = /* @__PURE__ */ new Set([
    "sap",
    "scope",
    "items",
    "item",
    "template",
    "bind",
    "show",
    "effect",
    "invalid",
    "use",
    "sap-drawn",
    "detail",
    "state",
    "transient",
    "confirm",
    "default",
    "persist",
    "sortable",
    "trigger-add",
    "trigger-remove",
    "trigger-reset",
    "sap-ignore",
    "sap-error",
    "no-save",
    "no-watch",
    "no-undo",
    // hyperclayjs platform region markers (canonical + legacy aliases). sapjs tolerates
    // them so a co-loaded region attribute inside a [sap] root is never flagged a typo.
    "no-trigger-autosave",
    "freeze",
    "mutations-ignore",
    "save-remove",
    "save-ignore",
    "save-freeze"
  ]);
  var extraChecks = [];
  function addLintCheck(check) {
    if (!extraChecks.includes(check)) extraChecks.push(check);
  }
  function isControl(el) {
    return el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA";
  }
  function isBound(el) {
    return isBindControl(el);
  }
  function sharedTemplates(root) {
    const top = root.getRootNode();
    if (!top.querySelectorAll) return [];
    return [...top.querySelectorAll("template[name]")].filter((t) => !t.parentElement || !t.parentElement.closest("[sap]"));
  }
  function walkAll(root, visit) {
    visit(root);
    for (let child = root.firstElementChild; child; child = child.nextElementSibling) descend(child);
    for (const t of sharedTemplates(root)) descend(t);
    function descend(el) {
      if (el.hasAttribute("sap-ignore")) return;
      if (el.tagName === "TEMPLATE") {
        if (el.hasAttribute("name")) visit(el);
        if (el.hasAttribute("items") || el.hasAttribute("name")) for (let c = el.content.firstElementChild; c; c = c.nextElementSibling) descend(c);
        return;
      }
      if (drawnCopy(el)) return;
      visit(el);
      if (closedBoundary(el)) return;
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) descend(c);
    }
  }
  var skips = [(el) => el.hasAttribute("sap-drawn") && !!el.parentElement && el.parentElement.matches("[use],[each]")];
  var drawnCopy = (el) => skips.some((skip) => skip(el));
  var addLintSkip = (skip) => skips.push(skip);
  function lintApp(root, diag) {
    let halted = false;
    const halt = (code, el, info) => {
      diag.error(code, el, info);
      halted = true;
    };
    const tw = root.ownerDocument.createTreeWalker(root, 5, {
      acceptNode: (n2) => n2.nodeType === 3 ? 1 : closedBoundary(n2) || isBound(n2) || n2.hasAttribute("sap-ignore") || drawnCopy(n2) ? 2 : 3
    });
    const MOUSTACHE = /\{\{.*\}\}/;
    let node;
    while ((node = tw.nextNode()) && !MOUSTACHE.test(node.nodeValue || "")) ;
    const at = node ? node.parentElement || root : [...root.querySelectorAll("template[name]"), ...sharedTemplates(root)].find((t) => MOUSTACHE.test(t.innerHTML));
    if (at) {
      halt("E02", at, {
        problem: "moustaches in text content are not a Sap feature",
        fix: 'move the expression onto the element: text="state.x"'
      });
    }
    walkAll(root, (el) => {
      const claimed = /* @__PURE__ */ new Set();
      for (const check of extraChecks) check(el, halt, (name) => claimed.add(name));
      const inDetail = el.closest && el.closest("[detail]");
      for (const a of [...el.attributes]) {
        const name = a.name;
        if (claimed.has(name)) continue;
        if (name.includes(":")) {
          const prefix = name.slice(0, name.indexOf(":"));
          if (!COLON_PREFIXES.has(prefix) && !declaredAttr(name)) {
            const dym = didYouMean(prefix, [...COLON_PREFIXES]);
            diag.warn("W03", el, {
              attr: name,
              problem: `unknown "${prefix}:" attribute`,
              didYouMean: dym ? `${dym}:` : null
            });
          } else if (WHEN_PREFIXES.has(prefix) && EXPR_SHAPED.test(a.value)) {
            const field = name.slice(name.indexOf(":") + 1);
            diag.warn("W04", el, {
              attr: name,
              expr: a.value,
              problem: `${prefix}: compares the "${field}" attribute against a literal value, not a JS expression`,
              fix: `use show="${a.value}" for an expression, or a literal like ${prefix}:${field}="overview"`
            });
          }
        } else if (!KNOWN_BARE.has(name) && !declaredAttr(name) && !HTML_GLOBALS.has(name) && !NATIVE_BOOLEAN_SET3.has(name) && !/^(data-|aria-|on)/.test(name) && !(name in el)) {
          const dym = didYouMean(name, [...KNOWN_BARE]);
          if (dym) {
            diag.warn("W03", el, { attr: name, problem: `unknown "${name}" attribute`, didYouMean: dym });
          }
        }
        if (name === "attr:hidden") {
          diag.warn("W03", el, { attr: name, problem: "attr:hidden paints the wrong attribute", fix: 'use show="expr"' });
        }
        const ownedByBind = isBound(el) || name === "attr:selected" && el.tagName === "OPTION" && !!el.closest("select[bind]");
        if ((name === "attr:value" || name === "attr:checked" || name === "attr:selected") && ownedByBind) {
          halt("E30", el, { attr: name, problem: "attr: on a bound control collides with persist ownership", fix: "remove it; bind owns this attribute" });
        }
        if (name === "effect" && isBound(el) && /\b(value|checked)\s*=[^=]/.test(a.value)) {
          halt("E30", el, { attr: name, expr: a.value, problem: "effect writes value/checked on a bound control (writes a stale value with no synthetic event)", fix: "write through onclick + Sap(this) instead" });
        }
        if ((name === "text" || name.startsWith("text:") || name === "show") && isControl(el)) {
          if (name === "show") {
          } else {
            halt("E18", el, { attr: name, problem: "paint belongs on output elements, not form controls", fix: "move the paint to an <output> or <span>" });
          }
        }
      }
      if (el.hasAttribute("state")) {
        const decls = parseStateDecl(el.getAttribute("state"));
        const seen = /* @__PURE__ */ new Set();
        for (const d of decls) {
          if (d.name.includes("-")) {
            halt("E08", el, { attr: "state", problem: `field "${d.name}" is not a valid identifier (the hyphen parses as subtraction)`, fix: `rename to ${d.name.replace(/-/g, "")}` });
          }
          if (seen.has(d.name)) halt("E04", el, { attr: "state", problem: `field "${d.name}" is declared twice in one scope` });
          seen.add(d.name);
          if (RESERVED.has(d.attr)) halt("E05", el, { attr: "state", problem: `"${d.name}" is a reserved Sap word` });
          if (HTML_GLOBALS.has(d.attr)) halt("E06", el, { attr: "state", problem: `"${d.name}" is a global HTML attribute name; pick another field name` });
          if (d.name === "open" && el.tagName === "DIALOG") {
            halt("E33", el, { attr: "state", problem: "dialog open is transient", fix: "use showModal() \u2014 declare state= only on <details> or popovers" });
          }
          const native = isNativeBoolean(el, d.attr);
          if (native && (d.attr === "checked" || d.attr === "selected")) {
            halt("E35", el, { attr: "state", problem: `"${d.attr}" on a form control is the control's own state, not a declared field`, fix: 'bind the control instead, e.g. <input type="checkbox" bind="done">' });
          }
          if (native && d.type === "num") {
            halt("E35", el, { attr: "state", problem: `"${d.attr}" is an HTML boolean attribute; it cannot hold a number`, fix: `declare it bare: state="${d.attr}"` });
          }
          if (d.transient && (native || d.type === "presence")) {
            halt("E35", el, { attr: "state", problem: `"${d.name}" is carried by attribute presence, which transient would strip`, fix: "declare a separate name:bool:transient field and paint the attribute from it" });
          }
        }
      }
      if (isBound(el)) {
        if (el.hasAttribute("-")) {
        }
        if (el.tagName === "INPUT") {
          const t = (el.getAttribute("type") || "text").toLowerCase();
          if (t === "file") halt("E32", el, { attr: "bind", problem: "files never serialize into an HTML file", fix: "use no-save + effect instead of bind" });
          if (t === "password" && !el.hasAttribute("transient")) {
            halt("E31", el, { attr: "bind", problem: "a password must never serialize into a world-readable file", fix: "add transient to the password input" });
          }
        } else if (el.tagName !== "SELECT" && el.tagName !== "TEXTAREA") {
          const ce = el.getAttribute("contenteditable");
          const editable = ce != null && ce !== "false";
          if (!editable && el.children.length > 0) {
            halt("E20", el, { attr: "bind", problem: "bind on a container element is not a control; a write would overwrite its children", fix: "bind a control (input/select/textarea), a contenteditable, or an empty text leaf" });
          }
        }
      }
      if (el.hasAttribute("persist") && (el.hasAttribute("transient") || isBindControl(el) && unsavedBind(el))) {
        halt("E34", el, {
          problem: "transient and persist are opposite: persist forces the live value into the saved bytes, leaking exactly what transient drops",
          fix: "remove one \u2014 transient to keep it out of the file, or persist to save it"
        });
      }
      if (el.hasAttribute("item") && !el.hasAttribute("template") && el.parentNode && el.parentNode.nodeType === 1) {
        const list = el.parentElement;
        if (!list || !list.hasAttribute("items")) {
          halt("E10", el, { problem: "an [item] must be a direct child of an [items] list", fix: 'wrap it in a container with items="name"' });
        }
      }
      if (el.hasAttribute("items") && inDetail) {
        halt("E17", el, { attr: "items", problem: "nested items inside a detail panel is a v1 mount error (nested collections ship in v1.1)" });
      }
      if (el.hasAttribute("items")) {
        const targeted = root.querySelector(`[trigger-add="${el.getAttribute("items")}"]`);
        if (!templateOf(el) && !sharedTemplate(root, el.getAttribute("items")) && rowsOf(el).length === 0 && targeted) {
          halt("E17", el, { attr: "items", problem: `trigger-add targets items="${el.getAttribute("items")}" but it has no [item template] to clone` });
        }
      }
    });
    if (halted) {
      diag.halted = true;
      diag.haltReason = diag.errors[0] ? diag.errors[0].code : "halt";
      setBeacon(root, diag.haltReason);
    }
    return !halted;
  }

  // src/mount.js
  var STYLE_ID = "sap-styles";
  var STYLE_TEXT = "[item][template]{display:none!important}[hidden]{display:none!important}[sap-error]{outline:2px solid #e5484d;outline-offset:1px}";
  var styledDocs = /* @__PURE__ */ new WeakSet();
  function injectStyles(doc) {
    if (styledDocs.has(doc)) return;
    const view = doc.defaultView;
    const SheetCtor = view && view.CSSStyleSheet;
    if (SheetCtor && "adoptedStyleSheets" in doc) {
      try {
        const sheet = new SheetCtor();
        sheet.replaceSync(STYLE_TEXT);
        doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
        styledDocs.add(doc);
        return;
      } catch {
      }
    }
    if (!doc.getElementById(STYLE_ID)) {
      const style = doc.createElement("style");
      style.id = STYLE_ID;
      style.textContent = STYLE_TEXT;
      (doc.head || doc.documentElement).appendChild(style);
    }
    styledDocs.add(doc);
  }
  var appSeq = 0;
  function now() {
    return typeof performance !== "undefined" && performance.now ? performance.now() : 0;
  }
  function mountApp(root, register) {
    const name = root.id || root.getAttribute("sap") || `app-${appSeq++}`;
    const diag = new Diagnostics(name);
    const appRec = {
      root,
      name,
      diag,
      _state: null,
      _stats: null,
      _lastPass: null,
      _passes: 0,
      _broken: false,
      _mountMs: 0,
      _mountWrites: 0
    };
    register(appRec);
    const ok = lintApp(root, diag);
    if (!ok) {
      appRec.halted = true;
      return appRec;
    }
    injectStyles(root.ownerDocument);
    for (const ta of root.querySelectorAll("textarea[data-value]")) {
      if (!insideClosedBoundary(ta)) rehydrateControlFromAttributes(ta);
    }
    const t0 = now();
    runPass(appRec, { trigger: "mount", full: true });
    appRec._mountMs = now() - t0;
    appRec._mountWrites = appRec._stats ? appRec._stats.writes : 0;
    if (appRec._mountWrites > 0 && !draftsRestored() && !capability("derived")) {
      diag.warn("W30", root, {
        problem: `${appRec._mountWrites} paint(s) ran at mount; the saved file was out of sync with its declared state`,
        fix: "re-save once so the file mounts clean (a settled file writes nothing)"
      });
    }
    return appRec;
  }

  // src/debug.js
  var ACTION_RE = /^(set:|move:|sort:|trigger-add$|trigger-remove$|trigger-reset$)/;
  function rootLabel(root) {
    return `${root.tagName.toLowerCase()}[sap]`;
  }
  function countMarkup(root) {
    const n2 = { actions: 0, lists: 0, rows: 0 };
    walkVisible(root, (el) => {
      if (el.hasAttribute("items")) n2.lists++;
      if (el !== root && el.hasAttribute("item") && !el.hasAttribute("template")) n2.rows++;
      if ([...el.attributes].some((a) => ACTION_RE.test(a.name))) n2.actions++;
    });
    return n2;
  }
  function createDebug(runtime2) {
    function appView(app) {
      const s = app._stats || {};
      const root = app.root;
      return {
        root: rootLabel(root),
        fields: s.fields || 0,
        calcs: s.calcs || 0,
        paints: s.paints || 0,
        ...countMarkup(root),
        warnings: app.diag.warnings.length,
        errors: app.diag.errors.length,
        mountWrites: app._mountWrites || 0,
        ms: Math.round((app._mountMs || 0) * 10) / 10,
        passes: app._passes || 0,
        lastPass: app._lastPass || null,
        ok: app.diag.errors.length === 0 && !app.halted
      };
    }
    function status() {
      const apps = runtime2.apps().map(appView);
      return { ok: apps.every((a) => a.ok), apps };
    }
    function greenLine(app) {
      const v = appView(app);
      if (!v.ok) {
        return `sap \u2717 ${v.root} \xB7 errors ${v.errors} \xB7 warnings ${v.warnings} \xB7 ${v.ms}ms`;
      }
      return `sap \u2713 ${v.root} \xB7 fields ${v.fields} \xB7 calcs ${v.calcs} \xB7 paints ${v.paints} \xB7 actions ${v.actions} \xB7 lists ${v.lists} \xB7 rows ${v.rows} \xB7 warnings ${v.warnings} \xB7 mount writes ${v.mountWrites} \xB7 ${v.ms}ms`;
    }
    function report() {
      const errors = [];
      const warnings = [];
      for (const app of runtime2.apps()) {
        errors.push(...app.diag.errors);
        warnings.push(...app.diag.warnings);
      }
      return { ok: errors.length === 0, errors, warnings, counts: { errors: errors.length, warnings: warnings.length } };
    }
    function debug(flag) {
      const on = flag === void 0 ? true : !!flag;
      for (const app of runtime2.apps()) app._debug = on;
      console.log(`sap debug ${on ? "on" : "off"} \u2014 per-pass headers will ${on ? "" : "no longer "}log`);
      return on;
    }
    return { status, report, debug, greenLine };
  }

  // src/version.js
  var VERSION = "0.15.0";

  // src/plugin-manifest.js
  var PLUGIN_API = 1;
  var MANIFEST = {
    // A <table grid> is a sheet: the engine stays out of it and loads the grid plugin.
    // `attrs` are the grid's own attributes on the table, which lint knows before the plugin loads.
    grid: { name: "grid", order: 5, boundaries: { grid: { opaque: true, on: "table", attrs: ["freeze-cols", "stale"] } } }
  };

  // src/plugins.js
  var CDN = /^(https:\/\/(?:cdn\.jsdelivr\.net\/npm|unpkg\.com)\/@panphora\/sapjs)(?=[@/]|$)/;
  var wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  var listed = (root) => root.getAttribute("plugins")?.match(/\S+/g) || [];
  function createPlugins(runtime2, Sap2, scheduler) {
    const known = /* @__PURE__ */ new Map();
    const installed2 = /* @__PURE__ */ new Map();
    const loading = /* @__PURE__ */ new Map();
    const failed = /* @__PURE__ */ new Map();
    const blocked = [];
    const marked = /* @__PURE__ */ new Set();
    const helpers = {};
    let off = false;
    let listening;
    const w = globalThis;
    const shared = Array.isArray(w.sapPlugins) ? w.sapPlugins : w.sapPlugins == null ? w.sapPlugins = [] : [];
    const src = w.document?.currentScript?.src || "";
    const cdn = CDN.exec(src);
    const apiOf = (name) => installed2.get(name)?.api || null;
    const settle = (names) => Promise.allSettled(names.map(load));
    function refresh() {
      const pending = /* @__PURE__ */ new Map();
      for (const facts of known.values()) {
        if (!installed2.has(facts.name)) for (const h of facts.helpers || []) pending.set(h, facts.name);
      }
      setHelpers(helpers, pending);
      dropPlans();
    }
    function learn(facts) {
      known.set(facts.name, { ...known.get(facts.name), ...facts });
      declareFacts(facts);
      refresh();
    }
    function declare(facts) {
      if (!known.has(facts.name)) learn(facts);
      else if (typeof facts.url === "string" && !installed2.has(facts.name)) learn({ name: facts.name, url: facts.url });
    }
    function publish(def) {
      if (!shared.includes(def)) shared.push(def);
      learn(def);
    }
    function wake(trigger) {
      for (const app of runtime2.apps()) if (app.root.isConnected) runtime2.schedule(app, trigger);
    }
    const kit = Object.freeze({
      api: PLUGIN_API,
      version: VERSION,
      compile,
      run,
      runWith,
      planOf,
      drainPlans,
      forgetRow,
      setBeacon,
      clearBeacon,
      write: withDomMutationPaused,
      schedule(target, trigger = "plugin") {
        const app = target?.root ? target : runtime2.appFor(target);
        if (app) runtime2.schedule(app, trigger);
      },
      appFor: runtime2.appFor,
      apps: runtime2.apps,
      capability,
      mayWrite: mayWriteRecord,
      load,
      plugin: apiOf
    });
    function use(def) {
      if (typeof def === "string") return load(def);
      const { name, api: speaks } = def;
      const refuse = (why) => {
        throw new Error(`Sap.use: plugin "${name}" ${why}`);
      };
      if (typeof name !== "string" || speaks !== PLUGIN_API) refuse(`needs a name and plugin API ${PLUGIN_API}; it gives API ${speaks}`);
      if (off) return null;
      if (installed2.has(name)) return apiOf(name);
      if ((def.requires || []).some((r) => !installed2.has(r))) {
        publish(def);
        if (!blocked.includes(def)) blocked.push(def);
        return null;
      }
      const made = def.setup?.(kit) || {};
      const check = (part, taken) => {
        for (const n2 of Array.isArray(def[part]) ? def[part] : Object.keys(def[part] || {})) {
          if (typeof (made[part] || {})[n2] !== "function" || taken(n2)) refuse(`cannot add "${n2}" to ${part}: the name is taken or not valid, or setup does not supply it`);
        }
      };
      const claimed = (n2) => !claimable(n2, name);
      check("helpers", (n2) => {
        if (isGlobal(n2)) refuse(`cannot add "${n2}": window.${n2} exists; rename the helper`);
        return !isHelperName(n2) || n2 in helpers;
      });
      check("boundaries", claimed);
      check("directives", claimed);
      for (const k in made.api) if (k in Sap2) refuse(`cannot add Sap.${k}: the name is taken`);
      publish(def);
      const feature = { ...made, name, order: def.order, boundary: {} };
      for (const h of ["begin", "collect", "afterIntake", "compute", "reconcile", "afterPaint"]) {
        if (typeof made[h] === "function") feature[h] = (pass, ...args) => pass.trigger === "rest" ? void 0 : made[h](pass, ...args);
      }
      for (const n2 in def.boundaries) feature.boundary[n2] = (pass, ...args) => pass.trigger === "rest" ? void 0 : made.boundaries[n2](pass, ...args);
      for (const h of def.helpers || []) helpers[h] = made.helpers[h];
      for (const k in made.formats) if (!(k in formats)) formats[k] = made.formats[k];
      registerFeature(feature);
      if (made.lint) addLintCheck(made.lint);
      Object.assign(Sap2, made.api);
      installed2.set(name, feature);
      failed.delete(name);
      loading.delete(name);
      setInstalled(name, made.directives || true);
      refresh();
      withDomMutationPaused(() => marked.forEach(clearBeacon));
      marked.clear();
      blocked.splice(0).forEach(tryUse);
      wake("plugin:" + name);
      return apiOf(name);
    }
    function tryUse(def) {
      try {
        use(def);
      } catch (err) {
        console.error(err);
      }
    }
    function fetchOnce(name) {
      if (off || installed2.has(name)) return null;
      const facts = known.get(name) || {};
      const custom = api.loader?.(name, facts);
      const url = facts.url || api.base && api.base + (facts.file || name) + ".js";
      const got = custom !== void 0 ? Promise.resolve(custom) : new Promise((resolve, reject) => {
        if (!url) throw new Error(`no address for plugin "${name}": call Sap.use(definition)`);
        const s = document.createElement("script");
        s.src = url;
        s.setAttribute("clay", "editor-ui");
        s.onload = s.onerror = (e) => {
          s.remove();
          if (e.type === "load") resolve();
          else reject(new Error("could not load " + url));
        };
        document.head.append(s);
      });
      return got.then((mod) => {
        if (off) return;
        const def = mod?.default || mod || shared.find((d) => d.name === name);
        if (def?.name) use(def);
        if (!installed2.has(name)) throw new Error(`plugin "${name}" loaded and did not register`);
      });
    }
    function load(name) {
      if (installed2.has(name)) return Promise.resolve(apiOf(name));
      if (loading.has(name)) return loading.get(name);
      failed.delete(name);
      let attempt = Promise.all((known.get(name)?.requires || []).map(load)).then(() => fetchOnce(name));
      for (const ms of api.retryDelays) attempt = attempt.catch(() => wait(ms).then(() => fetchOnce(name)));
      const p = attempt.finally(() => loading.delete(name)).then(
        () => apiOf(name),
        (error) => {
          if (installed2.has(name)) return apiOf(name);
          failed.set(name, error);
          listening ||= !w.addEventListener?.("online", () => api.retry());
          wake("plugin-failed:" + name);
          document.dispatchEvent(new CustomEvent("sap:plugin-failed", { detail: { plugin: name, error } }));
          throw error;
        }
      );
      loading.set(name, p);
      return p;
    }
    function needed(docRoot) {
      const found = /* @__PURE__ */ new Set();
      for (const el of docRoot.closest?.("[sap]") ? [docRoot] : docRoot.querySelectorAll("[sap]")) {
        for (const n2 of listed(el.closest("[sap]"))) found.add(n2);
        if (known.size > installed2.size) {
          walkVisible(el, (at) => {
            const plan = planOf(at);
            if (plan.inert) return false;
            plan.wants?.map((n2) => found.add(n2));
            return !!found.add(plan.waits);
          });
        }
      }
      return [...found].filter((n2) => n2 && !installed2.has(n2));
    }
    setPassHost((app, pass) => {
      if (pass.trigger === "rest") return;
      for (const name of /* @__PURE__ */ new Set([...pass.wanted.keys(), ...pass.waiting, ...listed(app.root)])) {
        if (installed2.has(name)) continue;
        const error = failed.get(name);
        if (!error && MANIFEST[name] && !api.loader && !api.base && !known.get(name)?.url) continue;
        if (!error) load(name).catch(() => {
        });
        else {
          const at = pass.wanted.get(name)?.[0] || app.root;
          app.diag.error("E52", at, {
            problem: `the "${name}" plugin did not load: ${error.message}`,
            fix: "Sap.plugins.retry() tries again"
          });
          marked.add(at);
          withDomMutationPaused(() => setBeacon(at, "E52"));
        }
      }
    });
    const api = {
      api: PLUGIN_API,
      // The folder that holds plugin files. An address on a CDN is pinned to this engine's
      // own version, so the engine and a plugin never come from two releases.
      // An address has a folder when a slash follows its scheme. A data:, blob: or about:
      // address has none.
      base: cdn ? `${cdn[1]}@${VERSION}/dist/sap-plugins/` : /^[^:]+:\//.test(src) ? new URL("sap-plugins/", src).href : null,
      // Optional (name, facts) => a promise of a module or a definition. When it returns
      // undefined the plugin loads from a script tag.
      loader: null,
      retryDelays: [1e3, 4e3],
      declare,
      load,
      // Null when the document asks for nothing that is missing. Otherwise a promise that
      // resolves once each of those plugins has installed or failed, and each plugin that
      // shows only then, or after timeoutMs. A plugin is asked for once in a call.
      ready(docRoot = document, timeoutMs = 3e3) {
        const tried = /* @__PURE__ */ new Set();
        const more = () => {
          const asked = needed(docRoot).filter((n2) => !tried.has(n2) && tried.add(n2));
          return asked.length && settle(asked).then(more);
        };
        const all = more();
        return all ? Promise.race([all, wait(timeoutMs)]) : null;
      },
      has: (name) => installed2.has(name),
      status: () => ({ installed: [...installed2.keys()], loading: [...loading.keys()], failed: [...failed.keys()] }),
      retry: (name) => settle(name ? [name] : [...failed.keys()])
    };
    function flush() {
      const pending = [];
      const passes = () => {
        flushMutationBridge();
        return scheduler.flushNow();
      };
      const hooks = [...installed2.values()].filter((plugin) => plugin.flush);
      passes();
      for (let round = 0; hooks.length && round < 8; round++) {
        for (const plugin of hooks) {
          const r = plugin.flush();
          if (r?.then) pending.push(r);
        }
        if (!passes()) break;
      }
      return pending.length ? Promise.all(pending).then(flush) : null;
    }
    Sap2.use = use;
    Sap2.plugins = api;
    Sap2.flush = flush;
    for (const facts of Object.values(MANIFEST)) declare(facts);
    shared.slice().forEach(tryUse);
    return function dispose() {
      off = true;
      for (const plugin of installed2.values()) plugin.dispose?.();
      installed2.clear();
      failed.clear();
    };
  }

  // src/runtime.js
  function createSap({ createAccessor: createAccessor2, installInput, debugExtras }) {
    const registry = /* @__PURE__ */ new Map();
    const order = [];
    const scheduler = createScheduler(runPass);
    function appFor(el) {
      let cur = el;
      while (cur) {
        if (cur.nodeType === 1 && cur.hasAttribute && cur.hasAttribute("sap")) {
          return registry.get(cur) || null;
        }
        cur = cur.parentNode && cur.parentNode.host ? cur.parentNode.host : cur.parentElement;
      }
      return null;
    }
    function pruneDisconnected() {
      for (let i = order.length - 1; i >= 0; i--) {
        const app = order[i];
        if (!app.root.isConnected) {
          registry.delete(app.root);
          order.splice(i, 1);
        }
      }
    }
    function moveInto(parent, el) {
      if (parent.moveBefore) {
        try {
          parent.moveBefore(el, null);
          return;
        } catch {
        }
      }
      parent.appendChild(el);
    }
    function placeBefore(el, ref) {
      const parent = ref.parentElement;
      if (!parent) return;
      if (parent.moveBefore) {
        try {
          parent.moveBefore(el, ref);
          return;
        } catch {
        }
      }
      parent.insertBefore(el, ref);
    }
    const runtime2 = {
      apps: () => order.slice(),
      appFor,
      isRegistered: (el) => registry.has(el),
      pruneDisconnected,
      schedule: scheduler.schedule,
      runNow: (app, trigger) => scheduler.runNow(app, trigger),
      moveInto,
      placeBefore,
      remountIfPresent: () => mountAll2(),
      flush: () => Sap2.flush()
    };
    const accessor = createAccessor2(runtime2);
    const debugApi = createDebug(runtime2);
    const extras = debugExtras ? debugExtras(runtime2, debugApi) : {};
    let installed2 = false;
    let disabled = false;
    let teardownBridges = null;
    function installOnce() {
      if (installed2) return;
      installed2 = true;
      installInput(runtime2, accessor, document);
      teardownBridges = installBridges(runtime2);
    }
    function announceMounted() {
      const derived = capability("derived");
      if (derived && typeof derived.mounted === "function") derived.mounted();
    }
    function register(appRec) {
      registry.set(appRec.root, appRec);
      order.push(appRec);
    }
    function logGreenLine(app) {
      const line = debugApi.greenLine(app);
      if (app.diag.errors.length || app.halted) console.error(line);
      else console.log(line);
    }
    function mountAll2(docRoot = document) {
      if (disabled) return [];
      installOnce();
      installMutationBridge(runtime2);
      const roots = docRoot.querySelectorAll("[sap]");
      const fresh = [];
      for (const root of roots) {
        if (registry.has(root) || insideClosedBoundary(root)) continue;
        fresh.push(mountApp(root, register));
      }
      for (const app of fresh) logGreenLine(app);
      announceMounted();
      return fresh;
    }
    function mount2(rootOrSel) {
      if (disabled) return null;
      installOnce();
      installMutationBridge(runtime2);
      if (!rootOrSel) return mountAll2();
      const root = typeof rootOrSel === "string" ? document.querySelector(rootOrSel) : rootOrSel;
      if (!root) return null;
      if (registry.has(root)) return registry.get(root);
      const appRec = mountApp(root, register);
      logGreenLine(appRec);
      return appRec;
    }
    const Sap2 = accessor.Sap;
    Sap2.version = VERSION;
    Sap2.refresh = function refresh() {
      for (const app of order.slice()) if (app.root.isConnected) scheduler.runNow(app, "refresh");
    };
    Sap2.batch = batch;
    Sap2.status = debugApi.status;
    Sap2.report = debugApi.report;
    Sap2.why = extras.why;
    Sap2.debug = debugApi.debug;
    Sap2.doctor = extras.doctor;
    Sap2.greenLine = debugApi.greenLine;
    Sap2.formats = formats;
    Sap2.serializeControlToAttributes = serializeControlToAttributes;
    Sap2.finalizeControlForSave = finalizeControlForSave;
    Sap2.rehydrateControlFromAttributes = rehydrateControlFromAttributes;
    Sap2.mount = mount2;
    Sap2.config = function config(options = {}) {
      if (options.formats) Object.assign(formats, options.formats);
      return Sap2;
    };
    Sap2._registry = registry;
    Sap2._reset = function reset() {
      registry.clear();
      order.length = 0;
      resetMutationBridge();
    };
    Sap2.unmount = function unmount() {
      disabled = true;
      for (const app of order) app.halted = true;
      registry.clear();
      order.length = 0;
      resetMutationBridge();
      if (typeof teardownBridges === "function") teardownBridges();
      disposePlugins();
    };
    const disposePlugins = createPlugins(runtime2, Sap2, scheduler);
    return { Sap: Sap2, mountAll: mountAll2, mount: mount2, runtime: runtime2 };
  }
  function autoMount(mountAll2) {
    if (typeof document === "undefined") return;
    const go = () => whenPlatformReady(() => mountAll2());
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", go);
    } else {
      go();
    }
  }

  // src/features/use.js
  function inputsOf(host2) {
    const out = [];
    for (const a of host2.attributes) {
      if (a.name === "bind") out.push({ field: "value", kind: "link", outer: a.value.trim(), attr: "bind" });
      else if (a.name.startsWith("bind:")) out.push({ field: a.name.slice(5), kind: "link", outer: a.value.trim(), attr: a.name });
      else if (a.name.startsWith("with:")) out.push({ field: a.name.slice(5), kind: "with", src: a.value, attr: a.name });
    }
    return out;
  }
  function inputOn(el, field) {
    if (!isUseHost(el)) return null;
    const f = field.toLowerCase();
    return inputsOf(el).find((i) => i.field === f) || null;
  }
  engineDirective("bind:", "inputs", (name) => ({ name }));
  engineDirective("with:", "inputs", (name) => ({ name }));
  var FIELD_NAME = /^[A-Za-z_$][\w$]*$/;
  var MAX_DEPTH = 100;
  var NO_DRAW = /^(AREA|BASE|BR|COL|EMBED|HR|IMG|INPUT|LINK|META|SOURCE|TRACK|WBR|TEXTAREA|SELECT|OPTION|SCRIPT|STYLE|TITLE|TEMPLATE|IFRAME)$/;
  function fingerprint(pass, tmpl) {
    const seen = pass.useFp || (pass.useFp = /* @__PURE__ */ new Map());
    if (seen.has(tmpl)) return seen.get(tmpl);
    let h = 2166136261;
    const add = (s) => {
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
    };
    const walk = (n2) => {
      if (n2.nodeType === 1) {
        add("<" + n2.tagName);
        for (const a of n2.attributes) add(" " + a.name + "=" + a.value);
        add(">");
        for (let c = (n2.content || n2).firstChild; c; c = c.nextSibling) walk(c);
        add("</>");
      } else if (n2.nodeType === 3) add("#" + n2.data);
      else if (n2.nodeType === 8) add("!" + n2.data);
    };
    if (tmpl.hasAttribute("state")) add("state=" + tmpl.getAttribute("state"));
    if (tmpl.content.firstElementChild) walk(tmpl.content.firstElementChild);
    const fp = (h >>> 0).toString(36);
    seen.set(tmpl, fp);
    return fp;
  }
  function templateDecls(tmpl) {
    const src = tmpl.getAttribute("state") || "";
    if (tmpl._sapDeclSrc !== src) {
      tmpl._sapDeclSrc = src;
      tmpl._sapDecls = parseStateDecl(src);
    }
    return tmpl._sapDecls;
  }
  function templatesOf(pass) {
    if (pass.useTemplates) return pass.useTemplates;
    const found = /* @__PURE__ */ new Map();
    const twice = [];
    const top = pass.root.getRootNode();
    const places = [top.querySelectorAll ? top : pass.root];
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
      if (!prev || local && !prev.local) found.set(name, { t, local });
      else if (prev.local === local) twice.push({ t, name, local });
    }
    for (const { t, name, local } of twice) {
      if (local || !found.get(name).local) {
        pass.app.diag.error("E62", t, { attr: "name", problem: `two <template name="${name}"> in one app; the first one is used`, fix: "rename one of them" });
      }
    }
    pass.useTemplates = new Map([...found].map(([name, v]) => [name, v.t]));
    return pass.useTemplates;
  }
  function useTemplate(pass, el, name) {
    const all = templatesOf(pass);
    const tmpl = all.get(name);
    if (!tmpl) {
      pass.app.diag.error("E60", el, {
        attr: "use",
        expr: name,
        problem: `no <template name="${name}"> found; the element keeps what it holds`,
        didYouMean: didYouMean(name, [...all.keys()])
      });
      return null;
    }
    const checked = pass.useChecked || (pass.useChecked = /* @__PURE__ */ new Map());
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
    for (const n2 of content.childNodes) {
      if (n2.nodeType === 3 && n2.textContent.trim()) return "text sits at the root of the template";
    }
    if (content.children.length !== 1) return `a named template needs exactly one element root, found ${content.children.length}`;
    for (const el of [content.firstElementChild, ...content.firstElementChild.querySelectorAll("*")]) {
      const kept3 = keptInside(el, all);
      if (kept3) return `<${el.tagName.toLowerCase()}> inside the template ${kept3}; drawn insides are drawn again from the template, so a value kept there is never saved`;
    }
    return null;
  }
  var saves = (decls) => decls.some((d) => !d.transient);
  function rowProblem(pass, source, named) {
    const checked = pass.rowChecked || (pass.rowChecked = /* @__PURE__ */ new Map());
    if (checked.has(source)) return checked.get(source);
    let problem = null;
    if (named && saves(templateDecls(source))) problem = `<template name="${named}"> declares saved fields`;
    const root = source.content.firstElementChild;
    for (const el of problem || !root ? [] : [root, ...root.querySelectorAll("*")]) {
      const kept3 = keptInside(el, templatesOf(pass), root);
      if (kept3) {
        problem = `<${el.tagName.toLowerCase()}> in the row ${kept3}`;
        break;
      }
    }
    checked.set(source, problem);
    return problem;
  }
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
    if ((ce !== null && ce !== "false" || el.hasAttribute("editmode:contenteditable")) && !el.hasAttribute("bind")) return "is editable text with no bind";
    if (isUseHost(el)) {
      const linked = new Set(inputsOf(el).map((i) => i.field));
      const inner = all.get(el.getAttribute("use"));
      if (inner && saves(templateDecls(inner).filter((d) => !linked.has(d.name.toLowerCase())))) return `uses "${el.getAttribute("use")}", which keeps saved fields`;
      return null;
    }
    if (el.hasAttribute("bind") && !el.hasAttribute("transient")) {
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
  function drawsAbove(el, name, each) {
    let n2 = 0;
    for (let cur = el.parentElement; cur; cur = cur.parentElement) {
      if (!each && cur._sapEachRow) break;
      if (cur.getAttribute("use") === name && (each ? cur.hasAttribute("each") : isUseHost(cur))) n2++;
      if (cur.hasAttribute("sap")) break;
    }
    return n2;
  }
  function tooDeep(pass, el, name) {
    if (drawsAbove(el, name, true) < MAX_DEPTH) return false;
    pass.app.diag.error("E63", el, { attr: "use", expr: name, problem: `each with use="${name}" is nested more than ${MAX_DEPTH} levels deep; the list keeps its last good rows` });
    return true;
  }
  function paintsText(el) {
    for (const a of el.attributes) if (a.name === "text" || a.name.startsWith("text:")) return true;
    return false;
  }
  function hasOwnContent(host2, drawn) {
    for (let n2 = host2.firstChild; n2; n2 = n2.nextSibling) {
      if (n2 === drawn) continue;
      if (n2.nodeType === 1 || n2.nodeType === 3 && n2.textContent.trim()) return true;
    }
    return false;
  }
  function drawnRootOf(pass, host2, tmpl, ctx) {
    let drawn = null;
    for (let c = host2.firstElementChild; c; c = c.nextElementSibling) if (c.hasAttribute("sap-drawn")) {
      drawn = c;
      break;
    }
    if (hasOwnContent(host2, drawn)) {
      pass.app.diag.error("E65", host2, {
        attr: "use",
        expr: host2.getAttribute("use"),
        problem: "this element holds content of its own, which the template would draw over",
        fix: "move that content out of the element, or into the template"
      });
      return null;
    }
    const fp = fingerprint(pass, tmpl);
    const blueprint = tmpl.content.firstElementChild;
    const emptied = blueprint.firstChild && !drawn?.firstChild && !paintsText(blueprint);
    if (drawn && drawn.getAttribute("sap-drawn") === fp && (drawn._sapFp === void 0 || drawn._sapFp === fp) && !emptied) {
      drawn._sapFp = fp;
      return drawn;
    }
    const fresh = host2.ownerDocument.importNode(blueprint, true);
    fresh.setAttribute("sap-drawn", fp);
    fresh._sapFp = fp;
    if (drawn) drawn.replaceWith(fresh);
    else host2.appendChild(fresh);
    drainPlans();
    if (ctx.view) pass.viewDraws++;
    else pass.draws++;
    return fresh;
  }
  function addInputs(pass, host2, decls, obj, ctx) {
    const diag = pass.app.diag;
    const given = /* @__PURE__ */ new Set();
    for (const input of inputsOf(host2)) {
      const decl = decls.find((d) => d.name.toLowerCase() === input.field);
      if (!decl) {
        diag.error("E67", host2, {
          attr: input.attr,
          problem: `<template name="${host2.getAttribute("use")}"> declares no field "${input.field}"`,
          didYouMean: didYouMean(input.field, decls.map((d) => d.name)),
          fix: "give an input only for a field the template declares in state="
        });
        continue;
      }
      if (given.has(decl.name) || host2.hasAttribute(decl.attr)) {
        diag.error("E69", host2, { attr: input.attr, problem: `"${decl.name}" is given more than once on this element`, fix: "give each field one value: a fixed attribute, bind: or with:" });
        if (given.has(decl.name)) continue;
      }
      given.add(decl.name);
      let entry;
      if (input.kind === "link") {
        if (!FIELD_NAME.test(input.outer)) {
          diag.error("E67", host2, { attr: input.attr, expr: input.outer, problem: `${input.attr} takes the name of a field around the element, such as ${input.attr}="nights"` });
          continue;
        }
        const q = JSON.stringify(input.outer);
        entry = compile(rowFirst(host2, input.outer, ctx) ? `typeof item === "object" && ${q} in item ? item.${input.outer} : state.${input.outer}` : `state.${input.outer}`);
      } else {
        entry = compile(input.src);
      }
      const c = { owner: obj, ownerEl: host2, name: decl.name, entry, def: { name: decl.name, entry }, el: host2, ctx, input: true, attr: input.attr, settle: settler(diag, host2, input, decl, ctx) };
      if (pass.calcsDone) inputNow(pass, c);
      else {
        obj[decl.name] = void 0;
        pass.calcs.push(c);
      }
    }
  }
  function settler(diag, host2, input, decl, ctx) {
    return (v) => {
      if (input.kind === "link" && !(input.outer in ctx.state) && !(ctx.item && typeof ctx.item === "object" && input.outer in ctx.item)) {
        const names = [];
        for (const k in ctx.state) names.push(k);
        diag.error("E67", host2, {
          attr: input.attr,
          expr: input.outer,
          problem: `no field "${input.outer}" around this element`,
          didYouMean: didYouMean(input.outer, names),
          fix: "declare the field with state= on a scope around the element, or link a field that is there"
        });
      }
      if (v === void 0) return parseTyped(defaultRaw(decl), decl.type);
      return typeof v === "string" && decl.type && decl.type !== "string" ? parseTyped(v, decl.type) : v;
    };
  }
  function rowFirst(host2, outer, ctx) {
    if (!ctx.item || typeof ctx.item !== "object") return false;
    for (let cur = host2.parentElement; cur; cur = cur.parentElement) {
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
      c.owner[c.name] = void 0;
      pass.app.diag.error("E24", c.el, { attr: c.attr, expr: c.entry.src, problem: String(err.message) });
      setBeacon(c.el, "E24");
    }
  }
  function cannotHold(pass, el, name) {
    pass.app.diag.error("E66", el, {
      attr: "use",
      expr: name,
      problem: "use needs an element that can hold a drawn copy: not a saved row, saved list, detail panel or app root, and not an element such as <input>, <textarea> or <img>",
      fix: "put use on an element inside it, or on a <div> or <span>"
    });
  }
  var useFeature = {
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
        const given = new Set(inputsOf(el).map((i) => i.field));
        pass.readState(el, { decls: own.filter((d) => !given.has(d.name.toLowerCase())) }, obj, cctx);
        addInputs(pass, el, own, obj, ctx);
        el._sapScope = obj;
        pass.collectEl(el, plan, cctx);
        pass.walkScope(el, obj, { root: ctx.root, state: obj, item: ctx.item, ownerEl: el, projection: ctx.projection, view: ctx.view, drawn: true });
      }
    }
  };

  // src/ownership.js
  function handlerOwnsInside(el) {
    if (/^(input|textarea|select)$/.test(el.localName)) return false;
    if (el.hasAttribute("sap-mounted")) return true;
    return !el.isContentEditable && !el.hasAttribute("contenteditable") && !el.querySelector("[item],[items],[bind],[contenteditable],[use],[scope],[each],[sap],[detail]");
  }

  // src/features/sources.js
  engineDirective("from:", "froms", (name, src) => ({ name, src }));
  engineDirective("mount:", "mounts", (name, src) => ({ name, src: src.trim() }));
  addLintSkip((el) => [...el.attributes].some((a) => a.name.startsWith("mount:")) && handlerOwnsInside(el));
  var RECIPE = Symbol("sap.source");
  var sources = /* @__PURE__ */ Object.create(null);
  var mounts = /* @__PURE__ */ Object.create(null);
  var schedule = () => {
  };
  var live = /* @__PURE__ */ new Set();
  function connectSources(fn) {
    schedule = fn;
  }
  function stopAll() {
    for (const run2 of live) run2.halt();
    live.clear();
    kept.clear();
  }
  var compiled = /* @__PURE__ */ new Map();
  var paramNames = /* @__PURE__ */ new Map();
  function paramName(n2) {
    if (!paramNames.has(n2)) {
      let ok = /^[a-z_$][\w$]*$/i.test(n2) && !["state", "item", "el", "root", "fmt", "num", "sum", "count", "avg", "min", "max", "plural", "days"].includes(n2);
      try {
        if (ok) new Function(n2, '"use strict"');
      } catch {
        ok = false;
      }
      paramNames.set(n2, ok);
    }
    return paramNames.get(n2);
  }
  function recipeFn(src) {
    const [helperNames2, helperValues2] = helperScope();
    const names = Object.keys(sources).filter((n2) => paramName(n2) && !helperNames2.includes(n2));
    const key = names.join(",") + "\0" + helperNames2.join(",") + "\0" + src;
    let entry = compiled.get(key);
    if (!entry) {
      try {
        const makers = names.map((name) => (...args) => ({ [RECIPE]: name, args }));
        const fn = new Function(...names, ...helperNames2, `return function(state, item, el, root, fmt, num, sum, count, avg, min, max, plural, days) { "use strict"; return (${src}); }`)(...makers, ...helperValues2);
        entry = { fn, error: null };
      } catch (err) {
        entry = { fn: null, error: err };
      }
      if (compiled.size > 256) compiled.clear();
      compiled.set(key, entry);
    }
    return entry;
  }
  var sameRecipe = (a, b) => a[RECIPE] === b[RECIPE] && sameValue(a.args, b.args, true);
  function shown(el) {
    if (!el.isConnected || el.closest("[hidden], dialog:not([open])")) return false;
    if (typeof el.checkVisibility !== "function" || el.checkVisibility()) return true;
    return getComputedStyle(el).display === "contents" && (!el.parentElement || shown(el.parentElement));
  }
  function threw(app, el, attr, err) {
    app.diag.error("E74", el, { attr, problem: String(err && err.message || err), fix: "the last good value is kept" });
    setBeacon(el, "E74");
  }
  function sourceRun(recipe, app, el, attr, last) {
    const run2 = { recipe, app, el, value: last, rest: last, def: {}, stop: null, token: 0, running: false, started: false };
    try {
      run2.def = sources[recipe[RECIPE]](...recipe.args) || {};
      run2.value = run2.def.initial;
      run2.rest = "rest" in run2.def ? run2.def.rest : run2.def.initial;
      run2.ok = true;
    } catch (err) {
      threw(app, el, attr, err);
    }
    run2.start = () => {
      const token = ++run2.token;
      const push = (v) => {
        if (run2.token !== token) return;
        if (!run2.el.isConnected) return run2.halt();
        if (Object.is(run2.value, v)) return;
        run2.value = v;
        schedule(run2.app, attr);
      };
      run2.running = true;
      run2.started = true;
      live.add(run2);
      try {
        run2.stop = run2.def.start ? run2.def.start(push) || null : null;
      } catch (err) {
        threw(app, el, attr, err);
      }
    };
    run2.halt = () => {
      run2.token++;
      run2.running = false;
      live.delete(run2);
      const stop = run2.stop;
      run2.stop = null;
      if (stop) try {
        stop();
      } catch {
      }
    };
    return run2;
  }
  function writeSource(run2, value, app, el, field) {
    if (!run2.def.set) {
      app.diag.error("E71", el, { key: field, problem: `"${field}" comes from a source that cannot be written`, fix: "write a field the source reads instead, or use a source with set" });
      return;
    }
    let read;
    try {
      read = run2.def.set(value);
    } catch (err) {
      return threw(app, el, "from:" + field, err);
    }
    run2.value = read === void 0 ? value : read;
    schedule(app, "set:" + field);
  }
  function recipeOf(pass, f, quiet) {
    const out = runWith(recipeFn(f.def.src), f.ctx.state, f.ctx.item, f.el, f.ctx.root);
    if (!out || !out[RECIPE] || !sources[out[RECIPE]]) {
      if (!quiet) pass.app.diag.error("E70", f.el, {
        attr: "from:" + f.def.name,
        expr: f.def.src,
        problem: "from: needs a source, such as url(), storage(), now(), json() or task()",
        fix: `use calc:${f.def.name} for a value worked out from other fields`
      });
      return null;
    }
    return out;
  }
  var plain = (o) => !o.constructor || o.constructor === Object;
  function sameValue(a, b, fns = false, path = []) {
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
  function dropRemoved(el, plan) {
    for (const name of Object.keys(el._sapFrom)) {
      if (plan.froms && plan.froms.some((d) => d.name === name)) continue;
      el._sapFrom[name].halt();
      delete el._sapFrom[name];
    }
  }
  function stopDetached() {
    for (const run2 of [...live]) if (!run2.app.root.isConnected) run2.halt();
  }
  function firstRun(pass, f) {
    let recipe = null;
    try {
      recipe = recipeOf(pass, f, true);
    } catch {
      return;
    }
    if (!recipe) return;
    const run2 = f.map[f.def.name] = sourceRun(recipe, pass.app, f.el, f.attr);
    if (pass.trigger === "rest") run2.value = run2.rest;
  }
  function start(pass, f) {
    if (f.map[f.def.name]) return;
    firstRun(pass, f);
    const run2 = f.map[f.def.name];
    if (!run2) return;
    f.owner[f.def.name] = run2.value;
    if (!sameValue(run2.value, run2.rest)) pass.restless = true;
  }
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
  function ownerOf2(el, ctx) {
    return ctx.owner || (el.hasAttribute("item") ? ctx.item : ctx.state);
  }
  var sourcesFeature = {
    name: "sources",
    order: 45,
    begin(pass) {
      pass.froms = [];
      pass.mountsSeen = [];
    },
    collect(pass, el, plan, ctx) {
      let kept3 = false;
      if (plan.froms) {
        kept3 = true;
        const isScope = el.hasAttribute("sap") || el.hasAttribute("item") || isScopeBoundary(el);
        const owner = ownerOf2(el, ctx);
        const map = el._sapFrom || (el._sapFrom = /* @__PURE__ */ Object.create(null));
        dropRemoved(el, plan);
        for (const def of plan.froms) {
          const attr = "from:" + def.name;
          if (!isScope) {
            pass.app.diag.error("E70", el, { attr, problem: "from: belongs on a scope: the app root, a scope, a row or an element with use", fix: "move it to the scope that should hold the field" });
            continue;
          }
          if (Object.prototype.hasOwnProperty.call(owner, def.name) && !map[def.name] || plan.calcs && plan.calcs.some((c) => c.name === def.name)) {
            pass.app.diag.error("E72", el, { attr, problem: `"${def.name}" is declared on this scope already`, fix: "give the source's field a name of its own" });
            continue;
          }
          const f = { def, el, ctx, owner, map, attr, waits: readsCalc(pass, def, ctx, plan) };
          if (!map[def.name] && !f.waits && (pass.trigger !== "rest" || pass.intakeDone)) firstRun(pass, f);
          const run2 = map[def.name];
          owner[def.name] = run2 ? run2.value : void 0;
          if (run2 && !sameValue(run2.value, run2.rest)) pass.restless = true;
          pass.froms.push(f);
        }
      }
      if (plan.bind != null && ctx.ownerEl && ctx.ownerEl.hasAttribute("from:" + plan.bind) && !isComposer(el)) {
        kept3 = true;
        const run2 = ctx.ownerEl._sapFrom && ctx.ownerEl._sapFrom[plan.bind];
        if (run2) ownerOf2(ctx.ownerEl, ctx)[plan.bind] = run2.value;
        el._sapViewBind = "from";
        pass.paints.push({ def: { kind: "projection", field: plan.bind, from: "host" }, el, ctx });
      }
      if (!plan.froms && el._sapFrom) dropRemoved(el, plan);
      if (plan.mounts) {
        kept3 = true;
        pass.mountsSeen.push({ el, ctx, defs: plan.mounts });
      }
      return kept3 ? void 0 : false;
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
      const seen = /* @__PURE__ */ new Set();
      let again = false;
      for (const f of pass.froms) {
        let run2 = f.map[f.def.name];
        let recipe;
        try {
          recipe = recipeOf(pass, f);
        } catch (err) {
          app.diag.error("E24", f.el, { attr: f.attr, expr: f.def.src, problem: String(err.message) });
          setBeacon(f.el, "E24");
          if (run2) seen.add(run2);
          continue;
        }
        if (!recipe) continue;
        const on = shown(f.el);
        if (!run2 || !sameRecipe(run2.recipe, recipe) || on && !run2.running && run2.started) {
          if (run2) run2.halt();
          run2 = f.map[f.def.name] = sourceRun(recipe, app, f.el, f.attr, run2 && run2.value);
          if (run2.ok && f.el.getAttribute("sap-error") === "E74") clearBeacon(f.el);
          if (!Object.is(f.owner[f.def.name], run2.value)) again = true;
        }
        seen.add(run2);
        if (on && !run2.running) run2.start();
        else if (!on && run2.running) run2.halt();
      }
      for (const m of pass.mountsSeen) {
        const recs = m.el._sapMounts || (m.el._sapMounts = /* @__PURE__ */ Object.create(null));
        for (const def of m.defs) {
          const attr = "mount:" + def.name;
          const handler = mounts[def.name];
          if (typeof handler !== "function") {
            app.diag.error("E73", m.el, { attr, problem: `Sap.mounts.${def.name} is not defined`, fix: `register Sap.mounts.${def.name} = (el, value) => ... before the page mounts` });
            continue;
          }
          let input;
          try {
            input = def.src ? runWith(compile(def.src), m.ctx.state, m.ctx.item, m.el, m.ctx.root) : void 0;
          } catch (err) {
            app.diag.error("E24", m.el, { attr, expr: def.src, problem: String(err.message) });
            setBeacon(m.el, "E24");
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
              try {
                rec.handle.update(input);
                clearBeacon(m.el);
              } catch (err) {
                threw(app, m.el, attr, err);
              }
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
              } catch {
              }
            };
            live.add(rec);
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
      for (const run2 of [...live]) if (run2.app === app && !seen.has(run2)) run2.halt();
      if (again) schedule(app, "from");
    }
  };
  function cast(v, def) {
    if (typeof def === "boolean") return v === "true";
    if (typeof def !== "number") return v;
    const n2 = v === "" ? NaN : Number(v);
    return Number.isNaN(n2) ? def : n2;
  }
  var peers = /* @__PURE__ */ new Map();
  function joinPeers(id, push, read) {
    const set = peers.get(id) || peers.set(id, /* @__PURE__ */ new Set()).get(id);
    set.add(push);
    push(read());
    return () => set.delete(push);
  }
  var tellPeers = (id, read) => {
    for (const push of peers.get(id) || []) push(read());
  };
  sources.url = (key, def = "", opts = {}) => {
    const inHash = key[0] === "#";
    const name = inHash ? key.slice(1) : key;
    const params = () => new URLSearchParams(inHash ? location.hash.slice(1) : location.search);
    const read = () => {
      if (typeof location === "undefined") return def;
      if (inHash && !name) {
        if (!location.hash) return def;
        try {
          return decodeURIComponent(location.hash.slice(1));
        } catch {
          return location.hash.slice(1);
        }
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
      }
    };
  };
  var kept = /* @__PURE__ */ new Map();
  sources.storage = (key, def = "", opts = {}) => {
    const id = (opts.session ? "session " : "local ") + key;
    const area = () => {
      try {
        return opts.session ? sessionStorage : localStorage;
      } catch {
        return null;
      }
    };
    const json = typeof def !== "string";
    const read = () => {
      if (kept.has(id)) return kept.get(id);
      try {
        const raw = area() && area().getItem(key);
        if (raw != null) return json ? JSON.parse(raw) : raw;
      } catch {
      }
      return def;
    };
    return {
      initial: read(),
      rest: def,
      start(push) {
        const on = (e) => {
          if ((e.key === key || e.key === null) && (!e.storageArea || e.storageArea === area())) push(read());
        };
        addEventListener("storage", on);
        const leave = joinPeers("storage " + id, push, read);
        return () => {
          leave();
          removeEventListener("storage", on);
        };
      },
      set(v) {
        if (typeof v === "string" && json) v = cast(v, def);
        try {
          if (v === void 0 || sameValue(v, def)) area().removeItem(key);
          else area().setItem(key, json ? JSON.stringify(v) : String(v));
          kept.delete(id);
        } catch {
          kept.set(id, v);
        }
        tellPeers("storage " + id, read);
        return read();
      }
    };
  };
  var nextDay = (t) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  };
  var isoDay = (t) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  sources.now = (every = 1e3, opts = {}) => {
    const day = every === "day";
    const read = () => day ? isoDay(Date.now()) : Date.now();
    return {
      initial: read(),
      rest: "rest" in opts ? opts.rest : null,
      start(push) {
        if (day) {
          let id2;
          let stopped = false;
          const arm = () => {
            id2 = setTimeout(() => {
              push(read());
              if (!stopped) arm();
            }, Math.max(1e3, nextDay(Date.now()) - Date.now() + 50));
          };
          const seen = () => {
            if (document.visibilityState === "visible") push(read());
          };
          push(read());
          arm();
          document.addEventListener("visibilitychange", seen);
          return () => {
            stopped = true;
            clearTimeout(id2);
            document.removeEventListener("visibilitychange", seen);
          };
        }
        if (!(every > 0 && every < 2 ** 31)) return null;
        const id = setInterval(() => push(Date.now()), every);
        return () => clearInterval(id);
      }
    };
  };
  var PEOPLE_CHANGED = ["clay:people", ...MODE_CHANGED, ...PLATFORM_READY];
  function personSource(read, rest) {
    return {
      initial: read(),
      rest,
      start(push) {
        let last = read();
        push(last);
        const on = () => {
          const next = read();
          if (!sameValue(next, last)) push(last = next);
        };
        PEOPLE_CHANGED.forEach((n2) => document.addEventListener(n2, on));
        return () => PEOPLE_CHANGED.forEach((n2) => document.removeEventListener(n2, on));
      }
    };
  }
  var warnedNoPeople = false;
  function warnWithoutPeople() {
    if (warnedNoPeople || typeof window === "undefined" || !window.clay || capability("people")) return;
    warnedNoPeople = true;
    console.warn("Sap: me() and people() read ClayJS's people plugin, and this page does not load it. Add people to the plugins in the clay.js script tag.");
  }
  function peopleSource(read, rest) {
    if (typeof window !== "undefined") window.clay?.ready?.then?.(warnWithoutPeople, () => {
    });
    return personSource(read, rest);
  }
  sources.me = () => peopleSource(() => capability("me") || null, null);
  sources.people = () => peopleSource(() => capability("people")?.list?.() || [], []);
  sources.task = (input, fn, initial = null, opts = {}) => {
    const idle = input == null || input === false || input === "";
    if (idle) return { initial: { data: initial, waiting: false, error: null } };
    return {
      initial: { data: initial, waiting: true, error: null },
      start(push) {
        const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
        let over = false;
        const go = () => {
          Promise.resolve().then(() => fn(input, ctl && ctl.signal)).then(
            (data) => {
              if (!over) push({ data, waiting: false, error: null });
            },
            (err) => {
              if (!over) push({ data: initial, waiting: false, error: String(err && err.message || err) });
            }
          );
        };
        const timer = opts.debounce > 0 ? setTimeout(go, opts.debounce) : (go(), null);
        return () => {
          over = true;
          clearTimeout(timer);
          if (ctl) ctl.abort();
        };
      }
    };
  };
  sources.json = (url, initial = null, opts = {}) => sources.task(url, (u, signal) => fetch(u, { signal, method: opts.method, headers: opts.headers, body: opts.body }).then((r) => {
    if (!r.ok) throw new Error(`${r.status} ${r.statusText}`.trim());
    return r.json();
  }), initial, opts);

  // src/scope.js
  var ID_REF_ATTRS = [
    "for",
    "form",
    "list",
    "headers",
    "popovertarget",
    "commandfor",
    "anchor",
    "aria-activedescendant",
    "aria-controls",
    "aria-describedby",
    "aria-details",
    "aria-errormessage",
    "aria-flowto",
    "aria-labelledby",
    "aria-owns"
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
  function projects(el, field) {
    if (el._sapEachRow || isUseHost(el)) return true;
    if (!el._sapInDrawn) return false;
    const host2 = el.parentElement && el.parentElement.closest("[use]:not([each])");
    return !!host2 && declsOf(host2).some((d) => d.name === field);
  }
  function holderOf(fromEl, appRoot, field) {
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
        const shown2 = holderOf(cur._sapDetailRow, appRoot, field);
        if (shown2) return shown2;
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
  var fromOn = (el, field) => !!(el._sapFrom && el._sapFrom[field] && el.hasAttribute("from:" + field));
  function rowScopeHolding(el, viewRow, field) {
    for (let cur = el; cur && cur !== viewRow.parentElement; cur = cur.parentElement) {
      if ((cur.hasAttribute("scope") || isUseHost(cur)) && (fromOn(cur, field) || declOn(cur, field) || !projects(cur, field) && ownedBind(cur, field))) return cur;
    }
    return null;
  }
  function inferType(v) {
    if (typeof v === "number") return "num";
    if (typeof v === "boolean") return "bool";
    return "string";
  }
  function createAccessor(runtime2) {
    function contextElFor(el) {
      const own = nearestPlainScope(el);
      if (own) {
        const appRec = runtime2.appFor(el);
        return appRec ? { ctxEl: own, appRec, isRow: false } : null;
      }
      return rowContextFor(el);
    }
    function rowContextFor(el) {
      const appRec = runtime2.appFor(el);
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
    function Sap2(elOrSel) {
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
    function writeTargetFor(el, field) {
      const viewRow = nearestViewRow(el);
      if (!viewRow) return Sap2(el);
      const appRec = runtime2.appFor(el);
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
      return snap ? snap[field] : void 0;
    }
    function linkTarget(held) {
      return writeTargetFor(held.el.parentElement, held.input.outer);
    }
    function inputValue(held, appRec, field) {
      if (held.input.kind === "link") {
        const t = linkTarget(held);
        return t ? t[held.input.outer] : void 0;
      }
      const snap = held.el._sapScope;
      return snap ? snap[field] : void 0;
    }
    function setStateAttr(el, field, value, decl, appRec) {
      if (decl.transient) writeTransient(el, decl, value);
      else writeDeclared(el, decl, value);
      runtime2.schedule(appRec, "set:" + field);
    }
    function knownFieldsFor(ctxEl, appRoot) {
      const names = /* @__PURE__ */ new Set();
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
      const known = knownFieldsFor(ctxEl, appRec.root);
      known.delete(field);
      const guess = field.length >= 4 ? didYouMean(field, [...known]) : null;
      if (guess) {
        appRec.diag.error("E12", ctxEl, { key: field, problem: `unknown state key "${field}"`, didYouMean: guess });
        return;
      }
      if (RESERVED.has(field) || HTML_GLOBALS.has(field)) {
        appRec.diag.error("E15", ctxEl, {
          key: field,
          problem: `cannot write undeclared field "${field}" \u2014 it is a reserved/global name and cannot become state`,
          fix: "pick a different field name, or declare it explicitly in a state= attribute"
        });
        return;
      }
      const host2 = ctxEl.closest("[use]");
      if (host2 && isUseHost(host2) && appRec.root.contains(host2)) {
        appRec.diag.error("E12", ctxEl, {
          key: field,
          problem: `unknown state key "${field}" inside the template "${host2.getAttribute("use")}"`,
          fix: `declare it in the template's state=, such as state="${field}:transient"`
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
    function freshIds(rootClone) {
      const doc = rootClone.ownerDocument;
      const renamed = /* @__PURE__ */ new Map();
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
      runtime2.schedule(appRec, "trigger-add:" + name);
      return makeProxy(clone, appRec, true);
    }
    function doReset(ctxEl, appRec) {
      const decls = declsOf(ctxEl);
      let admitted = true;
      walkOwned(ctxEl, (el) => {
        if (isBindControl(el) && el._sapViewBind === void 0 && !mayWriteRecord(el)) admitted = false;
      });
      for (const d of decls) {
        if (!mayWriteRecord(ctxEl, { transient: d.transient })) admitted = false;
      }
      if (!admitted) return;
      walkOwned(ctxEl, (el) => {
        if (isBindControl(el) && el._sapViewBind === void 0) {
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
        const input = isUseHost(ctxEl) && inputOn(ctxEl, d.name);
        if (input) {
          if (input.kind === "link") writeField(ctxEl, appRec, d.name, value);
          continue;
        }
        if (d.transient) writeTransient(ctxEl, d, value);
        else writeDeclared(ctxEl, d, value);
      }
      runtime2.schedule(appRec, "trigger-reset");
    }
    function doRemove(ctxEl, appRec) {
      if (!ctxEl.isConnected) throw new Error("stale row handle: $remove() on a removed row");
      if (!mayWriteRecord(ctxEl)) return;
      ctxEl.remove();
      runtime2.schedule(appRec, "trigger-remove");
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
      runtime2.moveInto(listEl, ctxEl);
      runtime2.schedule(appRec, "trigger-move");
    }
    function rowIndex(ctxEl) {
      const list = ctxEl.parentElement;
      if (!list) return -1;
      return rowsOf(list).indexOf(ctxEl);
    }
    function makeProxy(ctxEl, appRec, isRow) {
      const record = ctxEl._sapEachRow ? recordElOf(ctxEl._sapEachItem) : null;
      const rowEl = record || ctxEl;
      const verbs = {
        get $el() {
          return ctxEl;
        },
        get $key() {
          return keyOf(rowEl, isRow || record ? "row" : "scope");
        },
        get $index() {
          return rowIndex(rowEl);
        },
        $add(name) {
          return doAdd(rowEl, appRec, name);
        },
        $reset() {
          doReset(ctxEl, appRec);
          return proxy;
        },
        $remove() {
          doRemove(rowEl, appRec);
        },
        $move(target) {
          doMove(rowEl, appRec, target);
        },
        get $appRec() {
          return appRec;
        }
      };
      const proxy = new Proxy(verbs, {
        get(t, prop) {
          if (typeof prop === "symbol") return t[prop];
          if (prop[0] === "$") return t[prop];
          return readField(ctxEl, appRec, prop);
        },
        set(t, prop, value) {
          if (typeof prop === "string" && prop[0] === "$") {
            t[prop] = value;
            return true;
          }
          writeField(ctxEl, appRec, prop, value);
          return true;
        },
        has(t, prop) {
          if (typeof prop === "string" && prop[0] === "$") return prop in t;
          return readField(ctxEl, appRec, prop) !== void 0;
        }
      });
      return proxy;
    }
    return { Sap: Sap2, rowProxy, contextElFor, readField, writeField, makeProxy, writeTargetFor };
  }

  // src/actions.js
  var TRIGGER_WORDS = ["trigger-add", "trigger-remove", "trigger-reset"];
  function hasAction(el) {
    if (el.nodeType !== 1) return false;
    for (const a of el.attributes) {
      const n2 = a.name;
      if (n2.startsWith("set:") || n2.startsWith("move:") || n2.startsWith("sort:")) return true;
      if (TRIGGER_WORDS.includes(n2)) return true;
    }
    return false;
  }
  function findActionEl(target, root) {
    let el = target;
    const stop = root.parentElement;
    while (el && el !== stop) {
      if (el.nodeType === 1) {
        if (hasAction(el) && !(el.tagName === "FORM" && el.hasAttribute("trigger-add"))) return el;
      }
      el = el.parentElement;
    }
    return null;
  }
  function createActions(runtime2, accessor) {
    const { Sap: Sap2 } = accessor;
    function actionCtx(el, appRec) {
      let item = null;
      const viewRow = nearestViewRow(el);
      const detailEl = isInsideDetail(el);
      if (viewRow) item = viewRow._sapEachItem ?? null;
      else if (detailEl && detailEl._sapDetailRow) item = detailEl._sapDetailRow._sapScope || null;
      else {
        const itemEl = nearestItemEl(el);
        if (itemEl && itemEl.hasAttribute("item")) item = itemEl._sapScope || null;
      }
      let scopeEl = nearestScopeEl(el) || appRec.root;
      while (scopeEl !== appRec.root && scopeEl.hasAttribute("item")) scopeEl = nearestScopeEl(scopeEl.parentElement) || appRec.root;
      const state = scopeEl._sapScope || appRec._state || {};
      return { state, item, el, root: appRec._state || {} };
    }
    function gateThenRun(el, appRec, proceed) {
      if (!el.hasAttribute("confirm")) {
        proceed();
        return;
      }
      const raw = el.getAttribute("confirm");
      let msg = raw;
      const entry = compile(raw);
      if (!entry.error) {
        try {
          const v = run(entry, actionCtx(el, appRec));
          if (typeof v === "string" || typeof v === "number") msg = String(v);
        } catch {
        }
      }
      const session = modeSession();
      const proceedIfAdmitted = () => {
        if (modeSession() !== session) return;
        proceed();
      };
      const consent = platformConsent();
      if (!consent) {
        if (window.confirm(msg)) proceedIfAdmitted();
        return;
      }
      if (el._sapGatePending) return;
      el._sapGatePending = true;
      const done = () => {
        el._sapGatePending = false;
      };
      consent(msg, () => {
        done();
        proceedIfAdmitted();
      }).catch(done);
    }
    function runSet(el, appRec) {
      for (const a of el.attributes) {
        if (!a.name.startsWith("set:")) continue;
        const field = a.name.slice(4);
        const entry = compile(a.value);
        if (entry.error) {
          appRec.diag.error("E08", el, { attr: a.name, expr: a.value, problem: String(entry.error.message) });
          continue;
        }
        let value;
        try {
          value = run(entry, actionCtx(el, appRec));
        } catch (err) {
          appRec.diag.error("E24", el, { attr: a.name, expr: a.value, problem: String(err.message) });
          continue;
        }
        const proxy = accessor.writeTargetFor(el, field);
        if (proxy) proxy[field] = value;
      }
    }
    function sourceRowOf(el) {
      const viewRow = nearestViewRow(el);
      if (!viewRow) return el.closest("[item]");
      const src = viewRow._sapEachItem && viewRow._sapEachItem.$el;
      return src && src.nodeType === 1 && src.hasAttribute("item") ? src : null;
    }
    function moveStep(el, dir) {
      const row = sourceRowOf(el);
      if (!row) return;
      if (!mayWriteRecord(row) || !mayWriteRecord(row.parentElement)) return;
      const siblings = rowsOf(row.parentElement);
      const i = siblings.indexOf(row);
      if (dir === "up" && i > 0) runtime2.placeBefore(row, siblings[i - 1]);
      else if (dir === "down" && i < siblings.length - 1) runtime2.placeBefore(siblings[i + 1], row);
    }
    function resolveSortList(el, value, appRec) {
      if (value) return resolveListEl(appRec.root, el, value);
      let cur = el;
      while (cur) {
        if (cur.hasAttribute && cur.hasAttribute("items")) return cur;
        cur = cur.parentElement;
      }
      const scopeEl = nearestScopeEl(el) || appRec.root;
      const lists = [];
      walkOwned(scopeEl, (e) => {
        if (e.hasAttribute("items")) lists.push(e);
      });
      return lists[0] || null;
    }
    function cmp(a, b) {
      const ea = a == null || a === "";
      const eb = b == null || b === "";
      if (ea && eb) return 0;
      if (ea) return 1;
      if (eb) return -1;
      const na = Number(a), nb = Number(b);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
      return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
    }
    function runSort(el, field, value, appRec) {
      const listEl = resolveSortList(el, value, appRec);
      if (!listEl) {
        appRec.diag.error("E17", el, { attr: "sort:" + field, problem: `no items list resolvable for sort:${field}` });
        return;
      }
      if (!mayWriteRecord(listEl)) return;
      const rows2 = rowsOf(listEl);
      const valOf = (r) => r._sapScope ? r._sapScope[field] : void 0;
      const asc = [...rows2].sort((a, b) => cmp(valOf(a), valOf(b)));
      const isAsc = asc.every((r, i) => r === rows2[i]);
      const ordered = isAsc ? [...asc].reverse() : asc;
      for (const r of ordered) runtime2.moveInto(listEl, r);
      runtime2.schedule(appRec, "sort:" + field);
    }
    function focusFirstEditable(rowEl) {
      if (!rowEl || rowEl.hidden) return;
      const f = rowEl.querySelector("[bind]:not([type=hidden]), [contenteditable]");
      if (f && typeof f.focus === "function") f.focus();
    }
    function runAction(actionEl, appRec) {
      gateThenRun(actionEl, appRec, () => {
        const proxy = accessor.rowProxy(actionEl);
        for (const a of [...actionEl.attributes]) {
          const n2 = a.name;
          if (n2 === "trigger-remove") proxy && proxy.$remove();
          else if (n2 === "trigger-reset") {
            const own = Sap2(actionEl);
            own && own.$reset();
          } else if (n2 === "trigger-add") {
            const row = proxy && proxy.$add(a.value);
            if (row) focusFirstEditable(row.$el);
          } else if (n2 === "move:up") {
            moveStep(actionEl, "up");
            runtime2.schedule(appRec, "move:up");
          } else if (n2 === "move:down") {
            moveStep(actionEl, "down");
            runtime2.schedule(appRec, "move:down");
          } else if (n2.startsWith("move:to")) proxy && proxy.$move(a.value);
          else if (n2.startsWith("sort:")) runSort(actionEl, n2.slice(5), a.value, appRec);
        }
        if ([...actionEl.attributes].some((a) => a.name.startsWith("set:"))) runSet(actionEl, appRec);
      });
    }
    function onClick(e) {
      const t = e.target;
      if (!t || t.nodeType !== 1) return;
      const appRec = runtime2.appFor(t);
      if (!appRec) return;
      const actionEl = findActionEl(t, appRec.root);
      if (!actionEl) return;
      runAction(actionEl, appRec);
    }
    function clearControl(c) {
      const cr = carrierFor(c);
      const def = c.getAttribute("default");
      if (cr.kind === "checkbox") cr.write(def === "" || def === "true");
      else cr.write(def != null ? def : "");
    }
    function addFromForm(formEl, appRec, listName) {
      const proxy = accessor.rowProxy(formEl);
      if (!proxy) return;
      const newRow = proxy.$add(listName);
      if (!newRow) return;
      const composers = [];
      walkOwned(formEl, (el) => {
        if (isBindControl(el)) composers.push(el);
      });
      for (const c of composers) {
        if (c.type === "radio" && !c.checked) continue;
        const field = c.getAttribute("bind");
        const target = ownedBind(newRow.$el, field);
        if (target) carrierFor(target).write(carrierFor(c).read());
        else if (ownsField(newRow.$el, field)) newRow[field] = carrierFor(c).read();
      }
      composers.forEach(clearControl);
      if (composers.length) {
        if (typeof composers[0].focus === "function") composers[0].focus();
      } else {
        focusFirstEditable(newRow.$el);
      }
    }
    function onSubmit(e) {
      const form = e.target;
      if (!form || !form.hasAttribute || !form.hasAttribute("trigger-add")) return;
      const appRec = runtime2.appFor(form);
      if (!appRec) return;
      e.preventDefault();
      gateThenRun(form, appRec, () => addFromForm(form, appRec, form.getAttribute("trigger-add")));
    }
    function onDialogClose(e) {
      const dlg = e.target;
      if (!dlg || dlg.tagName !== "DIALOG" || !dlg.hasAttribute("detail")) return;
      if (dlg._sapEngineClose) {
        dlg._sapEngineClose = false;
        return;
      }
      if (dlg.open) return;
      const m = /^[\w.]+\s+by\s+state\.(\w+)\s*$/.exec(dlg.getAttribute("detail") || "");
      const appRec = runtime2.appFor(dlg);
      if (!m || !appRec) return;
      const own = parseStateDecl(dlg.getAttribute("state") || "").find((d) => d.name === m[1]);
      if (own) {
        if (!mayWriteRecord(dlg, { transient: own.transient })) return;
        if (own.transient) writeTransient(dlg, own, "");
        else writeDeclared(dlg, own, "");
        runtime2.schedule(appRec, "close");
        return;
      }
      const proxy = Sap2(dlg.parentElement);
      if (proxy && proxy[m[1]] !== "") proxy[m[1]] = "";
    }
    function routeInput(t, appRec) {
      const composer = t.hasAttribute("bind") && isComposer(t);
      if (!composer && (t._sapViewBind === "host" || t._sapViewBind === "from") && t.hasAttribute("bind")) {
        const proxy = Sap2(t);
        if (proxy) proxy[t.getAttribute("bind")] = carrierFor(t).read();
        if (t._sapViewBind === "host" && !transientBind(t)) carrierFor(t).mirror();
        return true;
      }
      if (!composer && t.hasAttribute("bind") && nearestViewRow(t)) {
        const own = nearestPlainScope(t);
        if (own && !own._sapEachRow) return false;
        const field = t.getAttribute("bind");
        const target = t._sapViewBind ? accessor.writeTargetFor(t, field) : null;
        if (target) target[field] = carrierFor(t).read();
        return true;
      }
      const detailEl = isInsideDetail(t);
      if (detailEl && detailEl._sapDetailRow && t.hasAttribute("bind") && !composer) {
        const row = detailEl._sapDetailRow;
        const field = t.getAttribute("bind");
        const src = ownedBind(row, field);
        if (src && src !== t) {
          if (!mayWriteRecord(src)) return true;
          carrierFor(src).write(carrierFor(t).read());
          return true;
        }
        if (!src && parseStateDecl(row.getAttribute("state") || "").some((d) => d.name === field)) {
          accessor.writeField(row, appRec, field, carrierFor(t).read());
          return true;
        }
      }
      return false;
    }
    function install(doc = document) {
      doc.addEventListener("click", onClick);
      doc.addEventListener("submit", onSubmit);
      doc.addEventListener("close", onDialogClose, true);
    }
    return { install, routeInput };
  }

  // src/input.js
  function createInput(runtime2) {
    const routers = [];
    function onInput(e) {
      const t = e.target;
      if (!t || t.nodeType !== 1) return;
      const appRec = runtime2.appFor(t);
      if (!appRec) return;
      if (t.hasAttribute("persist") && !regionSkipsSave(t) && mayWriteRecord(t)) serializeControlToAttributes(t);
      for (const route of routers) if (route(t, appRec)) return;
      runtime2.schedule(appRec, e.type + " " + (t.id || t.tagName.toLowerCase()));
    }
    function onReset(e) {
      const form = e.target;
      const appRec = runtime2.appFor(form);
      if (!appRec) return;
      if (![...form.querySelectorAll("[bind]:not([use])")].every((c) => mayWriteRecord(c))) return;
      setTimeout(() => {
        form.querySelectorAll("[bind]:not([use])").forEach((c) => {
          c.dispatchEvent(new Event("input", { bubbles: true }));
          c.dispatchEvent(new Event("change", { bubbles: true }));
        });
        runtime2.schedule(appRec, "reset");
      }, 0);
    }
    function onToggle(e) {
      const appRec = runtime2.appFor(e.target);
      if (appRec) runtime2.schedule(appRec, "toggle");
    }
    function onSorted(e) {
      const d = e.detail || {};
      for (const el of [d.from, d.to, e.target]) {
        if (!el || el.nodeType !== 1) continue;
        const appRec = runtime2.appFor(el);
        if (appRec) runtime2.schedule(appRec, "sorted");
      }
    }
    function onKeydown(e) {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      const t = e.target;
      if (!t || t.nodeType !== 1 || t.tagName !== "INPUT") return;
      if (!t.hasAttribute("bind") || !t.hasAttribute("step")) return;
      const type = (t.getAttribute("type") || "text").toLowerCase();
      if (type !== "text" && type !== "tel" && type !== "search") return;
      const appRec = runtime2.appFor(t);
      if (!appRec) return;
      if (!mayWriteRecord(t)) return;
      e.preventDefault();
      const step = num(t.getAttribute("step")) || 1;
      const dir = e.key === "ArrowUp" ? 1 : -1;
      let next = num(t.value) + step * (e.shiftKey ? 10 : 1) * dir;
      const min2 = t.getAttribute("min"), max2 = t.getAttribute("max");
      if (min2 !== null && min2 !== "" && next < num(min2)) next = num(min2);
      if (max2 !== null && max2 !== "" && next > num(max2)) next = num(max2);
      carrierFor(t).write(String(Number(next.toFixed(2))));
    }
    function install(doc = document) {
      doc.addEventListener("reset", onReset);
      doc.addEventListener("toggle", onToggle, true);
      doc.addEventListener("input", onInput);
      doc.addEventListener("change", onInput);
      doc.addEventListener("clay:sorted", onSorted);
      doc.addEventListener("keydown", onKeydown);
    }
    return { install, addRouter: (fn) => routers.push(fn) };
  }

  // src/teach.js
  function teachForAttr(name) {
    const n2 = name.toLowerCase();
    if (/^x-text$|^x-html$/.test(n2)) return `use text="state.x" (Sap paints text only)`;
    if (/^x-show$|^v-show$|^v-if$/.test(n2)) return `use show="expr" (toggles native hidden)`;
    if (/^x-model$|^v-model$/.test(n2)) return `use bind="field"`;
    if (/^@|^x-on:|^v-on:|^on:/.test(n2)) return `use native onclick + Sap(this) (no event directive)`;
    if (/^:|^x-bind:class$|^v-bind:class$/.test(n2)) return `use class:NAME="expr" or attr:NAME="expr"`;
    if (/^x-for$|^v-for$/.test(n2)) return `use items="name" on the container and item template on the row`;
    if (/^x-data$/.test(n2)) return `declare state with state= / bind / items (no JS state object)`;
    if (/^x-init$/.test(n2)) return `use a <script> or onclick + Sap(this)`;
    if (/^bind:/.test(n2)) return `use bind="field" on a control; bind:FIELD gives a value to a widget on an element with use`;
    if (/^x-/.test(n2) || /^v-/.test(n2)) return `this is a foreign-dialect attribute; Sap has no x-/v- attributes`;
    return null;
  }

  // src/debug-full.js
  function exprSources(root) {
    const out = [];
    const scan = (el) => {
      for (const a of el.attributes) {
        const n2 = a.name;
        if (n2.startsWith("calc:") || n2 === "text" || n2.startsWith("text:") || n2 === "show" || n2.startsWith("attr:") || n2.startsWith("class:") || n2.startsWith("css:") || n2 === "effect" || n2 === "invalid" || n2.startsWith("set:") || n2 === "detail" || n2.startsWith("from:") || n2.startsWith("mount:") || n2.startsWith("with:")) out.push({ el, attr: n2, src: a.value });
        else if ((n2.startsWith("bind:") || n2 === "bind") && el.hasAttribute("use")) out.push({ el, attr: n2, src: "state." + a.value });
      }
    };
    scan(root);
    for (const el of root.querySelectorAll("*")) scan(el);
    return out;
  }
  function addFullDebug(runtime2) {
    function resolveEl(elOrSel) {
      if (!elOrSel) return null;
      if (typeof elOrSel === "string") return document.querySelector(elOrSel);
      return elOrSel.nodeType === 1 ? elOrSel : null;
    }
    function why(elOrSel, field) {
      const el = resolveEl(elOrSel);
      if (!el) {
        console.warn("sap why: element not found");
        return null;
      }
      const lines = [`sap why <${el.tagName.toLowerCase()}> \u2014 ${cssPath(el)}`];
      const sapAttrs = [...el.attributes].filter((a) => /^(bind|text|show|effect|invalid|detail|calc:|text:|attr:|class:|css:|set:|state|items|scope)/.test(a.name));
      for (const a of sapAttrs) lines.push(`  ${a.name}="${a.value}"`);
      let scopeEl = el;
      while (scopeEl && !scopeEl._sapScope) scopeEl = scopeEl.parentElement;
      if (scopeEl && scopeEl._sapScope) {
        const snap = scopeEl._sapScope;
        const keys = field ? [field] : Object.keys(snap);
        lines.push("  reads:");
        for (const k of keys) {
          const v = snap[k];
          if (typeof v === "function") continue;
          lines.push(`    ${k} = ${JSON.stringify(Array.isArray(v) ? `[${v.length} rows]` : v)}`);
        }
      }
      lines.push("  serialization: textContent and value/checked attributes save with the file; reads live from properties");
      console.log(lines.join("\n"));
      return null;
    }
    function doctor() {
      const findings = [];
      let checks = 0;
      for (const app of runtime2.apps()) {
        const root = app.root;
        const label = rootLabel(root);
        checks++;
        const d2 = new Diagnostics(app.name);
        lintApp(root, d2);
        for (const e2 of d2.errors) findings.push({ code: e2.code, severity: "error", message: `${label}: ${e2.code} ${e2.slug} at ${e2.el}` });
        for (const w2 of d2.warnings) findings.push({ code: w2.code, severity: "warn", message: `${label}: ${w2.code} ${w2.slug} at ${w2.el}` });
        checks++;
        runPass(app, { trigger: "doctor-dryrun" });
        const w = app._stats ? app._stats.writes : 0;
        if (w > 0) findings.push({ code: "W30", severity: "warn", message: `${label}: dry recompute wrote ${w} cells on a quiet page; an element is stale or non-idempotent` });
        checks++;
        const srcs = exprSources(root).map((s) => s.src).join(" \0 ");
        const decls = [];
        for (const el of [root, ...root.querySelectorAll("[state]:not(template)")]) {
          for (const d of parseStateDecl(el.getAttribute("state") || "")) decls.push(d.name);
        }
        for (const name of decls) {
          const re = new RegExp(`(state|item)\\.${name}\\b`);
          if (!re.test(srcs)) findings.push({ code: "I33", severity: "info", message: `${label}: field "${name}" is declared but read nowhere (dead state)` });
        }
        checks++;
        const ids = /* @__PURE__ */ new Map();
        for (const el of root.querySelectorAll("[id]")) ids.set(el.id, (ids.get(el.id) || 0) + 1);
        for (const [id, n2] of ids) if (n2 > 1) findings.push({ code: "W32", severity: "warn", message: `${label}: duplicate id "${id}" (${n2} elements) \u2014 clone/edit collision` });
        checks++;
        for (const s of exprSources(root)) {
          if (s.src.length > 120) findings.push({ code: "I33", severity: "info", message: `${label}: ${s.attr} expression is ${s.src.length} chars; consider a calc: field` });
        }
        checks++;
        for (const el of root.querySelectorAll("[text], [text\\:num]")) {
          const t = el.textContent || "";
          if (/\.\d{5,}/.test(t)) findings.push({ code: "I33", severity: "info", message: `${label}: ${cssPath(el)} paints >4 decimals; consider text:FMT` });
        }
      }
      const e = findings.filter((f) => f.severity === "error").length;
      const wn = findings.filter((f) => f.severity === "warn").length;
      const i = findings.filter((f) => f.severity === "info").length;
      const ms = 0;
      console.log(`sap doctor \xB7 ${runtime2.apps().map((a) => rootLabel(a.root)).join(", ")} \xB7 errors ${e} \xB7 warnings ${wn} \xB7 info ${i} \xB7 ${checks} checks \xB7 ${ms}ms`);
      for (const f of findings) {
        const fn = f.severity === "error" ? console.error : f.severity === "warn" ? console.warn : console.info;
        fn(`  ${f.severity === "error" ? "\u2717" : f.severity === "warn" ? "\u26A0" : "\xB7"} ${f.message}`);
      }
      return findings;
    }
    return { why, doctor };
  }

  // src/features/detail.js
  function resolvePathValue(path, ctx) {
    const segs = String(path).split(".");
    const walk = (o2) => {
      for (const s of segs) {
        if (o2 == null) return void 0;
        o2 = Array.isArray(o2) ? o2.flatMap((r) => r && r[s] != null ? r[s] : []) : o2[s];
      }
      return o2;
    };
    const o = walk(ctx.state);
    return o === void 0 ? walk(ctx.root) : o;
  }
  function emptyAtRest(pass, el, parentObj, ctx) {
    if (pass.trigger !== "rest") {
      if (el._sapDetailHeld) pass.restless = true;
      return;
    }
    for (const row of el.querySelectorAll("[each] > [sap-drawn]")) row.remove();
    el._sapEmptied = true;
    const blank = {};
    const dctx = { root: ctx.root, state: parentObj, item: blank, ownerEl: el, projection: true };
    pass.collectEl(el, planOf(el), dctx);
    pass.walkScope(el, blank, dctx);
  }
  function resolveDetail(pass, el, parentObj, ctx) {
    el._sapScope = parentObj;
    const spec = el.getAttribute("detail") || "";
    const m = /^([\w.]+)\s+by\s+(.+)$/.exec(spec);
    if (!m) {
      el.hidden = true;
      el._sapDetailRow = null;
      return;
    }
    const listPath = m[1];
    const keyExpr = m[2].trim();
    const arr = resolvePathValue(listPath, ctx);
    let keyVal;
    try {
      keyVal = run(compile(keyExpr), { state: parentObj, item: ctx.item, el, root: ctx.root });
    } catch {
      keyVal = void 0;
    }
    const row = Array.isArray(arr) && keyVal != null ? arr.find((r) => r && typeof r === "object" && r.$el && String(r.$key) === String(keyVal)) : null;
    el._sapDetailRow = row ? row.$el : null;
    if (row) el._sapDetailHeld = true;
    if (row) forgetRow(row.$el);
    if (el.tagName === "DIALOG" && pass.trigger === "rest") {
      el.removeAttribute("open");
      if (!row) return emptyAtRest(pass, el, parentObj, ctx);
    } else if (el.tagName === "DIALOG") {
      const k = row ? String(row.$key) : null;
      if (k !== el._sapDetailKey) {
        el._sapDetailKey = k;
        el._sapDismissed = false;
      }
      if (!row) {
        el._sapOpenedFor = null;
        if (el.open && typeof el.close === "function") {
          el._sapEngineClose = true;
          el.close();
        }
        return emptyAtRest(pass, el, parentObj, ctx);
      }
      if (el.open) {
        el._sapOpenedFor = k;
      } else {
        if (el._sapOpenedFor === k) el._sapDismissed = true;
        el._sapOpenedFor = null;
        if (!el._sapDismissed && el.isConnected && typeof el.showModal === "function") {
          if (el.hidden) el.hidden = false;
          el.showModal();
          el._sapOpenedFor = k;
        }
      }
    } else {
      if (!row) {
        if (!el.hidden) el.hidden = true;
        return emptyAtRest(pass, el, parentObj, ctx);
      }
      if (el.hidden) el.hidden = false;
    }
    drainPlans();
    const dctx = { root: ctx.root, state: parentObj, item: row, ownerEl: row.$el, projection: true };
    pass.collectEl(el, planOf(el), dctx);
    pass.walkScope(el, row, dctx);
  }
  var detailFeature = {
    name: "detail",
    order: 10,
    begin(pass) {
      pass.deferredDetails = [];
    },
    boundary: {
      detail(pass, el, plan, parentObj, ctx) {
        for (const d of parseStateDecl(el.getAttribute("state") || "")) {
          if (!Object.prototype.hasOwnProperty.call(parentObj, d.name)) parentObj[d.name] = isPresenceDecl(el, d) ? el.hasAttribute(d.attr) : pass.resolveDefault(el, d);
        }
        pass.deferredDetails.push({ el, parentObj, ctx });
      }
    },
    afterIntake(pass) {
      for (let i = 0; i < pass.deferredDetails.length; i++) {
        const { el, parentObj, ctx } = pass.deferredDetails[i];
        resolveDetail(pass, el, parentObj, ctx);
      }
    }
  };

  // src/features/calc.js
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
  function outerCalcGroup(groups, owner, field) {
    for (let o = Object.getPrototypeOf(owner); o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
      const g = groups.get(o);
      if (g && g.names.has(field)) return g;
      if (Object.prototype.hasOwnProperty.call(o, field)) return null;
    }
    return null;
  }
  function orderGroups(groups) {
    const list = [...groups.values()].sort((a, b) => depth(b.ownerEl) - depth(a.ownerEl));
    const needs = /* @__PURE__ */ new Map();
    for (const [owner, g] of groups) {
      for (const c of g.list) {
        const need = (src) => src && src !== g && (needs.get(g) || needs.set(g, /* @__PURE__ */ new Set()).get(g)).add(src);
        const around = c.ctx && c.ctx.state !== owner ? c.ctx.state : null;
        for (const dep of c.entry.deps.state) {
          if (!c.input && g.names.has(dep)) continue;
          const here = around && groups.get(around);
          need(outerCalcGroup(groups, owner, dep) || (here && here.names.has(dep) ? here : around && outerCalcGroup(groups, around, dep)));
        }
        if (c.input && c.ctx.item) {
          const row = groups.get(c.ctx.item);
          if (row && [...c.entry.deps.item].some((d) => row.names.has(d))) need(row);
        }
      }
    }
    if (!needs.size) return list;
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    const visit = (g) => {
      if (seen.has(g)) return;
      seen.add(g);
      for (const d of needs.get(g) || []) visit(d);
      out.push(g);
    };
    for (const g of list) visit(g);
    return out;
  }
  var calcFeature = {
    name: "calc",
    order: 20,
    begin(pass) {
      pass.calcs = [];
    },
    collect(pass, el, plan, ctx) {
      if (!plan.calcs) return false;
      const owner = ctx.owner || ctx.drawn && ctx.state || ctx.item || ctx.state;
      if (ctx.view && (ctx.owner || ctx.drawn)) for (const def of plan.calcs) owner[def.name] = void 0;
      for (const def of plan.calcs) pass.calcs.push({ owner, ownerEl: ctx.ownerEl, name: def.name, entry: def.entry, def, el, ctx });
    },
    compute(pass) {
      const app = pass.app;
      const groups = /* @__PURE__ */ new Map();
      for (const c of pass.calcs) {
        let g = groups.get(c.owner);
        if (!g) {
          g = { ownerEl: c.ownerEl, list: [], names: /* @__PURE__ */ new Set() };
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
            c.owner[c.name] = void 0;
            app.diag.error("E24", c.el, { attr: c.attr || "calc:" + c.name, expr: c.entry.src, problem: String(err.message) });
            setBeacon(c.el, err.sapCode || "E24");
          }
        }
      }
      pass.calcsDone = true;
      pass.stats.calcs = pass.calcs.length;
      pass.stats.lists = groups.size;
    }
  };

  // src/features/each.js
  function placeAfter(parent, node, ref) {
    const before = ref.nextSibling;
    if (node.isConnected && parent.moveBefore) {
      try {
        parent.moveBefore(node, before);
        return;
      } catch {
      }
    }
    parent.insertBefore(node, before);
  }
  function drawnElFor(root, el, stateObj) {
    for (let cur = el.parentElement; cur; cur = cur.parentElement) {
      if (cur._sapScope === stateObj && !cur.hasAttribute("detail")) return cur;
      if (cur.hasAttribute("sap")) return cur;
    }
    return root;
  }
  function reconcileEach(pass, el, ctx) {
    const app = pass.app;
    el._sapDrawnEl = drawnElFor(pass.root, el, ctx.state);
    let tmpl = null;
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (c.tagName === "TEMPLATE") {
      tmpl = c;
      break;
    }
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
    const kept3 = rowProblem(pass, source, named);
    if (kept3) {
      app.diag.error("E61", el, {
        attr: named ? "use" : "each",
        expr: named || void 0,
        problem: `${kept3}; rows of each are drawn again from their template, so a value kept in a row is never saved`,
        fix: "mark the field :transient, or keep the value on the record"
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
    const seen = /* @__PURE__ */ new Set();
    for (const item of list) {
      let k;
      try {
        k = runWith(keyEntry, ctx.state, item, el, ctx.root);
      } catch {
        k = void 0;
      }
      const ks = k == null ? "" : String(k);
      if (ks === "" || seen.has(ks)) {
        app.diag.error("E41", el, {
          attr: "key",
          expr: keyEntry.src,
          problem: ks === "" ? "an item has no key; the list keeps its last good rows" : `duplicate key "${ks}"; the list keeps its last good rows`
        });
        return 0;
      }
      seen.add(ks);
      keys.push(ks);
    }
    let changes = 0;
    const fp = fingerprint(pass, source);
    if (!el._sapEach) {
      const saved = /* @__PURE__ */ new Map();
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
    if (named) {
      const sig = fingerprint(pass, source) + " " + (rowState || "");
      if (el._sapEachSig !== void 0 && el._sapEachSig !== sig && el._sapEach) {
        for (const rowEl of el._sapEach.values()) if (rowEl.parentElement === el) {
          rowEl.remove();
          changes++;
        }
        el._sapEach = null;
      }
      el._sapEachSig = sig;
    }
    const prev = el._sapEach || /* @__PURE__ */ new Map();
    const next = /* @__PURE__ */ new Map();
    let after = named ? null : tmpl;
    keys.forEach((k, i) => {
      let rowEl = prev.get(k);
      if (rowEl && (rowEl.getAttribute("sap-drawn") !== fp || blueprint.firstElementChild && !rowEl.firstElementChild)) rowEl = null;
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
    drainPlans();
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
  var eachFeature = {
    name: "each",
    order: 30,
    begin(pass) {
      pass.eachList = [];
    },
    boundary: {
      each(pass, el, plan, scopeObj, ctx) {
        pass.collectEl(el, plan, ctx);
        pass.eachList.push({ el, ctx });
      }
    },
    // Index loop: a nested each inside a row is pushed while the outer one is processed.
    reconcile(pass) {
      let changes = 0;
      for (let i = 0; i < pass.eachList.length; i++) changes += reconcileEach(pass, pass.eachList[i].el, pass.eachList[i].ctx);
      return changes;
    }
  };

  // src/at-rest.js
  var CHOICE = /^(checkbox|radio)$/;
  function firstEnabled(el) {
    return [...el.options].findIndex((o) => !o.disabled && !(o.parentElement && o.parentElement.localName === "optgroup" && o.parentElement.disabled));
  }
  function controlAtRest(el) {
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
  var KEPT = '[sap-ignore],template,[template],[cms-template],[clay~="freeze"],[freeze],[save-freeze]';
  var kept2 = (el) => !!el.closest(KEPT) || !!insideClosedBoundary(el);
  function blankControl(el) {
    if (el.localName === "textarea") el.textContent = "";
    for (const a of ["value", "checked", "data-value"]) el.removeAttribute(a);
    for (const o of el.querySelectorAll("option[selected]")) o.removeAttribute("selected");
  }
  function paintRoot(root, lint) {
    const diag = new Diagnostics("at-rest", true);
    if (lint && !lintApp(root, diag)) return;
    for (const el of root.querySelectorAll("[bind]")) if (!kept2(el) && transientBind(el)) resetControl(el);
    for (const ta of root.querySelectorAll("textarea[data-value]")) if (!kept2(ta)) rehydrateControlFromAttributes(ta);
    withCopyKeys(() => runPass({ root, name: "at-rest", diag, _state: null, _stats: null, _passes: 0, _changes: false }, { trigger: "rest" }));
    for (const panel of root.querySelectorAll("[detail]")) {
      if (!panel._sapEmptied) continue;
      for (const el of panel.querySelectorAll("[bind]")) {
        if (isBindControl(el) && !isComposer(el) && !kept2(el) && el.parentElement.closest("[detail], [scope], [use]") === panel) blankControl(el);
      }
    }
    for (const el of root.querySelectorAll("[sap-error]")) {
      if (kept2(el)) continue;
      if ([...el.attributes].some((a) => a.name === "text" || a.name.startsWith("text:"))) el.textContent = "";
      el.removeAttribute("sap-error");
    }
    for (const ta of root.querySelectorAll("textarea[data-value]")) {
      if (!kept2(ta)) finalizeControlForSave(ta, { value: ta.getAttribute("data-value") });
    }
  }
  function paintAtRest(target) {
    const roots = target.matches && target.matches("[sap]") ? [target] : [...target.querySelectorAll("[sap]")];
    for (const root of roots) if (!insideClosedBoundary(root)) paintRoot(root, true);
    return target;
  }
  var restless = /* @__PURE__ */ new Set();
  var unhook = null;
  var waiting = null;
  function transform(clone) {
    for (const a of restless) if (!a.root.isConnected) restless.delete(a);
    if (!restless.size) return;
    if (clone.matches && clone.matches("[sap]")) return void paintRoot(clone, false);
    const live2 = [...document.querySelectorAll("[sap]")];
    const copies = [...clone.querySelectorAll("[sap]")];
    if (live2.length !== copies.length) return void paintAtRest(clone);
    for (const app of restless) {
      const copy = copies[live2.indexOf(app.root)];
      if (copy && !insideClosedBoundary(copy)) paintRoot(copy, false);
    }
  }
  function hook() {
    if (unhook) return true;
    const add = capability("addDocumentTransform");
    if (typeof add !== "function") return false;
    const off = add(transform, { signal: new AbortController().signal });
    unhook = typeof off === "function" ? off : () => {
    };
    return true;
  }
  function hookLater() {
    if (waiting || typeof document === "undefined") return;
    const names = [...MODE_CHANGED, ...PLATFORM_READY];
    const retry = () => {
      if (hook()) stopWaiting();
    };
    waiting = () => names.forEach((n2) => document.removeEventListener(n2, retry));
    names.forEach((n2) => document.addEventListener(n2, retry));
  }
  function stopWaiting() {
    if (waiting) waiting();
    waiting = null;
  }
  function noteRest(app, isRestless) {
    if (isRestless) restless.add(app);
    else restless.delete(app);
    if (!hook()) hookLater();
  }
  function forgetRest() {
    restless.clear();
    stopWaiting();
    if (unhook) unhook();
    unhook = null;
  }

  // src/features/effect.js
  function runEffect(e, app) {
    try {
      runWith(e.def.entry, e.ctx.state, e.ctx.item, e.el, e.ctx.root);
      clearBeacon(e.el);
    } catch (err) {
      app.diag.error("E24", e.el, { attr: "effect", expr: e.def.entry && e.def.entry.src, problem: String(err.message) });
      setBeacon(e.el, "E24");
    }
  }
  var effectFeature = {
    name: "effect",
    order: 40,
    begin(pass) {
      pass.effects = [];
    },
    collect(pass, el, plan, ctx) {
      if (!plan.effects) return false;
      for (const def of plan.effects) pass.effects.push({ def, el, ctx });
    },
    afterPaint(pass) {
      for (const e of pass.effects) if (pass.trigger !== "rest" || !kept2(e.el)) runEffect(e, pass.app);
    }
  };

  // src/features/validation.js
  function runInvalid(iv) {
    let msg = "";
    try {
      const v = runWith(iv.def.entry, iv.ctx.state, iv.ctx.item, iv.el, iv.ctx.root);
      msg = typeof v === "string" ? v : "";
    } catch {
      msg = "";
    }
    if (typeof iv.el.setCustomValidity === "function") iv.el.setCustomValidity(msg);
  }
  var validationFeature = {
    name: "validation",
    order: 50,
    begin(pass) {
      pass.invalids = [];
    },
    collect(pass, el, plan, ctx) {
      if (!plan.invalids) return false;
      for (const def of plan.invalids) pass.invalids.push({ def, el, ctx });
    },
    afterPaint(pass) {
      for (const iv of pass.invalids) runInvalid(iv);
    }
  };

  // src/features/projection.js
  function applyProjection(el, v) {
    if (el === el.ownerDocument.activeElement) return 0;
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
  function unsaved(el) {
    let n2 = 0;
    const drop = (c, a) => {
      if (c.hasAttribute(a)) {
        c.removeAttribute(a);
        n2++;
      }
    };
    if (el.type === "checkbox" || el.type === "radio") drop(el, "checked");
    else if (el.tagName === "INPUT") drop(el, "value");
    else if (el.tagName === "TEXTAREA") {
      drop(el, "data-value");
      if (el.firstChild) {
        el.textContent = "";
        n2++;
      }
    }
    for (const o of el.querySelectorAll("option")) drop(o, "selected");
    return n2;
  }
  var projectionFeature = {
    name: "projection",
    order: 60,
    collect(pass, el, plan, ctx) {
      if (ctx.drawn && plan.bind != null && !isComposer(el)) {
        if (el._sapViewBind === "from" && ctx.ownerEl && ctx.ownerEl.hasAttribute("from:" + plan.bind)) return;
        el._sapViewBind = "host";
        pass.paints.push({ def: { kind: "projection", field: plan.bind, from: "host" }, el, ctx });
        return;
      }
      if (!(plan.bind != null && (ctx.view && !ctx.owner || ctx.projection) && !isComposer(el))) return false;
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
          attr: "bind",
          expr: field,
          problem: `bind="${field}" inside an each row matches no field of the row's record or of the scope the row is drawn in`,
          fix: "bind a field the record owns (bind, state= or items= on the [item]), or declare it with state= where the list is drawn"
        });
      }
    },
    paintKinds: {
      projection(p, app) {
        const def = p.def;
        if (def.from === "host") {
          const held = holderOf(p.ctx.ownerEl, app.root, def.field);
          if (held && held.from) return applyProjection(p.el, held.from.value) + unsaved(p.el);
          if (held && held.input) return applyProjection(p.el, held.el._sapScope ? held.el._sapScope[def.field] : "") + (transientBind(p.el) ? unsaved(p.el) : keepSaved(p.el));
          if (!held) {
            p.el._sapViewBind = null;
            app.diag.error("E43", p.el, {
              attr: "bind",
              expr: def.field,
              problem: `bind="${def.field}" inside a drawn template matches no field of the template or of the scopes around it`,
              fix: "declare it in the template's state=, or with state= on a scope around the element that uses it"
            });
            return 0;
          }
          p.el._sapViewBind = "host";
          const v = held.control ? readControl(held.control, kindOf(held.control)) : held.decl.transient ? readTransient(held.el, held.decl) : readDeclared(held.el, held.decl);
          return applyProjection(p.el, v) + keepSaved(p.el);
        }
        if (def.from === "drawn") {
          const s = def.field in p.ctx.state ? p.ctx.state : p.ctx.root;
          return applyProjection(p.el, s[def.field]);
        }
        return applyProjection(p.el, p.ctx.item ? p.ctx.item[def.field] : "");
      }
    }
  };

  // src/features/rest.js
  var restFeature = {
    name: "rest",
    order: 46,
    begin(pass) {
      pass.restless = false;
    },
    collect(pass, el, plan) {
      if (pass.restless || pass.trigger === "rest") return false;
      if (el._sapTransient) {
        for (const d of isUseHost(el) ? declsOf(el) : plan.decls || []) {
          if (d.transient && d.name in el._sapTransient && !sameValue(el._sapTransient[d.name], parseTyped(defaultRaw(d), d.type))) pass.restless = true;
        }
      }
      if (plan.bind != null && !controlAtRest(el) && transientBind(el)) pass.restless = true;
      return false;
    },
    afterPaint(pass) {
      if (pass.trigger !== "rest") noteRest(pass.app, pass.restless);
    }
  };

  // src/features/index.js
  function registerFullFeatures() {
    for (const f of [detailFeature, calcFeature, useFeature, eachFeature, effectFeature, validationFeature, projectionFeature, sourcesFeature, restFeature]) registerFeature(f);
  }

  // src/editable-text.js
  var FIELD = /^\s*(item|state|root)\.([A-Za-z_$][\w$]*)\s*$/;
  function isEditable(el) {
    if (typeof el.isContentEditable === "boolean") return el.isContentEditable;
    const host2 = el.closest("[contenteditable]");
    return !!host2 && host2.getAttribute("contenteditable") !== "false";
  }
  function editedField(el) {
    const paintEl = el && el.closest ? el.closest("[text]") : null;
    if (!paintEl || !isEditable(paintEl)) return null;
    const paint = (planOf(paintEl).paints || []).find((p) => p.kind === "text" && p.fmt == null);
    const m = paint && FIELD.exec(paint.entry.src);
    return m ? { el: paintEl, scope: m[1], name: m[2] } : null;
  }
  function createEditableText(accessor) {
    return function routeChanges(app, changes) {
      const done = /* @__PURE__ */ new Set();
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

  // src/sap.js
  registerFullFeatures();
  addLintCheck((el, halt, claimed) => {
    for (const a of el.attributes) {
      if (a.name.startsWith("bind:")) continue;
      const teach = teachForAttr(a.name);
      if (!teach) continue;
      halt("E01", el, {
        attr: a.name,
        expr: a.value,
        problem: `"${a.name}" is a foreign-dialect attribute; Sap has no ${a.name.split(/[:=]/)[0]} directive`,
        fix: teach + " \u2014 or wrap the subtree in sap-ignore if intentional"
      });
      claimed(a.name);
    }
  });
  var { Sap, mountAll, mount, runtime } = createSap({
    createAccessor,
    debugExtras: addFullDebug,
    installInput(runtime2, accessor, doc) {
      const input = createInput(runtime2);
      const actions = createActions(runtime2, accessor);
      input.addRouter(actions.routeInput);
      setChangeRouter(createEditableText(accessor));
      input.install(doc);
      actions.install(doc);
    }
  });
  Sap.sources = sources;
  Sap.mounts = mounts;
  connectSources((app, why) => runtime.schedule(app, why));
  var prune = runtime.pruneDisconnected;
  runtime.pruneDisconnected = () => {
    prune();
    stopDetached();
  };
  var baseConfig = Sap.config;
  Sap.config = (options = {}) => {
    if (options.sources) Object.assign(sources, options.sources);
    if (options.mounts) Object.assign(mounts, options.mounts);
    return baseConfig(options);
  };
  Sap.atRest = paintAtRest;
  for (const name of ["_reset", "unmount"]) {
    const base = Sap[name];
    Sap[name] = () => {
      stopAll();
      forgetRest();
      return base();
    };
  }
  var prior = typeof window !== "undefined" ? window.Sap : null;
  if (prior && prior !== Sap && typeof prior.unmount === "function") prior.unmount();
  autoMount(mountAll);
  if (typeof window !== "undefined") window.Sap = Sap;
  var sap_default = Sap;
  return __toCommonJS(sap_exports);
})();
if (typeof window !== 'undefined' && Sap && Sap.default) window.Sap = Sap.default;
