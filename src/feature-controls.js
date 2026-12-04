export class FeatureControls {
  #baseUrl;
  #ttlMs;
  #fetch;
  #cache;

  constructor({ brokerUrl, ttlMs = 30 * 1000, fetch = globalThis.fetch }) {
    this.#baseUrl = brokerUrl.replace(/\/+$/, "");
    this.#ttlMs = ttlMs;
    this.#fetch = fetch;
    this.#cache = new Map();
  }

  async getFeature(name, defaultValue) {
    if (/\s/.test(name)) {
      return {
        value: defaultValue,
        scopes: [],
        error: `feature-control ${name}: name must not contain spaces`,
      };
    }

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

  clear(name) {
    if (name === undefined) {
      this.#cache.clear();
    } else {
      this.#cache.delete(name.toUpperCase());
    }
  }

  async #fetchFeature(name, featureName, defaultValue) {
    try {
      const res = await this.#fetch(
        `${this.#baseUrl}/api/feature-control/${featureName}`,
      );
      if (res.status === 404) {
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
