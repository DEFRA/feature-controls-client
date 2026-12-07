import { afterEach, describe, expect, it, vi } from "vitest";

import { generateToken } from "./web-identity-token.js";

describe("generateToken", () => {
  it("requests a web identity token from STS and returns it", async () => {
    const send = vi
      .fn()
      .mockResolvedValue({ WebIdentityToken: "minted-token" });

    const token = await generateToken({ send });

    expect(token).toBe("minted-token");
    expect(send.mock.calls[0][0].input).toEqual({
      SigningAlgorithm: "RS256",
      Audience: ["grants-config-broker"],
      DurationSeconds: 60,
    });
  });
});

describe("defaultTokenProvider", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.doUnmock("@aws-sdk/client-sts");
  });

  it("returns null locally so no auth header is sent", async () => {
    vi.stubEnv("ENVIRONMENT", "local");
    const { defaultTokenProvider } = await import("./web-identity-token.js");

    expect(await defaultTokenProvider()).toBeNull();
  });

  it("mints a web identity token in a deployed environment", async () => {
    vi.stubEnv("ENVIRONMENT", "dev");
    const send = vi
      .fn()
      .mockResolvedValue({ WebIdentityToken: "deployed-token" });
    vi.doMock("@aws-sdk/client-sts", () => ({
      STSClient: vi.fn(function STSClient() {
        this.send = send;
      }),
      GetWebIdentityTokenCommand: vi.fn(
        function GetWebIdentityTokenCommand(input) {
          this.input = input;
        },
      ),
    }));
    const { defaultTokenProvider } = await import("./web-identity-token.js");

    expect(await defaultTokenProvider()).toBe("deployed-token");
  });
});
