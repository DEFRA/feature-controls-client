import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

// config.js reads the environment once at import time, so each test imports a
// fresh copy of the module with the environment stubbed.
const importConfig = async () => {
  vi.resetModules();
  return import("./config.js");
};

describe("config", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads the queue URL from FEATURES_QUEUE_URL", async () => {
    vi.stubEnv("FEATURES_QUEUE_URL", "http://sqs/queue");

    const { defaultQueueUrl } = await importConfig();

    expect(defaultQueueUrl).toBe("http://sqs/queue");
  });

  it("defaults the queue URL to the '#' placeholder when FEATURES_QUEUE_URL is unset", async () => {
    vi.stubEnv("FEATURES_QUEUE_URL", undefined);

    const { defaultQueueUrl } = await importConfig();

    expect(defaultQueueUrl).toBe("#");
  });

  it("reads the AWS region and endpoint from the environment", async () => {
    vi.stubEnv("AWS_REGION", "eu-west-1");
    vi.stubEnv("AWS_ENDPOINT_URL", "http://localhost:4566");

    const { defaultRegion, defaultAwsEndpointUrl } = await importConfig();

    expect(defaultRegion).toBe("eu-west-1");
    expect(defaultAwsEndpointUrl).toBe("http://localhost:4566");
  });

  it("defaults the region to eu-west-2 and the endpoint to null", async () => {
    vi.stubEnv("AWS_REGION", undefined);
    vi.stubEnv("AWS_ENDPOINT_URL", undefined);

    const { defaultRegion, defaultAwsEndpointUrl } = await importConfig();

    expect(defaultRegion).toBe("eu-west-2");
    expect(defaultAwsEndpointUrl).toBeNull();
  });
});
