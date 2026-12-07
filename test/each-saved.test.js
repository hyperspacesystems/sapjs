import { mount, Sap } from "./helpers/mount.js";
import { paintsOf, ownsAttr, stripPaints } from "../src/ownership.js";

const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
const PAGE = `<main sap state="open:transient">
  <section items="notes">
    <article item data-id="a" state="label=Alpha"></article>
    <article item data-id="b" state="label=Beta"></article>
  </section>
  <ul id="list" each="state.notes">
    <template><li class:on="state.open === item.$key"><button set:open="item.$key" text="item.label"></button></li></template>
  </ul>
</main>`;
const rows = (root) => [...root.querySelectorAll("#list > li")];
const labels = (root) => rows(root).map((r) => r.textContent);

// Mounts html, then opens what it saves as a fresh page.
function reopen(root) {
  const html = root.outerHTML;
  return mount(html);
}

describe("rows of each are saved in the file", () => {
  test("a fresh open takes back the saved rows: no second copy, the same elements, no writes", () => {
    // Fails if saved rows are not adopted: the list doubles to four rows.
    const first = mount(PAGE);
    expect(labels(first)).toEqual(["Alpha", "Beta"]);
    const html = first.outerHTML;
    document.body.innerHTML = html;
    const saved = [...document.querySelectorAll("#list > li")];
    Sap._reset();
    const app = Sap.mount(document.querySelector("[sap]"));
    expect(rows(app.root)).toEqual(saved);
    expect(rows(app.root).every((r, i) => r === saved[i])).toBe(true);
    expect(app._stats.viewWrites).toBe(0);
    expect(app._mountWrites).toBe(0);
    expect(Sap.report().errors).toEqual([]);
  });

  test("a saved row whose item is gone is removed, and a new item gets a row", () => {
    const root = mount(PAGE);
    const html = root.outerHTML.replace('data-id="a"', 'data-id="c"');
    expect(html).toContain('data-key="a"');
    const again = mount(html);
    expect(rows(again).map((r) => r.getAttribute("data-key"))).toEqual(["c", "b"]);
    expect(labels(again)).toEqual(["Alpha", "Beta"]);
  });

  test("a saved row with the same key as another is dropped", () => {
    const root = mount(PAGE);
    const row = rows(root)[0].outerHTML;
    const again = mount(root.outerHTML.replace(row, row + row));
    expect(rows(again).map((r) => r.getAttribute("data-key"))).toEqual(["a", "b"]);
  });

  test("saved rows from an older version of the template are drawn again", () => {
    // Fails if adoption skips the fingerprint: the rows would keep the old markup.
    const root = mount(PAGE);
    const html = root.outerHTML.replace('<template><li class:on', '<template><li data-v="2" class:on');
    const again = mount(html);
    expect(rows(again).map((r) => r.getAttribute("data-v"))).toEqual(["2", "2"]);
    expect(again.querySelectorAll("#list > li").length).toBe(2);
  });

  test("editing the template on the open page draws the rows again", async () => {
    const root = mount(PAGE);
    const tmpl = root.querySelector("#list > template");
    tmpl.content.firstElementChild.setAttribute("data-v", "3");
    Sap.refresh();
    await flush();
    expect(rows(root).map((r) => r.getAttribute("data-v"))).toEqual(["3", "3"]);
  });

  test("a saved row holding text that looks like a moustache does not halt the next open", () => {
    // Fails if lint reads saved rows: E02 would halt the app.
    const root = mount(PAGE.replace("label=Alpha", "label={{x}}"));
    expect(labels(root)[0]).toBe("{{x}}");
    reopen(root);
    expect(Sap.report().errors.map((e) => e.code)).toEqual([]);
  });

  test("ClayJS reads a saved row as painted: its inside, sap-drawn and data-key", () => {
    const root = mount(PAGE);
    const row = rows(root)[0];
    const p = paintsOf(row);
    expect(p.text).toBe(true);
    expect(p.attrs).toEqual(expect.arrayContaining(["sap-drawn", "data-key"]));
    expect(ownsAttr(row, "data-key")).toBe(true);
    expect(ownsAttr(root.querySelector("#list > template"), "data-key")).toBe(false);
    expect(ownsAttr(root.querySelector("article"), "data-key")).toBe(false);
  });

  test("the copy a save paints holds the rows at rest, once", async () => {
    const root = mount(PAGE);
    click(rows(root)[1].querySelector("button"));
    await flush();
    expect(rows(root)[1].classList.contains("on")).toBe(true);
    const copy = Sap.atRest(root.cloneNode(true));
    expect([...copy.querySelectorAll("#list > li")].map((r) => r.classList.contains("on"))).toEqual([false, false]);
    expect(copy.querySelectorAll("#list > li").length).toBe(2);
  });
});

describe("milestone 5 review fixes", () => {
  test("a merge never reads rows: leaving out paints removes them, and an authored element in the list stays", () => {
    const root = mount(PAGE.replace("</template>", '</template><li class="empty" show="!state.notes.length">None yet</li>'));
    expect(root.querySelector(".empty")).not.toBeNull();
    const copy = root.cloneNode(true);
    stripPaints(copy);
    expect(copy.querySelectorAll("#list > li:not(.empty)")).toHaveLength(0);
    expect(copy.querySelector(".empty")).not.toBeNull();
  });

  test("a saved row emptied since it was drawn is drawn again", () => {
    const root = mount(PAGE);
    const html = root.outerHTML.replace(/(<li[^>]*data-key="a"[^>]*>)[\s\S]*?(<\/li>)/, "$1$2");
    expect(html).toMatch(/data-key="a"[^>]*><\/li>/);
    expect(labels(mount(html))).toEqual(["Alpha", "Beta"]);
  });

  test("rows drawn from a named template whose state= changed are drawn again on a fresh open", () => {
    const html = `<main sap><template name="row" state="n:num:transient=1"><li text="state.n"></li></template><section items="notes"><article item data-id="a" state="label=Alpha"></article></section><ul id="list" each="state.notes" use="row"></ul></main>`;
    const root = mount(html);
    expect(labels(root)).toEqual(["1"]);
    const saved = root.outerHTML.replace('<template name="row" state="n:num:transient=1">', '<template name="row" state="n:num:transient=5">');
    expect(labels(mount(saved))).toEqual(["5"]);
  });
});
