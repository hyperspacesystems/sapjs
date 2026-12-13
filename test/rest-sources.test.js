import { mount, Sap } from "./helpers/mount.js";

const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
let hooks;
beforeEach(() => {
  hooks = [];
  window.clay = { addDocumentTransform: (fn) => hooks.push(fn) };
});
afterEach(() => {
  delete window.clay;
});

describe("effects run on the copy at rest", () => {
  test("an effect draws the rest state on the copy and the live page keeps its drawing", async () => {
    const root = mount(`<main sap state="open:bool:transient"><button set:open="!state.open">t</button><i effect="el.textContent = state.open ? 'open' : 'shut'"></i></main>`);
    click(root.querySelector("button"));
    await flush();
    expect(root.querySelector("i").textContent).toBe("open");
    const copy = root.cloneNode(true);
    hooks[0](copy);
    expect(copy.querySelector("i").textContent).toBe("shut");
    expect(root.querySelector("i").textContent).toBe("open");
  });

  test("an effect host keeps its authored children on the copy", async () => {
    const root = mount(`<main sap state="n:transient=1"><div effect="el.querySelector('.num').textContent = 'n' + state.n"><b class="num" sap-ignore>x</b><em>authored</em></div><button set:n="2">2</button></main>`);
    click(root.querySelector("button"));
    await flush();
    const copy = root.cloneNode(true);
    hooks[0](copy);
    expect(copy.querySelector(".num").textContent).toBe("n1");
    expect(copy.querySelector("em").textContent).toBe("authored");
    expect(copy.querySelector("i, div").isConnected).toBe(false);
  });
});

describe("effects inside kept parts stay off the copy", () => {
  test("an effect on a freeze element or inside a cms-template record never draws on the copy", async () => {
    const root = mount(`<main sap state="n:transient=1"><i clay="freeze" effect="el.textContent = 'e' + state.n">authored</i><ul items="rows"><li item cms-template data-id=""><b effect="el.textContent = 'row' + state.n">blank</b></li></ul><button set:n="2">2</button></main>`);
    click(root.querySelector("button"));
    await flush();
    const copy = root.cloneNode(true);
    copy.querySelector("i").textContent = "authored";
    copy.querySelector("b").textContent = "blank";
    hooks[0](copy);
    expect(copy.querySelector("i").textContent).toBe("authored");
    expect(copy.querySelector("b").textContent).toBe("blank");
  });
});

