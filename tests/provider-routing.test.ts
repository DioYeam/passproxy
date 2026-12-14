import { describe, expect, it } from "vitest";

import { ConfigurationError, readConfig } from "../src/config";
import { resolveUpstreamTarget } from "../src/provider-routing";

describe("provider routing", () => {
  it("routes /v1/responses to the OpenAI Responses endpoint", () => {
    const config = readConfig({
      CLIENT_TOKEN: "client-secret",
      OPENAI_API_KEY: "openai-secret",
    });

    const target = resolveUpstreamTarget(config, "/v1/responses", "");

    expect(target).toMatchObject({
      provider: "openai",
      path: "/responses",
      query: "",
      apiKey: "openai-secret",
    });
    expect(target.baseUrl.toString()).toBe(
      "https://api.openai.com/v1",
    );
  });

  it("preserves nested response IDs and input-items paths", () => {
    const config = readConfig({
      CLIENT_TOKEN: "client-secret",
      OPENAI_API_KEY: "openai-secret",
    });

    const target = resolveUpstreamTarget(
      config,
      "/v1/responses/resp_123/input_items",
      "limit=20",
    );

    expect(target.provider).toBe("openai");
    expect(target.path).toBe("/responses/resp_123/input_items");
    expect(target.query).toBe("limit=20");
  });

  it("accepts response protocol paths supplied with the version removed", () => {
    const config = readConfig({
      CLIENT_TOKEN: "client-secret",
      OPENAI_API_KEY: "openai-secret",
    });

    const target = resolveUpstreamTarget(config, "/responses", "stream=true");

    expect(target.provider).toBe("openai");
    expect(target.path).toBe("/responses");
    expect(target.query).toBe("stream=true");
  });

  it("normalizes an OpenAI base URL that omits /v1", () => {
    const config = readConfig({
      CLIENT_TOKEN: "client-secret",
      OPENAI_API_KEY: "openai-secret",
      OPENAI_BASE_URL: "https://gateway.example.com/openai",
    });

    const target = resolveUpstreamTarget(config, "/v1/responses", "");

    expect(target.baseUrl.toString()).toBe(
      "https://gateway.example.com/openai/v1",
    );
  });

  it("keeps legacy UPSTREAM_* configuration on DeepSeek Chat Completions", () => {
    const config = readConfig({
      CLIENT_TOKEN: "client-secret",
      UPSTREAM_BASE_URL: "https://deepseek.example.com",
      UPSTREAM_API_KEY: "legacy-deepseek-key",
    });

    const target = resolveUpstreamTarget(
      config,
      "/v1/chat/completions",
      "stream=true",
    );

    expect(target).toMatchObject({
      provider: "deepseek",
      path: "/v1/chat/completions",
      query: "stream=true",
      apiKey: "legacy-deepseek-key",
    });
    expect(target.baseUrl.toString()).toBe(
      "https://deepseek.example.com/",
    );
  });

  it("prefers new DeepSeek configuration over legacy fallbacks", () => {
    const config = readConfig({
      CLIENT_TOKEN: "client-secret",
      UPSTREAM_BASE_URL: "https://legacy.example.com",
      UPSTREAM_API_KEY: "legacy-key",
      DEEPSEEK_BASE_URL: "https://api.deepseek.com",
      DEEPSEEK_API_KEY: "deepseek-secret",
      OPENAI_API_KEY: "openai-secret",
    });

    const target = resolveUpstreamTarget(
      config,
      "/v1/chat/completions",
      "",
    );

    expect(target.baseUrl.toString()).toBe("https://api.deepseek.com/");
    expect(target.apiKey).toBe("deepseek-secret");
  });

  it("requires OPENAI_API_KEY only for Responses routes", () => {
    const config = readConfig({
      CLIENT_TOKEN: "client-secret",
      DEEPSEEK_API_KEY: "deepseek-secret",
    });

    expect(() =>
      resolveUpstreamTarget(config, "/v1/responses", ""),
    ).toThrowError(
      expect.objectContaining<Partial<ConfigurationError>>({
        message: "OPENAI_API_KEY is required for Responses API routes.",
      }),
    );
    expect(
      resolveUpstreamTarget(config, "/v1/chat/completions", "").provider,
    ).toBe("deepseek");
  });
});
