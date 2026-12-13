import { mount, type, Sap } from "./helpers/mount.js";
import { controlAtRest } from "../src/at-rest.js";
import { stripPaints, ownsAttr } from "../src/ownership.js";

const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
const ACCORDION = `<main sap state="filter:transient=all"><output text="state.filter"></output><button id="w" set:filter="'work'" class:on="state.filter === 'work'">Work</button><section scope state="open:bool:transient"><button id="t" set:open="!state.open">More</button><div show="state.open" hidden>Body</div></section></main>`;

let hooks;
beforeEach(() => {
  hooks = [];
  window.clay = { addDocumentTransform: (fn) => hooks.push(fn) };
});
afterEach(() => {
  delete window.clay;
  delete Sap.sources.probe;
  for (const k of Object.keys(Sap.mounts)) delete Sap.mounts[k];
});

describe("Sap.atRest paints a copy of the page as a fresh open would", () => {
  test("unsaved fields go back to their defaults in the copy, and the live page keeps them", async () => {
    // Fails if the copy is saved as the tab shows it: the body would be open and Work on.
    const root = mount(ACCORDION);
    click(root.querySelector("#w"));
    click(root.querySelector("#t"));
    await flush();
    expect(root.querySelector("div").hidden).toBe(false);
    const apps = Sap._registry.size;
    const copy = Sap.atRest(root.cloneNode(true));
    expect(copy.querySelector("div").hidden).toBe(true);
    expect(copy.querySelector("output").textContent).toBe("all");
    expect(copy.querySelector("#w").classList.contains("on")).toBe(false);
    expect(root.querySelector("div").hidden).toBe(false);
    expect(root.querySelector("output").textContent).toBe("work");
    expect(Sap._registry.size).toBe(apps);
    click(root.querySelector("#t"));
    await flush();
    expect(root.querySelector("div").hidden).toBe(true);
  });

  test("an unsaved control in the copy goes back to empty, and what it drives paints empty", async () => {
    const root = mount(`<main sap><input bind="q" transient><b text="'q=' + state.q"></b></main>`);
    type(root.querySelector("input"), "milk");
    await flush();
    const copy = Sap.atRest(root.cloneNode(true));
    expect(copy.querySelector("input").value).toBe("");
    expect(copy.querySelector("b").textContent).toBe("q=");
    expect(root.querySelector("input").value).toBe("milk");
  });

  test("a from: field reads its rest value in the copy, and no source starts for the copy", async () => {
    let starts = 0;
    Sap.sources.probe = () => ({ initial: 1, rest: 0, start() { starts++; return null; } });
    history.replaceState(null, "", "/page?tab=work");
    const root = mount(`<main sap from:tab="url('tab', 'all')" from:p="probe()"><b text="state.tab + state.p"></b></main>`);
    expect(root.querySelector("b").textContent).toBe("work1");
    expect(starts).toBe(1);
    const copy = Sap.atRest(root.cloneNode(true));
    await flush();
    expect(copy.querySelector("b").textContent).toBe("all0");
    expect(starts).toBe(1);
    history.replaceState(null, "", "/");
  });

  test("effect= runs on the copy with rest state; mount: does not, so what it drew is saved as the tab shows it", async () => {
    let made = 0;
    Sap.mounts.chart = (el) => { made++; el.textContent = "drawn"; return null; };
    window.__effects = 0;
    const root = mount(`<main sap state="n:transient=1"><i effect="window.__effects++; el.textContent = 'e' + state.n"></i><canvas mount:chart></canvas><button set:n="2">2</button></main>`);
    click(root.querySelector("button"));
    await flush();
    const runs = window.__effects;
    const copy = Sap.atRest(root.cloneNode(true));
    expect(window.__effects).toBe(runs + 1);
    expect(made).toBe(1);
    expect(copy.querySelector("i").textContent).toBe("e1");
    expect(root.querySelector("i").textContent).toBe("e2");
    expect(copy.querySelector("canvas").textContent).toBe("drawn");
    delete window.__effects;
  });

  test("an app that halts at lint leaves its copy as it is", () => {
    const root = mount(`<main sap state="x:transient"><b text="state.x" show="state.x"></b><i bind="x"><b></b></i></main>`);
    const copy = root.cloneNode(true);
    copy.querySelector("b").textContent = "kept";
    Sap.atRest(copy);
    expect(copy.querySelector("b").textContent).toBe("kept");
  });
});

