import { mount, Sap } from "./helpers/mount.js";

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

});
