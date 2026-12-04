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

  it("getFeature returns the default when the feature is absent (404)", async () => {
    fetchMock.mockResponseOnce("", { status: 404 });

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const feature = await featureControls.getFeature("missing-thing", false);

    expect(feature).toEqual({ value: false, scopes: [] });
  });

  it("getFeature returns an undefined value when the feature is absent and no default is given", async () => {
    fetchMock.mockResponseOnce("", { status: 404 });

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const feature = await featureControls.getFeature("missing-thing");

    expect(feature.value).toBeUndefined();
    expect(feature.scopes).toEqual([]);
  });

  it("getFeature returns the default and an error when the broker errors (500)", async () => {
    fetchMock.mockResponseOnce("", { status: 500 });

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const feature = await featureControls.getFeature("flaky-thing", false);

    expect(feature).toEqual({
      value: false,
      scopes: [],
      error: "feature-control flaky-thing: HTTP 500",
    });
  });

  it("getFeature returns the default and an error when the request fails", async () => {
    fetchMock.mockRejectOnce(new Error("network down"));

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const feature = await featureControls.getFeature("flaky-thing", false);

    expect(feature).toEqual({
      value: false,
      scopes: [],
      error: "network down",
    });
  });

  it("getFeature returns an error and does not call the broker when the name contains spaces", async () => {
    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const feature = await featureControls.getFeature("show new thing", false);

    expect(feature).toEqual({
      value: false,
      scopes: [],
      error: "feature-control show new thing: name must not contain spaces",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("getFeature uppercases the feature name in the request", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ value: true, scopes: [] }));

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    await featureControls.getFeature("example_number");

    expect(fetchMock).toHaveBeenCalledWith(
      "http://broker/api/feature-control/EXAMPLE_NUMBER",
    );
  });

  it("getFeature normalises a trailing slash on the broker url", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ value: true, scopes: [] }));

    const featureControls = new FeatureControls({
      brokerUrl: "http://broker/",
    });

    await featureControls.getFeature("example_number");

    expect(fetchMock).toHaveBeenCalledWith(
      "http://broker/api/feature-control/EXAMPLE_NUMBER",
    );
  });
});
