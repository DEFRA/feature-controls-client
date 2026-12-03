import { FeatureControls } from "./feature-controls.js";

describe("FeatureControls", () => {
  it("getFeature returns the value and scopes for a feature from the broker", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify({
        name: "show-new-thing",
        value: true,
        type: "boolean",
        scopes: ["feature.show-new-thing"],
      }),
    );

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const feature = await featureControls.getFeature("show-new-thing");

    expect(feature.value).toBe(true);
    expect(feature.scopes).toEqual(["feature.show-new-thing"]);
  });
});
