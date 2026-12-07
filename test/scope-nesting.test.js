import { mount, Sap } from "./helpers/mount.js";

const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));

// Scopes nest: a scope reads its own fields first, then the fields of every scope
// around it; item stays the nearest row; state means the nearest scope in a paint
// and in a click alike; and a bare scope adds no field to the scope around it.
describe("scopes nest", () => {
  test("an inner scope reads an outer field, and an inner field of the same name wins", () => {
    // Fails if handleScope builds the child scope as a plain object: state.color is undefined inside it.
    const root = mount(`
      <main sap state="who=outer color=red">
        <section scope="panel" state="who=inner">
          <b id="a" text="state.who"></b><i id="b" text="state.color"></i>
        </section>
        <u id="c" text="state.who"></u>
      </main>`);
    expect(root.querySelector("#a").textContent).toBe("inner");
    expect(root.querySelector("#b").textContent).toBe("red");
    expect(root.querySelector("#c").textContent).toBe("outer");
    expect(Sap.report().errors).toEqual([]);
  });

  test("item is the saved row inside a scope inside that row", () => {
    // Fails if handleScope resets item to null: item.task throws inside the scope.
    const root = mount(`
      <main sap>
        <ul items="todos">
          <li item state="task=Milk"><div scope state="expanded:bool"><span text="item.task"></span></div></li>
        </ul>
      </main>`);
    expect(root.querySelector("span").textContent).toBe("Milk");
    expect(Sap.report().errors).toEqual([]);
  });

  test("item is the each row inside a scope inside that row", () => {
    const root = mount(`
      <main sap>
        <ul items="people" hidden><li item data-id="a" state="who=Ann"></li><li item data-id="b" state="who=Bo"></li></ul>
        <ol each="state.people"><template><li><div scope><span text="item.who"></span></div></li></template></ol>
      </main>`);
    expect([...root.querySelectorAll("ol span")].map((s) => s.textContent)).toEqual(["Ann", "Bo"]);
  });

  test("a set: action in a saved row reads state as the enclosing scope and item as the row", async () => {
    // Fails if actionCtx takes state from the row: state.tag is then undefined.
    const root = mount(`
      <main sap state="tag=Root picked">
        <ul items="todos">
          <li item state="task=Milk"><button set:picked="state.tag + '/' + item.task">pick</button></li>
        </ul>
        <p text="state.picked"></p>
      </main>`);
    click(root.querySelector("button"));
    await flush();
    expect(root.getAttribute("picked")).toBe("Root/Milk");
    expect(root.querySelector("p").textContent).toBe("Root/Milk");
    expect(Sap.report().errors).toEqual([]);
  });

  test("two saved rows each hold a widget with a bare scope; a click changes only its own", async () => {
    // Fails if Sap(el) and set: inside a scope inside a row resolve to the row: the
    // write then misses the scope's declaration and lands on the app root.
    const row = (t) => `<li item state="task=${t}"><div scope state="expanded:bool:transient"><button set:expanded="!state.expanded">t</button><p show="state.expanded">${t}</p></div></li>`;
    const root = mount(`<main sap><ul items="rows">${row("A")}${row("B")}</ul></main>`);
    const [pa, pb] = root.querySelectorAll("p");
    expect([pa.hidden, pb.hidden]).toEqual([true, true]);
    click(root.querySelectorAll("button")[0]);
    await flush();
    expect([pa.hidden, pb.hidden]).toEqual([false, true]);
    expect(root.hasAttribute("expanded")).toBe(false);
    expect(root.querySelector("[scope]").hasAttribute("expanded")).toBe(false);
  });

  test("an each template whose root has a bare scope keeps row state through a reorder and drops it when the row leaves", async () => {
    // Fails if the row root's state= is never read: set:expanded then lands on the app
    // root and every row opens together.
    const root = mount(`
      <main sap>
        <ul items="people" hidden><li item data-id="a" state="who=Ann"></li><li item data-id="b" state="who=Bo"></li></ul>
        <ol each="state.people"><template><li scope state="expanded:bool:transient"><button set:expanded="!state.expanded">t</button><span text="item.who"></span><em show="state.expanded">o</em></li></template></ol>
      </main>`);
    const drawn = () => [...root.querySelectorAll("ol > li")];
    const ann = drawn()[0];
    click(ann.querySelector("button"));
    await flush();
    expect(drawn().map((r) => r.querySelector("em").hidden)).toEqual([false, true]);
    const list = root.querySelector("[items=people]");
    list.appendChild(list.querySelector("[data-id=a]"));
    Sap.refresh();
    expect(drawn().map((r) => r.querySelector("span").textContent)).toEqual(["Bo", "Ann"]);
    expect(drawn()[1]).toBe(ann);
    expect(drawn().map((r) => r.querySelector("em").hidden)).toEqual([true, false]);
    list.querySelector("[data-id=a]").remove();
    Sap.refresh();
    expect(ann.isConnected).toBe(false);
    list.insertAdjacentHTML("beforeend", '<li item data-id="a" state="who=Ann"></li>');
    Sap.refresh();
    expect(drawn()[1]).not.toBe(ann);
    expect(drawn()[1].querySelector("em").hidden).toBe(true);
  });

  test("Sap(el) inside a scope inside a row returns the scope, and a write to a row field reaches the row", () => {
    // Fails if contextElFor prefers the row over a nearer scope: n reads undefined.
    const root = mount(`
      <main sap>
        <ul items="rows">
          <li item state="task=A"><input bind="note"><div scope="w" state="n:num=1"><b>x</b></div></li>
        </ul>
      </main>`);
    const b = root.querySelector("b");
    expect(Sap(b).n).toBe(1);
    Sap(b).note = "hi";
    Sap(b).task = "Z";
    expect(root.querySelector("[bind=note]").value).toBe("hi");
    expect(root.querySelector("[item]").getAttribute("task")).toBe("Z");
  });

  test("a bare scope adds no field to the scope around it, and scope=\"cart\" still reads as state.cart", () => {
    // Fails if an empty scope name is stored: the app state gains a "" field.
    const root = mount(`
      <main sap state="x=1">
        <div scope state="a=1"></div><div scope state="b=2"></div>
        <section scope="cart" state="total:num=5"></section>
        <p text="state.cart.total"></p>
      </main>`);
    expect(root.querySelector("p").textContent).toBe("5");
    expect(Object.keys(root._sapScope).sort()).toEqual(["cart", "x"]);
  });

  test("a file saved settled with an inner scope reading an outer field mounts with zero writes", () => {
    // Fails if the inner scope cannot read the outer field: the paint then fails with an error.
    mount(`
      <main sap state="who=Ann">
        <section scope state="greet=Hi"><p text="state.greet + ' ' + state.who">Hi Ann</p></section>
      </main>`);
    expect(Sap.status().apps[0].mountWrites).toBe(0);
    expect(Sap.report().errors).toEqual([]);
  });
});

