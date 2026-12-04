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

export const defaultBrokerUrl = `https://grants-config-broker.${config.get("cdpEnvironment")}.cdp-int.defra.cloud`;
