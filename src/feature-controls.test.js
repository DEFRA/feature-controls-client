import convict from "convict";
import { FeatureControls } from "./feature-controls.js";

describe("FeatureControls", () => {
  describe("getFeature", () => {
    it("returns the value and scopes for a feature from the broker", async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({
          name: "show-new-thing",
          value: true,
          type: "boolean",
          scopes: ["feature.show-new-thing"],
        }),
      );

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

      const feature = await featureControls.getFeature("show-new-thing");

      expect(feature.value).toBe(true);
      expect(feature.scopes).toEqual(["feature.show-new-thing"]);
    });

    describe("getFeature errors", () => {
      it("returns the default when the feature is absent (404)", async () => {
        fetchMock.mockResponseOnce("", { status: 404 });

        const featureControls = new FeatureControls({
          brokerUrl: "http://broker",
        });

        const feature = await featureControls.getFeature("missing-thing", {
          defaultValue: false,
        });

        expect(feature).toEqual({ value: false, scopes: [] });
      });

      it("returns an undefined value when the feature is absent and no default is given", async () => {
        fetchMock.mockResponseOnce("", { status: 404 });

        const featureControls = new FeatureControls({
          brokerUrl: "http://broker",
        });

        const feature = await featureControls.getFeature("missing-thing");

        expect(feature.value).toBeUndefined();
        expect(feature.scopes).toEqual([]);
      });

      it("returns the default and an error when the broker errors (500)", async () => {
        fetchMock.mockResponseOnce("", { status: 500 });

        const featureControls = new FeatureControls({
          brokerUrl: "http://broker",
        });

        const feature = await featureControls.getFeature("flaky-thing", {
          defaultValue: false,
        });

        expect(feature).toEqual({
          value: false,
          scopes: [],
          error: "feature-control flaky-thing: HTTP 500",
        });
      });

      it("returns the default and an error when the request fails", async () => {
        fetchMock.mockRejectOnce(new Error("network down"));

        const featureControls = new FeatureControls({
          brokerUrl: "http://broker",
        });

        const feature = await featureControls.getFeature("flaky-thing", {
          defaultValue: false,
        });

        expect(feature).toEqual({
          value: false,
          scopes: [],
          error: "network down",
        });
      });
    });

    describe("getFeature normalizatio", () => {
      it("getFeature returns an error and does not call the broker when the name contains spaces", async () => {
        const featureControls = new FeatureControls({
          brokerUrl: "http://broker",
        });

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

        const featureControls = new FeatureControls({
          brokerUrl: "http://broker",
        });

        await featureControls.getFeature("example_number");

        expect(fetchMock).toHaveBeenCalledWith(
          "http://broker/api/feature-control/EXAMPLE_NUMBER",
          { headers: { "Accept-Version": "2" } },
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
          { headers: { "Accept-Version": "2" } },
        );
      });
    });

    describe("caching", () => {
      it("getFeature caches a feature and does not re-request it within the ttl", async () => {
        fetchMock.mockResponseOnce(
          JSON.stringify({ value: true, scopes: ["feature.example"] }),
        );

        const featureControls = new FeatureControls({
          brokerUrl: "http://broker",
        });

        const first = await featureControls.getFeature("example_number");
        const second = await featureControls.getFeature("example_number");

        expect(second).toEqual(first);
        expect(fetchMock).toHaveBeenCalledTimes(1);
      });

      it("getFeature caches a 404 result within the ttl", async () => {
        fetchMock.mockResponseOnce("", { status: 404 });

        const featureControls = new FeatureControls({
          brokerUrl: "http://broker",
        });

        await featureControls.getFeature("missing_thing", {
          defaultValue: false,
        });
        await featureControls.getFeature("missing_thing", {
          defaultValue: false,
        });

        expect(fetchMock).toHaveBeenCalledTimes(1);
      });

      it("getFeature does not cache error results", async () => {
        fetchMock.mockResponseOnce("", { status: 500 });
        fetchMock.mockResponseOnce(JSON.stringify({ value: true, scopes: [] }));

        const featureControls = new FeatureControls({
          brokerUrl: "http://broker",
        });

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
    });

    it("getFeature returns the value when the requested scope matches", async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({
          value: true,
          scopes: ["service.my-service", "grant.x"],
        }),
      );

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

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

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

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

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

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
        { headers: { "Accept-Version": "2" } },
      );
    });
  });

  describe("clear", () => {
    it("clear(name) invalidates only that feature, leaving others cached", async () => {
      fetchMock.mockResponse(JSON.stringify({ value: true, scopes: [] }));

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

      await featureControls.getFeature("example_number");
      await featureControls.getFeature("example_text");
      featureControls.clear("example_number");
      await featureControls.getFeature("example_number");
      await featureControls.getFeature("example_text");

      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it("clear() invalidates all cached features", async () => {
      fetchMock.mockResponse(JSON.stringify({ value: true, scopes: [] }));

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

      await featureControls.getFeature("example_number");
      await featureControls.getFeature("example_text");
      featureControls.clear();
      await featureControls.getFeature("example_number");
      await featureControls.getFeature("example_text");

      expect(fetchMock).toHaveBeenCalledTimes(4);
    });
  });
});

