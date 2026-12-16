# sap

**Reactive library for HTML file apps. No build step, no virtual DOM, no state object.**

Sap is a tiny reactive layer for HTML file apps and hand-written HTML files. You declare state, formulas, and paints as plain attributes; Sap rebuilds everything from the live DOM on every change. The DOM is the only store, so the file you save *is* the app: open it in any browser, it runs.

**Building an app?** Read the [guide](https://saphtml.com/guide.html) ([Markdown](./guide.md)): where each piece of data goes, which feature fits each part of an app, three complete tested apps, and a trap table. Not sure you need it? [Pick your problems](https://clayjs.com/docs/start/) first.

```html
<script src="https://cdn.jsdelivr.net/npm/@panphora/sapjs/dist/sap.min.js"></script>

<main sap>
  <input type="number" bind="qty" value="3">
  <input type="number" bind="price" value="10">
  <output calc:total="state.qty * state.price" text:usd="state.total"></output>
</main>
```

Type in either box and the total repaints. That is the whole program. There is no JavaScript to write.

---

## Why

- **The DOM is the state.** No store to sync, no hydration mismatch. Edit a field by hand in devtools, paste from the console, receive a live-sync morph: the next pass reads it and repaints. Same code path as a keystroke.
- **The saved file is correct before JS runs.** Every paint targets a real attribute (`hidden`, `value`, `textContent`, `disabled`), so view-source is legible and pre-JS renders right.
- **One write path.** Every change is a property write plus a synthetic `input`/`change` event. Persistence, undo, and recompute all hang off the same event, so they never diverge.
- **Failures are loud and attributed.** A typo'd field name, a foreign-dialect attribute, a calc cycle: each prints a stable error code, the element's CSS path, the authored source, and a copy-pasteable fix. Agents can author Sap files and read back exactly what is wrong.
- **It runs anywhere.** Standalone in any `.html` file, or wired into [Hyperclay™](https://hyperclay.com) for autosave, versioning, and real-time collaboration with zero extra code.

---

## The mental model

Three ideas, mapped to attributes:

| | What | Attributes |
|---|---|---|
| **structure** | declared state | `state=`, `bind`, `items`, `scope` |
| **compute** | derived values | `calc:` |
| **paint** | output + side effects | `text`, `show`, `attr:`, `class:`, `css:`, `effect=` |

Reads are expressions over `state` (the nearest scope) and `item` (the nearest row). Writes go through `Sap(el)` in your `onclick` handlers, or the action attributes (`set:`, `trigger-*`, `move:`, `sort:`).

---

## Install

Drop-in (auto-mounts every `[sap]` on load):

```html
<script src="https://cdn.jsdelivr.net/npm/@panphora/sapjs/dist/sap.min.js"></script>
```

Or as a module:

```js
import Sap from "@panphora/sapjs";
```

```bash
npm install @panphora/sapjs
```

Importing the module also mounts every `[sap]` root on `DOMContentLoaded`. Call `Sap.mount(rootOrSelector)` to start an app on a `[sap]` root added later, or `Sap.mount()` to rescan. `Sap.mounts` is separate: it is the object of element handlers that `mount:NAME` attributes call. `Sap.config({ formats, sources, mounts })` registers entries on `Sap.formats`, `Sap.sources` and `Sap.mounts` in one call.

## Internal explainer

For the source-grounded walkthrough with live demos, open `docs/sapjs-explained.html` directly in a browser. It is a self-contained file with the real `dist/sap.js` engine inlined, so it works from `file://` with no network or build step.

Edit `docs/sapjs-explained.template.html`, then run:

```bash
npm run build:docs
```

That regenerates `docs/sapjs-explained.html` and refreshes the inlined engine from `dist/sap.js`.

---

## Quickstart

A complete todo app, with no JavaScript at all. Copy it into a `.html` file and open it.

```html
<script src="https://cdn.jsdelivr.net/npm/@panphora/sapjs/dist/sap.min.js"></script>

<main sap>
  <form trigger-add="todos">
    <input bind="title" placeholder="What needs doing?" required autofocus>
  </form>

  <ul items="todos">
    <li item template>
      <input type="checkbox" bind="done">
      <span bind="title" contenteditable="plaintext-only"></span>
      <button trigger-remove>✕</button>
    </li>
  </ul>

  <output text="plural(count(state.todos, t => !t.done), 'task', 'tasks') + ' left'"></output>
</main>
```

The form's input is named `title`, the same as the row's field. On Enter, `trigger-add` clones the template, copies the form's matching fields into the new row, and clears the box. `required` lets the browser block empty submits natively. `count(...)` sees every row live. Nothing is stored anywhere but the DOM.

---

## How it works

**Every change triggers one pass.** A pass rebuilds all in-memory state by reading the DOM top to bottom: every `state=`, `bind`, and `items=` is read into an object, `calc:` fields compute, then paints write only what changed. Two things are kept between passes: each element's parsed attributes, dropped the moment any of its attributes change, and the object of an `items=` row whose element and everything inside it are unchanged. A row that changed gets a new object; a kept row's declared fields are written back every pass, so a format that changes them sees them restored, while properties a format adds stay on it until the row changes. No field value survives a change to the element it came from: a kept row's fields are restored from its last read, and any change at or below that row discards it, which is why a hand-edit in devtools, a console paste, or a live-sync morph all just work: each is simply the next pass's input.

**The page is saved fully painted.** Paints and `each=` rows are saved in the HTML file, so the page shows its lists and computed values before any script runs and mounts with zero writes. When ClayJS saves, full SapJS (`sap.js`, not the SapJS core that ClayJS loads by itself) paints the copy being saved at rest, as a fresh open would show it, without changing the open tab. Searches, filters, sorts, open accordions, open records, clocks and people never reach the file. A tab already at rest skips this pass. Without ClayJS, a host calls `Sap.atRest(copy)` on a copy of the page before writing it, never on the live page.

**Passes are batched.** A burst of writes coalesces into one pass on the next microtask, so reading painted output on the line right after a write sees the old DOM. Call `Sap.refresh()` for an immediate synchronous pass when you must read painted output now.

**One write path, three steps.** A write (1) sets the control's live value, (2) mirrors it into a serializable attribute so view-source and save reflect it, then (3) fires synthetic `input` + `change` events. Because a programmatic write looks exactly like typing, autosave, undo, and recompute all observe it the same way. Two consequences follow: paints write silently (no event, to avoid feedback loops), and undo/redo replay needs the Hyperclay bridge, since replaying an attribute fires no event.

**Scopes and rows.** `sap`, `scope`, `items=`/`item`, and `detail=` are the boundaries that form the state tree. A `bind` or `calc:` belongs to its nearest scope or row, including when a `scope` sits inside a row. A write (`set:`, `bind`, or `Sap(el).field = value`) goes to the nearest scope or row that binds or declares the field. A scope reads its own fields first, then the fields of every scope around it up to the app. A field in an inner scope with the same name hides the outer one for that part of the page. In both paints and click actions, `state` is the nearest scope. A row is not a scope for `state`: inside a row, `state` is the scope around the list, or a scope inside the row. `item` is always the nearest row, through any number of scopes inside that row. `root` is always the app scope. `Sap(el)` returns the nearest scope or row, so a scope inside a row is returned instead of the row. `Sap(el.closest("[item]"))` still reaches the row. `scope="cart"` is read from the parent as `state.cart`. A bare `scope` makes a scope with no name and adds no field to the scope around it.

---

## Vocabulary

### Declaring state

```html
<main sap state="filter=all step:num=1 done:bool">
```

`state=` declares attribute-carried fields on a scope. Bare = string, `:num` = number, `:bool` = boolean, `name=value` = default. `bind` declares a field carried by a control. `items` declares a field that is an array of rows. `scope="name"` nests a child state object readable as `state.name`. A bare `scope` attribute makes a scope with no name and adds no field to the scope around it, so the same markup can repeat in every row with its own state.

### `bind` — two-way, by control type

The control is the contract. No modifiers, ever.

| Control | Value |
|---|---|
| `input[type=text/email/url]`, `textarea` | string |
| `input[type=number/range]` | number |
| `input[type=checkbox]` | boolean |
| `input[type=radio]` (group by `name`) | the checked value |
| `input[type=date/time]` | ISO string |
| `select` | selected value |
| `select[multiple]` | array of values |
| `[contenteditable]`, text leaf | textContent |

Binding a `type=file` is always a mount error (`E32`); files never serialize into an HTML file. Binding a `type=password` halts unless you add `transient` (`E31`). `transient` (the bare attribute, or a `state="field:transient"` suffix) keeps a value in the live DOM only: Sap drives the app from it but strips it from the saved file, so passwords and search boxes never persist.

Note: `<select>` and `<textarea>` now mirror their live value to attributes the way checkbox/radio/number/text do — a `<select>` writes `selected` on the chosen option, a `<textarea>` writes a cursor-safe `data-value` that finalizes to `textContent` on save — so a programmatic change survives a save. `[contenteditable]`/text-leaf bindings carry no attribute: they persist because their `textContent` is saved with the DOM as-is.

#### `step` on a bound text input

A `step` attribute on a bound text-kind input (`type=text/tel/search`) makes ArrowUp/ArrowDown adjust the value, the way a native `type=number` already does, but without the spinner and with centered styling intact. ArrowUp adds `step`, ArrowDown subtracts it, Shift multiplies the step by 10, and optional `min`/`max` attributes clamp the result. The write goes through the one write path, so calcs and paints recompute on the next pass. Opt-in only: no `step`, no stepping. Native `type=number` inputs are left alone.

### `calc:` — computed fields

```html
<dd calc:subtotal="sum(state.lines, 'linetotal')" text:usd2="state.subtotal"></dd>
<dd calc:total="state.subtotal + state.tax" text:usd2="state.total"></dd>
```

Place the formula beside the cell that shows it. Order is by dependency, not document position; `total` waits for `subtotal` automatically. A cycle logs `E07` naming the chain, then falls back to source-order evaluation: the values may be wrong, but the app keeps running.

### Paints

| Attribute | Paints |
|---|---|
| `text` / `text:FMT` | `textContent`, optionally formatted |
| `show="expr"` | toggles native `hidden` |
| `attr:NAME="expr"` | an attribute (native booleans like `disabled` toggle by presence) |
| `class:NAME="expr"` | a class on/off |
| `css:NAME="expr"` | a `--NAME` custom property |
| `effect="stmt"` | a statement run after paint (charts, `document.title`, third-party sync) |
| `invalid="expr"` | `setCustomValidity(msg)` for native form gating |

A throwing paint writes nothing: the DOM keeps its last-good value, the element gets a `sap-error` beacon, and the console logs one attributed error.

`effect=` is for side effects only: touch `el`, set `document.title`, call a chart library. Assigning to `state.*` inside an effect does nothing, since it mutates a per-pass snapshot that is then discarded; and writing `value=` or `checked=` on a bound control inside an effect halts the app at mount (`E30`). Write state through `onclick` + `Sap(this)` instead. `effect=` also runs on a saved copy at rest (except inside `clay="freeze"`, `<template>`, `cms-template`, `sap-ignore` and closed plugin boundaries), so check `el.isConnected` before touching `document.title` or anything outside `el`.

`invalid=` is the one expression that fails quiet: if it throws, the field is treated as **valid** and nothing is logged, unlike `text`/`calc`/`effect`. Guard `invalid` expressions against undefined, or a bug there silently disables the gate.

### Visibility: `show` vs `show-when`

Two ways to toggle visibility. The shape tells you which engine runs it:

| Attribute | Resolves | Without sapjs |
|---|---|---|
| `show="expr"` | a JS expression, e.g. `show="state.tab === 'overview'"` | no |
| `show-when:FIELD="a\|b"` | literal equality: visible when the nearest ancestor `FIELD` attribute equals `a` or `b` | yes — compiles to CSS via hyperclay's `optionVisibility` |
| `hide-when:FIELD="a\|b"` | the inverse: hidden when `FIELD` equals `a` or `b` (shown otherwise, including when absent) | yes |
| `option:FIELD="a"` | alias of `show-when:` | yes |
| `option-not:FIELD="a"` | visible when `FIELD` is present but not equal to `a` | yes |

`show-when:` and its family compare against a **literal** value, not an expression, so `show-when:tab="overview"` matches the bare `tab="overview"` an ancestor carries. Writing an expression there (`show-when:tab="state.tab"`) is a mistake sapjs warns about (`W04`) — reach for `show=` for anything beyond literal equality. When hyperclay's CSS floor is present, sapjs defers visibility to it, so the two never fight and the markup works with either library loaded alone.

**Edit-mode-aware UI (with hyperclay):** hyperclay stamps `editmode="true|false"` and `pageowner="true|false"` on `<html>` on load, and resets them to `false` before a save. So `show-when:editmode="true"` is the canonical way to show edit-only UI: it is visible while editing and always hidden in the saved file, with no sapjs `state=` needed (the verb reads the `<html>` attribute through its nearest-ancestor walk). Standalone, nothing stamps `editmode`, so the UI stays hidden until you set the attribute yourself.

### Actions (attributes)

| Attribute | Does |
|---|---|
| `set:field="expr"` | write a field on click |
| `trigger-add="list"` | add a row. On a `<form>` it fires on Enter, fills the new row from the form's matching-named fields, then clears them |
| `trigger-remove` | remove the nearest row |
| `trigger-reset` | reset the scope to its defaults |
| `move:up` / `move:down` | reorder a row |
| `move:to="list"` | move a row to another list |
| `sort:FIELD` | stable column sort, direction toggles statelessly |
| `confirm="msg"` | gate any action behind a confirm dialog: the platform's themed dialog when Hyperclay is loaded, native `window.confirm` otherwise |
| `detail="LIST by KEYEXPR"` | project the selected row into a panel |

### Actions (JavaScript)

`Sap(el)` returns a live, write-through proxy onto the scope or row that owns `el`. Reads come from the DOM; writes go through the one write path.

```html
<button onclick="['Buy milk', 'Walk dog'].forEach(t => Sap(this).$add('todos').title = t)">Add starter tasks</button>
<button onclick="Sap(this).inbox.filter(m => m.picked).forEach(m => m.$remove())">Delete selected</button>
```

Reach for the verbs when an attribute can't express the work: bulk adds, filtered removes, transforms. For a single "add one row from a form", prefer `<form trigger-add>` (above). `$add(list)` returns the new row's proxy. Row proxies carry `$key`, `$index`, `$el`, and `$add(list)`, `$reset()`, `$remove()`, `$move(listOrPath)`.

---

## Expressions

The compile signature is frozen forever:

```js
(state, item, el, root, fmt, num, sum, count, avg, min, max, plural, days)
```

- `state` — the nearest scope object; `item` — the nearest row; `root` — the app scope; `el` — the host element.
- Helpers: `num(v)`, `sum(rows, key|fn)`, `count(rows, pred?)`, `avg`, `min`, `max`, `plural(n, one, many)`, `days(a, b)`.
- Row metadata: `item.$key`, `item.$index`, `item.$el`.

Expressions are **read-only**. Writing happens through `Sap(el)` or the action attributes.

`num(v)` coerces any non-number (`"12px"`, `"abc"`, blank) to `0`, never `NaN`, and `sum`/`avg`/`min`/`max` inherit that, so a typo'd field name silently sums to 0 rather than erroring. It strips `$`, `,`, `%`, and whitespace first, so pasted values like `"$1,200"` and `"12%"` parse to `1200` and `12`. (A numeric *format* on a non-finite value still throws `E22`; see Formats below.)

### Formats

`text:usd`, `usd2`, `pct`, `pct1`, `int`, `num`, `num2`, `compact`, `date`, `clock`. Register your own:

```js
Sap.formats.eur = (n) => "€" + n.toFixed(2);
```

A numeric format applied to `NaN`/`Infinity` throws a loud `E22` instead of silently painting "NaN".

---

## Collections

```html
<ul items="contacts">
  <li item template set:selected="item.$key" class:active="state.selected === item.$key">
    <span bind="name"></span>
  </li>
</ul>

<form detail="contacts by state.selected" state="selected">
  <label>Name <input bind="name"></label>
  <label>Email <input type="email" bind="email"></label>
  <button onclick="Sap(this).$remove()">Delete</button>
</form>
```

Click a row to select it; the detail panel projects that row. Edits in the panel route back to the source row through the proxy. `Sap(this)` inside the panel resolves the selected row, so `$remove()` and `$move()` work. No match hides the panel. The panel also hides silently if the `by` key expression throws or the spec is malformed: no error, no beacon. If a panel never appears, check the `by` expression and that the key resolves to the selected row's `$key`.

**Filtering:** hide, never remove, so aggregates still see every row.

```html
<li item calc:match="state.q === '' || item.name.toLowerCase().includes(state.q)" show="item.match">
```

**Nested lists** (kanban). Nesting works past one level: a row that declares `items="cards"` exposes them as `item.cards`, and `Sap(this).$add('cards')` adds a card inside that row. Cloning the row keeps its inner template.

```html
<main sap items="columns">
  <section item template scope="board">
    <h2 bind="title"></h2>
    <ul items="cards">
      <li item template bind="name"></li>
    </ul>
    <button onclick="Sap(this).$add('cards')">+ card</button>
  </section>
</main>
```

An `items=` list placed inside a `detail=` panel is a mount error (`E17`). A nested list repeated in every row can share one blueprint: put `<template items="cards"><li item data-id="">…</li></template>` anywhere in the app, and every `items="cards"` list without a template row of its own clones from it.

**Projection lists (`each`).** `items=` reads records that live in the file. `each=` renders a view of any array, such as a sorted, filtered or grouped copy of those records, without touching them:

```html
<nav each="state.entries.filter(e => e.match).slice().sort((a, b) => b.date.localeCompare(a.date))">
  <template>
    <a set:open="item.$key" class:on="state.open === item.$key">
      <span text="item.title"></span>
      <button trigger-remove>Delete</button>
    </a>
  </template>
</nav>
```

- One row per array element, cloned from the container's `<template>` (exactly one element root) and placed after it in array order.
- Rows are matched by key, `key="expr"`, default `item.$key`. A reorder moves the existing rows, so focus and scroll inside them survive. Nothing is rebuilt with `innerHTML`.
- Inside a row, `item` is the array element, and `state` in both paints and click actions is the nearest scope: the scope around the list, or a `scope` on or inside the row. Paints, `show`, `effect` and actions work. When the row stands for a record, a `bind` or `set:` for a field the record owns reads from it and writes through to it; any other field resolves where the list is drawn, and a `bind` that matches neither is `E43`. A bare `scope` on the `<template>` root gives every drawn row its own state: its `state=` fields must be `:transient`, follow the row through a reorder, and end when the row leaves the list. A value that must be saved belongs on the record. A `bind` in such a row still edits the record. A `bind` inside a `scope` that sits inside the row belongs to that scope (mark the field or control `transient`). Controls inside a `<form trigger-add>` are composers and are never painted over. `calc:` inside rows is not evaluated.
- Rows keep no saved values, because Sap draws a row again from its template whenever its record comes back after a filter clears, a merge, or a template change. Sap refuses a row template with `E61` and draws no rows for that list if the row holds a saved `state=` field on its root or inside it, `items=`, `item`, `persist`, editable text with no `bind`, or a `use` widget whose saved fields are not given with `bind:` or `with:`. Mark row fields `:transient`, or keep the value on the record with `bind` or `bind:`.
- A `detail=` panel inside a row is not supported: it never resolves. Put the panel outside the list and key it on the row instead.
- When the element is a row from an `items=` list, actions reach that record: `trigger-remove` removes it, `Sap(el)` returns its proxy.
- Rows are saved in the file with `data-key` and `sap-drawn` (a template fingerprint), so the list shows before scripts run. A fresh open takes them back by key with no writes at mount, drawing again if the template changed. ClayJS leaves rows out of comparisons, undo and merges.
- A missing or duplicate key (`E41`), a non-array (`E40`) or a bad template (`E42`) is reported, and the list keeps its last good rows.
- After a pass that changed any row, the app root fires `sap:views-updated` (bubbles), for code that decorates rows, such as search highlighting.
- Nest them by placing an `each` container in the template: `each="item.rows"` reads the outer row's element.

**Keys.** `$key` is the row's `data-id`, else its `id`, else a key that lives only in this tab. Mounting never writes an id. `$add` mints a fresh `data-id` when the template carries `data-id`, otherwise a fresh `id`.

**`data-*` fields.** `state="data-date"` reads and writes the `data-date` attribute and appears in expressions as `item.date`, the same camelCase rule as `el.dataset`. A `detail` panel's bound control writes through to a field the selected row declares, so `<input type="date" bind="date">` in a panel edits that row's `data-date`.

**Yes/no fields.** `:bool` stores a word (`x="true"`/`x="false"`) for values CSS or `show-when:` compares. `:presence` stores existence: true writes `x=""`, false removes the attribute, so `[data-done]` selectors work; its default is only a reset target. HTML's own boolean attributes (`open`, `disabled`, `novalidate`) always use presence.

**Detail across nested lists and in dialogs.** `detail="lists.cards by state.open"` finds a card in any list. On a `<dialog>`, `detail=` calls `showModal()` and `close()`, and a user close clears a plain `state.NAME` key. Declare its key `:transient` so a selection is never saved or synced. A `<dialog detail>` or a `detail=` panel saves closed at rest: a save writes the dialog closed and paints the closed panel with an empty record, without changing the open tab.

## Named templates and use

`<template name="NAME" state="...">` holds one element root, and `use="NAME"` on an element draws a copy of that root inside it. That element is the host, and each host is a scope. Its fields are the template's `state=` declarations plus any `state=` on the host. Those values live as attributes on the host, so every host keeps its own values while the template declares the fields once. `scope="x"` on a host also names it, so the scope around it reads `state.x.FIELD`.

```html
<template name="stepper" state="data-value:num=0 data-max:num=9">
  <div class="stepper">
    <button set:value="state.value - 1" attr:disabled="state.value <= 0">-</button>
    <output text="state.value">0</output>
    <button set:value="state.value + 1" attr:disabled="state.value >= state.max">+</button>
  </div>
</template>

<main sap>
  <label>Adults <span use="stepper" scope="adults" data-value="2"></span></label>
  <label>Children <span use="stepper" scope="kids" data-max="4"></span></label>
  <p text="state.adults.value + state.kids.value + ' guests'">2 guests</p>
</main>
```

- A named template holds one element root. It may sit inside the app, or outside every app where every app on the page can use it. One inside the app wins over one outside.
- The drawn copy carries a `sap-drawn` attribute and is saved in the file, so the page shows it before any script runs. Sap draws it again only when the drawn copy is missing or empty, or when the template changed since the save. A file saved after the copy was drawn opens with zero writes.
- Inside the drawn copy, `state` reads the host's fields and, through them, the scopes around the host. `item` is the nearest row. A `bind` there shows and edits the field it names on the host, or on the nearest scope or row around the host that holds it. `set:` and `Sap(el)` there write the host's fields, and a write to a field that nothing declares is `E12`, so declare the field in the template's `state=`.
- ClayJS treats the drawn copy as derived, like what a paint writes: comparisons, the dirty check, undo and merges leave it out, so every value that must be saved lives on the host or around it. A template that would keep a saved value inside the drawn copy is error `E61`, and Sap does not draw it. That covers a saved `state=` field, a `bind` inside a scope of its own without `transient`, `persist`, editable text with no `bind`, a saved list (`items=`), and `use` of a template whose saved fields are not given with `bind:` or `with:`. An editable element with a `bind` (such as `<h2 bind="title" contenteditable>`) shows and edits the host's field, like an input. Unsaved (`:transient`) fields inside the template are fine.
- `each="EXPR" use="NAME"` draws every row from the named template, with no `<template>` inside the `each=` element. When that template has `:transient` `state=` fields, every row gets its own scope with those fields (saved fields on an `each` row are refused with `E61`). A template can use itself through `each`, so data shaped like a tree (JSON with `children`) draws to any depth.
- `use`, `bind:` and `with:` are in full Sap only. In the Sap core that ClayJS loads by itself, they halt with `E50`.
- Not in this version: slots that place author content inside a host.

### Widget inputs

A `use` host gives its template's declared `state=` fields values in three ways: a fixed attribute on the host (`max="5"`), `bind:FIELD="outerField"`, or `with:FIELD="expression"`.

```html
<template name="stepper" state="data-value:num=0 max:num=99">
  <span>
    <button set:value="Math.min(state.value + 1, state.max)">+</button>
    <b text="state.value">2</b>
  </span>
</template>

<main sap state="nights:num=2 limit:num=14">
  <span use="stepper" bind:value="nights" with:max="state.limit"></span>
  <span use="stepper" bind="nights"></span>
</main>
```

- `bind:FIELD="outerField"` links `FIELD` to `outerField` around the host in both directions: on the row's record (a saved row, or the record an `each=` row shows) if that record has the field, else on the scope around the host. Writes inside the widget (`set:`, a bound control, `Sap(el)`) update `outerField`. The value saves once, on `outerField`, and the host keeps no attribute for it.
- Bare `bind="outerField"` on a `use` host is short for `bind:value="outerField"`. Declare that field as `data-value` in `state=` (`value` is an HTML attribute name and halts with `E06`); expressions still read `state.value`. A widget can pass its own linked field on to an inner widget, such as `<span use="stepper" bind:value="value">` inside a template that declares `data-value`.
- `with:FIELD="expression"` computes a read only value on every pass in the caller's scope (`state` and `item` keep their meaning at the host). It can pass an array or an object, read `calc:` fields, and is never saved. Writing to it inside the widget reports `E68` and changes nothing.
- A value an input gives takes the template's declared type and default: `bind:value` linked to a field holding the text `"4"` arrives in a `:num` field as the number `4`, and a `with:` expression that gives `undefined` arrives as the template's default.
- HTML lowercases attribute names, so `bind:startDate` arrives as `bind:startdate` and matches the template's `state=` field without case. `attr:` on a host is a paint, never an input. `E67` reports an input field the template does not declare, `bind:` or `with:` without `use`, a `bind:` value that is not a field name, or `bind:` (or bare `bind`) naming a field that no scope, row or app around the host declares and no control binds. Unknown template and outer field names include a close match. Giving one field twice on a host reports `E69`. None of `E67` through `E69` halts the app.

---

## Sources and mounts

`from:FIELD="SOURCE"` on a scope gives that scope a field whose value comes from a source. A scope here is the app root, a `scope` element, a saved row, a `use` host, or a row of `each` whose `<template>` root has `scope`. The field is never saved in the file. Every part of the page reads the same value in one pass: calcs, `each=` lists, rows, widgets and paints. `mount:NAME="INPUT"` on any element runs a handler on `Sap.mounts` for a chart, a map or an editor while the element is on the page and shown (`Sap.mounts` holds these handlers; `Sap.mount(root)` starts an app root).

```html
<main sap state="q:transient" from:tab="url('tab', 'all')"
      from:people="json(state.q ? '/api/people?q=' + encodeURIComponent(state.q) : null, [], { debounce: 200 })">
  <input type="search" bind="q" transient>
  <p show="state.people.waiting" hidden>Searching</p>
  <p show="state.people.error" hidden text="state.people.error"></p>
  <ul each="state.people.data" key="item.id">
    <template><li text="item.name"></li></template>
  </ul>
  <canvas mount:chart="state.people.data.map((p) => p.score)"></canvas>
</main>

<script>
  Sap.mounts.chart = (el, scores) => {
    const chart = makeChart(el, scores);
    return { update: (next) => chart.setData(next), destroy: () => chart.remove() };
  };
</script>
```

- `url(key, default)` reads and writes the address bar: `url('q', '')` is `?q=`, `url('#tab', 'all')` is `#tab=` in the hash, and `url('#', '')` is the whole hash. Writing replaces the address. Passing `{ history: "push" }` as a third argument adds a history entry instead. Setting the field back to its default removes the key. `storage(key, default)` reads and writes `localStorage`, or `sessionStorage` with `{ session: true }`. A default that is not a string makes the value JSON. Another tab's change arrives too, and when storage is blocked the value lasts for this tab.
- `now(ms, options)` is the time in milliseconds, updated every `ms` milliseconds (default `1000`), and `now("day")` is this tab's calendar day as `"YYYY-MM-DD"`, updated at local midnight and when the tab becomes visible again. Every clock reads `null` on a saved copy unless `{ rest: value }` names a saved value, so guard clock paints for `null`. Under ClayJS, `me()` and `people()` read the `people` plugin (`clay.me` and `clay.people.list()`), updating on people and mode changes and resting at `null` and `[]` on a saved copy. `json(url, initial, options)` fetches JSON and gives `{ data, waiting, error }`, with options `debounce` (milliseconds), `method`, `headers` and `body`. When `url` is `null` or `""`, no request runs, `data` is `initial`, and `waiting` is `false`. `task(input, (input, signal) => promise, initial, options)` does the same for any async function, where `signal` is an `AbortSignal`. It runs when `input` is not `null`, `undefined`, `false` or `""`. When a source's arguments change, the old source stops, any running request is aborted, and an answer that arrives late from it is dropped. `waiting` is `true` as soon as the new request is set up.
- A source runs while its element is on the page and shown: no `hidden` on it or on an element around it, and not inside a closed `<dialog>`. It stops when the element is hidden or leaves the page, and starts again when it is shown.
- `set:`, `bind` and `Sap(el).FIELD = value` write a field from `url` or `storage`. A `bind` on such a field shows the source's value and writes back to it. Mark the control `transient`. `now`, `me`, `people`, `json` and `task` cannot be written, and a write reports `E71`.
- Register your own source with `Sap.sources.NAME = (...args) => ({ initial, rest, start(push), set })`, or `Sap.config({ sources: { NAME } })`. `initial` is the first value. `rest` is optional and sets the value a save writes for the field; without `rest`, a save writes `initial`. `start(push)` begins the work, calls `push(value)` with each new value, and returns a function that stops it. `set(value)` is optional and makes the field writable.
- `mount:NAME="INPUT"` on any element runs `Sap.mounts.NAME(el, input)` once the element is on the page and shown (`mount:NAME` with no value passes `undefined`). When a handler first starts on an element that is empty (no child elements and no text), Sap marks `el` with `sap-mounted`, and everything inside is then the handler's drawing. The saved file holds that drawing with the `sap-mounted` mark, and on the next open Sap empties a marked element before the handler's first call, so the handler draws from nothing and the drawing never doubles. An element that has authored children when the handler first starts (a `<canvas>`, a `<template>`, a placeholder) keeps them: Sap never empties it, and the handler receives them. Such a handler should replace what it draws rather than append to it. An element inside a `no-save` or rare `clay="freeze"` region is never marked and never emptied. When the input changes by value (a new array with the same items is no change), Sap calls `handle.update(input)` on what the handler returned, or, when the handler returned a function, calls that function and runs the handler again. When the element is hidden or leaves the page, Sap calls `handle.destroy()`, or the returned function. ClayJS leaves changes inside a marked element (and any other `mount:` element that holds no records, binds, controls, scopes, `use`, `each` or `detail`) out of comparisons, undo, merges and autosave with no extra markup. An element whose inside holds records, binds, controls, scopes, `use`, `each` or `detail` keeps its inside as the file's: Sap never marks or empties it, and changes there are edits. Use ClayJS's `ephemeral:children` when the saved file should always hold `el` empty, or rare `clay="freeze"` when the file keeps authored contents under the tab's drawing ([ClayJS guide](https://clayjs.com/docs/guide/architecture/#per-tab-content-which-tool)). `effect=` stays for one line side effects with no cleanup.
- None of `E70` through `E74` halts the app. `E70` means `from:` is not a source, or sits on an element that is not a scope. `E71` is a write to a source that cannot be written, and `E72` means the field is also declared on the same scope (`state=` or `calc:`). `E73` means `Sap.mounts` has no handler with that name (the element is left as it is), and `E74` means a source or handler threw (the last good value is kept).
- `from:` and `mount:` are in full Sap only. In the Sap core that ClayJS loads by itself, they halt with `E50`.

---

## The console contract

Every app prints one machine-readable line on mount:

```
sap ✓ main[sap] · fields 12 · calcs 4 · paints 18 · actions 6 · lists 2 · rows 7 · warnings 0 · mount writes 0 · 1.8ms
```

`mount writes 0` on a previously-saved file is the zero-byte-mount guarantee: Sap touched nothing.

| Call | Returns |
|---|---|
| `Sap.status()` | JSON twin of the green line |
| `Sap.report()` | JSON list of every error `{code, el, expr, problem, fix}` |
| `Sap.why(el)` | how a field resolves: declaring element, carrier, value |
| `Sap.debug(true)` | per-pass paint diffs |
| `Sap.doctor()` | full-page audit (dead state, duplicate ids, drift, …) |
| `Sap.refresh()` | one synchronous pass (set state, refresh, read on the next line) |
| `Sap.batch(label, fn)` | group bulk mutations into one undo entry |

### Error codes (selection)

| Code | Meaning |
|---|---|
| `E01` | foreign-dialect attribute (`x-text`, `v-if`, `@click`) — teaches the Sap spelling |
| `E07` | `calc:` cycle, names the chain |
| `E12` | unknown state key, with a did-you-mean |
| `E22` | a numeric format hit `NaN`/`Infinity` |
| `E24` | an expression threw (preserve-on-error + beacon) |
| `E26` | recompute circuit breaker tripped |
| `E31` | `bind` on a password without `transient` |
| `E40`–`E43` | `each`: not an array, a missing or duplicate key, a bad template, `bind` inside a row |
| `E60`–`E66` | `use`: missing, bad or duplicate template, cycle, deep nesting, host content, or `use` on row, list, `detail`, root or an element that cannot hold a drawn copy (`<input>`, `<textarea>`, `<img>`) |
| `E67` | widget input names a field the template does not declare or `bind:`/`bind` names a field nothing around the host has (both with a close match), `bind:` or `with:` sits on an element without `use`, or a `bind:` value is not a field name |
| `E68` | write inside a widget to a field given by `with:` (nothing changes) |
| `E69` | one widget field is given twice on one `use` host |
| `E70`–`E74` | `from:` and `mount:`: bad source or scope, unwritable source, duplicate field, missing handler, or source or handler threw |
| `E52` | a plugin did not load; the element that asked for it keeps its saved content |

Errors that contradict the file's structure halt the app at mount (no listeners arm, the file stays byte-frozen). Everything else degrades per element.

---

## Plugins

A plugin adds to the engine without changing it: a boundary the engine stays out of, a directive, an expression helper, a format, or an API on `Sap`. A plugin is one plain object. Its static fields say what it claims, and `setup(kit)` returns its hooks.

```js
Sap.use({
  name: "stamp",
  api: 1,
  helpers: ["stamp"],
  setup: (kit) => ({ helpers: { stamp: (v) => `[${v}]` } }),
});
```

```html
<output text="stamp(state.note)"></output>
```

- **`Sap.use(definition)`** installs a plugin now and returns its API object, or `null` when the plugin has none. It is safe to call at any time and twice. `Sap.use("name")` loads a plugin by name and returns a promise.
- **`Sap.use` throws when it refuses a definition**, and the message names the plugin and the reason: another `api` number, a name that is taken or not valid, a declared name that `setup` does not supply, or an error from `setup` itself. When a helper is refused because the page has a global of the same name, the message names that global: `cannot add "range": window.range exists; rename the helper`. A refused definition leaves nothing behind: no attribute, no helper name, and no entry in `window.sapPlugins`. What `Sap.plugins.declare` said about the plugin earlier stays. The same definition can be given again.
- **A definition that lists other plugins in `requires` waits for them.** `Sap.use` returns `null` and declares what the definition claims, so the engine stays out of its boundaries while it waits. It installs when the last plugin it requires installs. If it is refused then, the error goes to the console and the page reports `E52` where it asks for the plugin.
- **Attribute names.** The first plugin to declare a boundary or a directive keeps that name. `sap`, `item`, `scope`, `items`, `detail`, `each`, `use`, `from:`, `mount:`, `with:` and the `bind:` prefix are the engine's own, and no plugin can take one.
- **A helper sits outside the 13 frozen arguments.** Its name is a plain name that a function can take as a parameter. A plugin cannot take one of the 13 names, a reserved word such as `default` or `class`, or a name the browser or the page already has as a global, such as `Number` or `Math`. An element the browser lists under its `id` is not such a global. A page global with the name of a helper that has not loaded stays the page's, also when the page defines it after the plugin was declared. When the page defines it after an app that calls it has mounted, `Sap.refresh()` ends that app's wait. A helper's name inside a string literal, or in the text of a template literal, is not a call.
- **A plugin file is a classic script that registers itself.** A `<script src="sap-plugins/name.js">` tag works before or after the engine's tag, and a file that runs twice registers once. `node build/plugin.mjs <entry> <outfile>` builds one from a module whose default export is the definition.
- **A plugin can load on demand.** Declare what it claims first, in a head script: `Sap.plugins.declare({ name, url, boundaries, helpers })`. Until the file has loaded, the engine leaves the plugin's boundaries exactly as saved, and an app whose expression calls one of its helpers waits and keeps its saved values. `<main sap plugins="a b">` asks for plugins that nothing in the markup reveals.
- **Where a file is found.** `Sap.plugins.loader(name, facts)` when a host set it, then the declared `url`, then `Sap.plugins.base` plus the name and `.js`. The base defaults to `sap-plugins/` beside the engine's own script, when that script's address has a folder: `https:`, `file:`, and app addresses such as `capacitor:`, `tauri:` and `chrome-extension:`. On jsdelivr and unpkg it is pinned to the engine's version. An engine at a `data:`, `blob:` or `about:` address has no base: set `Sap.plugins.base`, declare a `url`, or pass the definition to `Sap.use`.
- **When a load fails** the engine tries again after 1 second and after 4 more. Then the boundary keeps its saved content, `document` receives a `sap:plugin-failed` event, and every pass reports `E52` on the element that asked. `Sap.plugins.retry()` tries again, and so does the browser's `online` event.
- **`Sap.plugins.ready(document)`** returns `null` when the document asks for nothing that is missing. Otherwise it returns a promise that resolves when those plugins have installed or failed, or after 3 seconds. It takes a document, an app root, or an element inside an app. It counts what a pass would meet there: a boundary attribute, a directive, and a call to a declared helper in an expression. It also counts the `plugins=` list of each app root there, and of the root that an element inside an app belongs to. An element names one missing plugin at a time (two helpers in one expression, two plugin directives on one element), so when a plugin installs `ready` looks again and waits for the next one too.
- **What a plugin paints** is plain data in the definition: `ownership: [{ within: "ul[tally]", select: "li[total]", text: true }]`. `within` selects the plugin's boundary and `select` the elements under it. `src/ownership.js` reads these rules with no engine loaded, so a host such as ClayJS leaves that output out of its dirty check and undo. Under a boundary nothing else counts as painted, except the engine's error marker.
- **`Sap.flush()`** settles what is queued, in the current task: DOM changes the browser has not delivered, queued passes, and each plugin's pending work. It returns `null`, or a promise when a plugin could not finish in the same task. A host calls it before it reads the page for a save.

sapjs ships one plugin of its own, the grid: a `<table grid>` loads `sap-plugins/grid.js` beside the engine, and its paint rule is built into `src/ownership.js`.

### The grid plugin (`Sap.grid`)

The grid is the spreadsheet engine behind ClayJS's `sheet` plugin. It keeps the engine out of a `<table grid>` and gives each table a `Grid` with A1 formulas (86 functions built in, 26 more in `sap-grid-functions`), number and date formats, merges, rules and charts. The saved HTML follows a strict grammar (`src/grid/codec/GRAMMAR.md`), so the same file reads the same everywhere.

- **`Sap.grid(table)`** returns the table's `Grid`, the same object for the same table.
- **`Sap.grid.sheets(root, options)`** mounts every `:scope > section[item] > table[grid]` under `root` as one workbook with one formula engine, so formulas can read across tabs (`'Nov budget'!C2`). It returns `{ workbook, engine, grid(table), dispose() }`. `options` takes `locale` (`"en-US"` by default, or `"de"`, `"fr"`, `"es"`, `"pt-BR"`, `"it"`, `"nl"`), `quiet(fn)`, `now` and `random`.
- **`Sap.grid.extend({ functions, formatters })`** adds formula functions and number formatters, recalculates open sheets, and returns a function that removes them.
- **`Sap.grid.roomCodec`** and **`Sap.grid.bound(workbook, action)`** connect a workbook to an ordered live room (`clay.liveRoom` in ClayJS).
- **Helpers:** `parseInput`, `editText`, `formatValue`, `fmtKind`, `adjustDecimals`, `tokenize`, `areaOf`, `csv` (`detectDelimiter`, `parseDelimited`, `writeDelimited`, `protectField`), `newId`, `createSheetWriter()`, `drawingProblem` and `drawingsIn`.

A sheet whose markup breaks the grammar (such as two rows with the same `data-id`) refuses every write and reports `W60` until `Sap.grid(table).repair()` puts it right. The full guide is the ClayJS [`sheet` plugin page](https://clayjs.com/docs/plugins/sheet/).

---

## Hyperclay integration

Sap runs standalone in any HTML file. When `window.hyperclay` is present it rides the platform for free:

- live-sync morphs trigger a synchronous re-derive (`hyperclay:livesync-applied`),
- a `sortable` drag reorder triggers a re-derive (`clay:sorted`),
- undo/redo replays heal derived paints,
- `Sap.batch` labels grouped edits in the undo history,
- a morph that replaces the `[sap]` element re-mounts itself,
- with ClayJS (`window.clay`), ClayJS mounts Sap in a boot phase after rare `freeze` regions record their authored markup and visitor drafts restore, then settles its boot baseline on the painted page; without that phase Sap mounts once `clay.ready` settles,
- ClayJS treats painted output as derived (`clay.derived`): comparisons, the dirty check, undo and merges leave it out, and Sap repaints right after every merge, before ClayJS records a baseline. Ownership is read by `src/ownership.js`, which ClayJS vendors.

**The core build.** `dist/sap-core.min.js` (55 KB minified, 20 KB gzipped, against 109 KB and 38 KB for `dist/sap.min.js`) is the same source with records and paints only. ClayJS loads it by itself on any page with a `[sap]` root. `calc:`, `each`, `detail`, `use`, `bind:` on a `use` host, `with:`, `from:`, `mount:`, `effect`, `invalid`, the actions and `Sap(el)` halt with `E50` naming full sapjs, and loading `sap.js` takes the page over with no markup change. `Sap.why` and `Sap.doctor` are in full sapjs only.

**Where paints live in the saved HTML file.** A paint computed only from the records (a count, a total, a card's badge) is ordinary saved content: author the file already painted, and under ClayJS a merge leaves painted values out and SapJS repaints them from the merged records, so two tabs never conflict over a total. When ClayJS saves, full SapJS paints the copy being saved at rest, as a fresh open would show it, without changing the open tab. Every `transient` field is at its default, every unsaved control matches its attributes, every `from:` field is at its source's rest value (`null` for `now()` and `me()`, `[]` for `people()`), every closed `detail=` panel is painted with an empty record, and every `detail` dialog is closed. `effect=` runs on the saved copy too, with rest values, except inside `clay="freeze"`, `<template>`, `cms-template`, `sap-ignore` and closed plugin boundaries, and its output saves as record content; check `el.isConnected` before work inside an effect that must not run on the copy. `mount:` handlers do not run on the copy. Put values that differ by tab, moment or person in a source (`now('day')`, `me()`, `people()`, `url()`) and a paint, guarding clock paints for `null` so the saved file holds what a fresh open with nobody looking would paint:

    <main sap from:today="now('day')"><time text="root.today ? new Date(root.today + 'T00:00').toLocaleDateString() : ''"></time></main>

No configuration. The same file works offline and online.

---

## What's in v1

The full vocabulary above. Deferred to v1.1: `check:` in-file assertions, `$invalid` (covered by native `:invalid` + CSS), and a first-class drag surface.

---

## License

MIT-0 (MIT No Attribution). This covers everything in the repo, including
src/control-serialize.js and its vendored copies downstream.
