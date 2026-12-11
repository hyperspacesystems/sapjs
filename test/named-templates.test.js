import { mount, type, Sap } from "./helpers/mount.js";
import { paintsOf, stripPaints, ownsAttr } from "../src/ownership.js";

const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
const codes = () => Sap.report().errors.map((e) => e.code);

const STEPPER = `<template name="stepper" state="data-value:num=0 data-max:num=5">
  <div class="stepper"><button class="minus" set:value="state.value - 1" attr:disabled="state.value <= 0">-</button><output text="state.value + '/' + state.max">0/5</output><button class="plus" set:value="state.value + 1" attr:disabled="state.value >= state.max">+</button></div>
</template>`;

// Named templates: <template name> holds one root element; use="NAME" draws it inside the
// host, which is a scope of its own; the drawn root carries sap-drawn and is saved.
describe("named templates and use", () => {
  test("use draws the template inside the host, marked with the template's fingerprint", () => {
    // Fails if use draws nothing: the host stays empty.
    const root = mount(`<main sap>${STEPPER}<div id="a" use="stepper" data-value="2" data-max="8"></div></main>`);
    const drawn = root.querySelector("#a > [sap-drawn]");
    expect(drawn).not.toBeNull();
    expect(drawn.classList.contains("stepper")).toBe(true);
    expect(drawn.getAttribute("sap-drawn")).toMatch(/^[0-9a-z]+$/);
    expect(drawn.querySelector("output").textContent).toBe("2/8");
    expect(codes()).toEqual([]);
  });

  test("every use has its own state, read from and written to its host", async () => {
    // Fails if hosts share one scope: a click on one stepper then moves both.
    const root = mount(`<main sap>${STEPPER}<div id="a" use="stepper" data-value="2"></div><div id="b" use="stepper"></div></main>`);
    click(root.querySelector("#a .plus"));
    await flush();
    expect(root.querySelector("#a").getAttribute("data-value")).toBe("3");
    expect(root.querySelector("#b").hasAttribute("data-value")).toBe(false);
    expect(root.querySelector("#a output").textContent).toBe("3/5");
    expect(root.querySelector("#b output").textContent).toBe("0/5");
    expect(root.querySelector("#b .minus").hasAttribute("disabled")).toBe(true);
  });

  test("a file saved after drawing mounts with zero writes", () => {
    // Fails if the engine redraws or repaints a settled widget at mount.
    const first = mount(`<main sap>${STEPPER}<div use="stepper" data-value="4"></div></main>`);
    expect(Sap.status().apps[0].mountWrites).toBeGreaterThan(0);
    const saved = first.outerHTML;
    mount(saved);
    expect(Sap.status().apps[0].mountWrites).toBe(0);
    expect(codes()).toEqual([]);
  });

  test("a template changed since the save is drawn again once", () => {
    // Fails if the engine trusts saved insides whatever the template says.
    const first = mount(`<main sap>${STEPPER}<div use="stepper"></div></main>`);
    const saved = first.outerHTML.replace('<div class="stepper">', '<div class="stepper v2"><b>new</b>');
    const root = mount(saved);
    expect(root.querySelector("[use] > [sap-drawn] b")).not.toBeNull();
    expect(Sap.status().apps[0].mountWrites).toBeGreaterThan(0);
    mount(root.outerHTML);
    expect(Sap.status().apps[0].mountWrites).toBe(0);
  });

  test("an empty drawn root is drawn again", () => {
    // Fails if only the fingerprint is checked: a merge that left the drawn root empty would stay empty.
    const first = mount(`<main sap>${STEPPER}<div use="stepper"></div></main>`);
    first.querySelector("[sap-drawn]").replaceChildren();
    const root = mount(first.outerHTML);
    expect(root.querySelector("[sap-drawn] output")).not.toBeNull();
  });

  test("an unknown template name reports E60 with a hint and keeps the saved insides", () => {
    const root = mount(`<main sap>${STEPPER}<div use="steper"><p class="kept">saved</p></div></main>`);
    expect(codes()).toContain("E60");
    expect(Sap.report().errors.find((e) => e.code === "E60").didYouMean).toBe("stepper");
    expect(root.querySelector(".kept")).not.toBeNull();
  });

  test("a template without exactly one element root, or with a saved list, reports E61", () => {
    mount(`<main sap><template name="two"><b></b><i></i></template><div use="two"></div></main>`);
    expect(codes()).toContain("E61");
    mount(`<main sap><template name="list"><div><ul items="xs"></ul></div></template><div use="list"></div></main>`);
    expect(codes()).toContain("E61");
  });

  test("two templates with one name in one app report E62", () => {
    mount(`<main sap><template name="x"><b>1</b></template><template name="x"><b>2</b></template><div use="x"></div></main>`);
    expect(codes()).toContain("E62");
  });

  test("a template that draws itself through use reports E63 and stops", () => {
    // Fails if drawing recurses: the mount never ends.
    mount(`<main sap><template name="a"><div><span use="b"></span></div></template><template name="b"><div><span use="a"></span></div></template><section use="a"></section></main>`);
    expect(codes()).toContain("E63");
  });

  test("a host with content of its own and no drawn root reports E65 and is not drawn over", () => {
    const root = mount(`<main sap>${STEPPER}<div use="stepper"><p class="mine">mine</p></div></main>`);
    expect(codes()).toContain("E65");
    expect(root.querySelector(".mine")).not.toBeNull();
    expect(root.querySelector("[sap-drawn]")).toBeNull();
  });

  test("a bind inside drawn insides edits the host's field", async () => {
    // Fails if the drawn bind is read as a field of its own: the host attribute never changes.
    const root = mount(`<main sap><template name="field" state="data-label"><label><input bind="label"></label></template><div id="h" use="field" data-label="Hi"></div></main>`);
    const input = root.querySelector("#h input");
    expect(input.value).toBe("Hi");
    type(input, "Yo");
    await flush();
    expect(root.querySelector("#h").getAttribute("data-label")).toBe("Yo");
    expect(codes()).toEqual([]);
  });

  test("a set: inside drawn insides in a saved row writes the host, and Sap(el) returns the host", async () => {
    // Fails if drawn insides resolve to the row: the value then lands on the row.
    const root = mount(`<main sap>${STEPPER}<ul items="rooms"><li item data-id="r1" state="data-value:num" data-value="9"><div use="stepper" data-value="1"></div></li></ul></main>`);
    const host = root.querySelector("[use]");
    click(host.querySelector(".plus"));
    await flush();
    expect(host.getAttribute("data-value")).toBe("2");
    expect(root.querySelector("[item]").getAttribute("data-value")).toBe("9");
    expect(Sap(host.querySelector("output")).$el).toBe(host);
  });

  test("drawn insides read the scopes around the host, and item is the row", () => {
    const root = mount(`<main sap state="unit=kg"><template name="tag"><span text="item.label + ' ' + state.unit"></span></template><ul items="xs"><li item data-id="x" state="label=Box"><b use="tag"></b></li></ul></main>`);
    expect(root.querySelector("[sap-drawn]").textContent).toBe("Box kg");
  });

  test("each with use draws rows from the named template, each row with its own template state", async () => {
    // Fails if each needs an inline <template>: E42 and no rows.
    const root = mount(`<main sap>
      <template name="row" state="expanded:bool:transient"><li><button set:expanded="!state.expanded">t</button><span text="item.who"></span><em show="state.expanded">x</em></li></template>
      <ul items="people" hidden><li item data-id="a" state="who=Ann"></li><li item data-id="b" state="who=Bo"></li></ul>
      <ol each="state.people" use="row"></ol></main>`);
    const rows = () => [...root.querySelectorAll("ol > li")];
    expect(rows().map((r) => r.querySelector("span").textContent)).toEqual(["Ann", "Bo"]);
    click(rows()[1].querySelector("button"));
    await flush();
    expect(rows().map((r) => r.querySelector("em").hidden)).toEqual([true, false]);
    expect(codes()).toEqual([]);
  });

  test("a template that uses itself through each draws a tree three levels deep", () => {
    const root = mount(`<main sap calc:tree="[{id:'a', t:'A', kids:[{id:'b', t:'B', kids:[{id:'c', t:'C', kids:[]}]}]}]">
      <template name="node"><li><span text="item.t"></span><ul each="item.kids" key="item.id" use="node"></ul></li></template>
      <ul each="state.tree" key="item.id" use="node"></ul></main>`);
    expect([...root.querySelectorAll("span")].map((s) => s.textContent)).toEqual(["A", "B", "C"]);
    expect(codes()).toEqual([]);
  });

  test("ownership reports a host's whole inside as painted and the fingerprint as a painted attribute", () => {
    // Fails if ownership.js does not know hosts: ClayJS would compare and merge drawn copies as edits,
    // and a template edit that changes no text would never reach the file.
    const root = mount(`<main sap>${STEPPER}<div use="stepper" data-value="3"></div></main>`);
    const host = root.querySelector("[use]");
    const drawn = root.querySelector("[sap-drawn]");
    expect(paintsOf(host).text).toBe(true);
    expect(paintsOf(drawn).attrs).toContain("sap-drawn");
    expect(ownsAttr(drawn, "sap-drawn")).toBe(true);
    expect(ownsAttr(host, "data-value")).toBe(false);
    const copy = root.cloneNode(true);
    stripPaints(copy);
    expect(copy.querySelector("[use]").children.length).toBe(0);
    expect(copy.querySelector("[use]").getAttribute("data-value")).toBe("3");
  });
});

