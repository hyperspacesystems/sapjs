import { mount, type, Sap } from "./helpers/mount.js";
import { ownsAttr } from "../src/ownership.js";

const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
const flush = () => new Promise((r) => setTimeout(r, 0));
const codes = () => Sap.report().errors.map((e) => e.code);
const STEPPER = `<template name="stepper" state="data-value:num=0 max:num=99"><span><button class="plus" set:value="Math.min(state.value + 1, state.max)">+</button><b text="state.value"></b></span></template>`;

afterEach(() => {
  for (const k of Object.keys(Sap.mounts)) delete Sap.mounts[k];
});

describe("second review fixes", () => {
  test("a reset on controls bound to transient scope fields keeps their authored value and checked", async () => {
    const root = mount(`<main sap><form scope state="order:transient=new q:transient=hello"><input class="q" bind="q" value="hello"><input type="radio" name="s" bind="order" value="new" checked><input type="radio" name="s" bind="order" value="old"><button type="button" trigger-reset>reset</button><p text="state.order + '|' + state.q"></p></form></main>`);
    root.querySelectorAll("input[type=radio]")[1].click();
    type(root.querySelector(".q"), "x");
    await flush();
    click(root.querySelector("button"));
    await flush();
    click(root.querySelector("button"));
    await flush();
    expect(root.querySelector("p").textContent).toBe("new|hello");
    const copy = Sap.atRest(root.cloneNode(true));
    expect(copy.querySelector(".q").getAttribute("value")).toBe("hello");
    expect([...copy.querySelectorAll("input[type=radio]")].map((r) => r.getAttribute("value"))).toEqual(["new", "old"]);
  });

  test("a plain control a set: writes keeps the value out of the file", async () => {
    const root = mount(`<main sap><input id="q" bind="q"><button id="chip" set:q="'filter-val'">f</button></main>`);
    click(root.querySelector("#chip"));
    await flush();
    expect(root.querySelector("#q").value).toBe("filter-val");
    expect(Sap.atRest(root.cloneNode(true)).querySelector("#q").getAttribute("value")).toBe(null);
  });

  test("a widget passing its field to an inner widget inside a row reads and writes that field, not the record's", async () => {
    const root = mount(`${STEPPER}<template name="card" state="data-value:num=0"><div><span use="stepper" bind:value="value" with:max="99"></span><em text="state.value"></em></div></template><main sap><section items="recs" hidden><article item data-id="a" state="data-value:num=5 data-price:num=10"></article></section><ul each="state.recs"><template><li><div use="card" bind:value="price"></div></li></template></ul></main>`);
    expect(root.querySelector("b").textContent).toBe("10");
    click(root.querySelector(".plus"));
    await flush();
    expect(root.querySelector("article").getAttribute("data-price")).toBe("11");
    expect(root.querySelector("article").getAttribute("data-value")).not.toBe("6");
    expect(root.querySelector("em").textContent).toBe("11");
  });

  test("a widget in a row of each linked to a field of a scope around the list writes that scope", async () => {
    const root = mount(`<template name="chip" state="data-value"><span><button class="pick" set:value="'unread'">p</button><b class="v" text="state.value"></b></span></template><main sap><section items="books" hidden><article item data-id="a" state="bookname=Dune"></article></section><div id="sc" scope state="filter:transient=all"><ul each="state.books"><template><li><span use="chip" bind="filter"></span></li></template></ul><p text="state.filter"></p></div></main>`);
    click(root.querySelector(".pick"));
    await flush();
    expect(root.querySelector("#sc p").textContent).toBe("unread");
    expect(root.querySelector(".v").textContent).toBe("unread");
    expect(root.hasAttribute("filter")).toBe(false);
  });

  test("show-when inside a widget follows a linked field, and the host keeps no attribute", async () => {
    const root = mount(`<template name="tabs" state="tab=a"><div><p class="pa" show-when:tab="a">A</p><p class="pb" show-when:tab="b">B</p></div></template><main sap state="section=b"><div id="h" use="tabs" bind:tab="section"></div><button id="go" set:section="'a'">a</button></main>`);
    expect(root.querySelector(".pa").hidden).toBe(true);
    expect(root.querySelector(".pb").hidden).toBe(false);
    expect(root.querySelector("#h").hasAttribute("tab")).toBe(false);
    click(root.querySelector("#go"));
    await flush();
    expect(root.querySelector(".pa").hidden).toBe(false);
    expect(codes()).toEqual([]);
  });

  test("a reset inside a widget resets the linked field and leaves the host clean", async () => {
    const root = mount(`<template name="st" state="data-value:num=0"><span><button class="plus" set:value="state.value + 1">+</button><button class="rst" trigger-reset>r</button><b text="state.value"></b></span></template><main sap state="nights:num=2"><span id="h" use="st" bind:value="nights"></span></main>`);
    click(root.querySelector(".plus"));
    await flush();
    click(root.querySelector(".rst"));
    await flush();
    expect(root.getAttribute("nights")).toBe("0");
    expect(root.querySelector("#h").hasAttribute("data-value")).toBe(false);
    expect(codes()).toEqual([]);
  });

  test("a link to a field nothing around the host has is E67", () => {
    mount(`${STEPPER}<main sap state="nights:num=1"><span use="stepper" bind="nigths"></span></main>`);
    expect(codes()).toContain("E67");
  });

  test("a linked value takes the template's type and default", async () => {
    const root = mount(`${STEPPER}<main sap><input bind="nights" value="4"><span use="stepper" bind="nights"></span><span id="w2" use="stepper" with:max="state.missing"></span></main>`);
    click(root.querySelector(".plus"));
    await flush();
    expect(root.querySelector("input").value).toBe("5");
  });

  test("a camelCase field passed on to an inner widget arrives", () => {
    const root = mount(`<template name="step" state="max:num=99"><i id="i" text="state.max"></i></template><template name="card" state="data-max-nights:num=0"><div><span use="step" with:max="state.maxNights"></span></div></template><main sap state="limit:num=14"><div use="card" with:maxNights="state.limit"></div></main>`);
    expect(root.querySelector("#i").textContent).toBe("14");
  });

  test("controls in a widget linked to saved fields keep their saved values in the file", () => {
    const root = mount(`<template name="formw" state="data-value bio plan=free"><div><input id="in" bind="value"><select id="sel" bind="plan"><option value="free">Free</option><option id="pro" value="pro">Pro</option></select></div></template><main sap state="h=Hello b=BioText p=pro"><div use="formw" bind="h" bind:bio="b" bind:plan="p"></div></main>`);
    const copy = Sap.atRest(root.cloneNode(true));
    expect(copy.querySelector("#in").getAttribute("value")).toBe("Hello");
    expect(copy.querySelector("#pro").hasAttribute("selected")).toBe(true);
  });

  test("typing in a widget control linked to a transient field never writes its value attribute", async () => {
    const root = mount(`<template name="field" state="data-value"><input id="in" bind="value"></template><main sap state="q:transient"><div use="field" bind="q"></div><p text="state.q"></p></main>`);
    type(root.querySelector("#in"), "secret-q");
    expect(root.querySelector("#in").hasAttribute("value")).toBe(false);
    await flush();
    expect(root.querySelector("p").textContent).toBe("secret-q");
  });

  test("a bind in a nested scope in a row, of a field an outer row scope keeps transient, is allowed", () => {
    const root = mount(`<main sap calc:xs="[{id:1}]"><ul each="state.xs" key="item.id"><template><li scope state="draft:transient"><div scope state="open:bool:transient"><input bind="draft"></div></li></template></ul></main>`);
    expect(codes()).toEqual([]);
    expect(root.querySelectorAll("li").length).toBe(1);
  });

  test("a bind in a scope inside a widget template edits the widget's field", async () => {
    const root = mount(`<template name="ed" state="data-value"><div><div scope state="open:bool:transient"><input id="in" bind="value"></div></div></template><main sap state="h=hi"><div use="ed" bind="h"></div></main>`);
    expect(codes()).toEqual([]);
    expect(root.querySelector("#in").value).toBe("hi");
    type(root.querySelector("#in"), "yo");
    await flush();
    expect(root.getAttribute("h")).toBe("yo");
  });

  test("a closed detail panel keeps the defaults of a widget and a scope inside it", async () => {
    const root = mount(`<template name="box" state="v=authored"><div><input id="wi" bind="v" value="authored"></div></template><main sap state="sel:transient"><ul items="deals" hidden><li item data-id="d1" state="dealname=Deal"></li></ul><button id="o" set:sel="'d1'">o</button><button id="c" set:sel="''">c</button><div detail="deals by state.sel"><div use="box"></div><div scope state="tab:transient=notes"><input id="si" bind="tab" value="notes"></div></div></main>`);
    click(root.querySelector("#o"));
    await flush();
    click(root.querySelector("#c"));
    await flush();
    const copy = Sap.atRest(root.cloneNode(true));
    expect(copy.querySelector("#si").getAttribute("value")).toBe("notes");
  });

  test("bind: off an element with use is E67, and the app still runs", () => {
    const root = mount(`<main sap state="n:num=1"><span bind:max="n"></span><b text="state.n"></b></main>`);
    expect(codes()).toContain("E67");
    expect(codes()).not.toContain("E01");
    expect(root.querySelector("b").textContent).toBe("1");
  });
});