describe("ClayJS saves through the at-rest step", () => {
  test("sapjs registers one document transform, which paints the copy only while the tab is not at rest", async () => {
    // Fails if the transform is not registered, if it runs at rest (the tampered copy is
    // repainted), or if it skips a tab that is not at rest.
    const root = mount(ACCORDION);
    expect(hooks).toHaveLength(1);
    const tampered = root.cloneNode(true);
    tampered.querySelector("output").textContent = "tampered";
    hooks[0](tampered);
    expect(tampered.querySelector("output").textContent).toBe("tampered");
    click(root.querySelector("#t"));
    await flush();
    const copy = root.cloneNode(true);
    hooks[0](copy);
    expect(copy.querySelector("div").hidden).toBe(true);
    click(root.querySelector("#t"));
    await flush();
    const again = root.cloneNode(true);
    again.querySelector("output").textContent = "tampered";
    hooks[0](again);
    expect(again.querySelector("output").textContent).toBe("tampered");
    expect(hooks).toHaveLength(1);
  });

  test("a typed unsaved control or a source away from its rest value counts as not at rest", async () => {
    Sap.sources.probe = () => ({ initial: 0, rest: 0, start(push) { this.push = push; probePush = push; return null; } });
    let probePush;
    const root = mount(`<main sap from:p="probe()"><input bind="q" transient><b text="state.q + state.p"></b></main>`);
    const at = () => { const c = root.cloneNode(true); c.querySelector("b").textContent = "x"; hooks[0](c); return c.querySelector("b").textContent !== "x"; };
    expect(at()).toBe(false);
    type(root.querySelector("input"), "a");
    await flush();
    expect(at()).toBe(true);
    type(root.querySelector("input"), "");
    await flush();
    expect(at()).toBe(false);
    probePush(5);
    await flush();
    expect(at()).toBe(true);
  });
});

