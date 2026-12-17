import z from '@deepseek-ai/schemastery'

const DEFAULT_HEADER = 'x-session-id'
/** RFC 9110 token characters accepted by the Fetch Headers API. */
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/
/** Headers overwritten by Harness attribution after all contributors run. */
const RESERVED_HEADERS = new Set(['user-agent'])

export const Config = z.object({
  header: z.union([z.string(), z.const(false)]).default(DEFAULT_HEADER),
  providers: z.dict(z.union([z.string(), z.boolean()])).default({}),
})

function validateHeaderName(name, field) {
  if (!HEADER_NAME.test(name)) {
    throw new Error(
      `dsh-llm-session-header: ${field} must be a valid HTTP field name (RFC 9110 token); got ${JSON.stringify(name)}`,
    )
  }
  if (RESERVED_HEADERS.has(name.toLowerCase())) {
    throw new Error(
      `dsh-llm-session-header: ${field} cannot override reserved Harness header ${JSON.stringify(name)}`,
    )
  }
}

/**
 * Resolve the header name for one provider route, or undefined when disabled.
 * @param {string} provider - provider route selected by GenerateOptions.provider.
 * @param {{ header: string | false, providers: Record<string, string | boolean> }} config
 * @returns {string | undefined}
 */
export function resolveHeaderName(provider, config) {
  const rule = Object.hasOwn(config.providers, provider) ? config.providers[provider] : undefined
  if (rule === false) return undefined
  if (typeof rule === 'string') return rule
  if (config.header !== false) return config.header
  return rule === true ? DEFAULT_HEADER : undefined
}

/**
 * Create the synchronous `llm-pi-ai/request-headers` waterfall listener.
 * @param {{ header: string | false, providers: Record<string, string | boolean> }} config
 */
export function createHeaderListener(config) {
  return (request, headers, next) => {
    const headerName = resolveHeaderName(request.provider, config)
    if (headerName !== undefined && request.sessionId !== undefined) {
      headers.set(headerName, String(request.sessionId))
    }
    return next()
  }
}

/**
 * Validate configured header names once at activation, then contribute to pi-ai requests.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{ header: string | false, providers: Record<string, string | boolean> }} config
 */
export function apply(ctx, config) {
  if (config.header !== false) validateHeaderName(config.header, 'config.header')
  for (const [provider, rule] of Object.entries(config.providers)) {
    if (typeof rule === 'string') {
      validateHeaderName(rule, `config.providers[${JSON.stringify(provider)}]`)
    }
  }
  ctx.on('llm-pi-ai/request-headers', createHeaderListener(config))
}
