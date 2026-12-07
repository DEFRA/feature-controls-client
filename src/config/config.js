import convict from "convict";

export const config = convict({
  cdpEnvironment: {
    doc: 'The CDP environment the app is running in. With the addition of "local" for local development',
    format: [
      "local",
      "infra-dev",
      "management",
      "dev",
      "test",
      "perf-test",
      "ext-test",
      "prod",
    ],
    default: "local",
    env: "ENVIRONMENT",
  },
});

config.validate({ allowed: "strict" });

const cdpEnvironment = config.get("cdpEnvironment");

export const defaultBrokerUrl =
  cdpEnvironment === "local"
    ? "http://localhost:3001"
    : `https://grants-config-broker.${cdpEnvironment}.cdp-int.defra.cloud`;
