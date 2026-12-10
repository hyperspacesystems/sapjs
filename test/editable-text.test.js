import { mount, Sap } from "./helpers/mount.js";

const LIST = `
  <main sap state="open heading" heading="Books">
    <h1 contenteditable="plaintext-only" text="root.heading">Books</h1>
    <ul items="books">
      <li item data-id="b1">
        <span class="title" bind="title" contenteditable="plaintext-only">Dune</span>
        <article>
          <h2 class="main" contenteditable="plaintext-only" text="item.title">Dune</h2>
          <h3 class="shout" contenteditable="plaintext-only" text="item.title.toUpperCase()">DUNE</h3>
          <p class="plain" text="item.title">Dune</p>
        </article>
      </li>
    </ul>
  </main>`;

// What typing does: the text node changes in place.
const typeInto = (el, text) => { el.firstChild.data = text; };

describe("editable text= paints", () => {
  test("typing in an editable paint of item.NAME writes the record, and every paint shows it", async () => {
    const root = mount(LIST);
    typeInto(root.querySelector(".main"), "Dune Messiah");
    await flush();
    expect(root.querySelector(".title").textContent).toBe("Dune Messiah");
    expect(root.querySelector(".main").textContent).toBe("Dune Messiah");
    expect(root.querySelector(".plain").textContent).toBe("Dune Messiah");
    expect(Sap(root.querySelector("[item]")).title).toBe("Dune Messiah");
  });

  test("typing in an editable paint of root.NAME writes that field", async () => {
    const root = mount(LIST);
    typeInto(root.querySelector("h1"), "Reading");
    await flush();
    expect(Sap(root).heading).toBe("Reading");
    expect(root.querySelector("h1").textContent).toBe("Reading");
  });

  test("a paint that is not editable still repaints from the record", async () => {
    const root = mount(LIST);
    typeInto(root.querySelector(".plain"), "Changed");
    await flush();
    expect(root.querySelector(".plain").textContent).toBe("Dune");
    expect(root.querySelector(".title").textContent).toBe("Dune");
  });

  test("a paint of an expression is never written back", async () => {
    const root = mount(LIST);
    typeInto(root.querySelector(".shout"), "SHOUTED");
    await flush();
    expect(root.querySelector(".title").textContent).toBe("Dune");
    expect(root.querySelector(".shout").textContent).toBe("DUNE");
  });
});
