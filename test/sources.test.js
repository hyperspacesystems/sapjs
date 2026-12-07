import { mount, type, Sap } from "./helpers/mount.js";
import { paintsOf } from "../src/ownership.js";

const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
const codes = () => Sap.report().errors.map((e) => e.code);

// A source whose pushes the test makes: runs[i] is the i-th start, with its args, its push
// function and whether it has stopped.
let runs;
beforeEach(() => {
  runs = [];
  Sap.sources.probe = (...args) => ({
    initial: args[0] ?? 0,
    start(push) {
      const run = { args, push, stopped: false };
      runs.push(run);
      return () => { run.stopped = true; };
    },
  });
  Sap.sources.box = (initial = "") => {
    let held = initial;
    return { initial, set(v) { held = v; }, start() { return null; } };
  };
});
afterEach(() => {
  delete Sap.sources.probe;
  delete Sap.sources.box;
  for (const k of Object.keys(Sap.mounts)) delete Sap.mounts[k];
});

describe("from: fields fed by a source", () => {
  test("a from: field reads the source's first value, then every value it pushes", async () => {
    // Fails if from: is not read: the output stays empty.
    const root = mount(`<main sap from:n="probe(5)"><output text="state.n">0</output></main>`);
    expect(root.querySelector("output").textContent).toBe("5");
    expect(runs).toHaveLength(1);
    runs[0].push(9);
    await flush();
    expect(root.querySelector("output").textContent).toBe("9");
    expect(codes()).toEqual([]);
  });

  test("changed arguments stop the old source and start a new one, and a late push from the old one is dropped", async () => {
    const root = mount(`<main sap state="q:transient=a" from:r="probe(state.q === 'a' ? 1 : 2)"><output text="state.r">0</output><button set:q="'b'">b</button></main>`);
    click(root.querySelector("button"));
    await flush();
    expect(runs).toHaveLength(2);
    expect(runs[0].stopped).toBe(true);
    expect(root.querySelector("output").textContent).toBe("2");
    runs[0].push(100);
    await flush();
    expect(root.querySelector("output").textContent).toBe("2");
  });

  test("a source stops while its element is hidden, and starts again when it is shown", async () => {
    const root = mount(`<main sap state="open:bool:transient=true"><section scope show="state.open" from:t="probe(1)"><b text="state.t"></b></section><button set:open="!state.open">x</button></main>`);
    expect(runs).toHaveLength(1);
    click(root.querySelector("button"));
    await flush();
    expect(runs[0].stopped).toBe(true);
    click(root.querySelector("button"));
    await flush();
    expect(runs).toHaveLength(2);
    expect(runs[1].stopped).toBe(false);
    runs[0].push(77);
    runs[1].push(8);
    await flush();
    expect(root.querySelector("b").textContent).toBe("8");
    runs[0].push(77);
    await flush();
    expect(root.querySelector("b").textContent).toBe("8");
  });

  test("a source stops when its element leaves the page", async () => {
    const root = mount(`<main sap><section scope from:t="probe(1)"></section></main>`);
    root.querySelector("section").remove();
    await flush();
    expect(runs[0].stopped).toBe(true);
  });

  test("a source on each row of an each= list gives every row its own value", async () => {
    // The experiment: a row is read after calcs run. Fails if from: needs the compute phase.
    const root = mount(`<main sap calc:xs="[{id:1},{id:2}]"><ul each="state.xs" key="item.id"><template><li scope from:v="probe(item.id * 10)"><b text="state.v"></b></li></template></ul></main>`);
    expect([...root.querySelectorAll("b")].map((b) => b.textContent)).toEqual(["10", "20"]);
    expect(runs).toHaveLength(2);
    runs[1].push(25);
    await flush();
    expect([...root.querySelectorAll("b")].map((b) => b.textContent)).toEqual(["10", "25"]);
  });

  test("set:, bind and Sap(el) write a source that has set, and a source without set reports E71", async () => {
    const root = mount(`<main sap from:name="box('Ann')" from:n="probe(1)"><input bind="name" transient><b text="state.name"></b><button id="s" set:name="'Bo'">s</button><button id="r" set:n="5">r</button></main>`);
    const input = root.querySelector("input");
    expect(input.value).toBe("Ann");
    click(root.querySelector("#s"));
    await flush();
    expect(root.querySelector("b").textContent).toBe("Bo");
    expect(input.value).toBe("Bo");
    type(input, "Cy");
    await flush();
    expect(Sap(root).name).toBe("Cy");
    expect(root.querySelector("b").textContent).toBe("Cy");
    click(root.querySelector("#r"));
    await flush();
    expect(codes()).toContain("E71");
  });

  test("a from: field is never written to the file", async () => {
    const root = mount(`<main sap from:who="box('Ann')"><button set:who="'Bo'">s</button><b text="state.who"></b></main>`);
    click(root.querySelector("button"));
    await flush();
    expect(root.querySelector("b").textContent).toBe("Bo");
    expect(root.hasAttribute("who")).toBe(false);
    expect(root.getAttribute("state")).toBeNull();
  });

  test("from: that is not a source reports E70, and one also declared on its scope reports E72", () => {
    mount(`<main sap from:x="5"></main>`);
    expect(codes()).toContain("E70");
    mount(`<main sap state="x" from:x="probe(1)"></main>`);
    expect(codes()).toContain("E72");
  });

  test("url() reads the address bar and writes it back, removing the key at its default", async () => {
    history.replaceState(null, "", "/page?tab=work");
    const root = mount(`<main sap from:tab="url('tab', 'all')"><b text="state.tab"></b><button id="h" set:tab="'home'">h</button><button id="a" set:tab="'all'">a</button></main>`);
    expect(root.querySelector("b").textContent).toBe("work");
    click(root.querySelector("#h"));
    await flush();
    expect(location.search).toBe("?tab=home");
    click(root.querySelector("#a"));
    await flush();
    expect(location.search).toBe("");
    history.replaceState(null, "", "/");
  });

  test("storage() reads and writes device storage, typed by its default", async () => {
    localStorage.setItem("density", JSON.stringify(3));
    const root = mount(`<main sap from:d="storage('density', 1)"><b text="state.d + 1"></b><button set:d="7">7</button></main>`);
    expect(root.querySelector("b").textContent).toBe("4");
    click(root.querySelector("button"));
    await flush();
    expect(localStorage.getItem("density")).toBe("7");
    localStorage.clear();
  });

  test("json() is waiting, then holds data; a changed address aborts the old request", async () => {
    const calls = [];
    global.fetch = (url, opts) => {
      calls.push({ url, signal: opts.signal });
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ url }) });
    };
    const root = mount(`<main sap state="q:transient=a" from:r="json(state.q ? '/api?q=' + state.q : null, [])"><b text="state.r.waiting ? 'wait' : JSON.stringify(state.r.data)"></b><button set:q="'b'">b</button></main>`);
    expect(root.querySelector("b").textContent).toBe("wait");
    await flush();
    await new Promise((r) => setTimeout(r, 0));
    await flush();
    expect(root.querySelector("b").textContent).toBe('{"url":"/api?q=a"}');
    click(root.querySelector("button"));
    await flush();
    expect(calls[0].signal.aborted).toBe(true);
    delete global.fetch;
  });
});