describe("scopes nest: review fixes", () => {
  test("typing into a bind in an each row whose root has a scope edits the record once", () => {
    // Fails if the row root scope claims the row's projection binds: the write then loops until the stack overflows.
    const root = mount(`
      <main sap>
        <ul items="people" hidden><li item data-id="a"><span bind="who">Ann</span></li></ul>
        <ol each="state.people"><template><li scope state="expanded:bool:transient"><input bind="who"></li></template></ol>
      </main>`);
    const input = root.querySelector("ol input");
    let events = 0;
    input.addEventListener("input", () => events++);
    input.value = "Zed";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(events).toBe(1);
    expect(root.querySelector("[item] [bind=who]").textContent).toBe("Zed");
  });

  test("trigger-remove inside a scope inside a saved row removes the row", async () => {
    // Fails if row actions resolve to the nearest scope: the click then removes the widget, not the row.
    const root = mount(`
      <main sap>
        <ul items="todos">
          <li item data-id="a"><div scope state="expanded:bool:transient"><button trigger-remove>x</button></div></li>
          <li item data-id="b"></li>
        </ul>
      </main>`);
    click(root.querySelector("button"));
    await flush();
    expect([...root.querySelectorAll("[item]")].map((r) => r.dataset.id)).toEqual(["b"]);
  });

  test("trigger-remove in an each row whose root has a scope removes the record", async () => {
    const root = mount(`
      <main sap>
        <ul items="people" hidden><li item data-id="a"></li><li item data-id="b"></li></ul>
        <ol each="state.people"><template><li scope state="expanded:bool:transient"><button trigger-remove>x</button></li></template></ol>
      </main>`);
    click(root.querySelector("ol button"));
    await flush();
    expect([...root.querySelectorAll("[item]")].map((r) => r.dataset.id)).toEqual(["b"]);
  });

  test("a set: inside a scope inside a detail panel writes the record the panel shows", async () => {
    // Fails if the write walks only the scope chain: it then declares the field on the app root.
    const root = mount(`
      <main sap state="sel=a">
        <ul items="todos"><li item data-id="a" state="done:bool"></li></ul>
        <aside detail="todos by state.sel"><div scope state="tip:bool:transient"><button set:done="true">done</button></div></aside>
      </main>`);
    click(root.querySelector("aside button"));
    await flush();
    expect(root.querySelector("[item]").getAttribute("done")).toBe("true");
    expect(root.hasAttribute("done")).toBe(false);
  });

  test("an inner calc: that reads an outer calc: gets its value", () => {
    // Fails if calc groups run deepest first only: the inner calc then reads undefined and paints NaN.
    const root = mount(`
      <main sap state="a:num=2" calc:double="state.a * 2">
        <section scope calc:quad="state.double * 2"><b text="state.quad"></b></section>
      </main>`);
    expect(root.querySelector("b").textContent).toBe("8");
  });

  test("an inner declaration hides an outer calc: for writes", async () => {
    // Fails if the read-only check walks past the field's holder: the write then fails with E16.
    const root = mount(`
      <main sap state="a:num=2" calc:total="state.a * 2">
        <section scope state="total:num=5"><button set:total="9">set</button><b text="state.total"></b></section>
      </main>`);
    click(root.querySelector("button"));
    await flush();
    expect(root.querySelector("b").textContent).toBe("9");
    expect(Sap.report().errors).toEqual([]);
  });

  test("a calc: in a scope inside an each row does not show an outer field of the same name", () => {
    const root = mount(`
      <main sap state="d=OUTER">
        <ul items="people" hidden><li item data-id="a"></li></ul>
        <ol each="state.people"><template><li><span scope calc:d="'IN'"><b text="state.d"></b></span></li></template></ol>
      </main>`);
    expect(root.querySelector("ol b").textContent).not.toBe("OUTER");
  });
});