describe("FeatureControls value per scope", () => {
  const scopeMap = { default: 2, "grant.x": 5 };
  const multipleScopes = {
    default: 2,
    "grant.x": 5,
    "grant.y": 3,
    "grant.z": 4,
  };

  describe("getFeature", () => {
    it("sends the Accept-Version: 2 header on broker requests", async () => {
      fetchMock.mockResponseOnce(JSON.stringify({ value: true, scopes: [] }));

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

      await featureControls.getFeature("example_number");

      expect(fetchMock).toHaveBeenCalledWith(
        "http://broker/api/feature-control/EXAMPLE_NUMBER",
        { headers: { "Accept-Version": "2" } },
      );
    });

    it("getFeature resolves the requested scope's entry from a scope-map", async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({ value: scopeMap, scopes: ["grant.x", "service.y"] }),
      );

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

      const feature = await featureControls.getFeature("example_number", {
        scope: "grant.x",
      });

      expect(feature.value).toBe(5);
    });

    it("getFeature falls back to the default scope when the scope has no entry", async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({ value: scopeMap, scopes: ["grant.x", "service.y"] }),
      );

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

      const feature = await featureControls.getFeature("example_number", {
        scope: "service.y",
      });

      expect(feature.value).toBe(2);
    });

    it("getFeature resolves the default scope when no scope is given", async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({ value: scopeMap, scopes: [] }),
      );

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

      const feature = await featureControls.getFeature("example_number");

      expect(feature.value).toBe(2);
    });

    it("getFeature resolves different scopes from a single cached scope-map", async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({ value: scopeMap, scopes: ["grant.x", "service.y"] }),
      );

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

      const inScope = await featureControls.getFeature("example_number", {
        scope: "grant.x",
      });
      const defaulted = await featureControls.getFeature("example_number", {
        scope: "service.y",
      });

      expect(inScope.value).toBe(5);
      expect(defaulted.value).toBe(2);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("uses the constructor scope as the default scope for getFeature", async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({
          value: { default: 2, "service.grants-ui": 9 },
          scopes: ["service.grants-ui"],
        }),
      );

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
        scope: "service.grants-ui",
      });

      const feature = await featureControls.getFeature("example_number");

      expect(feature.value).toBe(9);
    });

    it("treats a scalar value from an older broker as the default scope", async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({ value: 7, scopes: ["grant.x"] }),
      );

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
        scope: "grant.x",
      });

      const feature = await featureControls.getFeature("example_number");

      expect(feature.value).toBe(7);
    });

    it("keeps a per-scope value of false rather than falling through to default", async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({
          value: { default: true, "grant.x": false },
          scopes: ["grant.x"],
        }),
      );

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

      const feature = await featureControls.getFeature("example_toggle", {
        scope: "grant.x",
      });

      expect(feature.value).toBe(false);
    });
  });

  describe("getFeatureScopes", () => {
    it("sends the Accept-Version: 2 header on broker requests", async () => {
      fetchMock.mockResponseOnce(JSON.stringify({ value: true, scopes: [] }));

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

      await featureControls.getFeatureScopes("example_number");

      expect(fetchMock).toHaveBeenCalledWith(
        "http://broker/api/feature-control/EXAMPLE_NUMBER",
        { headers: { "Accept-Version": "2" } },
      );
    });

    it("returns the full map", async () => {
      fetchMock.mockResponseOnce(
        JSON.stringify({
          value: multipleScopes,
          scopes: ["grant.x", "grant.y", "grant.z"],
        }),
      );

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

      const feature = await featureControls.getFeatureScopes("example_number");

      expect(feature.value).toEqual({
        default: 2,
        "grant.x": 5,
        "grant.y": 3,
        "grant.z": 4,
      });
    });

    it("wraps the default value as a scope-map when the feature is absent", async () => {
      fetchMock.mockResponseOnce("", { status: 404 });

      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
      });

      const feature = await featureControls.getFeatureScopes("example_number", {
        defaultValue: 7,
      });

      expect(feature.value).toEqual({ default: 7 });
    });
  });
});

