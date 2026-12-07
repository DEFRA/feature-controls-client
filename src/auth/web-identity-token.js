import { GetWebIdentityTokenCommand, STSClient } from "@aws-sdk/client-sts";

import { config } from "../config/config.js";

const audience = config.get("serviceAuth.audience");
const tokenDuration = config.get("serviceAuth.tokenDuration");

/**
 * Mint a service-to-service web identity token for the config broker.
 *
 * @param {import("@aws-sdk/client-sts").STSClient} stsProviderClient
 * @returns {Promise<string>} The signed web identity token.
 */
export async function generateToken(stsProviderClient) {
  const command = new GetWebIdentityTokenCommand({
    SigningAlgorithm: "RS256",
    Audience: [audience],
    DurationSeconds: tokenDuration,
  });

  const { WebIdentityToken } = await stsProviderClient.send(command);
  return WebIdentityToken;
}

let stsClient;

/**
 * Default token provider used when the consumer supplies none.
 *
 * @returns {Promise<string|null>} A bearer token, or null when running locally.
 */
export async function defaultTokenProvider() {
  if (config.get("cdpEnvironment") === "local") {
    return null;
  }

  stsClient ??= new STSClient();
  return generateToken(stsClient);
}
