import { mount, Sap } from "./helpers/mount.js";
import { ownsAttr, paintsOf } from "../src/ownership.js";

const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
const flush = () => new Promise((r) => setTimeout(r, 0));
const codes = () => Sap.report().errors.map((e) => e.code);

afterEach(() => {
  delete Sap.sources.probe;
  for (const k of Object.keys(Sap.mounts)) delete Sap.mounts[k];
});

describe("final review fixes", () => {
  test("a from: field on a row of each reads its rest value on the save copy", async () => {
    Sap.sources.probe = (n) => ({ initial: n, rest: 0, start() { return null; } });
    const root = mount(`<main sap calc:xs="[{id:6},{id:8}]"><ul each="state.xs" key="item.id"><template><li scope from:n="probe(item.id)"><b text="'count ' + state.n"></b></li></template></ul></main>`);
    expect([...root.querySelectorAll("b")].map((b) => b.textContent)).toEqual(["count 6", "count 8"]);
    const copy = Sap.atRest(root.cloneNode(true));
    expect([...copy.querySelectorAll("b")].map((b) => b.textContent)).toEqual(["count 0", "count 0"]);
  });

  test("Sap.atRest on a copy of one app finds a template that sits outside the app", async () => {
    const root = mount(`<template name="tog" state="open:bool:transient"><div><button set:open="!state.open">t</button><p show="state.open" hidden>x</p></div></template><main sap><span use="tog"></span></main>`);
    click(root.querySelector("button"));
    await flush();
    expect(root.querySelector("p").hidden).toBe(false);
    const copy = Sap.atRest(root.cloneNode(true));
    expect(copy.querySelector("p").hidden).toBe(true);
  });

  test("a row of each that would keep a saved value is refused with E61", () => {
    const shared = `<template name="stars" state="rating:num=0"><b text="state.rating"></b></template>`;
    mount(`${shared}<main sap calc:xs="[{id:1}]"><ul each="state.xs" key="item.id" use="stars"></ul></main>`);
    expect(codes()).toContain("E61");
    mount(`${shared}<main sap calc:xs="[{id:1}]"><ul each="state.xs" key="item.id"><template><li><span use="stars"></span></li></template></ul></main>`);
    expect(codes()).toContain("E61");
    mount(`<main sap calc:xs="[{id:1}]"><ul each="state.xs" key="item.id"><template><li scope state="open:bool"><b text="state.open"></b></li></template></ul></main>`);
    expect(codes()).toContain("E61");
    mount(`<main sap calc:xs="[{id:1}]"><ul each="state.xs" key="item.id"><template><li scope state="open:bool:transient"><b text="state.open"></b></li></template></ul></main>`);
    expect(codes()).toEqual([]);
  });

  test("a mount: handler that appends draws once per open, not once more per save", () => {
    Sap.mounts.chart = (el) => { el.appendChild(document.createElement("svg")); return null; };
    let root = mount(`<main sap><div mount:chart></div></main>`);
    for (let i = 0; i < 3; i++) root = mount(root.outerHTML);
    expect(root.querySelectorAll("svg").length).toBe(1);
  });


  test("a set: on a per-tab control never writes its value into the file", async () => {
    const root = mount(`<main sap state="q:transient"><input id="q" bind="q"><button id="b" set:q="'secret-filter'">go</button></main>`);
    click(root.querySelector("#b"));
    await flush();
    expect(root.querySelector("#q").value).toBe("secret-filter");
    expect(root.querySelector("#q").hasAttribute("value")).toBe(false);
    expect(Sap.atRest(root.cloneNode(true)).querySelector("#q").getAttribute("value")).toBe(null);
  });

  test("persist on a control bound to an unsaved field is E34", () => {
    mount(`<main sap state="key:transient"><input bind="key" persist></main>`);
    expect(codes()).toContain("E34");
  });

  test("a closed detail panel saves no formatted text of the last record and keeps a composer's default", async () => {
    const root = mount(`<main sap state="sel:transient"><ul items="deals" hidden><li item data-id="d1" state="amount:num=50000"></li></ul><ul items="notes" hidden><li item template state="cat"></li></ul><button id="open" set:sel="'d1'">o</button><div detail="deals by state.sel"><p id="amt" text:usd2="item.amount"></p><form trigger-add="notes"><input id="comp" bind="cat" value="work"></form></div></main>`);
    click(root.querySelector("#open"));
    await flush();
    expect(root.querySelector("#amt").textContent).not.toBe("");
    const copy = Sap.atRest(root.cloneNode(true));
    expect(copy.querySelector("#amt").textContent).toBe("");
    expect(copy.querySelector("#comp").getAttribute("value")).toBe("work");
  });

  test("in a detail panel, a bound select's options and a bound editable heading are painted", () => {
    const root = mount(`<main sap state="sel=d1"><ul items="deals" hidden><li item data-id="d1" state="stage=a name=N"></li></ul><div detail="deals by state.sel"><h2 bind="name" contenteditable></h2><select bind="stage"><option value="a">A</option><option value="b">B</option></select></div></main>`);
    expect(ownsAttr(root.querySelector("option"), "selected")).toBe(true);
    expect(!!paintsOf(root.querySelector("h2")).text).toBe(true);
  });

  test("a source on a display: contents scope starts in a browser", () => {
    const had = HTMLElement.prototype.checkVisibility;
    HTMLElement.prototype.checkVisibility = function () { return getComputedStyle(this).display !== "contents"; };
    let starts = 0;
    Sap.sources.probe = () => ({ initial: 1, rest: 0, start() { starts++; return null; } });
    try {
      mount(`<main sap><div scope style="display: contents" from:p="probe()"><b text="state.p"></b></div></main>`);
      expect(starts).toBe(1);
    } finally {
      if (had) HTMLElement.prototype.checkVisibility = had;
      else delete HTMLElement.prototype.checkVisibility;
    }
  });

  test("a bind in a widget on a host with a from: field shows the source once", () => {
    const root = mount(`<template name="box"><input id="k" bind="key"></template><main sap><div use="box" from:key="probe()"></div></main>`.replace("probe()", "url('k', 'x')"));
    expect(root.querySelector("#k")._sapViewBind).toBe("from");
    expect(root.querySelector("#k").value).toBe("x");
  });

  test("a calc on a saved row that reads a calc of the app sees its value", () => {
    const root = mount(`<main sap state="tax:num=0.1" calc:rate="1 + state.tax"><ul items="xs"><li item data-id="a" state="qty:num=2" calc:total="item.qty * state.rate"><span id="tot" text:num2="item.total"></span></li></ul></main>`);
    expect(root.querySelector("#tot").textContent).toBe("2.20");
    expect(codes()).toEqual([]);
  });
});
