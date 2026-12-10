/**
 * The result of a feature-control lookup.
 *
 * @typedef {object} FeatureResult
 * @property {*} value - The feature's value, or the supplied default when the
 *   feature is absent/inactive or the request failed.
 * @property {string[]} scopes - The feature's scopes; empty when the default
 *   is used.
 * @property {string} [error] - Present only when the lookup did not succeed.
 */

import { defaultTokenProvider } from "./auth/web-identity-token.js";
import {
  defaultAwsEndpointUrl,
  defaultBrokerUrl,
  defaultQueueUrl,
  defaultRegion,
} from "./config/config.js";
import { FeatureControlListener } from "./feature-control-listener.js";

const defaultTTLSeconds = 30;
const NOT_FOUND = 404;

/**
 * Client for reading feature control values from the grants config broker.
 *
 * Values are cached in memory for `ttlMs`.
 * Lookups fail soft: on a missing feature or a request failure
 * the supplied default is returned rather than throwing.
 *
 * When a queue URL is configured (via the `FEATURE_CONTROLS_SQS` environment
 * variable or the `queueUrl` option), the client also listens for pushed
 * feature-control update events and refreshes the cached value, so reads stay
 * current between TTL-driven re-fetches.
 */
export class FeatureControls {
  #baseUrl;
  #ttlMs;
  #fetch;
  #getToken;
  #cache;
  #listener;

  /**
   * @param {object} [options]
   * @param {string} [options.brokerUrl] - Base URL of the grants config broker.
   *   Defaults to the broker on the corresponding CDP Environment
   *   A trailing slash is ignored.
   * @param {number} [options.ttlMs=30000] - How long, in milliseconds, a
   *   fetched value is cached before the next lookup re-fetches it.
   * @param {typeof globalThis.fetch} [options.fetch=globalThis.fetch] - Fetch
   *   implementation; injectable for testing.
   * @param {() => Promise<string|null>} [options.getToken] - Provides the
   *   service-to-service bearer token attached to each broker request. Defaults
   *   to minting a CDP web identity token (and sending none when running
   *   locally). Return null to omit the Authorization header.
   * @param {string} [options.queueUrl] - SQS queue URL carrying feature-control
   *   update events. Defaults to the `FEATURES_QUEUE_URL` env var. When absent
   *   or set to the `"#"` placeholder, the client is pull-only.
   * @param {string} [options.region] - AWS region for the SQS listener.
   * @param {string} [options.awsEndpointUrl] - AWS endpoint (LocalStack).
   * @param {boolean} [options.useQueue=true] - When true and a queue URL is
   *   set, start listening for pushed updates on construction.
   * @param {(options: object) => {start: () => boolean, stop: () => Promise<void>}} [options.createListener]
   *   - Factory for the queue listener; injectable for testing.
   */
  constructor({
    brokerUrl = defaultBrokerUrl,
    ttlMs = defaultTTLSeconds * 1000,
    fetch = globalThis.fetch,
    getToken = defaultTokenProvider,
    queueUrl = defaultQueueUrl,
    region = defaultRegion,
    awsEndpointUrl = defaultAwsEndpointUrl,
    useQueue = true,
    createListener = (options) => new FeatureControlListener(options),
  } = {}) {
    this.#baseUrl = brokerUrl.endsWith("/")
      ? brokerUrl.slice(0, -1)
      : brokerUrl;
    this.#ttlMs = ttlMs;
    this.#fetch = fetch;
    this.#getToken = getToken;
    this.#cache = new Map();

    if (queueUrl && queueUrl !== "#") {
      this.#listener = createListener({
        queueUrl,
        region,
        awsEndpointUrl,
        onFeatureUpdate: (event) => this.#applyEvent(event),
      });
      if (useQueue) {
        this.#listener.start();
      }
    }
  }

  /**
   * Start listening for pushed feature-control updates.
   *
   * @returns {boolean} Whether listening was started; false when no queue URL
   *   is configured.
   */
  start() {
    return this.#listener ? this.#listener.start() : false;
  }

  /**
   * Stop listening for pushed feature-control updates.
   *
   * @returns {Promise<void>}
   */
  async stop() {
    if (this.#listener) {
      await this.#listener.stop();
    }
  }

  #applyEvent({ name, value, scopes }) {
    this.#cache.set(name.toUpperCase(), {
      result: { value, scopes: scopes ?? [] },
      fetchedAt: Date.now(),
    });
  }

  /**
   * Look up a feature control by name.
   *
   * @param {string} name - Feature control name.
   * @param {object} [options] - Lookup options.
   * @param {*} [options.defaultValue] - Value returned when the feature is
   *   absent, inactive, out of scope, or the request fails.
   * @param {string} [options.scope] - When given, the value is only returned
   *   if this scope is one of the feature's scopes; otherwise the default is
   *   returned.
   * @returns {Promise<FeatureResult>} The feature's value and scopes, plus an
   *   `error` string when the lookup did not succeed.
   */
  async getFeature(name, { defaultValue, scope } = {}) {
    if (/\s/.test(name)) {
      return {
        value: defaultValue,
        scopes: [],
        error: `feature-control ${name}: name must not contain spaces`,
      };
    }

    const result = await this.#resolveFeature(name, defaultValue);

    if (this.#filteredScopeNotPresent(result, scope)) {
      return { value: defaultValue, scopes: [] };
    }

    return result;
  }

  #filteredScopeNotPresent(result, scope) {
    return (
      !result.error && scope !== undefined && !result.scopes.includes(scope)
    );
  }

  /**
   * Remove cached entries so the next lookup re-fetches.
   *
   * @param {string} [name] - Feature to invalidate (any case). Omit to clear
   *   the entire cache.
   * @returns {void}
   */
  clear(name) {
    if (name === undefined) {
      this.#cache.clear();
    } else {
      this.#cache.delete(name.toUpperCase());
    }
  }

  async #resolveFeature(name, defaultValue) {
    const featureName = name.toUpperCase();
    const cached = this.#cache.get(featureName);
    if (cached && Date.now() - cached.fetchedAt < this.#ttlMs) {
      return cached.result;
    }

    const result = await this.#fetchFeature(name, featureName, defaultValue);

    if (!result.error) {
      this.#cache.set(featureName, { result, fetchedAt: Date.now() });
    }

    return result;
  }

  async #authOptions() {
    const token = await this.#getToken();
    return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
  }

  async #fetchFeature(name, featureName, defaultValue) {
    try {
      const res = await this.#fetch(
        `${this.#baseUrl}/api/feature-control/${featureName}`,
        await this.#authOptions(),
      );
      if (res.status === NOT_FOUND) {
        return { value: defaultValue, scopes: [] };
      }
      if (!res.ok) {
        return {
          value: defaultValue,
          scopes: [],
          error: `feature-control ${name}: HTTP ${res.status}`,
        };
      }
      const { value, scopes } = await res.json();
      return { value, scopes };
    } catch (err) {
      return { value: defaultValue, scopes: [], error: err.message };
    }
  }
}
