export class FeatureControls {
  #baseUrl;
  #fetch;

  constructor({ brokerUrl, fetch = globalThis.fetch }) {
    this.#baseUrl = brokerUrl;
    this.#fetch = fetch;
  }

  async getFeature(name) {
    const res = await this.#fetch(
      `${this.#baseUrl}/api/feature-control/${name}`,
    );
    const { value, scopes } = await res.json();
    return { value, scopes };
  }
}
