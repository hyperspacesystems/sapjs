import { mount, type, Sap } from "./helpers/mount.js";

const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
const flush = () => new Promise((r) => setTimeout(r, 0));
const codes = () => Sap.report().errors.map((e) => e.code);
const STEPPER = `<template name="stepper" state="data-value:num=0 max:num=99"><span><button class="plus" set:value="Math.min(state.value + 1, state.max)">+</button><b text="state.value"></b><i text="state.max"></i></span></template>`;

describe("widget inputs: bind: links a widget field to a field around the host", () => {
  test("bind:value shows the outer field and a write inside the widget lands there, with one saved copy", async () => {
    const root = mount(`${STEPPER}<main sap state="nights:num=2"><span id="h" use="stepper" bind:value="nights"></span><output text="state.nights"></output></main>`);
    expect(root.querySelector("b").textContent).toBe("2");
    click(root.querySelector(".plus"));
    await flush();
    expect(root.getAttribute("nights")).toBe("3");
    expect(root.querySelector("output").textContent).toBe("3");
    expect(root.querySelector("b").textContent).toBe("3");
    expect(root.querySelector("#h").hasAttribute("value")).toBe(false);
    expect(codes()).toEqual([]);
  });

  test("a bare bind on a host is bind:value", async () => {
    const root = mount(`${STEPPER}<main sap state="nights:num=4"><span id="h" use="stepper" bind="nights"></span></main>`);
    expect(root.querySelector("b").textContent).toBe("4");
    click(root.querySelector(".plus"));
    await flush();
    expect(root.getAttribute("nights")).toBe("5");
    expect(root.querySelector("#h").hasAttribute("value")).toBe(false);
    expect(codes()).toEqual([]);
  });

  test("a saved file with a bare bind on a host opens again with no error and no writes", async () => {
    const first = mount(`${STEPPER}<main sap state="nights:num=4"><form><span id="h" use="stepper" bind="nights"></span></form></main>`);
    click(first.querySelector(".plus"));
    await flush();
    const again = mount(document.body.innerHTML);
    expect(codes()).toEqual([]);
    expect(again.querySelector("b").textContent).toBe("5");
    const copy = Sap.atRest(again.cloneNode(true));
    expect(copy.querySelector("b").textContent).toBe("5");
    again.querySelector("form").reset();
    await new Promise((r) => setTimeout(r, 10));
    expect(again.getAttribute("nights")).toBe("5");
    expect(codes()).toEqual([]);
  });

  test("a control inside the widget bound to a linked field writes the outer field, and Sap(el) reads and writes it", async () => {
    const tpl = `<template name="field" state="data-value"><label><input bind="value"></label></template>`;
    const root = mount(`${tpl}<main sap state="headline=Hello"><div use="field" bind:value="headline"></div><output text="state.headline"></output></main>`);
    const input = root.querySelector("input");
    expect(input.value).toBe("Hello");
    type(input, "World");
    await flush();
    expect(root.getAttribute("headline")).toBe("World");
    expect(root.querySelector("output").textContent).toBe("World");
    expect(Sap(input).value).toBe("World");
    Sap(input).value = "Again";
    await flush();
    expect(root.getAttribute("headline")).toBe("Again");
    expect(codes()).toEqual([]);
  });

  test("a widget in a saved row links to the row's field", async () => {
    const tpl = `<template name="stars" state="data-value:num=0"><span><button class="up" set:value="state.value + 1">*</button><b text="state.value"></b></span></template>`;
    const root = mount(`${tpl}<main sap><section items="books"><article item data-id="a" state="data-rating:num=1"><span use="stars" bind:value="rating"></span></article></section></main>`);
    expect(root.querySelector("b").textContent).toBe("1");
    click(root.querySelector(".up"));
    await flush();
    expect(root.querySelector("article").getAttribute("data-rating")).toBe("2");
    expect(codes()).toEqual([]);
  });

  test("a widget in a row of each links to the record, and is not refused as a saved value in the row", async () => {
    const tpl = `<template name="stars" state="data-value:num=0"><span><button class="up" set:value="state.value + 1">*</button><b text="state.value"></b></span></template>`;
    const root = mount(`${tpl}<main sap><section items="books" hidden><article item data-id="a" state="data-rating:num=1"></article></section><ul each="state.books"><template><li><span use="stars" bind:value="rating"></span></li></template></ul></main>`);
    expect(codes()).toEqual([]);
    expect(root.querySelector("li b").textContent).toBe("1");
    click(root.querySelector("li .up"));
    await flush();
    expect(root.querySelector("article").getAttribute("data-rating")).toBe("2");
    expect(root.querySelector("li b").textContent).toBe("2");
  });

  test("a bare bind on a host in a row of each links to the record and keeps the widget drawn", async () => {
    const tpl = `<template name="stars" state="data-value:num=0"><span><button class="up" set:value="state.value + 1">*</button><b text="state.value"></b></span></template>`;
    const root = mount(`${tpl}<main sap><section items="books" hidden><article item data-id="a" state="data-rating:num=1"></article></section><ul each="state.books"><template><li><span use="stars" bind="rating"></span></li></template></ul></main>`);
    expect(codes()).toEqual([]);
    expect(root.querySelector("li b").textContent).toBe("1");
    click(root.querySelector("li .up"));
    await flush();
    expect(root.querySelector("article").getAttribute("data-rating")).toBe("2");
    expect(root.querySelector("li b").textContent).toBe("2");
  });

  test("a widget can pass its own linked field on to an inner widget with bind:value=\"value\"", async () => {
    const card = `<template name="card" state="data-value:num=0"><div><span use="stepper" bind:value="value" with:max="99"></span><em text="state.value"></em></div></template>`;
    const root = mount(`${STEPPER}${card}<main sap state="n:num=7"><div use="card" bind:value="n"></div></main>`);
    expect(root.querySelector("b").textContent).toBe("7");
    click(root.querySelector(".plus"));
    await flush();
    expect(root.getAttribute("n")).toBe("8");
    expect(root.querySelector("em").textContent).toBe("8");
    expect(codes()).toEqual([]);
  });
});

