import { afterEach, describe, expect, it, vi } from "vitest";

describe("defaultBrokerUrl", () => {
  const originalEnvironment = process.env.ENVIRONMENT;

  afterEach(() => {
    if (originalEnvironment === undefined) {
      delete process.env.ENVIRONMENT;
    } else {
      process.env.ENVIRONMENT = originalEnvironment;
    }
    vi.resetModules();
  });

  it("points at localhost when the environment is local", async () => {
    process.env.ENVIRONMENT = "local";
    const { defaultBrokerUrl } = await import("./config.js");
    expect(defaultBrokerUrl).toBe("http://localhost:3001");
  });

  it("points at the CDP broker host for a deployed environment", async () => {
    process.env.ENVIRONMENT = "dev";
    const { defaultBrokerUrl } = await import("./config.js");
    expect(defaultBrokerUrl).toBe(
      "https://grants-config-broker.dev.cdp-int.defra.cloud",
    );
  });
});