describe("FeatureControls startup", () => {
  it("does not fetch at construction, only on warmup", async () => {
    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      featureSetup: { EXAMPLE_FLAG: {} },
    });

    await featureControls.ready();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("create() constructs, warms up, and resolves once ready", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify({ value: true, scopes: ["feature.example"] }),
    );

    const featureControls = await FeatureControls.create({
      brokerUrl: "http://broker",
      featureSetup: { EXAMPLE_FLAG: {} },
    });

    expect(featureControls).toBeInstanceOf(FeatureControls);

    const feature = await featureControls.getFeature("example_flag");

    expect(feature).toEqual({ value: true, scopes: ["feature.example"] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("ready() resolves before warmup is called", async () => {
    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    await expect(featureControls.ready()).resolves.toBeUndefined();
  });

  it("warmup fetches a featureSetup flag, warming the cache", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify({ value: true, scopes: ["feature.example"] }),
    );

    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      featureSetup: { EXAMPLE_FLAG: {} },
    });

    featureControls.warmup();
    await featureControls.ready();

    expect(fetchMock).toHaveBeenCalledWith(
      "http://broker/api/feature-control/EXAMPLE_FLAG",
      { headers: { "Accept-Version": "2" } },
    );

    const feature = await featureControls.getFeature("example_flag");

    expect(feature).toEqual({ value: true, scopes: ["feature.example"] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("ready() resolves once the warmup has finished", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ value: true, scopes: [] }));

    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      featureSetup: { EXAMPLE_FLAG: {} },
    });

    featureControls.warmup();
    await featureControls.ready();

    const feature = await featureControls.getFeature("example_flag");

    expect(feature.value).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("warmup fetches an unbound flag with an undefined default", async () => {
    fetchMock.mockResponseOnce("", { status: 404 });

    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      featureSetup: { SOME_FLAG: {} },
    });

    featureControls.warmup();
    await featureControls.ready();
    const feature = await featureControls.getFeature("some_flag");

    expect(feature.value).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("warmup fetches featureSetup flags in parallel", async () => {
    const fetch = vi.fn(() => new Promise(() => {})); // never resolves

    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      fetch,
      getToken: async () => null,
      featureSetup: { FLAG_A: {}, FLAG_B: {} },
    });

    featureControls.warmup();

    // Let all pending microtasks drain; a serial warmup would stall on the
    // first unresolved fetch and dispatch only one.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(fetch).toHaveBeenCalledTimes(2);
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
      {
        headers: {
          "Accept-Version": "2",
          Authorization: "Bearer service-token",
        },
      },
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
      { headers: { "Accept-Version": "2" } },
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