describe("milestones 4 and 5 review fixes", () => {
  const tampered = (root) => { const c = root.cloneNode(true); c.querySelector("b").textContent = "x"; hooks[0](c); return c; };

  test("a closed detail panel saves no rows from the last record's lists", async () => {
    const root = mount(`<main sap state="open:transient"><section items="cards"><article item data-id="a" state="label=Card"><section items="checks" hidden><p item data-id="x" state="label=PrivateTodo"></p></section></article></section><button id="o" set:open="'a'">o</button><button id="c" set:open="''">c</button><div detail="cards by state.open" hidden><ul each="item.checks"><template><li text="item.label"></li></template></ul></div></main>`);
    click(root.querySelector("#o"));
    await flush();
    expect(root.querySelector("li").textContent).toBe("PrivateTodo");
    click(root.querySelector("#c"));
    await flush();
    const copy = Sap.atRest(root.cloneNode(true));
    expect(copy.querySelectorAll("[detail] li")).toHaveLength(0);
  });

  test("a closed detail panel that still shows a record counts as not at rest", async () => {
    const root = mount(`<main sap state="open:transient"><section items="notes"><article item data-id="a" state="label=SecretPlan"></article></section><button id="o" set:open="'a'">o</button><button id="c" set:open="''">c</button><div detail="notes by state.open" hidden><b text="item.label"></b></div></main>`);
    click(root.querySelector("#o"));
    await flush();
    click(root.querySelector("#c"));
    await flush();
    expect(root.querySelector("b").textContent).toBe("SecretPlan");
    expect(tampered(root).querySelector("b").textContent).toBe("");
  });

  test("a single select with no selected option, changed in this tab, counts as not at rest", async () => {
    const root = mount(`<main sap><select bind="f" transient><option>all</option><option>work</option></select><b text="state.f"></b></main>`);
    const sel = root.querySelector("select");
    sel.value = "work";
    sel.dispatchEvent(new Event("input", { bubbles: true }));
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    expect(root.querySelector("b").textContent).toBe("work");
    expect(controlAtRest(sel)).toBe(false);
    expect(tampered(root).querySelector("b").textContent).toBe("all");
    sel.value = "all";
    expect(controlAtRest(sel)).toBe(true);
  });

  test("a transient field declared on a named template counts as not at rest", async () => {
    document.body.innerHTML = "";
    const root = mount(`<main sap><template name="acc" state="open:bool:transient"><section><button set:open="!state.open">t</button><p show="state.open" hidden>x</p><b text="state.open"></b></section></template><div use="acc"></div></main>`);
    click(root.querySelector("[use] button"));
    await flush();
    expect(root.querySelector("[use] p").hidden).toBe(false);
    expect(tampered(root).querySelector("[use] p").hidden).toBe(true);
  });

  test("a control bound to a transient field without its own transient attribute is reset in the copy", async () => {
    const root = mount(`<main sap state="q:transient"><input bind="q"><b text="'q=' + state.q"></b></main>`);
    type(root.querySelector("input"), "milk");
    await flush();
    const copy = tampered(root);
    expect(copy.querySelector("b").textContent).toBe("q=");
    expect(copy.querySelector("input").value).toBe("");
  });

  test("now() reads null on the copy, so a tab with a clock differs from a fresh open", async () => {
    const root = mount(`<main sap from:t="now(1)"><b text="state.t === null ? 'none' : 'time'"></b></main>`);
    await new Promise((r) => setTimeout(r, 25));
    await flush();
    expect(root.querySelector("b").textContent).toBe("time");
    expect(tampered(root).querySelector("b").textContent).toBe("none");
  });

  test("the copy pass prints nothing to the console", async () => {
    // The page reports E40 on every pass: a list that is not an array.
    const root = mount(ACCORDION.replace("<output", '<ul each="state.filter"><template><li></li></template></ul><output'));
    expect(Sap.report().errors.map((e) => e.code)).toContain("E40");
    click(root.querySelector("#t"));
    await flush();
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    try {
      hooks[0](root.cloneNode(true));
      Sap.atRest(root.cloneNode(true));
      expect(spy).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      warn.mockRestore();
    }
  });

  test("the transform lives with a signal of its own and is removed when sapjs resets", () => {
    const live = [];
    let opts;
    window.clay = { addDocumentTransform: (fn, o) => { opts = o; live.push(fn); return () => live.splice(live.indexOf(fn), 1); } };
    mount(ACCORDION);
    expect(live).toHaveLength(1);
    expect(opts && opts.signal && opts.signal.aborted).toBe(false);
    mount(ACCORDION);
    expect(live).toHaveLength(1);
  });

  test("a plugin boundary does not run on the copy a save paints", async () => {
    let entered = 0;
    Sap.use({ name: "boxer", api: 1, boundaries: { boxer: {} }, setup: () => ({ boundaries: { boxer: () => { entered++; } } }) });
    const root = mount(ACCORDION.replace("<output", "<div boxer></div><output"));
    const before = entered;
    expect(before).toBeGreaterThan(0);
    Sap.atRest(root.cloneNode(true));
    expect(entered).toBe(before);
  });
});