describe("clocks and people rest empty", () => {
  test("now('day') pushes the new day when the tab becomes visible again", async () => {
    const real = Date.now;
    const root = mount(`<main sap from:today="now('day')"><b text="root.today"></b></main>`);
    await flush();
    const before = root.querySelector("b").textContent;
    try {
      Date.now = () => real() + 3 * 86400000;
      document.dispatchEvent(new Event("visibilitychange"));
      await flush();
      expect(root.querySelector("b").textContent).not.toBe(before);
      expect(root.querySelector("b").textContent).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    } finally {
      Date.now = real;
    }
  });

  test("now('day') is this tab's calendar day in the tab and null on the copy, and days() counts from it", async () => {
    const root = mount(`<main sap from:today="now('day')"><b text="root.today ? root.today + ' ' + days(root.today, '2030-01-02') : 'none'"></b></main>`);
    await flush();
    const d = new Date();
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    expect(root.querySelector("b").textContent).toBe(iso + " " + Math.round((Date.UTC(2030, 0, 2) - Date.parse(iso)) / 86400000));
    const copy = root.cloneNode(true);
    hooks[0](copy);
    expect(copy.querySelector("b").textContent).toBe("none");
  });

  test("now(ms) rests at null and now(ms, { rest }) at the value given", async () => {
    const root = mount(`<main sap from:t="now(60000)" from:u="now(60000, { rest: 7 })"><b text="state.t === null ? 'none' : 'time'"></b><i text="state.u"></i></main>`);
    await flush();
    expect(root.querySelector("b").textContent).toBe("time");
    const copy = root.cloneNode(true);
    hooks[0](copy);
    expect(copy.querySelector("b").textContent).toBe("none");
    expect(copy.querySelector("i").textContent).toBe("7");
  });

  test("me() follows clay.me in the tab and is null on the copy", async () => {
    let me = null;
    Object.defineProperty(window.clay, "me", { get: () => me, configurable: true });
    const root = mount(`<main sap from:me="me()"><button show="root.me" text="root.me ? root.me.initials : ''" hidden></button></main>`);
    await flush();
    expect(root.querySelector("button").hidden).toBe(true);
    me = { id: "p1", name: "Ada", initials: "A", color: 1 };
    document.dispatchEvent(new CustomEvent("clay:people"));
    await flush();
    expect(root.querySelector("button").hidden).toBe(false);
    expect(root.querySelector("button").textContent).toBe("A");
    const copy = root.cloneNode(true);
    hooks[0](copy);
    expect(copy.querySelector("button").hidden).toBe(true);
    expect(copy.querySelector("button").textContent).toBe("");
  });

  test("people() draws rows in the tab and none on the copy", async () => {
    const list = [{ id: "p1", name: "Ada", initials: "A", color: 1 }, { id: "p2", name: "Bo", initials: "B", color: 2 }];
    window.clay.people = { list: () => list };
    const root = mount(`<main sap from:people="people()"><div class="faces" each="root.people" key="item.id"><template><span class="avatar" attr:title="item.name" text="item.initials"></span></template></div></main>`);
    await flush();
    expect(root.querySelectorAll(".avatar").length).toBe(2);
    const copy = root.cloneNode(true);
    hooks[0](copy);
    expect(copy.querySelectorAll(".avatar").length).toBe(0);
    expect(root.querySelectorAll(".avatar").length).toBe(2);
  });
});

describe("review fixes", () => {
  test("an effect on a legacy freeze or save-freeze element never draws on the copy", async () => {
    const root = mount(`<main sap state="n:transient=1"><i freeze effect="el.textContent = 'e' + state.n">authored</i><u save-freeze effect="el.textContent = 'u' + state.n">kept</u><button set:n="2">2</button></main>`);
    click(root.querySelector("button"));
    await flush();
    const copy = root.cloneNode(true);
    copy.querySelector("i").textContent = "authored";
    copy.querySelector("u").textContent = "kept";
    hooks[0](copy);
    expect(copy.querySelector("i").textContent).toBe("authored");
    expect(copy.querySelector("u").textContent).toBe("kept");
  });

  test("now('day') in a panel opened on a later day shows that day", async () => {
    const real = Date.now;
    const root = mount(`<main sap state="open:bool:transient"><button set:open="true">open</button><section scope show="state.open" hidden from:today="now('day')"><b text="state.today"></b></section></main>`);
    await flush();
    try {
      Date.now = () => real() + 3 * 86400000;
      const later = new Date(Date.now());
      const expected = `${later.getFullYear()}-${String(later.getMonth() + 1).padStart(2, "0")}-${String(later.getDate()).padStart(2, "0")}`;
      click(root.querySelector("button"));
      await flush();
      expect(root.querySelector("b").textContent).toBe(expected);
    } finally {
      Date.now = real;
    }
  });

  test("me() warns once when the page loads ClayJS without the people plugin", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    try {
      window.clay = { addDocumentTransform: (fn) => hooks.push(fn), ready: Promise.resolve() };
      mount(`<main sap from:me="me()"><b text="root.me ? root.me.name : ''"></b></main>`);
      mount(`<main sap from:people="people()"><b text="root.people.length"></b></main>`);
      await flush();
      await Promise.resolve();
      const said = warn.mock.calls.filter((c) => String(c[0]).includes("people plugin"));
      expect(said).toHaveLength(1);
    } finally {
      warn.mockRestore();
    }
  });
});
