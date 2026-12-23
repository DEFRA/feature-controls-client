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
const ACCEPT_VERSION_HEADER = "Accept-Version";
const CLIENT_API_VERSION = "2";

/**
 * Whether a value is a scope-map: a non-null, non-array, non-Date object. The
 * feature types (boolean/number/string/date/list-*) are never plain objects, so
 * this is an unambiguous discriminator for "value is keyed by scope".
 *
 * @param {*} value
 * @returns {boolean}
 */
function isScopeMap(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !(value instanceof Date)
  );
}

/**
 * Resolve a stored value to a single value for the given scope. A scalar (an
 * older broker, or a caller default) is returned as-is; a scope-map returns the
 * scope's own entry, or `default` when it has none or no scope is given.
 *
 * @param {*} value - A scalar or a scope-map.
 * @param {string} [scope] - The consumer's scope.
 * @returns {*}
 */
function resolveScope(value, scope) {
  if (!isScopeMap(value)) {
    return value;
  }

  return value[scope] ?? value.default;
}

/**
 * Express a value as a scope-map: a scope-map is returned as-is, and a scalar
 * (an older broker, or a caller default) is wrapped as its `default` scope.
 *
 * @param {*} value - A scalar or a scope-map.
 * @returns {object}
 */
function toScopeMap(value) {
  return isScopeMap(value) ? value : { default: value };
}

/**
 * Build a lookup of flag name (upper-cased) to convict config path, validating
 * at construction that each path exists in the schema.
 *
 * @param {object} [configObject] - A convict config instance.
 * @param {Record<string, {configPath: string}>} featureSetup - Map of flag
 *   name to its setup, whose `configPath` is the dotted convict path it drives.
 * @returns {Map<string, string>}
 */
function buildConfigBindings(configObject, featureSetup) {
  const entries = Object.entries(featureSetup).filter(
    ([, setup]) => setup?.configPath !== undefined,
  );
  if (entries.length === 0) {
    return new Map();
  }
  if (!configObject) {
    throw new Error(
      "feature-controls: featureSetup has a configPath but no configObject was given",
    );
  }

  const bindings = new Map();
  for (const [flag, { configPath }] of entries) {
    if (!configObject.has(configPath)) {
      throw new Error(
        `feature-controls: config path '${configPath}' for flag '${flag}' is not in the config schema`,
      );
    }
    bindings.set(flag.toUpperCase(), configPath);
  }
  return bindings;
}

/**
 * Build a lookup of flag name (upper-cased) to its `onChange` hook. A flag with
 * no `onChange` function is ignored.
 *
 * @param {Record<string, {onChange?: (value: *) => void}>} featureSetup - Map
 *   of flag name to its setup.
 * @returns {Map<string, (value: *) => void>}
 */
function buildOnChangeHooks(featureSetup) {
  const hooks = new Map();
  for (const [flag, setup] of Object.entries(featureSetup)) {
    if (typeof setup?.onChange === "function") {
      hooks.set(flag.toUpperCase(), setup.onChange);
    }
  }
  return hooks;
}

/**
 * Build a fail-soft lookup result: the supplied value with no scopes, and an
 * `error` only when one is given.
 *
 * @param {*} value - The value to return (usually the caller's default).
 * @param {string} [error] - The failure reason, when the lookup did not succeed.
 * @returns {FeatureResult}
 */
