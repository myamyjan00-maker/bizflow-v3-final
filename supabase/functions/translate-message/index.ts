// 翻译服务：前端在保存消息 / 任务 / 进度 / 交接后调用，或在「点击翻译」时调用。
// 1. 用调用者自己的登录身份检查他能不能看这条内容（RLS + hub_can_see_entity）
// 2. 用服务端身份读取原文、脱敏、翻译、还原、校验，写入 message_translations
// API Key 只在服务端环境变量里，永远不进浏览器。
import { createClient } from 'npm:@supabase/supabase-js@2'
import { translateEntity } from '../_shared/translate_entity.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const auth = req.headers.get('Authorization') || ''
  if (!auth.startsWith('Bearer ')) return json(401, { error: 'login_required' })

  let body: { entity_type?: string; entity_id?: string; force?: boolean }
  try { body = await req.json() } catch { return json(400, { error: 'bad_json' }) }
  const { entity_type, entity_id, force } = body
  if (!entity_type || !entity_id || !/^[0-9a-f-]{36}$/i.test(entity_id)) return json(400, { error: 'bad_request' })

  const url = Deno.env.get('SUPABASE_URL')!
  // 以调用者身份检查可见性（Agent、viewer、别的员工的任务都会被拒绝）
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { data: canSee, error: seeErr } = await asUser.rpc('hub_can_see_entity', { p_type: entity_type, p_id: entity_id })
  if (seeErr || canSee !== true) return json(403, { error: 'forbidden' })
  // 只有老板可以强制重新翻译
  if (force) {
    const { data: isAdmin } = await asUser.rpc('hub_is_admin')
    if (isAdmin !== true) return json(403, { error: 'forbidden' })
  }

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const r = await translateEntity(admin, entity_type, entity_id, !!force)
  return json(r.status, r.body)
})
