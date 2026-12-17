# @moyrn/dsh-llm-session-header

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) Host bundle that sends the current session ID as an HTTP header on model inference requests.

## Why

By default, DSH only guarantees `User-Agent` attribution on provider requests. The `@deepseek-ai/dsh-llm-pi-ai` adapter forwards `sessionId` to pi-ai, but pi-ai only emits session-affinity headers (`x-session-id`, `x-session-affinity`, etc.) for a small set of recognized endpoints such as OpenRouter. Custom OpenAI-compatible gateways and self-hosted proxies therefore receive no session identifier unless one is configured.

This plugin subscribes to DSH's synchronous `llm-pi-ai/request-headers` waterfall and sets a customizable header whose value is the request's `sessionId`.

## Features

- Sends `x-session-id: <sessionId>` on every pi-ai inference call by default, with zero configuration.
- Customizes the global header name, or disables global injection.
- Overrides the header name per provider route, or opts individual providers out.
- Preserves existing profile headers and Harness `User-Agent` attribution.
- Performs no network calls of its own and writes nothing to the session log.

## Installation

In DSH, open **Plugins** > **Add plugin** and enter `@moyrn/dsh-llm-session-header` (or select a local checkout of this package directory), or install it from a shell with:

```sh
dsh plugin --profile <profile-name> add @moyrn/dsh-llm-session-header
```

Requires DSH `^0.3.0-rc.3` and `@deepseek-ai/dsh-llm-pi-ai` (included in standard DSH compositions).

## Configuration

The bundle inserts the `llm-session-header` plugin row. Override its `config` in your profile's `cordis.patch.yml`:

```yaml
- id: llm-session-header
  name: '@moyrn/dsh-llm-session-header'
  config:
    # Default header name for all pi-ai providers (default: "x-session-id").
    # Set to false to inject only for providers listed under `providers`.
    header: x-session-id
    # Optional per-provider rules keyed by GenerateOptions.provider.
    providers:
      # Use a different header name for this provider route.
      opencode-go: x-conversation-id
      # Do not send a session header to this provider route.
      local-gateway: false
      # Explicitly use the default header (falls back to "x-session-id"
      # when the global `header` is false).
      kimi-coding: true
```

### Options

| Field | Type | Default | Description |
|---|---|---|---|
| `header` | `string \| false` | `"x-session-id"` | Header name sent for every pi-ai provider that has no override. `false` disables global injection. |
| `providers` | `Record<string, string \| boolean>` | `{}` | Per-provider override keyed by the exact provider route name (for example `kimi-coding` or `opencode-go`). A string sets the header name; `false` skips the provider; `true` uses the default header. |

Header names are validated once at plugin activation. Invalid HTTP field names and `user-agent` (case-insensitive) are rejected with an activation error because Harness attribution owns `user-agent`.

## Behavior and limitations

- **Scope**: applies only to inference calls routed through `@deepseek-ai/dsh-llm-pi-ai` (main turns, compaction, session titles, and other auxiliary calls that carry a `sessionId`). Model discovery requests are not affected.
- **Missing session ID**: if a hand-built `ctx.llm.stream()` call omits `sessionId`, no header is added.
- **Header precedence**: `Headers.set()` replaces any static header of the same name (case-insensitive) configured on the provider profile in `llm-pi-ai`.
- **Official DeepSeek route**: `@deepseek-ai/dsh-llm-deepseek` already sends `x-deepseek-harness-session-id` and uses a separate extension seam; this plugin does not modify it.

## Development

The package is plain ESM JavaScript with no build step. Tests cover rule resolution, config validation, and a real `LlmRuntime` + `llm-pi-ai` streaming call captured by a local HTTP SSE server:

```sh
DSH_INSTALL_DIR=/path/to/node_modules/@deepseek-ai/dsh npm test
```

When run from a DSH profile shell, `DSH_INSTALL_DIR` is already set.

## License

Licensed under the [MIT License](LICENSE).