function fallbackResult(value, error) {
  return error === undefined
    ? { value, scopes: [] }
    : { value, scopes: [], error };
}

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
  #configObject;
  #configBindings;
  #onChangeHooks;
  #featureFlags;
  #ready;
  #scope;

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
   * @param {object} [options.configObject] - A convict config instance whose
   *   entries are kept in step with feature-control values. Required when
   *   `featureSetup` is given.
   * @param {Record<string, {configPath?: string, onChange?: (value: *) => void}>} [options.featureSetup]
   *   - Map of flag name to its setup, applied whenever a value for the flag is
   *   fetched or pushed. `configPath` is the dotted convict path the flag drives
   *   (the entry is set and the config re-validated; a value that fails
   *   validation is discarded, leaving the previous value — every path must
   *   exist in the config schema or construction throws). `onChange` is a hook
   *   called with the new value; it is independent of `configPath` and its
   *   failures are swallowed so they cannot break lookups or the listener.
   * @param {string} [options.scope] - This consumer's own scope identity (e.g.
   *   `service.grants-ui`). Used as the default scope for {@link
   *   FeatureControls#getFeature} and to resolve scope-valued features bound to
   *   config or `onChange`. Absent means everything resolves to the `default`
   *   scope, i.e. today's behaviour.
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
    configObject,
    featureSetup = {},
    scope,
  } = {}) {
    this.#baseUrl = brokerUrl.endsWith("/")
      ? brokerUrl.slice(0, -1)
      : brokerUrl;
    this.#ttlMs = ttlMs;
    this.#fetch = fetch;
    this.#getToken = getToken;
    this.#cache = new Map();
    this.#configObject = configObject;
    this.#configBindings = buildConfigBindings(configObject, featureSetup);
    this.#onChangeHooks = buildOnChangeHooks(featureSetup);
    this.#featureFlags = Object.keys(featureSetup);
    this.#ready = Promise.resolve();
    this.#scope = scope;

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
   * Construct a client, warm it up, and resolve once it is ready — a one-step
   * alternative to `new FeatureControls(...)` then `warmup()`/`ready()`.
   *
   * @param {object} [options] - The {@link FeatureControls} constructor options.
   * @returns {Promise<FeatureControls>} The warmed-up client.
   */
  static async create(options) {
    const featureControls = new FeatureControls(options);
    featureControls.warmup();
    await featureControls.ready();
    return featureControls;
  }

  /**
   * Fetch and apply every flag named in `featureSetup`, warming the cache and
   * any bound config entries so the first reads are already current. Flags are
   * fetched in parallel. Safe to call again to re-warm. Await completion via
   * {@link FeatureControls#ready}.
   *
   * @returns {void}
   */
  warmup() {
    this.#ready = this.#prefetch();
  }

  /**
   * Resolve once the most recent {@link FeatureControls#warmup} has finished.
   * Resolves immediately when `warmup` has not been called.
   *
   * @returns {Promise<void>}
   */
  ready() {
    return this.#ready;
  }

  async #prefetch() {
    await Promise.all(
      this.#featureFlags.map((flag) =>
        this.#resolveFeature(flag, this.#prefetchDefault(flag)),
      ),
    );
  }

  // A mapped flag defaults to its current config value, so an absent flag
  // leaves the config entry (and the resolved value) unchanged; an unmapped
  // flag has no such anchor and defaults to undefined.
  #prefetchDefault(flag) {
    const path = this.#configBindings.get(flag.toUpperCase());
    return path ? this.#configObject.get(path) : undefined;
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
    const featureName = name.toUpperCase();
    this.#applyValue(featureName, { value, scopes: scopes ?? [] });
  }

  #applyValue(featureName, result) {
    if (result.error) {
      return;
    }
    this.#cache.set(featureName, { result, fetchedAt: Date.now() });
    // Config and onChange take a single value, so resolve the stored value for
    // this consumer's own scope before applying it.
    const resolved = resolveScope(result.value, this.#scope);
    this.#applyToConfig(featureName, resolved);
    this.#runOnChange(featureName, resolved);
  }

  #applyToConfig(featureName, value) {
    const path = this.#configBindings.get(featureName);
    if (!path) {
      return;
    }
    const previous = this.#configObject.get(path);
    try {
      this.#configObject.set(path, value);
      this.#configObject.validate();
    } catch {
      this.#configObject.set(path, previous);
    }
  }

  #runOnChange(featureName, value) {
    const onChange = this.#onChangeHooks.get(featureName);
    if (!onChange) {
      return;
    }
    try {
      onChange(value);
    } catch {
      // A consumer hook must not break lookups or the listener loop.
    }
  }

  /**
   * Look up a feature control by name.
   *
   * @param {string} name - Feature control name.
   * @param {object} [options] - Lookup options.
   * @param {*} [options.defaultValue] - Value returned when the feature is
   *   absent, inactive, out of scope, or the request fails.
   * @param {string} [options.scope] - The scope to read as; defaults to the
   *   client's configured scope. When given, the default is returned unless the
   *   scope is one of the feature's scopes, and a scope-valued feature resolves
   *   to this scope's entry (or its `default` scope when it has none).
   * @returns {Promise<FeatureResult>} The feature's value and scopes, plus an
   *   `error` string when the lookup did not succeed.
   */
  async getFeature(name, { defaultValue, scope = this.#scope } = {}) {
    if (/\s/.test(name)) {
      return fallbackResult(
        defaultValue,
        `feature-control ${name}: name must not contain spaces`,
      );
    }

    const result = await this.#resolveFeature(name, defaultValue);

    if (result.error) {
      return result;
    }

    if (this.#filteredScopeNotPresent(result, scope)) {
      return fallbackResult(defaultValue);
    }

    return { value: resolveScope(result.value, scope), scopes: result.scopes };
  }

  /**
   * Look up a feature control's full value by name, without narrowing to a
   * single scope. Returns the value exactly as the broker stores it — a
   * scope-map for a scope-valued feature, or a scalar otherwise — along with its
   * scopes. Unlike {@link FeatureControls#getFeature} it neither filters by
   * scope nor resolves the value, so a caller can inspect every scope's entry.
   * Shares the same cache as `getFeature`.
   *
   * @param {string} name - Feature control name.
   * @param {object} [options] - Lookup options.
   * @param {*} [options.defaultValue] - Value returned when the feature is
   *   absent, inactive, or the request fails.
   * @returns {Promise<FeatureResult>} The feature's value and scopes, plus an
   *   `error` string when the lookup did not succeed.
   */
  async getFeatureScopes(name, { defaultValue } = {}) {
    // A v2 lookup always yields a scope-map, so only the fall-back default needs
    // wrapping to keep the returned value a scope-map on 404/error.
    const fallback = toScopeMap(defaultValue);
    if (/\s/.test(name)) {
      return fallbackResult(
        fallback,
        `feature-control ${name}: name must not contain spaces`,
      );
    }

    return this.#resolveFeature(name, fallback);
  }

  #filteredScopeNotPresent(result, scope) {
    return scope !== undefined && !result.scopes.includes(scope);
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

    this.#applyValue(featureName, result);

    return result;
  }

  async #requestOptions() {
    const headers = { [ACCEPT_VERSION_HEADER]: CLIENT_API_VERSION };
    const token = await this.#getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return { headers };
  }

  async #fetchFeature(name, featureName, defaultValue) {
    try {
      const res = await this.#fetch(
        `${this.#baseUrl}/api/feature-control/${featureName}`,
        await this.#requestOptions(),
      );
      if (res.status === NOT_FOUND) {
        return fallbackResult(defaultValue);
      }
      if (!res.ok) {
        return fallbackResult(
          defaultValue,
          `feature-control ${name}: HTTP ${res.status}`,
        );
      }
      const { value, scopes } = await res.json();
      return { value, scopes: scopes ?? [] };
    } catch (err) {
      return fallbackResult(defaultValue, err.message);
    }
  }
}