describe("named templates: review fixes", () => {
  test("a template that would keep a saved value inside its drawn insides reports E61", () => {
    // Fails without the check: the value is written inside drawn insides, which ClayJS never saves.
    const cases = [
      `${STEPPER}<template name="card"><div><span use="stepper"></span></div></template>`,
      `<template name="card"><div><nav scope state="data-tab=a"></nav></div></template>`,
      `<template name="card"><div><p scope><input bind="note"></p></div></template>`,
      `<template name="card"><div><textarea persist></textarea></div></template>`,
      `<template name="card"><div><p contenteditable>x</p></div></template>`,
      `<template name="card"><div><p editmode:contenteditable inert-contenteditable="true">x</p></div></template>`,
    ];
    for (const c of cases) {
      const root = mount(`<main sap>${c}<section use="card"></section></main>`);
      expect(codes()).toContain("E61");
      expect(root.querySelector("section > [sap-drawn]")).toBeNull();
    }
  });

  test("unsaved fields and unsaved binds inside a template are fine", () => {
    mount(`<main sap><template name="card"><div><nav scope state="tab:transient=a"><input bind="tab"></nav><p scope><input bind="q" transient></p></div></template><section use="card"></section></main>`);
    expect(codes()).toEqual([]);
  });

  test("a drawn root relabelled with the template's new fingerprint but holding old insides is drawn again", async () => {
    // Fails if the attribute alone is trusted: a merge that copied the new label onto old children keeps them.
    const v2 = STEPPER.replace('<div class="stepper">', '<div class="stepper"><i>reset</i>');
    const other = mount(`<main sap>${v2}<div use="stepper"></div></main>`);
    const newFp = other.querySelector("[sap-drawn]").getAttribute("sap-drawn");
    const newTmpl = other.querySelector("template[name]").cloneNode(true);
    const root = mount(`<main sap>${STEPPER}<div use="stepper"></div></main>`);
    root.querySelector("template[name]").replaceWith(newTmpl);
    root.querySelector("[sap-drawn]").setAttribute("sap-drawn", newFp);
    expect(root.querySelector("[sap-drawn] i")).toBeNull();
    Sap(root.querySelector("[use]")).value = 1;
    await flush();
    expect(root.querySelector("[sap-drawn] i")).not.toBeNull();
  });

  test("typing into a widget's input keeps the input's saved value in step, so the saved file mounts with zero writes", async () => {
    const root = mount(`<main sap><template name="field" state="data-label"><label><input bind="label"></label></template><div use="field" data-label="Hi"></div></main>`);
    const input = root.querySelector("input");
    type(input, "Yo");
    await flush();
    expect(input.getAttribute("value")).toBe("Yo");
    mount(root.outerHTML);
    expect(Sap.status().apps[0].mountWrites).toBe(0);
  });

  test("a widget whose root paints an empty text is not drawn again on every open", () => {
    // Fails if every empty drawn root counts as emptied by a merge.
    const first = mount(`<main sap><template name="badge" state="label"><span class="badge" text="state.label">Label</span></template><b use="badge"></b></main>`);
    expect(first.querySelector("[sap-drawn]").textContent).toBe("");
    mount(first.outerHTML);
    expect(Sap.status().apps[0].mountWrites).toBe(0);
  });

  test("a write from a widget to a field nobody declared is refused, not saved on the app root", async () => {
    const root = mount(`<main sap><template name="acc"><div><button set:open="!state.open">t</button></div></template><div use="acc"></div><div use="acc"></div></main>`);
    click(root.querySelector("button"));
    await flush();
    expect(codes()).toContain("E12");
    expect(root.hasAttribute("open")).toBe(false);
    expect(root.getAttribute("state")).toBeNull();
  });

  test("Sap(host) reads the host's typed field, not the drawn input", () => {
    const root = mount(`<main sap><template name="n" state="data-value:num=0"><div><input bind="value"></div></template><div use="n" data-value="4"></div></main>`);
    const s = Sap(root.querySelector("[use]"));
    expect(s.value).toBe(4);
    s.value = 7;
    expect(s.value).toBe(7);
  });

  test("a bind inside drawn insides shows and edits a saved row's field, wherever the widget sits", async () => {
    const root = mount(`<main sap><template name="ed"><p><input bind="room"></p></template><template name="nm"><p><input bind="who"></p></template>
      <b use="nm"></b><input id="who" bind="who" value="Ann">
      <ul items="rooms"><li item data-id="r1" state="room" room="Queen"><b use="ed"></b></li></ul></main>`);
    const inputs = root.querySelectorAll("[sap-drawn] input");
    expect(inputs[0].value).toBe("Ann");
    expect(inputs[1].value).toBe("Queen");
    type(inputs[1], "King");
    await flush();
    expect(root.querySelector("[item]").getAttribute("room")).toBe("King");
    expect(codes()).toEqual([]);
  });

  test("use on a saved row, list, detail panel or app root reports E66", () => {
    mount(`<main sap>${STEPPER}<ul items="xs"><li item data-id="a" use="stepper"></li></ul></main>`);
    expect(codes()).toContain("E66");
  });
});