describe("review fixes", () => {
  test("set: and bind on a row's from: field reach the source, and nothing is written onto the app root", async () => {
    const root = mount(`<main sap calc:xs="[{id:1}]"><ul each="state.xs" key="item.id"><template><li scope from:v="box('a1')"><input bind="v"><button set:v="'clicked'">c</button><b text="state.v"></b></li></template></ul></main>`);
    const li = root.querySelector("li");
    type(li.querySelector("input"), "typed");
    await flush();
    expect(li.querySelector("b").textContent).toBe("typed");
    click(li.querySelector("button"));
    await flush();
    expect(li.querySelector("b").textContent).toBe("clicked");
    expect(root.hasAttribute("v") || root.hasAttribute("state")).toBe(false);
    expect(li.querySelector("input").hasAttribute("value")).toBe(false);
  });

  test("a mount: element that holds records, binds or a control keeps its inside as the file's", () => {
    Sap.mounts.sortable = () => null;
    Sap.mounts.chart = () => null;
    const root = mount(`<main sap><ul items="tasks" mount:sortable><li item data-id="a"><span bind="t">x</span></li></ul><textarea bind="notes" mount:sortable></textarea><canvas mount:chart></canvas></main>`);
    expect(paintsOf(root.querySelector("ul"))).toBeNull();
    expect(paintsOf(root.querySelector("textarea"))).toBeNull();
    expect(paintsOf(root.querySelector("canvas")).text).toBe(true);
  });

  test("a control bound to a from: field never holds the value in its attributes", async () => {
    localStorage.setItem("k", "sk-secret");
    const root = mount(`<main sap from:key="storage('k', '')" from:pick="box('b')"><input bind="key"><select bind="pick"><option>a</option><option>b</option></select></main>`);
    const input = root.querySelector("input");
    expect(input.value).toBe("sk-secret");
    expect(input.hasAttribute("value")).toBe(false);
    type(input, "sk-other");
    await flush();
    expect(input.hasAttribute("value")).toBe(false);
    expect(root.querySelector("select").value).toBe("b");
    expect(root.querySelectorAll("option[selected]").length).toBe(0);
    localStorage.clear();
  });

  test("from: on a row root without scope reports E70 instead of sharing one field", () => {
    mount(`<main sap calc:xs="[{id:1},{id:2}]"><ul each="state.xs" key="item.id"><template><li from:v="probe(item.id)"></li></template></ul></main>`);
    expect(codes()).toContain("E70");
    expect(codes()).not.toContain("E72");
    expect(runs).toHaveLength(0);
  });

  test("a mount: input that is a scope's fields is not updated when another field changes", async () => {
    const log = [];
    Sap.mounts.chart = () => ({ update: (v) => log.push(v) });
    const root = mount(`<main sap state="other"><section scope="filters" state="min:num=1"></section><i mount:chart="state.filters"></i><input bind="other"></main>`);
    type(root.querySelector("input"), "x");
    await flush();
    type(root.querySelector("input"), "y");
    await flush();
    expect(log).toEqual([]);
  });

  test("a url() field shown again reads the address it missed while hidden", async () => {
    history.replaceState(null, "", "/page?tab=one");
    const root = mount(`<main sap state="open:bool:transient=true"><section scope show="state.open" from:tab="url('tab', 'all')"><b text="state.tab"></b></section><button set:open="!state.open">x</button></main>`);
    click(root.querySelector("button"));
    await flush();
    history.replaceState(null, "", "/page?tab=two");
    click(root.querySelector("button"));
    await flush();
    await flush();
    expect(root.querySelector("b").textContent).toBe("two");
    history.replaceState(null, "", "/");
  });

  test("from: expressions can use the helpers other expressions use", () => {
    const root = mount(`<main sap state="p:num=4" from:v="probe(num(state.p) + 1)"><b text="state.v"></b></main>`);
    expect(root.querySelector("b").textContent).toBe("5");
    expect(codes()).toEqual([]);
  });

  test("a typed number written to url() and storage() reads back as a number", async () => {
    const root = mount(`<main sap from:page="url('page', 1)" from:per="storage('per', 20)"><input id="p" bind="page"><input id="q" bind="per"><b text="state.page + 1"></b><i text="state.per + 1"></i></main>`);
    type(root.querySelector("#p"), "5");
    type(root.querySelector("#q"), "50");
    await flush();
    expect(root.querySelector("b").textContent).toBe("6");
    expect(root.querySelector("i").textContent).toBe("51");
    history.replaceState(null, "", "/");
    localStorage.clear();
  });

  test("two url() fields on one key see each other's writes", async () => {
    const root = mount(`<main sap from:tab="url('tab', 'a')"><button set:tab="'b'">b</button><section scope from:side="url('tab', 'a')"><i text="state.side"></i></section></main>`);
    click(root.querySelector("button"));
    await flush();
    await flush();
    expect(root.querySelector("i").textContent).toBe("b");
    history.replaceState(null, "", "/");
  });

  test("removing an app's root destroys its handlers and stops its sources", async () => {
    const log = [];
    Sap.mounts.chart = () => ({ destroy: () => log.push("destroy") });
    const root = mount(`<main sap from:t="probe(1)"><canvas mount:chart></canvas></main>`);
    root.remove();
    Sap.mount(); // a later mutation batch prunes the app that left
    document.body.appendChild(document.createElement("p"));
    await new Promise((r) => setTimeout(r, 0));
    await flush();
    expect(log).toEqual(["destroy"]);
    expect(runs[0].stopped).toBe(true);
  });

  test("a mount: input that throws for a pass keeps the handler", async () => {
    const log = [];
    Sap.mounts.chart = () => ({ update: (v) => log.push("update"), destroy: () => log.push("destroy") });
    const root = mount(`<main sap state="d:transient"><i mount:chart="state.d.points"></i><button id="n" set:d="null">n</button><button id="y" set:d="{points: 2}">y</button></main>`.replace('state="d:transient"', 'state="d:transient" calc:dd="1"'));
    Sap(root).d = { points: 1 };
    await flush();
    log.length = 0;
    click(root.querySelector("#n"));
    await flush();
    expect(log).not.toContain("destroy");
  });

  test("taking a from: off an element sends writes back to the field it now declares", async () => {
    history.replaceState(null, "", "/page");
    const root = mount(`<main sap from:tab="url('tab', 'home')"><button set:tab="'work'">w</button><b text="state.tab"></b></main>`);
    root.removeAttribute("from:tab");
    root.setAttribute("state", "tab:transient=home");
    await flush();
    click(root.querySelector("button"));
    await flush();
    expect(location.search).toBe("");
    expect(root.querySelector("b").textContent).toBe("work");
    history.replaceState(null, "", "/");
  });

  test("Sap(el) reads a from: field's new value right after writing it, even with a control bound to it", () => {
    const root = mount(`<main sap from:who="box('Ann')"><input bind="who" transient></main>`);
    Sap(root).who = "Bo";
    expect(Sap(root).who).toBe("Bo");
  });

  test("a from: that is not a source is reported once", () => {
    mount(`<main sap from:x="5"></main>`);
    expect(codes().filter((c) => c === "E70")).toHaveLength(1);
  });
});

