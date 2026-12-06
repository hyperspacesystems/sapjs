import { mount, type, Sap } from "./helpers/mount.js";

describe("fixes from the React gap audit", () => {
  test("an effect can write through Sap(el) during the mount pass", async () => {
    const root = mount(`<main sap state="w:num"><i effect="if (state.w !== 30) Sap(el).w = 30"></i><output text="state.w">0</output></main>`);
    await flush();
    expect(Sap.report().errors).toEqual([]);
    expect(root.getAttribute("w")).toBe("30");
    expect(root.querySelector("output").textContent).toBe("30");
  });

  test("the debug header names what caused a scheduled pass", async () => {
    const root = mount(`<main sap><input id="title" bind="title"><output text="state.title"></output></main>`);
    Sap.debug(true);
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    type(root.querySelector("#title"), "Plan");
    await flush();
    const headers = log.mock.calls.map((c) => String(c[0])).filter((line) => line.startsWith("sap pass"));
    log.mockRestore();
    expect(headers).toHaveLength(1);
    expect(headers[0]).toContain("trigger: input title");
    expect(Sap.status().apps[0].lastPass.trigger).toBe("refresh");
  });
});
