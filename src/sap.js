// The public entry. Wires the scheduler, the Sap(el) accessor, the delegated
// action layer, the console surface, and the optional platform bridges, then
// auto-mounts every [sap] root on DOMContentLoaded.
//
//   Sap(el)          -> live write-through proxy onto el's scope/row
//   Sap.refresh()    -> synchronous full pass (set state, refresh, read on next line)
//   Sap.batch(l, fn) -> one labeled undo entry
//   Sap.status()     -> machine-readable green-line twin
//   Sap.report()     -> JSON twin of every error
//   Sap.why(el)      -> resolution inspector
//   Sap.debug(bool)  -> per-pass paint headers
//   Sap.doctor()     -> full-page audit
//   Sap.formats.x    -> register a format
//   Sap.mount(root?) -> mount a root (or all) explicitly
//   Sap.use(plugin)  -> install a plugin definition, or load one by name
//   Sap.plugins      -> declare, load, ready, has, status, retry, base, loader
//   Sap.flush()      -> settle queued changes and passes now; null, or a promise

import { createSap, autoMount } from "./runtime.js";
import { createAccessor } from "./scope.js";
import { createActions } from "./actions.js";
import { createInput } from "./input.js";
import { addLintCheck } from "./lint.js";
import { teachForAttr } from "./teach.js";
import { isUseHost } from "./dom.js";
import { addFullDebug } from "./debug-full.js";
import { registerFullFeatures } from "./features/index.js";
import { sources, mounts, connectSources, stopAll, stopDetached } from "./features/sources.js";
import { paintAtRest, forgetRest } from "./at-rest.js";
import { setChangeRouter } from "./mutation-bridge.js";
import { createEditableText } from "./editable-text.js";

registerFullFeatures();

addLintCheck((el, halt, claimed) => {
  for (const a of el.attributes) {
    // bind:FIELD is a widget input (use.js reports it off an element with use), not the
    // Svelte spelling.
    if (a.name.startsWith("bind:")) continue;
    const teach = teachForAttr(a.name);
    if (!teach) continue;
    halt("E01", el, {
      attr: a.name, expr: a.value,
      problem: `"${a.name}" is a foreign-dialect attribute; Sap has no ${a.name.split(/[:=]/)[0]} directive`,
      fix: teach + " — or wrap the subtree in sap-ignore if intentional",
    });
    claimed(a.name);
  }
});

const { Sap, mountAll, mount, runtime } = createSap({
  createAccessor,
  debugExtras: addFullDebug,
  installInput(runtime, accessor, doc) {
    const input = createInput(runtime);
    const actions = createActions(runtime, accessor);
    input.addRouter(actions.routeInput);
    setChangeRouter(createEditableText(accessor));
    input.install(doc);
    actions.install(doc);
  },
});

// from: sources and mount: handlers register here, or through Sap.config.
Sap.sources = sources;
Sap.mounts = mounts;
connectSources((app, why) => runtime.schedule(app, why));
const prune = runtime.pruneDisconnected;
runtime.pruneDisconnected = () => {
  prune();
  stopDetached();
};
const baseConfig = Sap.config;
Sap.config = (options = {}) => {
  if (options.sources) Object.assign(sources, options.sources);
  if (options.mounts) Object.assign(mounts, options.mounts);
  return baseConfig(options);
};
// Paints a copy of the page as a fresh open would, for a host that saves without ClayJS.
Sap.atRest = paintAtRest;
for (const name of ["_reset", "unmount"]) {
  const base = Sap[name];
  Sap[name] = () => {
    stopAll();
    forgetRest();
    return base();
  };
}

const prior = typeof window !== "undefined" ? window.Sap : null;
// A page that runs this file again (a mode switch that loads its scripts anew) hands the
// page to the newest copy, so one engine paints and runs each source.
if (prior && prior !== Sap && typeof prior.unmount === "function") prior.unmount();

autoMount(mountAll);

if (typeof window !== "undefined") window.Sap = Sap;

export default Sap;
export { Sap, mountAll, mount, runtime };
