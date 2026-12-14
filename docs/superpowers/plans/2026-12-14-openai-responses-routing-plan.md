# OpenAI Responses Routing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add OpenAI Responses routing to the existing DeepSeek proxy without breaking current direct or chunked behavior.

**Architecture:** A provider router selects DeepSeek or OpenAI from the request path and returns a base URL, rewritten path, and provider key. Direct requests and Durable Object completions both consume that router result.

**Tech Stack:** TypeScript, Cloudflare Workers, Durable Objects, Vitest, Wrangler.

## Global Constraints

- OpenAI Responses base URL defaults to `https://api.openai.com/v1`.
- `/v1/responses` maps to `/responses` on the OpenAI base.
- `/v1/chat/completions` remains on DeepSeek.
- `OPENAI_API_KEY` and `DEEPSEEK_API_KEY` are independent.
- Legacy `UPSTREAM_BASE_URL` and `UPSTREAM_API_KEY` remain supported.
- SSE and response bodies are never buffered.
- Chunk protocol version remains `1`.

---

### Task 1: Define provider routing tests

**Files:**
- Create: `tests/provider-routing.test.ts`

**Interfaces:**
- Consumes: `readConfig(env)` and `resolveUpstreamTarget(config, path, query)`.
- Produces: tests for OpenAI and DeepSeek routes, legacy config fallback, missing OpenAI key, and response ID paths.

- [ ] **Step 1: Write failing routing tests**

```ts
it("routes v1 responses to OpenAI", () => {
  const config = readConfig({
    CLIENT_TOKEN: "client",
    OPENAI_API_KEY: "openai-key",
  });
  expect(resolveUpstreamTarget(config, "/v1/responses", "")).toMatchObject({
    provider: "openai",
    path: "/responses",
    apiKey: "openai-key",
  });
});
```

- [ ] **Step 2: Run failing test**

```powershell
npm test -- tests/provider-routing.test.ts
```

Expected: module not found.

### Task 2: Implement provider configuration and routing

**Files:**
- Create: `src/provider-routing.ts`
- Modify: `src/config.ts`
- Modify: `src/upstream.ts`
- Modify: `src/proxy.ts`
- Modify: `src/chunk-session.ts`
- Test: `tests/provider-routing.test.ts`

**Interfaces:**
- Produces: `resolveUpstreamTarget(config, path, query): ResolvedUpstreamTarget`.
- Consumes: provider-specific key injection inside `forwardUpstream`.

- [ ] **Step 1: Extend runtime configuration**

Add DeepSeek and OpenAI base/key fields with legacy fallbacks.

- [ ] **Step 2: Implement path routing**

Map Responses paths to OpenAI, strip the leading `/v1`, preserve response IDs and query strings, and leave other paths on DeepSeek.

- [ ] **Step 3: Inject provider key**

Pass the resolved key to upstream header construction instead of using one global upstream key.

- [ ] **Step 4: Resolve before chunk consumption**

Inspect the manifest target before completing a session so missing provider configuration does not consume uploaded parts.

- [ ] **Step 5: Verify green**

```powershell
npm test -- tests/provider-routing.test.ts tests/proxy.test.ts
```

Expected: new routing tests and existing proxy tests pass.

### Task 3: Add integration coverage for Responses

**Files:**
- Modify: `tests/proxy.test.ts`
- Modify: `tests/chunk-routes.test.ts`
- Modify: `tests/chunked-client.test.ts`

- [ ] **Step 1: Test direct Responses streaming**

Send an SSE event stream from a fake OpenAI upstream and assert exact passthrough and `Authorization: Bearer <OPENAI_API_KEY>`.

- [ ] **Step 2: Test DeepSeek remains routed correctly**

Assert DeepSeek key and base URL are unchanged.

- [ ] **Step 3: Test chunked client target**

Run the reference client with `/v1/responses` and assert the manifest contains that target.

- [ ] **Step 4: Run all tests**

```powershell
npm test
npm run typecheck
```

Expected: all tests pass.

### Task 4: Update docs and verify deployment package

**Files:**
- Modify: `README.md`
- Modify: `docs/chunked-upload-protocol.md`
- Modify: `.dev.vars.example`

- [ ] **Step 1: Document provider routing**

Add the route table, new environment variables, legacy fallback behavior, and Responses request examples.

- [ ] **Step 2: Document chunked Responses**

Add `/v1/responses` as a chunk protocol target and explain that no protocol version change is required.

- [ ] **Step 3: Run full verification**

```powershell
npm run check
```

Expected: type check, all tests, and Wrangler dry-run packaging pass.

- [ ] **Step 4: Commit and push**

```powershell
git add .
git commit -m "feat: add OpenAI Responses provider routing"
git push
```
