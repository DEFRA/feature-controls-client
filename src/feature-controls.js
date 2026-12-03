export class FeatureControls {
  #baseUrl;
  #fetch;

  constructor({ brokerUrl, fetch = globalThis.fetch }) {
    this.#baseUrl = brokerUrl;
    this.#fetch = fetch;
  }

  async getFeature(name, defaultValue) {
    const res = await this.#fetch(
      `${this.#baseUrl}/api/feature-control/${name}`,
    );
    if (res.status === 404) {
      return { value: defaultValue, scopes: [] };
    }
    const { value, scopes } = await res.json();
    return { value, scopes };
  }
}