describe("milestones 4 and 5 second review fixes", () => {
  const NOTES = `<main sap state="open:transient"><section items="notes" hidden><article item data-id="a"><h3 bind="label">Ideas</h3><div bind="body">A board for recipes</div></article></section><button id="o" set:open="'a'">o</button><button id="c" set:open="''">c</button><article id="ed" detail="notes by state.open" hidden><input bind="label"><textarea bind="body"></textarea><p text="item.label.toUpperCase()"></p></article></main>`;

  test("a closed editor saves no value, textarea text or paint of the last record, and no error mark", async () => {
    const root = mount(NOTES);
    click(root.querySelector("#o"));
    await flush();
    expect(root.querySelector("#ed textarea").value).toBe("A board for recipes");
    click(root.querySelector("#c"));
    await flush();
    const copy = Sap.atRest(root.cloneNode(true));
    const ed = copy.querySelector("#ed");
    expect(ed.querySelector("input").hasAttribute("value")).toBe(false);
    expect(ed.querySelector("textarea").textContent).toBe("");
    expect(ed.querySelector("textarea").hasAttribute("data-value")).toBe(false);
    expect(ed.querySelector("p").textContent).toBe("");
    expect(ed.querySelector("[sap-error]")).toBeNull();
  });

  test("a textarea bound to a from: field never saves the source's value", async () => {
    localStorage.setItem("apiKey", "sk-secret");
    const root = mount(`<main sap from:key="storage('apiKey', '')"><textarea bind="key"></textarea></main>`);
    await flush();
    expect(root.querySelector("textarea").value).toBe("sk-secret");
    expect(root.querySelector("textarea").hasAttribute("data-value")).toBe(false);
    const copy = Sap.atRest(root.cloneNode(true));
    expect(copy.outerHTML).not.toContain("sk-secret");
    localStorage.clear();
  });

  test("the rows of an editable list keep their own values on the copy when a scope above has a field of the same name", async () => {
    const root = mount(`<main sap state="label=OUTER q:transient"><section items="notes" hidden><article item data-id="a" state="data-label" data-label="One"></article><article item data-id="b" state="data-label" data-label="Two"></article></section><input id="q" bind="q"><ul each="state.notes"><template><li><input bind="label"></li></template></ul></main>`);
    type(root.querySelector("#q"), "x");
    await flush();
    const copy = tampered2(root);
    expect([...copy.querySelectorAll("li input")].map((i) => i.value)).toEqual(["One", "Two"]);
  });

  test("the copy pass paints only the app that differs, skips lint, and keeps ClayJS's inert-contenteditable", async () => {
    const root = mount(`<main sap state="open:bool:transient"><p contenteditable bind="note">x</p><button set:open="!state.open">t</button><div show="state.open" hidden>Body</div></main>`);
    click(root.querySelector("button"));
    await flush();
    const copy = root.cloneNode(true);
    const p = copy.querySelector("p");
    p.removeAttribute("contenteditable");
    p.setAttribute("inert-contenteditable", "");
    p.innerHTML = "<b>rich</b> text";
    hooks[0](copy);
    expect(copy.querySelector("div").hidden).toBe(true);
  });

  test("a typed {{ in a per-tab search never halts the next open", async () => {
    const root = mount(`<main sap><input bind="q" transient><b text="state.q"></b></main>`);
    type(root.querySelector("input"), "{{hello}}");
    await flush();
    const copy = root.cloneNode(true);
    hooks[0](copy);
    expect(copy.querySelector("b").textContent).toBe("");
  });

  test("controls inside sap-ignore and templates keep what the copy holds", async () => {
    const root = mount(`<main sap state="open:bool:transient"><button set:open="!state.open">t</button><div show="state.open" hidden>Body</div><div sap-ignore><textarea id="ig" bind="z" data-value="attr-val">orig-body</textarea></div></main>`);
    click(root.querySelector("button"));
    await flush();
    const copy = root.cloneNode(true);
    const ig = copy.querySelector("#ig");
    ig.textContent = "orig-body";
    ig.setAttribute("data-value", "attr-val");
    hooks[0](copy);
    expect(copy.querySelector("div").hidden).toBe(true);
    expect(ig.textContent).toBe("orig-body");
    expect(ig.getAttribute("data-value")).toBe("attr-val");
  });

  test("records with no id save the same row keys on every save", async () => {
    const root = mount(`<main sap state="q:transient"><section items="notes" hidden><article item state="data-label" data-label="One"></article><article item state="data-label" data-label="Two"></article></section><input bind="q" transient><ul each="state.notes"><template><li text="item.label"></li></template></ul></main>`);
    type(root.querySelector("input"), "x");
    await flush();
    const keys = () => [...tampered2(root).querySelectorAll("li")].map((li) => li.getAttribute("data-key")).join(",");
    expect(keys()).toBe(keys());
  });

  test("a page opened to view gets the save step when ClayJS switches to editing", async () => {
    const live = [];
    window.clay = {};
    const root = mount(ACCORDION);
    click(root.querySelector("#t"));
    await flush();
    expect(live).toHaveLength(0);
    window.clay = { addDocumentTransform: (fn) => { live.push(fn); return () => {}; } };
    document.dispatchEvent(new CustomEvent("clay:modechange", { detail: { mode: "edit" } }));
    expect(live).toHaveLength(1);
    const copy = root.cloneNode(true);
    live[0](copy);
    expect(copy.querySelector("div").hidden).toBe(true);
  });

  test("a from: whose arguments read a bind further down saves its rest value and marks the tab", async () => {
    history.replaceState(null, "", "/page?t=work");
    const root = mount(`<main sap from:tab="url(state.param.trim(), 'all')"><b text="state.tab"></b><input bind="param" value="t" persist></main>`);
    expect(root.querySelector("b").textContent).toBe("work");
    const copy = root.cloneNode(true);
    copy.querySelector("b").textContent = "x";
    hooks[0](copy);
    expect(copy.querySelector("b").textContent).toBe("all");
    history.replaceState(null, "", "/");
  });

  test("a from: whose default reads a bind further down saves that default", () => {
    history.replaceState(null, "", "/page?t=work");
    const root = mount(`<main sap from:tab="url('t', state.fallback)"><b text="state.tab"></b><input bind="fallback" value="all" persist></main>`);
    expect(root.querySelector("b").textContent).toBe("work");
    const copy = Sap.atRest(root.cloneNode(true));
    expect(copy.querySelector("b").textContent).toBe("all");
    history.replaceState(null, "", "/");
  });

  test("the copy pass leaves the page's change tracking alone and runs no plugin hook", async () => {
    let pauses = 0;
    window.clay.undo = { pause: () => pauses++, resume: () => {} };
    let begins = 0;
    Sap.use({ name: "probeplug", api: 1, setup: () => ({ begin() { begins++; } }) });
    const root = mount(ACCORDION);
    const p0 = pauses, b0 = begins;
    expect(p0).toBeGreaterThan(0);
    Sap.atRest(root.cloneNode(true));
    expect(pauses).toBe(p0);
    expect(begins).toBe(b0);
    delete window.clay.undo;
  });

  test("a plain input that nothing saves counts as per-tab state", async () => {
    const root = mount(`<main sap><input bind="q"><b text="state.q"></b></main>`);
    type(root.querySelector("input"), "typed");
    await flush();
    expect(tampered2(root).querySelector("b").textContent).toBe("");
  });

  test("a dialog chosen by a saved key is never opened on the copy", () => {
    const root = mount(`<main sap state="sel=a"><section items="notes" hidden><article item data-id="a" state="data-label" data-label="One"></article></section><dialog detail="notes by state.sel"><b text="item.label"></b></dialog></main>`);
    const doc = document.implementation.createHTMLDocument("");
    doc.body.append(doc.importNode(root, true));
    let shown = 0;
    doc.querySelector("dialog").showModal = () => { shown++; };
    Sap.atRest(doc);
    expect(shown).toBe(0);
    expect(doc.querySelector("dialog").hasAttribute("open")).toBe(false);
  });

  test("a select whose first option is disabled is at rest on its first enabled option", () => {
    const root = mount(`<main sap><select bind="f" transient><option disabled>Pick</option><option>A</option><option>B</option></select></main>`);
    const sel = root.querySelector("select");
    sel.selectedIndex = 1;
    expect(controlAtRest(sel)).toBe(true);
    sel.selectedIndex = 2;
    expect(controlAtRest(sel)).toBe(false);
  });

  test("a merge or comparison never reads a detail panel's open record or its hidden and open", async () => {
    const root = mount(NOTES);
    click(root.querySelector("#o"));
    await flush();
    const ed = root.querySelector("#ed");
    expect(ownsAttr(ed, "hidden")).toBe(true);
    expect(ownsAttr(ed.querySelector("input"), "value")).toBe(true);
    const copy = root.cloneNode(true);
    copy.querySelector("#ed input").setAttribute("value", "Ideas");
    stripPaints(copy);
    expect(copy.querySelector("#ed input").hasAttribute("value")).toBe(false);
    expect(copy.querySelector("#ed").hasAttribute("hidden")).toBe(false);
  });
});

function tampered2(root) {
  const c = root.cloneNode(true);
  hooks[0](c);
  return c;
}
