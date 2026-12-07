import fs from "fs";
import { mount, Sap, type } from "./helpers/mount.js";
const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
test("p", async () => {
  const root = mount("<main sap state=\"sel:transient\"><ul items=\"deals\" hidden><li item data-id=\"d1\" state=\"amount:num=50000\"></li></ul><ul items=\"notes\" hidden></ul><button id=\"open\" set:sel=\"'d1'\">o</button><div detail=\"deals by state.sel\"><p id=\"amt\" text:usd2=\"item.amount\"></p><form trigger-add=\"notes\"><input id=\"comp\" bind=\"cat\" value=\"work\"></form></div></main>");
  click(root.querySelector("#open")); await new Promise(r => setTimeout(r, 0));
  fs.writeFileSync("/tmp/sap-probe.txt", JSON.stringify(Sap.report().errors.map((e) => [e.code, e.problem || e.message, e.attr])) + "\n" + document.body.innerHTML);
});