describe("FeatureControls pushed updates", () => {
  // A fake listener factory that captures the onFeatureUpdate handler so a
  // test can simulate a pushed event, and records start/stop calls.
  const fakeListenerFactory = () => {
    const calls = { start: 0, stop: 0 };
    let onFeatureUpdate;
    const createListener = (options) => {
      onFeatureUpdate = options.onFeatureUpdate;
      return {
        start: () => {
          calls.start += 1;
          return true;
        },
        stop: async () => {
          calls.stop += 1;
        },
      };
    };
    return { createListener, calls, emit: (event) => onFeatureUpdate(event) };
  };

  it("a pushed event populates the cache so getFeature returns it without calling the broker", async () => {
    const listener = fakeListenerFactory();
    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      queueUrl: "http://sqs/queue",
      useQueue: false,
      createListener: listener.createListener,
    });

    listener.emit({
      name: "show-new-thing",
      value: true,
      scopes: ["feature.show-new-thing"],
    });

    const feature = await featureControls.getFeature("show-new-thing");

    expect(feature).toEqual({
      value: true,
      scopes: ["feature.show-new-thing"],
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a pushed event with no scopes defaults scopes to an empty array", async () => {
    const listener = fakeListenerFactory();
    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      queueUrl: "http://sqs/queue",
      useQueue: false,
      createListener: listener.createListener,
    });

    listener.emit({ name: "show-new-thing", value: false });

    const feature = await featureControls.getFeature("show-new-thing");

    expect(feature).toEqual({ value: false, scopes: [] });
  });

  it("a pushed value is re-fetched from the broker once the ttl expires", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockResponse(JSON.stringify({ value: false, scopes: [] }));
      const listener = fakeListenerFactory();
      const featureControls = new FeatureControls({
        brokerUrl: "http://broker",
        queueUrl: "http://sqs/queue",
        useQueue: false,
        ttlMs: 1000,
        createListener: listener.createListener,
      });

      listener.emit({ name: "example_toggle", value: true, scopes: [] });

      const pushed = await featureControls.getFeature("example_toggle");
      vi.advanceTimersByTime(1001);
      const refetched = await featureControls.getFeature("example_toggle");

      expect(pushed.value).toBe(true);
      expect(refetched.value).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("auto-starts the listener when useQueue is true and a queue url is set", () => {
    const listener = fakeListenerFactory();

    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      queueUrl: "http://sqs/queue",
      createListener: listener.createListener,
    });

    expect(featureControls).toBeInstanceOf(FeatureControls);
    expect(listener.calls.start).toBe(1);
  });

  it("does not auto-start the listener when useQueue is false", () => {
    const listener = fakeListenerFactory();

    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      queueUrl: "http://sqs/queue",
      useQueue: false,
      createListener: listener.createListener,
    });

    expect(featureControls).toBeInstanceOf(FeatureControls);
    expect(listener.calls.start).toBe(0);
  });

  it("start() and stop() delegate to the listener", async () => {
    const listener = fakeListenerFactory();
    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      queueUrl: "http://sqs/queue",
      useQueue: false,
      createListener: listener.createListener,
    });

    featureControls.start();
    await featureControls.stop();

    expect(listener.calls.start).toBe(1);
    expect(listener.calls.stop).toBe(1);
  });

  it("start() is a no-op returning false when no queue url is configured", async () => {
    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    expect(featureControls.start()).toBe(false);
    await expect(featureControls.stop()).resolves.toBeUndefined();
  });

  it("treats the '#' placeholder queue url as no queue", async () => {
    const listener = fakeListenerFactory();
    const featureControls = new FeatureControls({
      brokerUrl: "http://broker",
      queueUrl: "#",
      createListener: listener.createListener,
    });

    expect(listener.calls.start).toBe(0);
    expect(featureControls.start()).toBe(false);
  });
});