describe("named templates: second review fixes", () => {
  test("the mount checks read inside a named template, so a password bound in one halts the app", () => {
    // Fails if lint skips <template name>: the password would be drawn and saved.
    mount(`<main sap><template name="login" state="data-pw"><form><input type="password" bind="pw"></form></template><div use="login"></div></main>`);
    expect(codes()).toContain("E31");
    mount(`<main sap><template name="c"><b>{{x}}</b></template><div use="c"></div></main>`);
    expect(codes()).toContain("E02");
  });

  test("a stale drawn copy that breaks the mount checks is drawn again instead of halting the app", () => {
    const root = mount(`<main sap><template name="c"><div text="'ok'">ok</div></template><div use="c"><div sap-drawn="old"><b x-text="a">{{stale}}</b></div></div></main>`);
    expect(codes()).toEqual([]);
    expect(root.querySelector("[sap-drawn]").textContent).toBe("ok");
  });

  test("an edit inside an each= template nested in a named template changes the fingerprint", () => {
    const fp = (inner) => mount(`<main sap calc:xs="[]"><template name="p"><ul each="state.xs"><template><li>${inner}</li></template></ul></template><div use="p"></div></main>`).querySelector("[sap-drawn]").getAttribute("sap-drawn");
    expect(fp("a")).not.toBe(fp("b"));
  });

  test("a bind in a widget inside a nested saved list shows the outer row's field", () => {
    const root = mount(`<main sap><template name="ed"><p><input bind="floor"></p></template>
      <ul items="floors"><li item data-id="f1" state="floor" floor="First"><ul items="rooms"><li item data-id="r1" state="room" room="101"><b use="ed"></b></li></ul></li></ul></main>`);
    expect(root.querySelector("[sap-drawn] input").value).toBe("First");
  });

  test("a host added by a script takes writes before the first pass reaches it, and its own state= wins", async () => {
    const root = mount(`<main sap>${STEPPER}<template name="t" state="mode=a"><p><b text="state.mode"></b><button set:mode="'c'">c</button></p></template><div id="m" use="t" state="mode:transient=b"></div></main>`);
    const host = document.createElement("div");
    host.setAttribute("use", "stepper");
    root.appendChild(host);
    Sap(host).value = 5;
    expect(host.getAttribute("data-value")).toBe("5");
    click(root.querySelector("#m button"));
    await flush();
    expect(Sap(root.querySelector("#m")).mode).toBe("c");
    expect(root.querySelector("#m").hasAttribute("mode")).toBe(false);
  });

  test("radio buttons in a widget keep their saved checked state, so the saved file opens with zero writes", async () => {
    const root = mount(`<main sap><template name="rate" state="data-stars=2"><p><input type="radio" name="s" value="1" bind="stars"><input type="radio" name="s" value="2" bind="stars"></p></template><div use="rate"></div></main>`);
    const [one, two] = root.querySelectorAll("input");
    expect(two.hasAttribute("checked")).toBe(true);
    one.checked = true;
    one.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    expect([one.hasAttribute("checked"), two.hasAttribute("checked")]).toEqual([true, false]);
    mount(root.outerHTML);
    expect(Sap.status().apps[0].mountWrites).toBe(0);
  });

  test("use on an element that cannot hold a drawn copy reports E66", () => {
    mount(`<main sap>${STEPPER}<textarea use="stepper"></textarea></main>`);
    expect(codes()).toContain("E66");
  });

  test("a tree that recurses through a helper widget draws every level", () => {
    const root = mount(`<main sap calc:tree="[{id:'a', t:'A', kids:[{id:'b', t:'B', kids:[]}]}]">
      <template name="node"><li><span text="item.t"></span><div use="drawer"></div></li></template>
      <template name="drawer"><div><ul each="item.kids" key="item.id" use="node"></ul></div></template>
      <ul each="state.tree" key="item.id" use="node"></ul></main>`);
    expect([...root.querySelectorAll("span")].map((s) => s.textContent)).toEqual(["A", "B"]);
    expect(codes()).toEqual([]);
  });

  test("a widget's calc: inside an each= row does not show an outer field of the same name", () => {
    const root = mount(`<main sap state="dbl:num=999" calc:xs="[{id:1}]"><template name="w"><p><i calc:dbl="2"></i><b text="state.dbl"></b></p></template>
      <ul each="state.xs" key="item.id"><template><li><i use="w"></i></li></template></ul></main>`);
    expect(root.querySelector("li b").textContent).not.toBe("999");
  });

  test("rows of each with use are drawn again when their template changes", async () => {
    const root = mount(`<main sap calc:xs="[{id:1}]"><template name="r"><li>old</li></template><ul each="state.xs" key="item.id" use="r"></ul></main>`);
    root.querySelector("template[name]").content.firstElementChild.textContent = "new";
    Sap.refresh();
    expect(root.querySelector("ul > li").textContent).toBe("new");
  });

  test("a template inside sap-ignore is not used", () => {
    const root = mount(`<main sap><div sap-ignore><template name="t"><b>demo</b></template></div><template name="t"><b>real</b></template><p use="t"></p></main>`);
    expect(root.querySelector("[sap-drawn]").textContent).toBe("real");
    expect(codes()).toEqual([]);
  });

  test("a bound editable heading is allowed in a template, and a saved row is not", () => {
    mount(`<main sap><template name="h" state="data-title"><div><h2 bind="title" contenteditable="plaintext-only">x</h2></div></template><div use="h"></div></main>`);
    expect(codes()).toEqual([]);
    mount(`<main sap><template name="r"><div><li item data-id="a">x</li></div></template><div use="r"></div></main>`);
    expect(codes()).toContain("E10");
  });
});
