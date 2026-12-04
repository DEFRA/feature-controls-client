import { FeatureControls } from "./index.js";

describe("package entry point", () => {
  it("exports FeatureControls", () => {
    expect(typeof FeatureControls).toBe("function");
  });
});
