export interface Env {
  CLIENT_TOKEN: string;
  CHUNK_SESSIONS?: DurableObjectNamespace;
  DEEPSEEK_BASE_URL?: string;
  DEEPSEEK_API_KEY?: string;
  UPSTREAM_BASE_URL?: string;
  UPSTREAM_API_KEY?: string;
  OPENAI_BASE_URL?: string;
  OPENAI_API_KEY?: string;
  ALLOWED_ORIGIN?: string;
  MAX_DECOMPRESSED_BYTES?: string;
  MAX_COMPRESSED_BYTES?: string;
  MAX_CHUNK_BYTES?: string;
  CHUNK_SESSION_TTL_MS?: string;
  UPSTREAM_TIMEOUT_MS?: string;
}

export interface RuntimeConfig {
  deepseekBaseUrl: URL;
  deepseekApiKey?: string;
  openaiBaseUrl: URL;
  openaiApiKey?: string;
  clientToken: string;
  allowedOrigin: string;
  maxDecompressedBytes: number;
  maxCompressedBytes: number;
  maxChunkBytes: number;
  chunkSessionTtlMs: number;
  upstreamTimeoutMs: number;
}

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

const DEFAULT_DEEPSEEK_BASE_URL = "https://api.deepseek.com";
const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MAX_DECOMPRESSED_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_COMPRESSED_BYTES = 8 * 1024 * 1024;
const DEFAULT_MAX_CHUNK_BYTES = 96 * 1024;
const DEFAULT_CHUNK_SESSION_TTL_MS = 15 * 60 * 1000;
const DEFAULT_UPSTREAM_TIMEOUT_MS = 10 * 60 * 1000;

function parsePositiveInteger(
  rawValue: string | undefined,
  fallback: number,
  variableName: string,
): number {
  if (rawValue === undefined || rawValue.trim() === "") {
    return fallback;
  }

  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new ConfigurationError(
      `${variableName} must be a positive integer.`,
    );
  }

  return value;
}

function parseBaseUrl(
  rawValue: string | undefined,
  fallback: string,
  variableName: string,
): URL {
  let url: URL;
  try {
    url = new URL(rawValue?.trim() || fallback);
  } catch {
    throw new ConfigurationError(
      `${variableName} must be an absolute URL.`,
    );
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ConfigurationError(
      `${variableName} must use HTTP or HTTPS.`,
    );
  }

  return url;
}

function normalizeOpenAiBaseUrl(url: URL): URL {
  const normalized = new URL(url.toString());
  const path = normalized.pathname.replace(/\/+$/, "");
  normalized.pathname = path.endsWith("/v1") ? path : `${path}/v1`;
  normalized.search = "";
  normalized.hash = "";
  return normalized;
}

export function readConfig(env: Env): RuntimeConfig {
  if (!env.CLIENT_TOKEN || env.CLIENT_TOKEN.trim() === "") {
    throw new ConfigurationError("CLIENT_TOKEN is required.");
  }

  const deepseekRaw =
    env.DEEPSEEK_BASE_URL || env.UPSTREAM_BASE_URL || DEFAULT_DEEPSEEK_BASE_URL;

  return {
    deepseekBaseUrl: parseBaseUrl(
      deepseekRaw,
      DEFAULT_DEEPSEEK_BASE_URL,
      "DEEPSEEK_BASE_URL",
    ),
    deepseekApiKey:
      env.DEEPSEEK_API_KEY || env.UPSTREAM_API_KEY || undefined,
    openaiBaseUrl: normalizeOpenAiBaseUrl(
      parseBaseUrl(
        env.OPENAI_BASE_URL,
        DEFAULT_OPENAI_BASE_URL,
        "OPENAI_BASE_URL",
      ),
    ),
    openaiApiKey: env.OPENAI_API_KEY || undefined,
    clientToken: env.CLIENT_TOKEN,
    allowedOrigin:
      env.ALLOWED_ORIGIN === undefined || env.ALLOWED_ORIGIN.trim() === ""
        ? "*"
        : env.ALLOWED_ORIGIN.trim(),
    maxDecompressedBytes: parsePositiveInteger(
      env.MAX_DECOMPRESSED_BYTES,
      DEFAULT_MAX_DECOMPRESSED_BYTES,
      "MAX_DECOMPRESSED_BYTES",
    ),
    maxCompressedBytes: parsePositiveInteger(
      env.MAX_COMPRESSED_BYTES,
      DEFAULT_MAX_COMPRESSED_BYTES,
      "MAX_COMPRESSED_BYTES",
    ),
    maxChunkBytes: parsePositiveInteger(
      env.MAX_CHUNK_BYTES,
      DEFAULT_MAX_CHUNK_BYTES,
      "MAX_CHUNK_BYTES",
    ),
    chunkSessionTtlMs: parsePositiveInteger(
      env.CHUNK_SESSION_TTL_MS,
      DEFAULT_CHUNK_SESSION_TTL_MS,
      "CHUNK_SESSION_TTL_MS",
    ),
    upstreamTimeoutMs: parsePositiveInteger(
      env.UPSTREAM_TIMEOUT_MS,
      DEFAULT_UPSTREAM_TIMEOUT_MS,
      "UPSTREAM_TIMEOUT_MS",
    ),
  };
}
