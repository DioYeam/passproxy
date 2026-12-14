import { ConfigurationError } from "./config";
import type { RuntimeConfig } from "./config";

export type UpstreamProvider = "deepseek" | "openai";

export interface ResolvedUpstreamTarget {
  provider: UpstreamProvider;
  baseUrl: URL;
  path: string;
  query: string;
  apiKey?: string;
}

function isResponsesPath(path: string): boolean {
  return (
    path === "/v1/responses" ||
    path.startsWith("/v1/responses/") ||
    path === "/responses" ||
    path.startsWith("/responses/")
  );
}

export function resolveUpstreamTarget(
  config: RuntimeConfig,
  path: string,
  query: string,
): ResolvedUpstreamTarget {
  if (isResponsesPath(path)) {
    if (!config.openaiApiKey) {
      throw new ConfigurationError(
        "OPENAI_API_KEY is required for Responses API routes.",
      );
    }

    return {
      provider: "openai",
      baseUrl: config.openaiBaseUrl,
      path: path.startsWith("/v1/") ? path.slice(3) : path,
      query,
      apiKey: config.openaiApiKey,
    };
  }

  return {
    provider: "deepseek",
    baseUrl: config.deepseekBaseUrl,
    path,
    query,
    apiKey: config.deepseekApiKey,
  };
}
