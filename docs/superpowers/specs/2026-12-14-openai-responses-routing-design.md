# OpenAI Responses Routing Design

## Goal

Extend the existing PassProxy Worker so one deployment can serve both:

- DeepSeek OpenAI-compatible Chat Completions through `/v1/chat/completions`.
- OpenAI Responses API through `/v1/responses` using `https://api.openai.com/v1`.

The existing gzip direct path and Durable Object chunk-upload protocol remain available for both providers.

## Non-goals

- Do not convert Chat Completions requests into Responses requests or perform the reverse conversion.
- Do not expose either upstream API key to clients.
- Do not remove or rename the existing `UPSTREAM_BASE_URL` and `UPSTREAM_API_KEY` variables.
- Do not buffer Responses API event streams.

## Route Selection

Requests are selected by incoming or reconstructed target path:

| Path | Provider | Base URL | Upstream path |
| --- | --- | --- | --- |
| `/v1/responses` | OpenAI | `https://api.openai.com/v1` | `/responses` |
| `/v1/responses/{id}` and nested paths | OpenAI | `https://api.openai.com/v1` | `/responses/{id}` and nested paths |
| `/responses` and `/responses/...` | OpenAI | `https://api.openai.com/v1` | unchanged |
| `/v1/chat/completions` | DeepSeek | existing DeepSeek base | `/v1/chat/completions` |
| Other paths | DeepSeek | existing DeepSeek base | unchanged |

The leading `/v1` is stripped only for the OpenAI Responses route because `OPENAI_BASE_URL` already includes `/v1`.

## Configuration

| Name | Required | Description |
| --- | --- | --- |
| `CLIENT_TOKEN` | Yes | Existing proxy access token |
| `DEEPSEEK_BASE_URL` | No | DeepSeek base URL; falls back to `UPSTREAM_BASE_URL`, then `https://api.deepseek.com` |
| `DEEPSEEK_API_KEY` | No | DeepSeek bearer key; falls back to `UPSTREAM_API_KEY` |
| `UPSTREAM_BASE_URL` | Legacy fallback | Existing DeepSeek base URL configuration |
| `UPSTREAM_API_KEY` | Legacy fallback | Existing DeepSeek bearer key |
| `OPENAI_BASE_URL` | No | Defaults to `https://api.openai.com/v1`; `/v1` is appended when absent |
| `OPENAI_API_KEY` | Responses only | OpenAI API key used for Responses API routes |

Missing `OPENAI_API_KEY` affects only OpenAI Responses routes. Existing DeepSeek routes continue working.

## Direct gzip routing

The Worker selects the provider from the incoming path, decodes the request body, constructs the provider-specific upstream URL, replaces `Authorization` with that provider's key, and streams the upstream response.

For example:

```text
POST /v1/responses
→ https://api.openai.com/v1/responses
→ Authorization: Bearer <OPENAI_API_KEY>
```

OpenAI Responses SSE events are passed through without parsing or buffering.

## Chunked routing

The Durable Object selects the provider from `manifest.target.path`.

```json
{
  "target": {
    "method": "POST",
    "path": "/v1/responses",
    "query": ""
  }
}
```

This forwards to:

```text
https://api.openai.com/v1/responses
```

The provider is resolved before the session is marked consumed, so missing OpenAI configuration returns a clear error without consuming uploaded parts.

## Error Handling

- Missing `OPENAI_API_KEY` returns `500 configuration_error` for Responses routes.
- DeepSeek routes do not require OpenAI configuration.
- Upstream timeout and unreachable errors keep the existing `504` and `502` codes.
- Provider HTTP errors and response bodies are passed through unchanged.

## Compatibility

- Existing DeepSeek environment variables work without changes.
- Existing direct gzip requests keep working.
- Existing chunked `/v1/chat/completions` and `/chat/completions` manifests keep working.
- The reference chunk client can target `/v1/responses`; no protocol version change is required.

## Testing

- `/v1/responses` routes to OpenAI with `OPENAI_API_KEY`.
- `/v1/responses/resp_123` preserves the response ID and nested path.
- `/responses` also routes to OpenAI.
- `/v1/chat/completions` stays on DeepSeek with the DeepSeek key.
- Legacy `UPSTREAM_*` configuration still works.
- Missing `OPENAI_API_KEY` fails only OpenAI routes.
- Responses SSE events pass through unchanged.
- Chunked completion with `/v1/responses` uses OpenAI configuration.
- Existing 27 tests continue to pass.
