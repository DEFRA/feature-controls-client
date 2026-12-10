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
  serviceAuth: {
    audience: {
      doc: "JWT audience sent in the broker service-to-service token request",
      format: String,
      default: "grants-config-broker",
      env: "BACKEND_SERVICE_AUTH_AUDIENCE",
    },
    tokenDuration: {
      doc: "Token lifetime in seconds (max 900)",
      format: Number,
      default: 60,
      env: "BACKEND_SERVICE_AUTH_TOKEN_DURATION",
    },
  },
  aws: {
    region: {
      doc: "AWS region used for the SQS feature-control listener",
      format: String,
      default: "eu-west-2",
      env: "AWS_REGION",
    },
    endpointUrl: {
      doc: "AWS endpoint URL, used to point at LocalStack in development",
      format: String,
      nullable: true,
      default: null,
      env: "AWS_ENDPOINT_URL",
    },
    sqs: {
      featuresQueueUrl: {
        doc: "URL of the SQS queue to receive new features updates from",
        format: String,
        default: "#",
        env: "FEATURES_QUEUE_URL",
      },
    },
  },
});

config.validate({ allowed: "strict" });

const cdpEnvironment = config.get("cdpEnvironment");

export const defaultBrokerUrl =
  cdpEnvironment === "local"
    ? "http://localhost:3001"
    : `https://grants-config-broker.${cdpEnvironment}.cdp-int.defra.cloud`;

export const defaultRegion = config.get("aws.region");

export const defaultAwsEndpointUrl = config.get("aws.endpointUrl");

export const defaultQueueUrl = config.get("aws.sqs.featuresQueueUrl");