describe("scopes nest: second review fixes", () => {
  test("a named scope inside an each row whose root has a scope is readable from the row", () => {
    // Fails if the row's children are walked into a throwaway object: state.meta is then undefined.
    const root = mount(`
      <main sap>
        <ul items="people" hidden><li item data-id="a"></li></ul>
        <ol each="state.people"><template><li scope><div scope="meta" state="count:num:transient=1"></div><b text="state.meta.count"></b></li></template></ol>
      </main>`);
    expect(root.querySelector("ol b").textContent).toBe("1");
    expect(Sap.report().errors).toEqual([]);
  });

  test("a write from inside a scope does not land in an add-row form's input", async () => {
    // Fails if the write's search takes a composer control: the form's input then gets the value.
    const root = mount(`
      <main sap state="headline=Old">
        <form trigger-add="todos"><input bind="headline"></form>
        <ul items="todos"></ul>
        <section scope state="x:bool"><button set:headline="'New'">set</button></section>
      </main>`);
    click(root.querySelector("section button"));
    await flush();
    expect(root.querySelector("form input").value).toBe("");
    expect(root.getAttribute("headline")).toBe("New");
  });

  test("Sap(el).$remove() in an each row whose root has a scope removes the record", () => {
    const root = mount(`
      <main sap>
        <ul items="people" hidden><li item data-id="a"></li><li item data-id="b"></li></ul>
        <ol each="state.people"><template><li scope state="expanded:bool:transient"><button>x</button></li></template></ol>
      </main>`);
    const proxy = Sap(root.querySelector("ol button"));
    expect(proxy.$key).toBe("a");
    proxy.$remove();
    Sap.refresh();
    expect([...root.querySelectorAll("[item]")].map((r) => r.dataset.id)).toEqual(["b"]);
  });

  test("a scope calc: that reads item.X while computing X is not a cycle", () => {
    // Fails if topoSort matches item.* reads against the scope's own calcs: it then reports E07.
    const root = mount(`
      <main sap>
        <ul items="lines"><li item data-id="a" state="total:num=200">
          <div scope calc:rate="item.total > 100 ? 0.5 : 1" calc:total="item.total * state.rate"><b text="state.total"></b></div>
        </li></ul>
      </main>`);
    expect(root.querySelector("b").textContent).toBe("100");
    expect(Sap.report().errors).toEqual([]);
  });
});
