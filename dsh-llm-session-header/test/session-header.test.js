import assert from 'node:assert/strict'
import test from 'node:test'
import { apply, Config, createHeaderListener, resolveHeaderName } from '../index.js'

function collectRegistrations(config) {
  const listeners = new Map()
  const ctx = {
    on(event, listener) {
      listeners.set(event, listener)
      return () => listeners.delete(event)
    },
  }
  apply(ctx, config)
  return listeners
}

test('Config applies defaults', () => {
  assert.deepEqual(new Config(), { header: 'x-session-id', providers: {} })
  assert.deepEqual(new Config({ header: false, providers: { 'kimi-coding': 'x-kimi-session' } }), {
    header: false,
    providers: { 'kimi-coding': 'x-kimi-session' },
  })
})

test('resolveHeaderName handles global default, overrides, and opt-outs', () => {
  const config = {
    header: 'x-session-id',
    providers: {
      'opencode-go': 'x-conversation-id',
      'disabled-route': false,
      'default-route': true,
    },
  }
  assert.equal(resolveHeaderName('kimi-coding', config), 'x-session-id')
  assert.equal(resolveHeaderName('default-route', config), 'x-session-id')
  assert.equal(resolveHeaderName('opencode-go', config), 'x-conversation-id')
  assert.equal(resolveHeaderName('disabled-route', config), undefined)
})

test('resolveHeaderName supports disabling the global default', () => {
  const config = {
    header: false,
    providers: {
      'custom-only': 'x-custom-session',
      'default-only': true,
    },
  }
  assert.equal(resolveHeaderName('kimi-coding', config), undefined)
  assert.equal(resolveHeaderName('custom-only', config), 'x-custom-session')
  assert.equal(resolveHeaderName('default-only', config), 'x-session-id')
})

test('resolveHeaderName ignores inherited object properties', () => {
  const config = { header: 'x-session-id', providers: {} }
  assert.equal(resolveHeaderName('toString', config), 'x-session-id')
  assert.equal(resolveHeaderName('constructor', config), 'x-session-id')
})

test('listener sets session ID, preserves other headers, and calls next()', () => {
  const listener = createHeaderListener({ header: 'x-session-id', providers: {} })
  const headers = new Headers([
    ['authorization', 'Bearer secret'],
    ['X-Session-Id', 'static-placeholder'],
  ])
  const sentinel = new Headers()
  let calls = 0
  const result = listener(
    { provider: 'kimi-coding', model: 'k3', baseURL: 'https://example.test/v1', sessionId: 'sess-123' },
    headers,
    () => {
      calls += 1
      return sentinel
    },
  )
  assert.equal(calls, 1)
  assert.equal(result, sentinel)
  assert.equal(headers.get('x-session-id'), 'sess-123')
  assert.equal([...headers.keys()].filter(name => name === 'x-session-id').length, 1)
  assert.equal(headers.get('authorization'), 'Bearer secret')
})

test('listener skips injection when sessionId is missing or provider is disabled', () => {
  const listener = createHeaderListener({
    header: 'x-session-id',
    providers: { 'disabled-route': false },
  })
  for (const request of [
    { provider: 'kimi-coding', model: 'k3', baseURL: 'https://example.test/v1' },
    { provider: 'disabled-route', model: 'm', baseURL: 'https://example.test/v1', sessionId: 'sess-123' },
  ]) {
    const headers = new Headers()
    let called = false
    listener(request, headers, () => {
      called = true
      return headers
    })
    assert.equal(called, true)
    assert.equal([...headers.keys()].length, 0)
  }
})

test('apply registers the llm-pi-ai/request-headers listener and returns cleanup', () => {
  const listeners = collectRegistrations(new Config())
  assert.equal(typeof listeners.get('llm-pi-ai/request-headers'), 'function')
})

test('apply rejects invalid or reserved header names with safe diagnostics', () => {
  const invalidConfigs = [
    { header: '', providers: {} },
    { header: 'bad header', providers: {} },
    { header: 'x-bad\nname', providers: {} },
    { header: 'User-Agent', providers: {} },
    { header: 'x-session-id', providers: { 'kimi-coding': 'bad:name' } },
    { header: 'x-session-id', providers: { 'kimi-coding': '' } },
    { header: false, providers: { 'kimi-coding': 'user-agent' } },
  ]
  for (const raw of invalidConfigs) {
    const config = new Config(raw)
    assert.throws(() => collectRegistrations(config), /dsh-llm-session-header:/)
  }
})
