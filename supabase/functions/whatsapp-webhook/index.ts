// WhatsApp Cloud API Webhook：Meta 把收到的消息推送到这里，写入沟通收件箱。
// - 只收消息（只读），不会自动回复、不会自动发送任何东西
// - 每个请求都要通过 Meta 的签名校验（WHATSAPP_APP_SECRET），否则拒绝
// - 同一条消息（wamid）只会写入一次
// - 部署时必须关闭 JWT 校验（Meta 不会带 Supabase 登录），安全靠签名
import { createClient } from 'npm:@supabase/supabase-js@2'
import { translateEntity } from '../_shared/translate_entity.ts'
import { verifySignature, ingest } from '../_shared/whatsapp.ts'

Deno.serve(async (req) => {
  const url = new URL(req.url)

  // Meta 设置 Webhook 时的验证
  if (req.method === 'GET') {
    const verify = Deno.env.get('WHATSAPP_VERIFY_TOKEN')
    if (verify && url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === verify) {
      return new Response(url.searchParams.get('hub.challenge') || '', { status: 200 })
    }
    return new Response('forbidden', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 })

  const secret = Deno.env.get('WHATSAPP_APP_SECRET')
  if (!secret) return new Response('not configured', { status: 503 })
  const raw = await req.text()
  if (!(await verifySignature(secret, raw, req.headers.get('x-hub-signature-256')))) {
    return new Response('bad signature', { status: 401 })
  }
  let payload: unknown
  try { payload = JSON.parse(raw) } catch { return new Response('bad json', { status: 400 }) }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  try {
    const r = await ingest(admin, payload, Deno.env.get('WHATSAPP_ACCESS_TOKEN'))
    // 翻译放在回复 Meta 之后的背景执行，避免 Meta 超时重送
    if (r.newIds?.length) {
      const work = Promise.allSettled(r.newIds.map(id => translateEntity(admin, 'message', id)))
      // deno-lint-ignore no-explicit-any
      const rt = (globalThis as any).EdgeRuntime
      if (rt?.waitUntil) rt.waitUntil(work); else await work
    }
    return new Response(JSON.stringify({ ok: true, saved: r.saved, skipped: r.skipped }), { status: 200, headers: { 'content-type': 'application/json' } })
  } catch (e) {
    console.error('ingest failed', e)
    // 返回 500 让 Meta 稍后重送；重复的消息会被 wamid 去重
    return new Response('error', { status: 500 })
  }
})