describe("second review fixes", () => {
  test("storage() follows another tab that set the key back to its default, and clearing storage", async () => {
    const root = mount(`<main sap from:d="storage('d', 'cozy')"><button set:d="'compact'">c</button><b text="state.d"></b></main>`);
    click(root.querySelector("button"));
    await flush();
    localStorage.removeItem("d");
    window.dispatchEvent(new StorageEvent("storage", { key: "d", newValue: null }));
    await flush();
    expect(root.querySelector("b").textContent).toBe("cozy");
    click(root.querySelector("button"));
    await flush();
    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    await flush();
    expect(root.querySelector("b").textContent).toBe("cozy");
  });

  test("a string kept under a null default reads back after a reload", async () => {
    const root = mount(`<main sap from:u="storage('u', null)"><button set:u="'Ann'">a</button></main>`);
    click(root.querySelector("button"));
    await flush();
    const again = mount(`<main sap from:u="storage('u', null)"><b text="state.u"></b></main>`);
    expect(again.querySelector("b").textContent).toBe("Ann");
    localStorage.clear();
  });

  test("a source given the element or a value that refers to itself does not stop the pass", async () => {
    const loop = {};
    loop.self = loop;
    window.__loop = loop;
    const root = mount(`<main sap state="n:num=1" from:a="probe(el)" from:b="probe(window.__loop)"><b text="state.n"></b><button set:n="2">2</button></main>`);
    click(root.querySelector("button"));
    await flush();
    expect(root.querySelector("b").textContent).toBe("2");
    expect(runs).toHaveLength(2);
    delete window.__loop;
  });

  test("json() shown again after an error does not keep the old error while it fetches again", async () => {
    let fail = true;
    global.fetch = () => Promise.resolve(fail ? { ok: false, status: 500, statusText: "Err" } : { ok: true, json: () => Promise.resolve([1]) });
    const root = mount(`<main sap state="open:bool:transient=true"><section scope show="state.open" from:r="json('/x', [])"><b text="state.r.error || (state.r.waiting ? 'wait' : 'ok')"></b></section><button set:open="!state.open">t</button></main>`);
    await new Promise((r) => setTimeout(r, 0));
    await flush();
    expect(root.querySelector("b").textContent).toBe("500 Err");
    click(root.querySelector("button"));
    await flush();
    fail = false;
    click(root.querySelector("button"));
    await flush();
    expect(root.querySelector("b").textContent).toBe("wait");
    delete global.fetch;
  });

  test("a saved record holding a from: field, shown through each=, reads and writes its source", async () => {
    const root = mount(`<main sap><section items="rows"><article item data-id="a" from:v="box('one')"></article></section><ul each="state.rows"><template><li><input bind="v" transient><b text="item.v"></b></li></template></ul></main>`);
    expect(Sap.report().errors.map((e) => e.code)).toEqual([]);
    type(root.querySelector("li input"), "two");
    await flush();
    expect(root.querySelector("li b").textContent).toBe("two");
    expect(root.hasAttribute("v")).toBe(false);
  });

  test("a source that cannot be made keeps the last good value, and the mark clears when it works again", async () => {
    Sap.sources.flaky = (n) => { if (n === 2) throw new Error("no"); return { initial: n * 10 }; };
    const root = mount(`<main sap state="n:num=1"><section scope from:v="flaky(state.n)"><b text="state.v"></b></section><button id="two" set:n="2">2</button><button id="three" set:n="3">3</button></main>`);
    click(root.querySelector("#two"));
    await flush();
    await flush();
    expect(root.querySelector("b").textContent).toBe("10");
    expect(root.querySelector("section").getAttribute("sap-error")).toBe("E74");
    click(root.querySelector("#three"));
    await flush();
    await flush();
    expect(root.querySelector("b").textContent).toBe("30");
    expect(root.querySelector("section").hasAttribute("sap-error")).toBe(false);
    delete Sap.sources.flaky;
  });

  test("url() reads bad numbers as the default, keeps an empty value under a non-empty default, and survives a bad hash", async () => {
    history.replaceState(null, "", "/page?page=abc#100%");
    const root = mount(`<main sap from:page="url('page', 1)" from:tab="url('tab', 'all')" from:h="url('#', '')"><b text="state.page + 1"></b><i text="state.h"></i><button set:tab="''">x</button><u text="'[' + state.tab + ']'"></u></main>`);
    expect(root.querySelector("b").textContent).toBe("2");
    expect(root.querySelector("i").textContent).toBe("100%");
    click(root.querySelector("button"));
    await flush();
    expect(root.querySelector("u").textContent).toBe("[]");
    expect(new URLSearchParams(location.search).get("tab")).toBe("");
    history.replaceState(null, "", "/");
  });

  test("a from: whose arguments read a bind further down reports no error at mount", () => {
    const root = mount(`<main sap from:r="probe(state.q.trim())"><input bind="q" transient value=""><p show="state.r === ''" hidden>empty</p></main>`);
    expect(Sap.report().errors).toEqual([]);
    expect(root.querySelector("p").hidden).toBe(false);
  });

  test("a source named with a reserved word is skipped, and the others still work", () => {
    Sap.sources.class = () => ({ initial: 1 });
    const root = mount(`<main sap from:t="url('t', 'all')"><b text="state.t"></b></main>`);
    expect(root.querySelector("b").textContent).toBe("all");
    delete Sap.sources.class;
  });

  test("a set: with a typo of a from: field reports E12 instead of saving a new field", () => {
    const root = mount(`<main sap from:category="box('all')"><button set:catergory="'books'">b</button></main>`);
    click(root.querySelector("button"));
    expect(Sap.report().errors.map((e) => e.code)).toContain("E12");
    expect(root.hasAttribute("catergory")).toBe(false);
  });

  test("text a mount: handler drew that looks like a moustache does not halt the next open", () => {
    Sap.mounts.md = (el) => { el.textContent = "{{hello}}"; return null; };
    const root = mount(`<main sap><div mount:md></div></main>`);
    expect(root.querySelector("div").textContent).toBe("{{hello}}");
    mount(root.outerHTML);
    expect(Sap.report().errors.map((e) => e.code)).toEqual([]);
  });
});

