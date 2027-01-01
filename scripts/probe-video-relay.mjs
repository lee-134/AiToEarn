#!/usr/bin/env node
/**
 * 探测 OpenAI 兼容中转站是否提供视频生成能力，用于判断能否替换官方 ai.relay 视频通道。
 *
 * 用法：
 *   RELAY_PROBE_BASE=https://api.example.com RELAY_PROBE_KEY=sk-xxx node scripts/probe-video-relay.mjs
 *   RELAY_PROBE_BASE=... RELAY_PROBE_KEY=... node scripts/probe-video-relay.mjs --submit   # 额外发起一次真实提交
 *
 * 默认只做参数校验级探测（不带 prompt 或带非法参数），不会真正生成视频、不产生费用；
 * 只有显式传入 --submit 才会用最便宜的参数提交一次真实任务。
 *
 * 若运行环境通过 HTTP 代理出网，需要加 NODE_USE_ENV_PROXY=1，否则 fetch 会连接超时。
 */

const BASE = (process.env.RELAY_PROBE_BASE || '').replace(/\/+$/, '')
const KEY = process.env.RELAY_PROBE_KEY || ''
const SUBMIT = process.argv.includes('--submit')
const MODEL = process.env.RELAY_PROBE_MODEL || 'doubao-seedance-2-0-mini-260615'

if (!BASE || !KEY) {
  console.error('缺少环境变量 RELAY_PROBE_BASE / RELAY_PROBE_KEY')
  process.exit(1)
}

async function call(method, path, body) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Authorization': `Bearer ${KEY}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60_000),
  })
  const text = await response.text()
  let payload
  try {
    payload = JSON.parse(text)
  }
  catch {
    payload = text.slice(0, 200)
  }
  const code = payload?.code ?? payload?.error?.code
  const message = payload?.message ?? payload?.error?.message
  return { status: response.status, code, message: typeof message === 'string' ? message.slice(0, 160) : message, payload }
}

function report(title, result) {
  const parts = [`HTTP ${result.status}`]
  if (result.code) parts.push(`code=${result.code}`)
  if (result.message) parts.push(`message=${result.message}`)
  console.log(`${title.padEnd(52)} ${parts.join('  ')}`)
}

async function main() {
  console.log(`base=${BASE} model=${MODEL} submit=${SUBMIT}\n`)

  // 1. 模型清单：确认模型是否存在、声明的端点类型
  const models = await call('GET', '/v1/models')
  const listed = Array.isArray(models.payload?.data) ? models.payload.data : []
  const hit = listed.find(item => item.id === MODEL)
  report('GET  /v1/models', models)
  console.log(`     可见模型 ${listed.length} 个，${MODEL} -> ${hit ? JSON.stringify(hit.supported_endpoint_types ?? []) : '未列出'}\n`)

  // 2. 端点存在性：空 body 与只带 model，用校验错误区分「不存在(404)」与「存在但参数不全(400)」
  for (const path of ['/v1/videos', '/v1/video/generations', '/v1/videos/generations', '/api/v3/contents/generations/tasks']) {
    report(`POST ${path} {}`, await call('POST', path, {}))
    report(`POST ${path} {model}`, await call('POST', path, { model: MODEL }))
  }
  console.log()

  // 3. 查询端点：用不存在的任务 ID 探测，任务不存在说明端点已实现
  for (const path of ['/v1/videos/probe-task-id', '/v1/video/generations/probe-task-id', '/api/v3/contents/generations/tasks/probe-task-id']) {
    report(`GET  ${path}`, await call('GET', path))
  }
  console.log()

  // 4. 参数形态：验证 OpenAI 风格字段（seconds/size）是否被接受
  report('POST /v1/videos {prompt, seconds, size}', await call('POST', '/v1/videos', {
    model: MODEL,
    prompt: 'a red apple on a wooden table',
    seconds: '4',
    size: '1280x720',
  }))
  report('POST /v1/videos {prompt, duration, resolution}', await call('POST', '/v1/videos', {
    model: MODEL,
    prompt: 'a red apple on a wooden table',
    duration: 4,
    resolution: '720p',
  }))

  if (SUBMIT) {
    console.log('\n== 真实提交（会产生费用）==')
    report('POST /v1/videos 真实提交', await call('POST', '/v1/videos', {
      model: MODEL,
      prompt: 'a red apple on a wooden table, soft light',
      seconds: '4',
      size: '1280x720',
    }))
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