describe("FeatureControls config binding", () => {
  const makeConfig = () =>
    convict({
      log: {
        level: {
          doc: "Logging level",
          format: ["info", "debug", "trace"],
          default: "info",
          env: "LOG_LEVEL",
        },
      },
      port: {
        doc: "The port to bind",
        format: "port",
        default: 3001,
        env: "PORT",
      },
    });

  // Captures the onFeatureUpdate handler so a test can simulate a pushed event.
  const listenerFactory = () => {
    let onFeatureUpdate;
    const createListener = (options) => {
      onFeatureUpdate = options.onFeatureUpdate;
      return { start: () => true, stop: async () => {} };
    };
    return { createListener, emit: (event) => onFeatureUpdate(event) };
  };

  const build = (configObject, featureSetup, listener, scope) =>
    new FeatureControls({
      brokerUrl: "http://broker",
      queueUrl: "http://sqs/queue",
      useQueue: false,
      createListener: listener.createListener,
      configObject,
      featureSetup,
      scope,
    });

  it("a pushed event updates the mapped convict config entry", () => {
    const config = makeConfig();
    const listener = listenerFactory();
    build(config, { LOG_LEVEL_FLAG: { configPath: "log.level" } }, listener);

    listener.emit({ name: "LOG_LEVEL_FLAG", value: "debug", scopes: [] });

    expect(config.get("log.level")).toBe("debug");
  });

  it("matches the mapped flag case-insensitively", () => {
    const config = makeConfig();
    const listener = listenerFactory();
    build(config, { LOG_LEVEL_FLAG: { configPath: "log.level" } }, listener);

    listener.emit({ name: "log_level_flag", value: "trace", scopes: [] });

    expect(config.get("log.level")).toBe("trace");
  });

  it("leaves the config untouched for an unmapped flag", () => {
    const config = makeConfig();
    const listener = listenerFactory();
    build(config, { LOG_LEVEL_FLAG: { configPath: "log.level" } }, listener);

    listener.emit({ name: "SOMETHING_ELSE", value: "debug", scopes: [] });

    expect(config.get("log.level")).toBe("info");
  });

  it("keeps the previous value when the pushed value is invalid for the entry", () => {
    const config = makeConfig();
    const listener = listenerFactory();
    build(config, { PORT_FLAG: { configPath: "port" } }, listener);

    listener.emit({ name: "PORT_FLAG", value: "not-a-port", scopes: [] });

    expect(config.get("port")).toBe(3001);
  });

  it("a fetched value updates the mapped convict config entry", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ value: "debug", scopes: [] }));
    const config = makeConfig();
    const listener = listenerFactory();
    const featureControls = build(
      config,
      { LOG_LEVEL_FLAG: { configPath: "log.level" } },
      listener,
    );

    await featureControls.getFeature("LOG_LEVEL_FLAG");

    expect(config.get("log.level")).toBe("debug");
  });

  it("leaves the config untouched when a fetch fails", async () => {
    fetchMock.mockResponseOnce("", { status: 500 });
    const config = makeConfig();
    const listener = listenerFactory();
    const featureControls = build(
      config,
      { LOG_LEVEL_FLAG: { configPath: "log.level" } },
      listener,
    );

    await featureControls.getFeature("LOG_LEVEL_FLAG", {
      defaultValue: "trace",
    });

    expect(config.get("log.level")).toBe("info");
  });

  it("still populates the cache for a mapped flag", async () => {
    const config = makeConfig();
    const listener = listenerFactory();
    const featureControls = build(
      config,
      { LOG_LEVEL_FLAG: { configPath: "log.level" } },
      listener,
    );

    listener.emit({ name: "LOG_LEVEL_FLAG", value: "debug", scopes: ["s"] });
    const feature = await featureControls.getFeature("LOG_LEVEL_FLAG");

    expect(feature).toEqual({ value: "debug", scopes: ["s"] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("warmup fetches a mapped flag using the current config value as the default", async () => {
    fetchMock.mockResponseOnce("", { status: 404 });
    const config = makeConfig();
    const listener = listenerFactory();
    const featureControls = build(
      config,
      { LOG_LEVEL_FLAG: { configPath: "log.level" } },
      listener,
    );

    featureControls.warmup();
    await featureControls.ready();
    const feature = await featureControls.getFeature("LOG_LEVEL_FLAG");

    expect(feature.value).toBe("info");
    expect(config.get("log.level")).toBe("info");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws at construction when a mapped path is not in the config schema", () => {
    const config = makeConfig();

    expect(
      () =>
        new FeatureControls({
          brokerUrl: "http://broker",
          configObject: config,
          featureSetup: { BAD_FLAG: { configPath: "does.not.exist" } },
        }),
    ).toThrow(/does\.not\.exist/);
  });

  it("throws at construction when featureSetup has a configPath but no configObject", () => {
    expect(
      () =>
        new FeatureControls({
          brokerUrl: "http://broker",
          featureSetup: { LOG_LEVEL_FLAG: { configPath: "log.level" } },
        }),
    ).toThrow();
  });

  it("does not throw without a configObject when no entry has a configPath", () => {
    expect(
      () =>
        new FeatureControls({
          brokerUrl: "http://broker",
          featureSetup: { SOME_FLAG: {} },
        }),
    ).not.toThrow();
  });

  it("works normally when no config binding is configured", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ value: true, scopes: [] }));

    const featureControls = new FeatureControls({ brokerUrl: "http://broker" });

    const feature = await featureControls.getFeature("example_number");

    expect(feature.value).toBe(true);
  });

  it("calls the flag's onChange hook with a pushed value", () => {
    const config = makeConfig();
    const listener = listenerFactory();
    const changes = [];
    build(
      config,
      {
        LOG_LEVEL_FLAG: {
          configPath: "log.level",
          onChange: (value) => changes.push(value),
        },
      },
      listener,
    );

    listener.emit({ name: "LOG_LEVEL_FLAG", value: "debug", scopes: [] });

    expect(changes).toEqual(["debug"]);
    expect(config.get("log.level")).toBe("debug");
  });

  it("calls the flag's onChange hook with a fetched value", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ value: "trace", scopes: [] }));
    const config = makeConfig();
    const listener = listenerFactory();
    const changes = [];
    const featureControls = build(
      config,
      {
        LOG_LEVEL_FLAG: {
          configPath: "log.level",
          onChange: (value) => changes.push(value),
        },
      },
      listener,
    );

    await featureControls.getFeature("LOG_LEVEL_FLAG");

    expect(changes).toEqual(["trace"]);
  });

  it("supports an onChange hook with no configPath and no configObject", () => {
    const listener = listenerFactory();
    const changes = [];
    build(
      undefined,
      { SOME_FLAG: { onChange: (value) => changes.push(value) } },
      listener,
    );

    listener.emit({ name: "SOME_FLAG", value: 42, scopes: [] });

    expect(changes).toEqual([42]);
  });

  it("does not call onChange for a fetch that failed", async () => {
    fetchMock.mockResponseOnce("", { status: 500 });
    const listener = listenerFactory();
    const changes = [];
    const featureControls = build(
      undefined,
      { SOME_FLAG: { onChange: (value) => changes.push(value) } },
      listener,
    );

    await featureControls.getFeature("SOME_FLAG", { defaultValue: false });

    expect(changes).toEqual([]);
  });

  it("binds the constructor scope's value from a pushed scope-map", () => {
    const config = makeConfig();
    const listener = listenerFactory();
    build(
      config,
      { LOG_LEVEL_FLAG: { configPath: "log.level" } },
      listener,
      "service.config-browser",
    );

    listener.emit({
      name: "LOG_LEVEL_FLAG",
      value: { default: "info", "service.config-browser": "debug" },
      scopes: [],
    });

    expect(config.get("log.level")).toBe("debug");
  });

  it("calls onChange with the constructor scope's value from a scope-map", () => {
    const listener = listenerFactory();
    const changes = [];
    build(
      undefined,
      { SOME_FLAG: { onChange: (value) => changes.push(value) } },
      listener,
      "grant.x",
    );

    listener.emit({
      name: "SOME_FLAG",
      value: { default: 1, "grant.x": 42 },
      scopes: [],
    });

    expect(changes).toEqual([42]);
  });

  it("does not let a throwing onChange break the lookup or the config update", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ value: "debug", scopes: [] }));
    const config = makeConfig();
    const listener = listenerFactory();
    const featureControls = build(
      config,
      {
        LOG_LEVEL_FLAG: {
          configPath: "log.level",
          onChange: () => {
            throw new Error("hook boom");
          },
        },
      },
      listener,
    );

    const feature = await featureControls.getFeature("LOG_LEVEL_FLAG");

    expect(feature.value).toBe("debug");
    expect(config.get("log.level")).toBe("debug");
  });
});
