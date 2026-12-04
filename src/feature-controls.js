export class FeatureControls {
  #baseUrl;
  #fetch;

  constructor({ brokerUrl, fetch = globalThis.fetch }) {
    this.#baseUrl = brokerUrl.replace(/\/+$/, "");
    this.#fetch = fetch;
  }

  async getFeature(name, defaultValue) {
    try {
      const res = await this.#fetch(
        `${this.#baseUrl}/api/feature-control/${name.toUpperCase()}`,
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
