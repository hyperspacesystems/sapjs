# Building an app in one HTML file with sapjs

SapJS keeps an app's data in the page itself.

Each record is an element, its fields are attributes and text on that element, and totals, counts and filtered lists are computed from the records. Every change runs one pass that reads the page, computes and paints.

Undo, hand edits and live sync merges all change the page, so no records can fall out of step with it.

**Skip SapJS if your page is flat and no value depends on another value.** Write static HTML and let the file save changes back to itself. The ClayJS script and a few `editable` elements may be all you need.

Use SapJS when the page has records and values computed from them: totals, counts, filtered lists, forms that add records.

Each library owns one job:

- SapJS owns reactive state derived from the DOM.
- ClayJS owns saving, editing and sync. A SapJS app that must save also needs [ClayJS](https://clayjs.com/guide.md) and a host that accepts saves.

What you need:

- A browser. A SapJS app runs from a file opened directly, with no server and no build step.
- To save edits back into the file: ClayJS and a host that writes saves, such as HTML Clay, Hyperclay Local or hyperclay.com. A file opened from disk shows the app but cannot save it. Edits made there are lost when the tab closes. Section 9 of the [ClayJS guide](https://clayjs.com/guide.md) compares the hosts.
- A page without a strict Content Security Policy. SapJS compiles expressions with `new Function`, so a policy without `unsafe-eval` breaks every expression on the page.

What this guide does not cover:

- Every attribute, helper, format and error code. Those are in [llms.txt](https://saphtml.com/llms.txt).
- How ClayJS saves, syncs and switches between edit mode and view mode. That is the [ClayJS guide](https://clayjs.com/guide.md).
- Apps that are mostly canvas drawing, network calls or third-party library code. Write those in plain JavaScript.

The SapJS test suite mounts every worked app in section 9. It checks that each one loads with no errors, no warnings and zero writes, and it exercises the adds, edits and removals described under each app.

## Read only as far as your app needs

Find the closest match to your app and read from rung 1 up to that row, then skip the rest. Add rung 6 whenever the HTML file saves with ClayJS, or skip sapjs altogether if no value on the page depends on another ([2. When to use sapjs](#2-when-to-use-sapjs)).

| Rung | Example app | Concepts added | Sections to read |
|---|---|---|---|
| 1 | **To-do list**: add, edit and tick off items in one flat list | `sap`, `items=`, `item`, `template`, `data-id` (`$key`), `scope=`, `state=` (`data-*`, `:num`, `:presence`, `:bool`), `bind`, `contenteditable` (`editmode:contenteditable`), `persist`, `trigger-add=` | [1. The one rule](#1-the-one-rule), [3. Start from the skeleton](#3-start-from-the-skeleton), [4. Design the records](#4-design-the-records), [10. Checklist and traps](#10-checklist-and-traps) |
| 2 | **Expense tracker**: multi-field add form, row delete, live totals and subtotals | composer `<form>` (`trigger-add=`, `default=`), `trigger-remove`, `confirm=`, `calc:`, `sum()`, `count()`, paints (`text=`, `text:usd2`, `show=`, `class:`) | [6. Put each kind of state in its place](#6-put-each-kind-of-state-in-its-place) ([Derived state](#derived-state)), [9.1 Expense tracker](#9-1-expense-tracker) |
| 3 | **Searchable directory**: filter and sort per tab without changing saved records | `transient` (in `state=` and on controls), `each=` with `<template>`, `key=`, `set:`, `<style text="...">` | [5. Build views over the records](#5-build-views-over-the-records), [Per-tab state](#per-tab-state) |
| 4 | **Notes app**: select a record and edit it in a side panel, `<dialog>` or routed modal | `detail=`, `Sap(el).$add()`, or `route=` with `clay-router.js`, `clay.route.set()` and `[route-active]` | [7. Edit one record in detail](#7-edit-one-record-in-detail) ([The record is the modal](#the-record-is-the-modal), [A detail= editor](#a-detail-editor)), [9.3 Notes](#9-3-notes) |
| 5 | **Kanban board**: draggable card lists with a nested checklist edited in a `<dialog>` | nested `items=` lists, shared `<template items="...">` blueprints, dotted list paths in `detail=`, `each=` and `trigger-add=` inside `detail=`, `sortable=` | [Nested lists and shared blueprints](#nested-lists-and-shared-blueprints), [9.2 Kanban board](#9-2-kanban-board) |
| 6 | **Published team tracker**: saved and live-synced on ClayJS, with undo on typed inputs and a visitor view | `autosave`, live `sync`, `clay.undo` control re-sync (`syncControls` and `Sap.refresh()`), `clay="editor-ui"` on runtime controls, `show-when:editmode="true"` | [8. Work with ClayJS](#8-work-with-clayjs) |

## 1. The one rule

An app that keeps a second copy of its data drifts the first time something edits the page directly. This section gives the rule that prevents that, and shows how one pass applies it.

Everyone needs this section. Every later section applies its rule.

The saved DOM is the data. Each record is an element in the file, and its fields are attributes and text on that element. Saving the page saves the app.

Three rules follow from it, and every later section applies them:

- Store each record once. Use one element per record, in one place. A second copy, such as a JSON mirror or a rendered duplicate, drifts the first time a merge or a hand edit touches one of them.
- Derive everything else. Counts, totals, filtered lists and the open card's editor are computed from the records on every pass. Never store them as data.
- Keep per-tab state out of the file. The search text, the open card and the selected tab are not data.

SapJS fits this because every pass rebuilds its state from the page. Every change runs one pass:

1. SapJS walks the app and reads every declared field, bound control and list from the live page into objects. An unchanged plain list row keeps its object, with the fields from its last read written back (see below).
2. It runs the `calc:` expressions in dependency order.
3. It paints the results back into the page. A paint is an attribute such as `text=`, `show=` or `class:` that SapJS evaluates on every pass, writing only when the value changed.
4. It keeps those objects until the next pass replaces them, or, for an unchanged plain row, writes that row's fields onto its kept object again.

So no copy of a saved field outlives the next pass. Transient fields are the only state that lives only in memory. They hold per-tab state (section 6).

To make a pass cheaper, SapJS remembers the raw strings it read from an item record's attributes and bound text, and reads them again only after the page reports that element changed. SapJS has its own observer for this, so a change it hears about late or not at all still clears the copy. That copy is a string or `null` exactly as the DOM held it. A control's value is always read live. A plain record (no live control, transient field, nested list or scope, `calc:` or object value inside it) also keeps its row object between passes while its element and everything inside it are unchanged: the pass writes its declared fields back onto that object and skips walking it. A record that changed gets a new object, and properties a format added to a kept row stay on it until the row changes. A full pass (mount, `Sap.refresh()` or a live sync resync) drops every copy and every kept row. At 5,000 records in jsdom, a body edit reads 20,091 values instead of 50,085, and its pass takes 26.7 ms instead of 37.8 ms.

Live sync is the ClayJS `sync` plugin. It merges each saved edit into the other open copies of the file: other tabs, and on Hyperclay Local and hyperclay.com, other devices.

A live sync merge, an undo, a devtools edit and a keystroke all reach the app the same way. Each one changes the page, and the next pass reads the page. Undo and redo leave one gap, in controls a person typed into, and section 8, step 2 closes it.

## 2. When to use SapJS

Some parts of an app belong in SapJS attributes and some belong in plain JavaScript. This section says which is which, so the app does not grow a render function.

Skip this section if your app has no network calls, files, clipboard, canvas, libraries or one-off commands, because all of it then goes in SapJS attributes.

A finished SapJS app is one `<main sap>` element with no render code: its records and views are declared in markup. The few commands that need JavaScript go in an inline handler or a short script.

Use SapJS attributes for:

- totals, counts, averages and anything else computed from records;
- lists that are sorted, filtered or grouped views of records;
- forms that add records, and editors that change the selected record;
- show and hide rules, classes and attributes that depend on data.

Use plain JavaScript, in an inline handler or a short script, for:

- the network, files and the clipboard;
- drawing on a canvas, and anything that needs a library;
- one-off commands, such as an import.

If the app is growing a large render function, a record field or an `each=` view was probably missed. Sections 4 and 5 cover both.

## 3. Start from the skeleton

An app needs the right script tags, an app root and a way to tell that it mounted. This section gives a file to start from and the checks that show it mounted.

Skip this section if your file already loads SapJS and its console shows a `sap ✓` line.

This file loads ClayJS and SapJS, mounts the app inside `<main>` and prints one line in the console:

```html
<!doctype html>
<html lang="en" autosave>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Expenses</title>
  <style>
    [item][template] { display: none }
  </style>
</head>
<body>
  <main id="app" sap>
    …
  </main>
  <script src="https://clayjs.com/v1/clay.js?plugins=sync,sortable,undo,indicator&exclude=richclay"></script>
  <script src="https://clayjs.com/v1/clay-router.js"></script>
  <script src="https://clayjs.com/v1/sap.js"></script>
</body>
</html>
```

- `autosave` on `<html>` makes ClayJS save after edits, on a host that accepts saves. Cmd+S (Ctrl+S) saves without it.
- `sap` on `<main>` marks the app root. Every `[sap]` root mounts by itself on load. There is no init call.
- The `<style>` rule hides template rows. A template row is the `[item][template]` element in a list, which new records are cloned from. SapJS adds the same rule at runtime, but the file renders before any script runs, so write it yourself.
- `clay.js` saves and syncs the file. The plugin list loads live sync, drag sorting, undo and a save indicator.
- `clay-router.js` is optional. Keep it only when the app opens records through the URL hash (section 7).
- `exclude=richclay` leaves out ClayJS rich text. Remove it from the URL when the app has rich-text fields (section 7).
- `sap.js` is the SapJS build that ClayJS serves.

To run SapJS without saving, replace all the script tags with this one:

```html
<script src="https://cdn.jsdelivr.net/npm/@panphora/sapjs/dist/sap.min.js"></script>
```

Check that the app mounted. The console shows one line per app. For the tracker in section 9.1, it reads:

```
sap ✓ main[sap] · fields 5 · calcs 1 · paints 4 · actions 4 · lists 1 · rows 2 · warnings 0 · mount writes 0 · 12.7ms
```

The counts depend on the app, and the timing changes on every run. The app mounted when:

- The line starts with `sap ✓` and includes `mount writes 0`.
- `Sap.status().ok` is `true`.
- No element carries a `sap-error` attribute.

A failed app prints a `sap ✗` block for each error instead. Each block names the code, the element and the problem, and usually the attribute and the fix. A `sap ✗` summary line follows the blocks.

## 4. Design the records

Each field of a record needs a place in the page where SapJS can read it and a save can keep it. This section shows how to write a record, which field kind fits each value, and how to nest lists.

Skip this section if your records are already written as `[item]` elements with a `data-id`, and you know what `Sap(el)` and `$key` mean.

A finished record is one element that carries all of its own data. This card has an id, a due date, a done flag and a title:

```html
<ol items="cards">
  <li item data-id="c-brief" state="data-due data-done:presence" data-due="2026-10-20">
    <span bind="title">Write the brief</span>
  </li>
</ol>
```

`items="cards"` on the container makes each `[item]` child a record in `state.cards`. Records must be direct children of that container. The record's fields come from `state=` declarations on the record element and from `bind` controls inside it.

The record element is a scope. A scope is an element that owns a set of fields: the `sap` root, an `[item]` record, a `detail=` panel, or any element with `scope`. `scope` marks an element as a scope that holds its own `state=` fields, like a record without a list. Expressions read the nearest record's fields as `item.NAME` through any number of scopes inside that record, and `root.NAME` always reads the app root. In both paints and click actions, `state.NAME` reads the nearest scope. A record is not a scope for `state`: inside a record, `state.NAME` reads the scope around the list, or a `scope` element inside the record. A scope reads its own fields first, then the fields of every scope around it up to the app root. A field in an inner scope with the same name hides the outer one for that part of the page.

A text leaf is an element with no child elements, such as the `<span bind="title">` above.

| Field kind | Declare it | Read it as | Saved as |
|---|---|---|---|
| Text in a control or a text leaf | `bind` on an input, a textarea or a text leaf inside the record | `item.title` | the control's value or the leaf's text |
| A value with no visible control | `state="data-due"` on the record | `item.due` | `data-due="2026-10-20"` |
| A number | `state="data-points:num"` | `item.points` | `data-points="3"` |
| A yes/no flag that CSS selects on | `state="data-done:presence"` | `item.done` | `data-done` present or absent |
| A yes/no value stored as `true` or `false` | `state="data-flag:bool"` | `item.flag` | `data-flag="true"` or `data-flag="false"`. Choose it when CSS or code outside SapJS reads the attribute as the word (`[data-flag="true"]`). Expressions see a boolean either way. Choose `:presence` when CSS or code checks whether the attribute is there. |
| A nested list | `items="checks"` on a child container | `item.checks` | child `[item]` elements |

`bind` reads and writes a text leaf's text, but it does not make the text editable. Typing in place needs `contenteditable` on the leaf. Under ClayJS, write a saved leaf as `<span bind="title" editmode:contenteditable inert-contenteditable="plaintext-only">`, which becomes editable in edit mode only. Inside a `<template>`, write `editmode:contenteditable contenteditable="plaintext-only"` instead, because the edit-mode transform does not reach template content (ClayJS guide 3.9).

To edit a field in a second place, make a paint of it editable instead of binding it twice. A `text=` paint that is editable and shows one field as it is, such as `<h2 text="item.title" editable="plain">`, writes what the person types back to that field, so the bound leaf and every other paint of it follow as they type. Only a bare `item.NAME`, `state.NAME` or `root.NAME` writes back. A paint of any other expression, or with a format (`text:FORMAT`), is repainted from the field. This needs full SapJS (`sap.js`). Two `bind` elements for one field save two copies that drift apart.

Three terms appear in the rules below:

- `Sap(el)` returns a proxy for the nearest scope or record, up to the app root. A `scope` element inside a record is nearer than the record, so `Sap(el)` returns that scope. `Sap(el.closest("[item]"))` still reaches the record.
- `$key` is a record's `data-id`.
- `trigger-add="LIST"` makes a button or form add a record to LIST. `Sap(el).$add("LIST")` does the same from a script and returns the new record's proxy.

Rules for records:

- Put `state=` on the record element itself. SapJS reads `state=` only on a scope. On any other element it has no effect and reports no error.
- Give every record a `data-id`. Live sync pairs elements across tabs by it. Write `data-id=""` on the template row. Each new record then gets a fresh `data-id`, and fresh values for every `id` and `data-id` inside it.
- Use `data-*` attributes for fields with no control. They never collide with HTML's own attribute names. `state="data-due"` reads as `item.due`, the same way `el.dataset` does.
- Use `:presence` for flags. A `[data-done]` selector and `hasAttribute` then mean what they say. `:bool` writes the word `"false"`, and a presence selector still matches that.
- Write bare field names and `calc:` names as lowercase identifiers. HTML lowercases attribute names, and a hyphen in a name parses as subtraction. `state="due-date"` halts the app with `E08`, and `calc:due-date` or `bind="due-date"` fails at runtime with `E24` ("date is not defined"). A `data-*` field declared in `state=` is the exception: `data-due-date` is fine, and it reads in camelCase as `item.dueDate`.
- Put `persist` on every bound `<input>`, `<textarea>` and `<select>` in a record when the app runs on ClayJS. A typed value lives in the control's `value` property, and a save only sees attributes. `persist` writes the typed value into the attribute.

### Nested lists and shared blueprints

A record can hold a list of records. A Kanban list holds cards, and a card holds checklist items. Each nested list needs something to clone new records from.

Instead of a template row in every copy of the list, write one shared blueprint anywhere in the app. A shared blueprint is a `<template items="NAME">` element that holds one record:

```html
<template items="checks">
  <li item data-id="" state="data-done:presence"><span bind="label">New item</span></li>
</template>
```

Every `items="checks"` list that has no template row of its own clones from this blueprint. That includes lists inside other blueprints. A list's own template row still wins.

Four forms of template appear in this guide: the `template` attribute on a row inside a list, which new records in that list clone from; the shared `<template items="LIST">` blueprint, which every list of that name without a template row clones from; the `<template>` inside an `each=` element, which draws each view row (section 5); and `<template name="NAME">`, which `use="NAME"` draws inside a host or for each `each=` row.

### Named templates and use

Use a named template when the same small control appears in several places. Write `<template name="NAME" state="...">` with one element root, inside the app or outside every app, and put `use="NAME"` on each host.

The host is a scope. Its fields are the template's `state=` declarations plus any `state=` on the host. Those values live as attributes on the host, so every host keeps its own values and the template declares the fields once. Add `scope="x"` so the outer scope reads `state.x.FIELD`. Inside the drawn copy, `state` reads the host and outer scopes, and `set:` and `Sap(el)` write the host's fields.

The drawn copy carries `sap-drawn` and saves in the file, so it shows before any script runs, and a file saved after it was drawn opens with zero writes. SapJS redraws it only when it is missing or empty, or when the template changed since the save. ClayJS treats the drawn copy as derived, leaving it out of comparisons, the dirty check, undo and merges. Every saved value must live on the host or around it. Keeping a saved value inside the drawn copy fails with `E61` and is not drawn; `:transient` fields are fine.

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

Write `each="EXPR" use="NAME"` to draw every row from a named template with no inner `<template>`. When that template has `:transient` `state=` fields, every row gets its own scope with those fields (saved fields on an `each` row fail with `E61`). A template can use itself through `each`, so tree data such as JSON with `children` draws to any depth.

#### Widget inputs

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

- `bind:FIELD="outerField"` links `FIELD` to `outerField` around the host in both directions: on the row's record (a saved row, or the record an `each=` row shows) when that record has the field, otherwise on the scope around the host. Writes inside the widget (`set:`, a bound control, `Sap(el)`) change `outerField`. The value saves once, on `outerField`, and the host keeps no attribute for it.
- Bare `bind="outerField"` on a `use` host is short for `bind:value="outerField"`. Declare that field as `data-value` in `state=` (`value` is an HTML attribute name and halts with `E06`); expressions still read `state.value`. A widget can pass its own linked field on to an inner widget with `<span use="stepper" bind:value="value">`.
- `with:FIELD="expression"` passes a read only value computed on every pass in the caller's scope, where `state` and `item` mean what they mean at the host. It can pass an array or an object, read `calc:` fields, and never saves. Writing to it inside the widget reports `E68` and changes nothing.
- A value an input gives takes the template's declared type and default: `bind:value` linked to a field holding the text `"4"` arrives in a `:num` field as the number `4`, and a `with:` expression that gives `undefined` arrives as the template's default.
- HTML lowercases attribute names, so `bind:startDate` arrives as `bind:startdate` and matches the template's field without case. `attr:` on a host is a paint, never an input. `E67` reports an input field the template does not declare, `bind:` or `with:` without `use`, a `bind:` value that is not a field name, or `bind:` (or bare `bind`) naming a field that no scope, row or app around the host declares and no control binds (with a close match for unknown names). Giving one field twice on a host reports `E69`.

## 5. Build views over the records

A filtered or sorted list must neither copy the records nor change them. This section shows how to draw a view with `each=`, and how to hide records when the records themselves are the visible list.

Skip this section if the page shows every record in its saved order, with no search or filter.

A finished view shows the records in a different order or subset, and leaves the records alone. This list shows the open cards, soonest first, with a checkbox that ticks the card:

```html
<ul each="state.cards.filter(c => !c.done).sort((a, b) => a.due.localeCompare(b.due))">
  <template>
    <li><input type="checkbox" bind="done"> <span text="item.title"></span></li>
  </template>
</ul>
```

`each=` takes an expression that returns an array. SapJS clones the `<template>` once per array element and places the rows after it, in array order. Inside a row, `item` is the array element. A bare `scope` on the `<template>` root element gives every drawn row its own `state=` fields on the row element. Row fields must be `:transient`, and any value that must be saved belongs on the record (`bind` a record field, or link a widget with `bind:`). Those `:transient` fields follow the row through a reorder and end when the row leaves the list, while a `bind` in the row still edits the record. Because SapJS draws a row again from its template whenever its record comes back after a filter clears, a merge, or a template change, a value kept in a row would be lost. SapJS refuses a row template with `E61` and draws no rows for that list when the row holds a saved `state=` field, `items=`, `item`, `persist`, editable text with no `bind`, or a `use` widget whose saved fields are not given with `bind:` or `with:`.

- Rows are matched by `key=`, which defaults to `item.$key`. A reorder moves the existing rows instead of rebuilding them, so focus and scroll inside a row survive.
- Rows are saved in the file with `data-key` and `sap-drawn` (a template fingerprint), so the list shows before scripts run. A fresh open takes them back by key with no mount writes, redrawing when the template changed. ClayJS leaves rows out of comparisons, undo and merges.
- A row that stands for a record edits that record. In the example, `bind="done"` reads the card's `data-done` and writes it back. A field the record owns reads from and writes to the record. Any other field reads and writes the scope that holds the `each=` element, such as `state.q` on the app root. This scoping rule applies to `bind` and `set:` alike. `set:` sets a field on click: `set:open="item.$key"` sets the `open` field to the row's key. A `bind` that matches neither is error `E43`.
- `trigger-remove` in a row removes the record. `Sap(el)` called on an element in a row returns the record's proxy.
- `calc:` does not run inside view rows. Compute the value on the record, or in the `each=` expression.

Filtering in an `each=` view is the usual way for a list the person does not drag. Never remove a record to filter it, because totals and counts read every record. When the records themselves are the visible list, you can put `show=` on each saved record and read a `transient` filter field. Full SapJS paints the copy being saved at rest, with `transient` fields at their defaults, so a save writes the records as a fresh open shows them and never writes one tab's filter into the file.

On a board where the person drags cards, you can also hide records that do not match with a stylesheet. Paint the stylesheet into a plain `<style text="...">` element inside the `sap` root. On a save, the `transient` search field is at its default, so the saved `<style>` is empty while the open tab keeps its hiding rule. This example is for a board whose cards are a top-level `items="cards"` list:

```html
<main sap state="q:transient">
  <input type="search" bind="q" transient>
  <style text="hideRule(state.cards, state.q)"></style>
  <ul items="cards">…</ul>
</main>
<script>
  function hideRule(cards, q) {
    const ids = cards.filter((c) => !c.title.toLowerCase().includes(q.toLowerCase())).map((c) => c.$key);
    return ids.length ? ids.map((id) => `[data-id="${CSS.escape(id)}"]`).join(",") + "{display:none}" : "";
  }
</script>
```

`text=` writes the helper's return value into the `<style>` element on every pass. `hideRule` returns one CSS rule that hides each card whose title does not contain the search text, or an empty string when every card matches. `state.q` is the search text, held in a transient field (section 6). The helper never touches a record. For cards nested in lists, as on the board in section 9.2, the helper receives `state.lists.flatMap((l) => l.cards)` instead of `state.cards`.

Keep the records as the main surface when the user edits structure. A `sortable` drag, rich text and editing in place act on the elements they touch. An `each=` view draws its rows in the order of its expression on the next pass, so a drag inside a view does not reorder records. Make the records themselves the board or the table, and use views for everything secondary.

## 6. Put each kind of state in its place

A value in the wrong place saves the wrong thing into the file: search text that should stay in one tab, or a total that should be computed. This section gives each kind of value one home.

Skip this section if every value in your app is a saved record field, with nothing per-tab and nothing computed.

Every value in a finished app belongs to one of three kinds, and each kind has one home:

| Kind | Example | Where it lives |
|---|---|---|
| Data | a card's title, an expense amount | record fields (section 4) |
| Per-tab | the search text, the open card, the active tab | `transient` fields, or the URL hash |
| Derived | totals, counts, the filtered list | `calc:`, paints and `each=` |

### Per-tab state

Declare per-tab fields `transient`. A transient field drives the app and is never written into the file:

```html
<main sap state="q:transient open:transient tab:transient=board">
  <input type="search" bind="q" transient>
```

The `=board` in `tab:transient=board` is the field's starting value. `transient` in a declaration keeps the field's attribute off the element. `transient` on a bound control strips its `value` attribute on every pass, so the search text never reaches the saved file.

A per-tab value that should survive a reload, or be shared as a link, goes in the URL hash instead. The ClayJS router keeps it there (section 7).

### Values from a source

Values from the address bar, device storage, the clock or a server belong in a source. Put `from:FIELD="SOURCE"` on a scope (the app root, `scope`, a saved row, a `use` host, or an `each=` row whose `<template>` root has `scope`). That field is never saved in the file. Calcs, `each=` lists, rows, widgets and paints read the same value in one pass.

`url(key, default)` reads and writes `?key=`, `#key=` or `#`. Writes replace the address unless `{ history: "push" }` is third, and the default removes the key. `storage(key, default)` uses `localStorage`, or `sessionStorage` with `{ session: true }`. Non string defaults use JSON, other tabs' changes arrive, and blocked storage lasts for this tab. `now(ms, options)` ticks in milliseconds (default `1000`), and `now("day")` gives this tab's calendar day as `"YYYY-MM-DD"`, updated at local midnight and when the tab becomes visible again; every clock reads `null` on the saved copy unless `{ rest: value }` names a saved value, so guard clock paints for `null`. Under ClayJS, `me()` and `people()` read the `people` plugin (`clay.me` and `clay.people.list()`), resting at `null` and `[]` on the saved copy. `json(url, initial, options)` gives `{ data, waiting, error }` (`debounce`, `method`, `headers`, `body`), with no request on `null` or `""`. `task(input, fn, initial, options)` calls `fn(input, signal)` when `input` is not `null`, `undefined`, `false` or `""`.

Changing arguments stops the old source, aborts its request, drops late answers, and sets `waiting` to `true`. A source runs while its element is on the page and shown (not `hidden` and not in a closed `<dialog>`), stopping when hidden and starting again when shown. `set:`, `transient` `bind` and `Sap(el).FIELD = value` write `url` and `storage`. Writing `now`, `me`, `people`, `json` or `task` reports `E71`. Custom sources on `Sap.sources.NAME` or `Sap.config({ sources })` return `{ initial, rest, start(push), set }`, where `start` returns a stop function and optional `set` allows writes. Optional `rest` is the value a save writes for the field; without `rest`, a save writes `initial`.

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

For a chart, map or editor, `mount:NAME="INPUT"` runs `Sap.mounts.NAME(el, input)` once `el` is on the page and shown (`undefined` with no value; `Sap.mounts` holds these handlers, while `Sap.mount(root)` starts an app root). When a handler first starts on an empty element (no child elements and no text), SapJS marks `el` with `sap-mounted`, and everything inside is then the handler's drawing. The saved file holds that drawing with the `sap-mounted` mark, and on the next open SapJS empties a marked element before the handler's first call, so the handler draws from nothing and the drawing never doubles. An element that has authored children when the handler first starts (a `<canvas>`, a `<template>`, a placeholder) keeps them: SapJS never empties it, and the handler receives them. Such a handler should replace what it draws rather than append to it. An element inside a `no-save` or rare `clay="freeze"` region is never marked and never emptied. Value changes call `handle.update(input)`, or call a returned function and run the handler again. Hiding or removing `el` calls `handle.destroy()` or that function. ClayJS leaves changes inside a marked element (and any other `mount:` element that holds no records, binds, controls, scopes, `use`, `each` or `detail`) out of comparisons, undo, merges and autosave with no extra markup. If `el` holds records, binds, controls, scopes, `use`, `each` or `detail`, SapJS keeps its inside as the file's, never marks or empties it, and changes there are edits. Use ClayJS's `ephemeral:children` when the saved file should always hold `el` empty, or rare `clay="freeze"` when the file keeps authored contents under the tab's drawing ([ClayJS guide](https://clayjs.com/docs/guide/architecture/#per-tab-content-which-tool)).

### Saving at rest

When ClayJS saves, full SapJS (`sap.js`, not the core ClayJS loads by itself) paints the copy being saved as a fresh open would show it, leaving the open tab unchanged. On that copy, `transient` fields read their defaults, unsaved controls match their attributes (empty when none), `from:` fields read their rest values (`url()` and `storage()` defaults, `null` for `now()` and `me()`, `[]` for `people()`, and other built-in sources' first values), closed `detail=` panels paint with an empty record, and `detail` dialogs close. A tab already at rest skips this pass.

Pick each per-tab tool by what the content is and who sees it ([ClayJS guide](https://clayjs.com/docs/guide/architecture/#per-tab-content-which-tool)):

- **Per-tab view state** (searches, filters, sorts, open accordions, open records, an open popup): a `transient` field with `show=`, `attr:` and `class:` paints, including `show=` on saved records (`each=` stays usual for lists people do not drag). ClayJS `ephemeral:` attributes such as `ephemeral:open` and `ephemeral:style` also work inside a `[sap]` root.
- **Per-moment text** (today, due urgency, a clock): `now("day")` or `now(ms)` and a paint. Guard every clock paint for `null` so the saved file never renders `new Date(null)` before scripts run. Pass the day or time into helpers as an argument and never read `Date` inside a helper. For a due date, the saved file shows the plain date with no urgency color, and urgency appears only when the tab knows today.
- **Per-person identity** (me, faces on the board, names from the host): `me()` and `people()` with paints or `each=` rows. Pass them into helpers as arguments and never read `clay.me` or `clay.people` directly inside a helper.
- **Chrome and script drawings outside SapJS**: ClayJS `clay="editor-ui"` cloned from an unmarked `<template>` for library chrome, `ephemeral:children` for a script's drawing with no authored contents (put any fallback beside the element, never inside it), and rare `clay="freeze"` only when the saved file keeps authored inner HTML under a tab's drawing.

`effect=` runs on the saved copy too, with rest values, except inside `clay="freeze"`, `<template>`, `cms-template`, `sap-ignore` and closed plugin boundaries, and its output saves as record content. Draw per-tab text with paints instead of `effect=`, and check `el.isConnected` before work inside an effect that must not run on the copy. `mount:` handlers do not run on the copy. Without ClayJS, call `Sap.atRest(copy)` on an element or `document` clone (painted in place and returned), never on the live page.

### Derived state

Compute derived values with `calc:` or an inline expression, and show them with paints (section 1):

```html
<output calc:total="sum(state.expenses, 'amount')" text:usd2="state.total">$54.50</output>
<span text="count(item.checks, c => c.done) + '/' + item.checks.length">1/2</span>
```

`calc:total` computes a field named `total`. `text:usd2` formats it as dollars with two decimals. In the `<span>`, `count(item.checks, c => c.done)` counts the card's ticked checklist items, so a card with one of two items ticked shows `1/2`.

Paint the computed values into the file. When the saved file already shows `$54.50`, the first pass changes nothing, and SapJS reports `mount writes 0`. When the file disagrees, SapJS paints the correct value at load. Under ClayJS, a painted value is derived: it never starts an autosave and never counts as unsaved. If the file's painted values still differ from the page after a repaint, for example because an agent wrote a record and left the old paint, one clean tab with autosave on saves the painted page. Without ClayJS, SapJS logs a `W30` warning and the value goes out with the next real save.

Where a paint goes depends on whether every tab computes the same value:

- A paint computed only from the records, such as a total or a count, is ordinary saved content. Under ClayJS a merge leaves painted values out and SapJS repaints them from the merged records, so two tabs that changed different records end with the right total and no conflict.
- Agents and data API rules read and write records, never painted values. A painted value on disk can lag its record until a tab repaints and saves it.
- A paint that differs per tab, moment or person saves at rest under full SapJS, including `show=` filters on saved records. Put today's date, people or the address in a source (`now('day')`, `me()`, `people()`, `url()`) and a paint, guarding clock paints for `null`. `effect=` runs on the saved copy with rest values and saves its output as record content (check `el.isConnected` before work that must not run on the copy), while `mount:` handlers do not run on the saved copy.

## 7. Edit one record in detail

An editor that opens one record can save a second copy of that record into the file. This section shows two ways to build an editor that does not: the record as the modal, and a `detail=` panel.

Skip this section if people edit records in place in the list and nothing opens.

In a finished app, clicking a card opens it for editing, and typing in the editor changes the card. There are two ways to build that.

### The record is the modal

Keep the detail fields inside the record element, hidden on the card face by CSS. When the record is open, show the record element itself as an overlay. The pattern is from ClayJS guide 8.5. It needs the `clay-router.js` line from the skeleton in section 3.

```html
<ol class="cards" items="cards" route="card">
  <li class="card" item data-id="c-brief">
    <h3 bind="title" onclick="clay.route.set({ card: Sap(this).$key })">Write the brief</h3>
    <div class="detail">
      <textarea bind="notes" persist></textarea>
      <button onclick="clay.route.set({ card: null })">Close</button>
    </div>
  </li>
</ol>
```

```css
.card .detail { display: none }
.card[route-active] .detail { display: block }
.card[route-active] { position: fixed; inset: 2rem; z-index: 10; overflow: auto; background: white }
```

- `route="card"` on the record container tells the router which records it opens. The router matches a record by its `data-id`.
- `clay.route.set({ card: id })` opens a record, and `clay.route.set({ card: null })` closes it. In the example, `Sap(this).$key` is the card's `data-id`.
- The router marks the open record with a `route-active` attribute that ClayJS never saves. The CSS shows the detail and turns the card into an overlay on that attribute.

Nothing is copied, so there is nothing to write back. A peer's edit to the open card appears in place. Rich text toolbars work. Back closes the card, and a reload keeps it open.

### A detail= editor

`detail="LIST by KEY"` projects one record into a panel or a dialog. Inside the panel, `item` is the open record. Controls inside it are painted from the record and write through to it:

```html
<main sap state="open:transient">
  …
  <dialog detail="lists.cards by state.open">
    <input bind="title">
    <form method="dialog"><button>Close</button></form>
  </dialog>
</main>
```

`state.open` holds the open card's `$key`. A `set:open="item.$key"` on each card sets it on click.

- The list path walks through nested lists. `lists.cards` finds a card in any list's `cards`.
- On a `<dialog>`, SapJS calls `showModal()` when a record matches the key and `close()` when none does.
- When the key is a plain `state.NAME`, as in `detail="lists.cards by state.open"`, closing the dialog by Esc or a `method="dialog"` button clears it. The next click on the same card opens it again.
- With any other key expression, Esc or a close button closes the dialog and leaves the key alone. The dialog stays closed until the key changes.
- A `detail=` panel or `<dialog detail>` saves closed at rest. On a save, full SapJS writes the dialog closed and paints the closed panel with an empty record on the copy being saved, while leaving the open tab unchanged. Neither `open` nor a second copy of the record's values reaches the file.
- Declare the key `transient`. A saved key reopens the dialog for every visitor, and live sync opens it in every peer's tab.
- An `each=` inside the editor shows the record's nested list, and its rows edit those nested records. A `<form trigger-add>` inside the editor adds to the open record's list.
- On a `<div>` or `<article>`, `detail=` toggles `hidden` instead. Use that for a side panel.
- An `items=` list inside a `detail=` panel is a mount error (`E17`). Use `each=` there.

Use the record-as-modal shape when the detail holds rich text, needs a shareable link, or is the main editing surface. Use `detail=` when the fields are plain controls, or when the record must stay in its list while a panel edits it.

## 8. Work with ClayJS

A save only sees what is in the page's markup, so typed values can miss the file and per-tab values can reach it. This section lists what ClayJS and SapJS handle by themselves and what you must do.

Skip this section if your app runs without ClayJS and never saves.

With ClayJS loaded, a SapJS app saves, syncs and undoes as one file. Most of that takes no code. The rest is the five steps under "What you do".

What happens by itself:

- SapJS uses the ClayJS mutation hub, the single watcher ClayJS keeps for page changes. So its own paints never start an autosave and never enter the undo history.
- A live sync merge, an undo and a redo each run a full pass. After a merge the pass runs before ClayJS records any baseline.
- ClayJS treats what a paint writes as derived, so comparisons, the dirty check, undo and merges leave it out ([ClayJS guide 7.11](https://clayjs.com/guide.md)).
- ClayJS loads the SapJS core by itself on any page with a `[sap]` root: records and paints, without `calc:`, `each`, `detail`, `use`, `bind:` on a `use` host, `with:`, `from:`, `mount:`, `effect`, `invalid`, the actions and `Sap(el)`. Those halt with `E50`, which names full SapJS. Add the `sap.js` tag for them; the markup stays the same, and full SapJS takes the page over from the core.
- ClayJS mounts SapJS in a boot phase, after rare `freeze` regions record their authored markup and visitor drafts restore, and the boot baseline settles on the painted page.
- A route change from the ClayJS router fires `clay:route`, and SapJS runs a pass on it.
- `confirm=` uses `clay.confirm` when the `clay-ui.js` satellite is loaded. A satellite is an optional ClayJS script loaded beside `clay.js`.

What you do:

1. Put `persist` on bound `<input>`, `<textarea>` and `<select>` controls in records ([ClayJS guide 4.4](https://clayjs.com/guide.md)).
2. Re-sync controls after an undo and a redo. The browser keeps a control's typed value separately from its `value` attribute, or from a textarea's text. Undo and redo restore only the markup, and SapJS reads the typed value. Without a re-sync, totals and the next save keep the stale typed value. A live sync merge moves the typed values itself, except in the control the person is typing in. This script re-syncs bound inputs, textareas and selects that carry `persist`. Add it after the `clay.js` and `sap.js` tags. Attach the listeners inside `clay.ready.then(...)`, because `clay.undo` does not exist until ClayJS has booted:

   ```js
   const app = document.querySelector("main[sap]");
   function syncControls() {
     for (const el of app.querySelectorAll("input[persist], textarea[persist], select[persist]")) {
       if (el.type === "checkbox" || el.type === "radio") { el.checked = el.hasAttribute("checked"); continue; }
       if (el.tagName === "SELECT") { for (const o of el.options) o.selected = o.hasAttribute("selected"); continue; }
       const saved = el.tagName === "TEXTAREA" ? (el.getAttribute("data-value") ?? el.textContent) : (el.getAttribute("value") ?? "");
       if (el.value !== saved) el.value = saved;
     }
     Sap.refresh();
   }
   clay.ready.then(() => {
     clay.undo?.on("undo", syncControls);
     clay.undo?.on("redo", syncControls);
   });
   ```

   The undo listeners need the ClayJS `undo` plugin (`?plugins=...,undo`), which the skeleton loads.
3. Load full SapJS (`sap.js`), not only the core build that ClayJS loads by itself, so saves paint the copy at rest (sections 5, 6 and 7).
4. Mark controls a script adds at runtime, such as toolbars and menus, `clay="editor-ui"` ([ClayJS guide 8.2](https://clayjs.com/guide.md)).
5. Show controls only in edit mode with `show-when:editmode="true"`. ClayJS sets `editmode` on `<html>` at load and removes it from every save. Nothing in the saved file hides these controls, so a viewer sees them until the scripts load. Add this rule to the stylesheet to keep them hidden before any script runs:

   ```css
   html:not([editmode="true"]) [show-when\:editmode="true"] { display: none }
   ```

   In view mode, SapJS sets `hidden` on these controls at load unless the `clay-options` satellite has already started. That write logs a `W30` warning and a nonzero mount writes count for viewers. It is harmless: a viewer cannot save. In edit mode nothing is written.

## 9. Three worked apps

Assembling an app from the parts above leaves a lot to get right. Each app here is complete and covered by the test suite, so you can copy the closest one and change it.

Skip this section if your app already mounts and you do not need a pattern to copy.

Each app below is a complete `<main sap>`, written with its computed values already painted, so it mounts with zero writes. Replace the skeleton's entire `<main>…</main>` element with one complete app below.

### 9.1 Expense tracker

A table of expenses, a form that adds them, and a total and a food subtotal.

```html app=tracker
<main id="app" sap>
  <form trigger-add="expenses">
    <input bind="what" placeholder="What" required>
    <input type="number" step="0.01" bind="amount" placeholder="0.00" required>
    <select bind="category" default="food"><option>food</option><option>travel</option><option>other</option></select>
    <button>Add</button>
  </form>
  <table>
    <tbody items="expenses">
      <tr item template data-id="" state="data-category">
        <td><input bind="what" persist></td>
        <td><input type="number" step="0.01" bind="amount" persist></td>
        <td text="item.category"></td>
        <td><button trigger-remove confirm="Delete this expense?">×</button></td>
      </tr>
      <tr item data-id="e-groc" state="data-category" data-category="food">
        <td><input bind="what" persist value="Groceries"></td>
        <td><input type="number" step="0.01" bind="amount" persist value="42.5"></td>
        <td text="item.category">food</td>
        <td><button trigger-remove confirm="Delete this expense?">×</button></td>
      </tr>
      <tr item data-id="e-train" state="data-category" data-category="travel">
        <td><input bind="what" persist value="Train"></td>
        <td><input type="number" step="0.01" bind="amount" persist value="12"></td>
        <td text="item.category">travel</td>
        <td><button trigger-remove confirm="Delete this expense?">×</button></td>
      </tr>
    </tbody>
  </table>
  <p>
    Total <output id="total" calc:total="sum(state.expenses, 'amount')" text:usd2="state.total">$54.50</output>,
    food <output id="food" text:usd2="sum(state.expenses.filter(e => e.category === 'food'), 'amount')">$42.50</output>
  </p>
</main>
```

- The form is a composer: a form whose bound controls fill a new record, which `trigger-add` then adds. On submit, it clones the template row and copies each of its bound controls into the new record's field of the same name. `category` lands in the `data-category` field that the record declares. Then the form clears itself and puts focus back in the first field. `default="food"` puts the select back on food after each add; without it the select clears to no choice, and the next expense saves with no category.
- `amount` is a number because its input is `type="number"`.
- `required` on the form's inputs blocks an empty submit with no code.
- `confirm=` asks before deleting. It uses `clay.confirm` when the ClayJS `clay-ui.js` satellite is loaded, and `window.confirm` otherwise.

### 9.2 Kanban board

Two lists of cards, a checklist on each card, shared blueprints, and a card editor in a dialog.

The lists and cards inside `<section items="lists">` are the records. The two `<template items=...>` elements after the section are the shared blueprints. The `<dialog>` is the editor.

```html app=kanban
<main id="board" sap state="open:transient">
  <section items="lists">
    <div class="list" item data-id="l-todo">
      <h2 bind="name">To do</h2>
      <ol class="cards" items="cards" sortable="cards">
        <li class="card" item data-id="c-brief" state="data-title" data-title="Write the brief" set:open="item.$key">
          <span text="item.title">Write the brief</span>
          <small text="count(item.checks, c => c.done) + '/' + item.checks.length">1/2</small>
          <ul class="checks" hidden items="checks">
            <li item data-id="k-outline" state="data-label data-done:presence" data-label="Outline" data-done></li>
            <li item data-id="k-draft" state="data-label data-done:presence" data-label="Draft"></li>
          </ul>
        </li>
      </ol>
      <button class="add-card" trigger-add="cards">+ Add a card</button>
    </div>
    <div class="list" item data-id="l-done">
      <h2 bind="name">Done</h2>
      <ol class="cards" items="cards" sortable="cards"></ol>
      <button class="add-card" trigger-add="cards">+ Add a card</button>
    </div>
  </section>

  <template items="cards">
    <li class="card" item data-id="" state="data-title" data-title="New card" set:open="item.$key">
      <span text="item.title">New card</span>
      <small text="count(item.checks, c => c.done) + '/' + item.checks.length">0/0</small>
      <ul class="checks" hidden items="checks"></ul>
    </li>
  </template>
  <template items="checks">
    <li item data-id="" state="data-label data-done:presence"></li>
  </template>

  <dialog detail="lists.cards by state.open">
    <input class="title" bind="title">
    <ul each="item.checks">
      <template><li><input type="checkbox" bind="done"> <input class="label" bind="label"></li></template>
    </ul>
    <form trigger-add="checks"><input class="new-check" bind="label" placeholder="Add an item"></form>
    <form method="dialog"><button>Close</button></form>
  </dialog>
</main>
```

- The lists and cards are the records, and they are also the visible board. A `sortable` drag moves the real card elements.
- `sortable="cards"` turns on ClayJS drag sorting. A drag reorders the `cards` list, and can move a card into any other list with the same name.
- Each card keeps its checklist inside itself, in a `hidden` list that saves with the card. A dragged or synced card carries all of its data.
- The "Done" list has no cards and no template row. Its "+ Add a card" button clones the shared `cards` blueprint.
- Clicking a card sets the transient `open` key to the card's `$key`. The dialog opens on that card, in whichever list holds it.
- Inside the dialog, `item` is the open card. So `bind="title"` writes the card's `data-title`, and `each="item.checks"` is a view of the card's checklist whose rows edit those records. Ticking a box adds or removes that item's `data-done`.
- The `trigger-add="checks"` form adds a checklist item to the open card, cloned from the shared `checks` blueprint.
- Closing the dialog clears `open`, so the next click on the same card opens it again.

### 9.3 Notes

A searchable, sorted list of notes, and an editor for the selected note.

```html app=notes
<main id="notes" sap state="q:transient open:transient">
  <input id="q" type="search" bind="q" transient placeholder="Search">
  <button id="new" onclick="const s = Sap(this); s.open = s.$add('notes').$key">New note</button>

  <section items="notes" hidden>
    <article item template data-id=""><h3 bind="title">Untitled</h3><div bind="body"></div></article>
    <article item data-id="n-ideas"><h3 bind="title">Ideas</h3><div bind="body">A board for recipes</div></article>
    <article item data-id="n-books"><h3 bind="title">Books</h3><div bind="body">Read the ClayJS guide</div></article>
  </section>

  <nav id="list" each="state.notes.filter(n => (n.title + ' ' + n.body).toLowerCase().includes(state.q.toLowerCase())).sort((a, b) => a.title.localeCompare(b.title))">
    <template><a set:open="item.$key" class:on="state.open === item.$key" text="item.title"></a></template>
  </nav>

  <article id="editor" detail="notes by state.open" hidden>
    <input bind="title">
    <textarea bind="body"></textarea>
    <button trigger-remove confirm="Delete this note?">Delete</button>
  </article>
</main>
```

- The notes are saved records in a `hidden` section. The visible list is an `each=` view that filters and sorts in its expression, so typing in the search box never writes to a note.
- The editor is a `detail=` panel. Its list path is `notes`, because a top-level list's path is just its name. `lists.cards` in section 9.2 is how a path reaches a nested list.
- Typing in the editor writes through to the selected note, and its `trigger-remove` deletes that note.
- The editor needs no wrapper: the open note's values painted into the editor's controls never save, because a save paints the closed editor with an empty record.
- "New note" calls `Sap(this)` from a handler. The button sits outside any record, so `Sap(this)` resolves to the app root. `$add('notes')` clones the template and returns the new note's proxy, and setting `open` to its `$key` opens it in the editor.

## 10. Checklist and traps

An app can look right and still save the wrong thing. This section gives the checks to run before calling an app done, and a table that maps each symptom to its cause and fix.

Skip this section if your app is not finished and nothing is misbehaving. Come back to it before you call the app done.

Before calling an app done, check each item. The console's "mount writes N" and `Sap.status().apps[0].mountWrites` are the same count.

- [ ] The console shows a `sap ✓` line for every app, and `Sap.status().ok` is `true`.
- [ ] No element carries `sap-error`.
- [ ] `Sap.status().apps[0].mountWrites` is `0` in edit mode on the saved file, because the computed values are painted into it. In view mode, a root with `show-when` controls is the one exception (section 8, step 5).
- [ ] Every record has a `data-id`, and every template row has `data-id=""`.
- [ ] The search text, the open record and the active tab are `transient` or in the URL hash.
- [ ] Filters use `each=`, or `show=` on saved records reading a `transient` field.
- [ ] Every `detail=` panel, dialog or not, uses a `transient` key.
- [ ] Bound `<input>`, `<textarea>` and `<select>` controls in records carry `persist` (ClayJS apps).
- [ ] The app still works after an undo and after a peer's edit.

Traps, keyed by what you see:

| Symptom | Cause | Fix |
|---|---|---|
| `state=` has no effect, and no error appears | it sits on an element that is not a scope (`sap`, `scope=`, `[item]`, `[detail]`) | move it to the record, or add `scope=` |
| `state="due-date"` halts the app with `E08`, or `calc:due-date` fails with `E24` | the hyphen parses as subtraction | name it `data-due-date` in `state=` and read it as `item.dueDate`, or use one lowercase word |
| a flag still reads true after unticking | `:bool` wrote `"false"`, and CSS or code checks presence | declare it `:presence` |
| a bound `<span>` shows the text but cannot be typed in | `bind` does not make a text leaf editable | add `contenteditable`, or under ClayJS `editmode:contenteditable inert-contenteditable="plaintext-only"` (section 4) |
| `E43` on a `bind` in a view row | the field belongs neither to the record nor to the scope that holds the `each=` element | declare it on the record, or with `state=` on that scope |
| `E61` on a `use=` host or `each=` list, and SapJS draws nothing there | the drawn template or `each=` row would keep a saved value inside itself (`persist`, editable text with no `bind`, `items=`, `item`, a saved `state=` or inner `bind`, or `use` whose saved fields are not given with `bind:` or `with:`) | mark row or inner fields `:transient`, keep saved values on the record or `use` host (`bind` or `bind:`), or pass widget fields with `with:` |
| `E60` on a `use=` host | no `<template name>` has that name, so the host keeps what it holds | match the name to a `<template name>` inside the app or outside every app |
| `E65` on a `use=` host | the host holds content of its own, which the template would draw over | empty the host, and pass values as attributes, `bind:` or `with:` on the host |
| typing in a view row changes nothing in the file | the row's field resolves to per-tab state | declare the field on the record to save it |
| a filter, search, open dialog or `detail=` panel's painted values are saved in the file | the filter or key is not `transient`, the page runs only the SapJS core, or the host saves without ClayJS and without `Sap.atRest` | declare the filter or key `transient`, add the `sap.js` tag, or call `Sap.atRest(copy)` on the page copy (sections 6 and 8) |
| a `<dialog detail>` or `detail=` panel is missing after a save | it was inside `clay="editor-ui"`, which removes the element from saves | remove `clay="editor-ui"`; `detail=` panels and dialogs need no wrapper (section 7) |
| the editor dialog opens for every visitor | the key is saved | declare it `transient` |
| a computed value read right after a write is stale | `calc:` values and paints update in the next pass, which runs after your code returns | call `Sap.refresh()` before reading |
| a total keeps an old number after an undo or a redo | the attribute was restored, not the control's on-screen value | add `syncControls` (section 8, step 2) |
| `W30` and a nonzero mount writes count for viewers, in a root with `show-when` controls | in view mode SapJS sets `hidden` on them, unless `clay-options` has already started | nothing; a viewer cannot save, and in edit mode nothing is written |
| every expression fails under a strict CSP | expressions compile with `new Function` | allow `unsafe-eval`, or build the app without SapJS |
| `E71` on `set:`, `bind` or `Sap(el)` | the field comes from a source that cannot be written (`now`, `me`, `people`, `json`, `task`, or a source with no `set`) | write `url`, `storage` or a source with `set(value)`, or write the field the source reads |
| `E73` on a `mount:` element | no handler on `Sap.mounts` has that name, so the element is left as it is | assign `Sap.mounts.NAME` and match the name in `mount:NAME` |
| a clock or a request keeps running while its panel is closed | the panel is not hidden, for example it is moved off screen with CSS | hide it with `show=` or `hidden` |