describe("widget inputs: with: gives a widget a value the caller computes", () => {
  test("with: is read in the caller's scope on every pass, including a calc and an array", async () => {
    const list = `<template name="spark" state="rows:transient"><ol><li text="state.rows.join(',')"></li></ol></template>`;
    const root = mount(`${STEPPER}${list}<main sap state="limit:num=3" calc:double="state.limit * 2"><span use="stepper" with:max="state.double"></span><div use="spark" with:rows="[1, 2, state.limit]"></div><button id="more" set:limit="state.limit + 1">more</button></main>`);
    expect(root.querySelector("i").textContent).toBe("6");
    expect(root.querySelector("ol li").textContent).toBe("1,2,3");
    click(root.querySelector("#more"));
    await flush();
    expect(root.querySelector("i").textContent).toBe("8");
    expect(root.querySelector("ol li").textContent).toBe("1,2,4");
    expect(codes()).toEqual([]);
  });

  test("a write inside the widget to a with: field is E68 and changes nothing", async () => {
    const tpl = `<template name="w" state="max:num=0"><span><button set:max="5">x</button><b text="state.max"></b></span></template>`;
    const root = mount(`${tpl}<main sap state="limit:num=3"><span use="w" with:max="state.limit"></span></main>`);
    click(root.querySelector("button"));
    await flush();
    expect(codes()).toContain("E68");
    expect(root.querySelector("b").textContent).toBe("3");
    expect(root.hasAttribute("limit")).toBe(false);
  });
});

describe("widget inputs: mistakes are errors", () => {
  test("an input the template does not declare is E67 with a did-you-mean", () => {
    mount(`${STEPPER}<main sap state="n:num=1"><span use="stepper" bind:valeu="n"></span></main>`);
    const e = Sap.report().errors.find((x) => x.code === "E67");
    expect(e).toBeTruthy();
    expect(JSON.stringify(e)).toContain("value");
  });

  test("a fixed attribute and an input for the same field on one host is E69", () => {
    mount(`${STEPPER}<main sap state="n:num=1"><span use="stepper" max="5" with:max="state.n"></span></main>`);
    expect(codes()).toContain("E69");
  });

  test("bind: and with: outside an element with use is E67", () => {
    mount(`<main sap state="n:num=1"><span with:max="state.n"></span></main>`);
    expect(codes()).toContain("E67");
  });
});

describe("widget inputs on the save copy", () => {
  test("the outer field holds the linked value and the host holds no copy of it", async () => {
    window.clay = { addDocumentTransform: () => () => {} };
    const root = mount(`${STEPPER}<main sap state="nights:num=2 limit:transient=4"><span id="h" use="stepper" bind:value="nights" with:max="state.limit"></span></main>`);
    click(root.querySelector(".plus"));
    await flush();
    const copy = Sap.atRest(root.cloneNode(true));
    expect(copy.getAttribute("nights")).toBe("3");
    expect(copy.querySelector("#h").hasAttribute("value")).toBe(false);
    expect(copy.querySelector("#h").hasAttribute("max")).toBe(false);
    expect(copy.querySelector("b").textContent).toBe("3");
    expect(copy.querySelector("i").textContent).toBe("4");
    delete window.clay;
  });
});