describe("sources that read calcs and widget inputs", () => {
  test("a source in a widget reads a with: input when it starts", () => {
    const root = mount(`<template name="router" state="param def"><div scope from:cur="url(state.param, state.def)"><b id="b" text="state.cur"></b></div></template><main sap><div use="router" with:param="'section'" with:def="'billing'"></div></main>`);
    expect(codes()).toEqual([]);
    expect(root.querySelector("#b").textContent).toBe("billing");
    expect(Sap.atRest(root.cloneNode(true)).querySelector("#b").textContent).toBe("billing");
  });

  test("a source's default read from a calc is painted on the save copy", () => {
    const root = mount(`<main sap state="base=home" calc:def="state.base + '-tab'" from:tab="url('t2', state.def)"><span id="s" text="state.tab"></span></main>`);
    expect(root.querySelector("#s").textContent).toBe("home-tab");
    expect(Sap.atRest(root.cloneNode(true)).querySelector("#s").textContent).toBe("home-tab");
  });

  test("a paint that fails on the save copy keeps nothing the tab showed", () => {
    const root = mount(`<main sap state="n:num=1"><b id="b" text="state.n.toFixed(1)">1.0</b></main>`);
    const copy = root.cloneNode(true);
    copy.setAttribute("n", "x");
    copy.setAttribute("state", "n");
    const out = Sap.atRest(copy);
    expect(out.querySelector("#b").hasAttribute("sap-error")).toBe(false);
  });
});

describe("mount: drawing on open", () => {
  test("a handler keeps the element's authored children", () => {
    let saw = null;
    Sap.mounts.chart = (el) => { saw = el.querySelector("canvas"); };
    const root = mount(`<main sap><div id="m" mount:chart><canvas width="200"></canvas></div></main>`);
    expect(saw).not.toBe(null);
    expect(root.querySelector("#m").hasAttribute("sap-mounted")).toBe(false);
  });

  test("a handler that draws an editor into an empty element draws it once per open", () => {
    Sap.mounts.rich = (el) => { const d = document.createElement("div"); d.setAttribute("contenteditable", "true"); el.append(d); };
    let root = mount(`<main sap><div id="ed" mount:rich></div></main>`);
    expect(ownsAttr(root.querySelector("#ed"), "sap-mounted")).toBe(true);
    for (let i = 0; i < 2; i++) {
      const html = Sap.atRest(root.cloneNode(true)).outerHTML;
      root = mount(html);
    }
    expect(root.querySelectorAll("#ed [contenteditable]").length).toBe(1);
  });
});