describe("mount: handlers for work on an element", () => {
  test("a handler is created once, updated only when its input changes, and destroyed when the element hides or leaves", async () => {
    const log = [];
    Sap.mounts.chart = (el, v) => {
      log.push(["create", v]);
      return { update(n) { log.push(["update", n]); }, destroy() { log.push(["destroy"]); } };
    };
    const root = mount(`<main sap state="n:num=1 other:num=0 open:bool:transient=true"><div show="state.open"><canvas mount:chart="[state.n]"></canvas></div><button id="n" set:n="state.n + 1">n</button><button id="o" set:other="state.other + 1">o</button><button id="h" set:open="!state.open">h</button></main>`);
    expect(log).toEqual([["create", [1]]]);
    click(root.querySelector("#o"));
    await flush();
    expect(log).toHaveLength(1);
    click(root.querySelector("#n"));
    await flush();
    expect(log[1]).toEqual(["update", [2]]);
    click(root.querySelector("#h"));
    await flush();
    expect(log[2]).toEqual(["destroy"]);
    click(root.querySelector("#h"));
    await flush();
    expect(log[3]).toEqual(["create", [2]]);
    root.querySelector("canvas").remove();
    await flush();
    expect(log[4]).toEqual(["destroy"]);
  });

  test("a handler that returns a function is torn down and made again on a new input", async () => {
    const log = [];
    Sap.mounts.tick = (el, v) => { log.push("make " + v); return () => log.push("end " + v); };
    const root = mount(`<main sap state="n:num=1"><i mount:tick="state.n"></i><button set:n="2">2</button></main>`);
    click(root.querySelector("button"));
    await flush();
    expect(log).toEqual(["make 1", "end 1", "make 2"]);
  });

  test("a mount: with no handler reports E73 and leaves the element alone", () => {
    const root = mount(`<main sap><i mount:nope>kept</i></main>`);
    expect(codes()).toContain("E73");
    expect(root.querySelector("i").textContent).toBe("kept");
  });

  test("ownership reports what a mount: handler draws as painted", () => {
    Sap.mounts.x = () => null;
    const root = mount(`<main sap><div mount:x></div></main>`);
    expect(paintsOf(root.querySelector("div")).text).toBe(true);
  });
});
