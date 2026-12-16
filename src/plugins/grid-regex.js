// The pattern functions as a plugin: REGEXMATCH, REGEXEXTRACT and REGEXREPLACE, matched by an RE2
// port (src/grid/formula/regex.js). It needs the grid, and adds its functions through
// Sap.grid.extend as grid-functions does. Not in the manifest: a host installs it with Sap.use when
// a formula calls one of them, since the matcher weighs more than the rest of the pack.
import { REGEX } from "../grid/formula/regex.js";

export default {
  name: "grid-regex",
  version: "0.1.0",
  api: 1,
  requires: ["grid"],
  setup(kit) {
    return { dispose: kit.plugin("grid").grid.extend({ functions: REGEX }) };
  },
};
