import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import * as llmPiAi from '@deepseek-ai/dsh-llm-pi-ai'
import { apply, Config } from '../index.js'

const SSE_BODY = [
  'data: {"id":"chatcmpl-1","object":"chat.completion.chunk","created":1700000000,"model":"test-model","choices":[{"index":0,"delta":{"role":"assistant","content":"ok"},"finish_reason":null}]}',
  '',
  'data: {"id":"chatcmpl-1","object":"chat.completion.chunk","created":1700000000,"model":"test-model","choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":5,"completion_tokens":1,"total_tokens":6}}',
  '',
  'data: [DONE]',
  '',
  '',
].join('\n')

async function drain(stream) {
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  return chunks
}

test('real pi-ai requests carry the configured session header on the wire', async t => {
  const received = []
  const server = http.createServer(async (req, res) => {
    let body = ''
    for await (const part of req) body += part
    received.push({ url: req.url, headers: req.headers, body: JSON.parse(body) })
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.end(SSE_BODY)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))

  const { port } = server.address()
  const baseURL = `http://127.0.0.1:${port}/v1`
  const envName = 'DSH_TEST_SESSION_HEADER_KEY'
  const previousKey = process.env[envName]
  process.env[envName] = 'test-key'
  t.after(() => {
    if (previousKey === undefined) delete process.env[envName]
    else process.env[envName] = previousKey
  })

  const route = {
    api: 'openai-completions',
    baseURL,
    apiKeyEnv: envName,
    models: [{ id: 'test-model', contextWindow: 8192, maxTokens: 1024 }],
  }
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(llmPiAi, {
    providers: {
      'kimi-coding': {
        ...route,
        headers: { 'x-static-profile': 'kept', 'x-session-id': 'static-placeholder' },
      },
      'opencode-go': route,
      'disabled-route': route,
    },
  })
  await ctx.plugin({
    name: 'llm-session-header',
    Config,
    apply,
  }, {
    header: 'x-session-id',
    providers: {
      'opencode-go': 'x-conversation-id',
      'disabled-route': false,
    },
  })

  const cases = [
    { provider: 'kimi-coding', header: 'x-session-id' },
    { provider: 'opencode-go', header: 'x-conversation-id' },
    { provider: 'disabled-route', header: undefined },
  ]
  for (const [index, item] of cases.entries()) {
    const sessionId = `sess-wire-${index}`
    const chunks = await drain(ctx.llm.stream({
      provider: item.provider,
      model: 'test-model',
      sessionId,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
    }))
    assert.equal(chunks.at(-1)?.type, 'finish')
    assert.equal(chunks.at(-1)?.reason.kind, 'stop')

    const request = received[index]
    assert.equal(request.url, '/v1/chat/completions')
    assert.equal(request.headers['user-agent'].startsWith('deepseek-harness/'), true)
    if (item.header === undefined) {
      assert.equal(request.headers['x-session-id'], undefined)
      assert.equal(request.headers['x-conversation-id'], undefined)
    } else {
      assert.equal(request.headers[item.header], sessionId)
    }
    if (item.provider === 'kimi-coding') {
      assert.equal(request.headers['x-static-profile'], 'kept')
    }
    if (item.provider === 'opencode-go') {
      assert.equal(request.headers['x-session-id'], undefined)
    }
  }
})
