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

    const feature = await featureControls.getFeature("missing-thing", {
      defaultValue: false,
    });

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

    const feature = await featureControls.getFeature("flaky-thing", {
      defaultValue: false,
    });

    expect(feature).toEqual({
      value: false,
      scopes: [],
      error: "feature-control flaky-thing: HTTP 500",
    });
  });

  it("getFeature returns the default and an error when the request fails", async () => {
    fetchMock.mockRejectOnce(new Error("network down"));

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const feature = await featureControls.getFeature("flaky-thing", {
      defaultValue: false,
    });

    expect(feature).toEqual({
      value: false,
      scopes: [],
      error: "network down",
    });
  });

  it("getFeature returns an error and does not call the broker when the name contains spaces", async () => {
    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const feature = await featureControls.getFeature("show new thing", {
      defaultValue: false,
    });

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
      {},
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
      {},
    );
  });

  it("getFeature caches a feature and does not re-request it within the ttl", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify({ value: true, scopes: ["feature.example"] }),
    );

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const first = await featureControls.getFeature("example_number");
    const second = await featureControls.getFeature("example_number");

    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("getFeature caches a 404 result within the ttl", async () => {
    fetchMock.mockResponseOnce("", { status: 404 });

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    await featureControls.getFeature("missing_thing", { defaultValue: false });
    await featureControls.getFeature("missing_thing", { defaultValue: false });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("getFeature does not cache error results", async () => {
    fetchMock.mockResponseOnce("", { status: 500 });
    fetchMock.mockResponseOnce(JSON.stringify({ value: true, scopes: [] }));

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const first = await featureControls.getFeature("example_number", {
      defaultValue: false,
    });
    const second = await featureControls.getFeature("example_number", {
      defaultValue: false,
    });

    expect(first.error).toBeDefined();
    expect(second).toEqual({ value: true, scopes: [] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("getFeature re-requests a feature after the ttl expires", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockResponse(JSON.stringify({ value: true, scopes: [] }));

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
        ttlMs: 1000,
      });

      await featureControls.getFeature("example_number");
      vi.advanceTimersByTime(1001);
      await featureControls.getFeature("example_number");

      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("clear(name) invalidates only that feature, leaving others cached", async () => {
    fetchMock.mockResponse(JSON.stringify({ value: true, scopes: [] }));

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    await featureControls.getFeature("example_number");
    await featureControls.getFeature("example_text");
    featureControls.clear("example_number");
    await featureControls.getFeature("example_number");
    await featureControls.getFeature("example_text");

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("clear() invalidates all cached features", async () => {
    fetchMock.mockResponse(JSON.stringify({ value: true, scopes: [] }));

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    await featureControls.getFeature("example_number");
    await featureControls.getFeature("example_text");
    featureControls.clear();
    await featureControls.getFeature("example_number");
    await featureControls.getFeature("example_text");

    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("getFeature returns the value when the requested scope matches", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify({
        value: true,
        scopes: ["service.my-service", "grant.x"],
      }),
    );

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const feature = await featureControls.getFeature("example_toggle", {
      scope: "service.my-service",
      defaultValue: false,
    });

    expect(feature.value).toBe(true);
  });

  it("getFeature returns the default when the requested scope does not match", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify({ value: true, scopes: ["grant.x"] }),
    );

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const feature = await featureControls.getFeature("example_toggle", {
      scope: "service.my-service",
      defaultValue: false,
    });

    expect(feature).toEqual({ value: false, scopes: [] });
  });

  it("getFeature applies the scope per call against the cached value", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify({ value: true, scopes: ["grant.x"] }),
    );

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const inScope = await featureControls.getFeature("example_toggle", {
      scope: "grant.x",
      defaultValue: false,
    });
    const outOfScope = await featureControls.getFeature("example_toggle", {
      scope: "service.y",
      defaultValue: false,
    });

    expect(inScope.value).toBe(true);
    expect(outOfScope.value).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("getFeature defaults the broker url from the environment when none is given", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ value: true, scopes: [] }));

    const featureControls = new FeatureControls();

    await featureControls.getFeature("example_number");

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:3001/api/feature-control/EXAMPLE_NUMBER",
      {},
    );
  });
});

describe("FeatureControls authentication", () => {
  const okResponse = () => ({
    status: 200,
    ok: true,
    json: async () => ({ value: true, scopes: [] }),
  });

  it("sends a bearer Authorization header from the token provider", async () => {
    const fetch = vi.fn().mockResolvedValue(okResponse());
    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      fetch,
      getToken: async () => "service-token",
    });

    await featureControls.getFeature("example_number");

    expect(fetch).toHaveBeenCalledWith(
      "http://broker/api/feature-control/EXAMPLE_NUMBER",
      { headers: { Authorization: "Bearer service-token" } },
    );
  });

  it("omits the Authorization header when the token provider yields null", async () => {
    const fetch = vi.fn().mockResolvedValue(okResponse());
    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      fetch,
      getToken: async () => null,
    });

    await featureControls.getFeature("example_number");

    expect(fetch).toHaveBeenCalledWith(
      "http://broker/api/feature-control/EXAMPLE_NUMBER",
      {},
    );
  });

  it("fails soft when the token provider throws", async () => {
    const fetch = vi.fn().mockResolvedValue(okResponse());
    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      fetch,
      getToken: async () => {
        throw new Error("sts unavailable");
      },
    });

    const feature = await featureControls.getFeature("example_number", {
      defaultValue: false,
    });

    expect(feature).toEqual({
      value: false,
      scopes: [],
      error: "sts unavailable",
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
