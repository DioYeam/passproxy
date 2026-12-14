import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ChunkSession } from "../src/chunk-session";
import type { Env } from "../src/config";

const encoder = new TextEncoder();

class FakeDurableStorage {
  readonly values = new Map<string, unknown>();
  alarmAt: number | undefined;

  async get<T>(key: string): Promise<T | undefined> {
    return this.values.get(key) as T | undefined;
  }

  async put<T>(key: string, value: T): Promise<void> {
    this.values.set(key, value);
  }

  async delete(key: string): Promise<boolean> {
    return this.values.delete(key);
  }

  async deleteAll(): Promise<void> {
    this.values.clear();
  }

  async setAlarm(time: number): Promise<void> {
    this.alarmAt = time;
  }
}

function sha256(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

function makeSession(env: Env) {
  const storage = new FakeDurableStorage();
  const waitUntil: Promise<unknown>[] = [];
  const state = {
    storage,
    waitUntil: (promise: Promise<unknown>) => waitUntil.push(promise),
  } as unknown as DurableObjectState;
  return {
    session: new ChunkSession(state, env),
    storage,
    waitUntil,
  };
}

function internalRequest(
  action: string,
  body?: BodyInit,
  extraHeaders: Record<string, string> = {},
): Request {
  return new Request(`https://chunk-session.internal/${action}`, {
    method: action === "put-part" ? "PUT" : "POST",
    headers: {
      "x-passproxy-chunk-action": action,
      "x-passproxy-request-id": "responses-request",
      ...extraHeaders,
    },
    body,
  });
}

async function uploadOnePart(
  session: ChunkSession,
  original: Uint8Array,
  compressed: Uint8Array<ArrayBuffer>,
  targetPath: string,
) {
  const manifest = {
    protocolVersion: 1,
    target: { method: "POST", path: targetPath, query: "" },
    contentType: "application/json",
    contentEncoding: "gzip",
    compressedBytes: compressed.byteLength,
    compressedSha256: sha256(compressed),
    originalBytes: original.byteLength,
    originalSha256: sha256(original),
    totalParts: 1,
    partSize: 65536,
    headers: { accept: "text/event-stream" },
  };

  const start = await session.fetch(
    internalRequest("start", JSON.stringify(manifest), {
      "content-type": "application/json",
    }),
  );
  expect(start.status).toBe(201);

  const part = await session.fetch(
    internalRequest("put-part", compressed, {
      "content-type": "application/octet-stream",
      "x-chunk-index": "0",
      "x-chunk-sha256": sha256(compressed),
    }),
  );
  expect(part.status).toBe(200);
}

describe("ChunkSession provider routing", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("completes a /v1/responses session through OpenAI and preserves SSE", async () => {
    const original = encoder.encode(
      '{"model":"gpt-5","input":"reply OK","stream":true}',
    );
    const compressed = new Uint8Array(gzipSync(original));
    const events = [
      "event: response.created\ndata: {\"type\":\"response.created\"}\n\n",
      "data: [DONE]\n\n",
    ];
    let forwarded: Request | undefined;
    const upstreamFetch = vi.fn(async (request: Request) => {
      forwarded = request;
      expect(await request.text()).toBe(
        '{"model":"gpt-5","input":"reply OK","stream":true}',
      );
      return new Response(events.join(""), {
        headers: { "content-type": "text/event-stream" },
      });
    });
    vi.stubGlobal("fetch", upstreamFetch);

    const env: Env = {
      CLIENT_TOKEN: "client-secret",
      DEEPSEEK_API_KEY: "deepseek-secret",
      OPENAI_API_KEY: "openai-secret",
    };
    const { session, storage, waitUntil } = makeSession(env);
    await uploadOnePart(session, original, compressed, "/v1/responses");

    const complete = await session.fetch(internalRequest("complete"));

    expect(complete.status).toBe(200);
    expect(complete.headers.get("content-type")).toBe("text/event-stream");
    expect(await complete.text()).toBe(events.join(""));
    expect(forwarded?.url).toBe("https://api.openai.com/v1/responses");
    expect(forwarded?.headers.get("authorization")).toBe(
      "Bearer openai-secret",
    );
    expect((await storage.get<{ consumedAt?: number }>("session"))?.consumedAt)
      .toBeTypeOf("number");
    await Promise.all(waitUntil);
    expect(await storage.get("part:0")).toBeUndefined();
  });

  it("does not consume a Responses session when OPENAI_API_KEY is missing", async () => {
    const original = encoder.encode(
      '{"model":"gpt-5","input":"reply OK","stream":true}',
    );
    const compressed = new Uint8Array(gzipSync(original));
    const upstreamFetch = vi.fn<(request: Request) => Promise<Response>>();
    vi.stubGlobal("fetch", upstreamFetch);

    const { session, storage } = makeSession({
      CLIENT_TOKEN: "client-secret",
      DEEPSEEK_API_KEY: "deepseek-secret",
    });
    await uploadOnePart(session, original, compressed, "/v1/responses");

    const complete = await session.fetch(internalRequest("complete"));

    expect(complete.status).toBe(500);
    expect(await complete.json()).toMatchObject({
      error: { code: "configuration_error" },
    });
    expect(upstreamFetch).not.toHaveBeenCalled();
    expect(
      (await storage.get<{ consumedAt?: number }>("session"))?.consumedAt,
    ).toBeUndefined();
  });
});
