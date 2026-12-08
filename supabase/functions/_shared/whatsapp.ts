// WhatsApp Webhook 的处理逻辑（入口在 whatsapp-webhook/index.ts）
export const GRAPH = 'https://graph.facebook.com/v21.0'
const BUCKET = 'communication-files'
const MAX_FILE = 10 * 1024 * 1024
const EXT: Record<string, string> = {
  'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
}
const PLACEHOLDER: Record<string, string> = {
  image: '[图片 Gambar]', document: '[文件 Dokumen]', audio: '[语音 Audio]', video: '[视频 Video]',
  sticker: '[贴图 Sticker]', location: '[位置 Lokasi]', contacts: '[名片 Kenalan]', reaction: '[表情回应 Reaksi]',
}

// 马来西亚号码统一成 60xxxxxxxxx
export function normPhone(s: string | null | undefined): string {
  let d = String(s || '').replace(/\D/g, '')
  if (d.startsWith('0')) d = '6' + d
  return d
}

async function hmacHex(secret: string, body: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('')
}
export async function verifySignature(secret: string, body: string, header: string | null) {
  if (!header || !header.startsWith('sha256=')) return false
  const expected = await hmacHex(secret, body)
  const got = header.slice(7)
  if (got.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i)
  return diff === 0
}

// 把 Meta 的推送整理成一条条消息（客户发来的 + 用手机 App 回复的回声）
export type WaMsg = {
  wamid: string; direction: 'inbound' | 'outbound'; peer: string; peerName: string | null
  groupId: string | null; groupName: string | null; ts: number; type: string
  text: string | null; media: { id: string; mime: string; filename: string | null } | null
  businessNumber: string | null; raw: Record<string, unknown>
}
// deno-lint-ignore no-explicit-any
export function extractMessages(payload: any): WaMsg[] {
  const out: WaMsg[] = []
  for (const entry of payload?.entry || []) {
    for (const ch of entry?.changes || []) {
      const v = ch?.value || {}
      const names: Record<string, string> = {}
      for (const c of v.contacts || []) if (c?.wa_id) names[c.wa_id] = c?.profile?.name || null
      const biz = v?.metadata?.display_phone_number || null
      const lists: [unknown[], 'inbound' | 'outbound'][] = [[v.messages || [], 'inbound'], [v.message_echoes || [], 'outbound']]
      for (const [list, direction] of lists) {
        // deno-lint-ignore no-explicit-any
        for (const m of list as any[]) {
          if (!m?.id) continue
          const type = String(m.type || 'unknown')
          const body = m[type] || {}
          const peer = direction === 'inbound' ? m.from : (m.to || '')
          const text = type === 'text' ? (m.text?.body ?? null)
            : type === 'reaction' ? (body.emoji ? `${body.emoji}` : null)
            : (body.caption ?? null)
          const media = ['image', 'document', 'audio', 'video', 'sticker'].includes(type) && body.id
            ? { id: String(body.id), mime: String(body.mime_type || '').split(';')[0].trim(), filename: body.filename || null } : null
          out.push({
            wamid: String(m.id), direction, peer: String(peer || ''), peerName: names[peer] || null,
            groupId: m.group_id || m.context?.group_id || v.group_id || null,
            groupName: m.group_subject || v.group_subject || null,
            ts: Number(m.timestamp) * 1000 || Date.now(), type, text, media, businessNumber: biz,
            raw: { type, from: m.from ?? null, to: m.to ?? null, context: m.context ? { id: m.context.id ?? null } : null, phone_number_id: v?.metadata?.phone_number_id ?? null },
          })
        }
      }
    }
  }
  return out
}

// deno-lint-ignore no-explicit-any
export async function findOrCreateSource(admin: any, m: WaMsg, contactId: string | null) {
  const isGroup = !!m.groupId
  const external = isGroup ? `wag:${m.groupId}` : `wa:${normPhone(m.peer)}`
  const { data: found } = await admin.from('communication_sources').select('id, contact_id').eq('platform', 'whatsapp').eq('external_id', external).maybeSingle()
  if (found) {
    if (!isGroup && contactId && !found.contact_id) await admin.from('communication_sources').update({ contact_id: contactId }).eq('id', found.id)
    return found.id as string
  }
  const name = isGroup ? (m.groupName || `WhatsApp 群 ${m.groupId!.slice(-6)}`) : (m.peerName ? `${m.peerName} (+${normPhone(m.peer)})` : `+${normPhone(m.peer)}`)
  const { data: created, error } = await admin.from('communication_sources')
    .insert({ platform: 'whatsapp', type: isGroup ? 'group' : 'direct', name, external_id: external, contact_id: isGroup ? null : contactId })
    .select('id').single()
  if (error) {
    // 同时到达的两条消息抢着建：再读一次
    const { data: again } = await admin.from('communication_sources').select('id').eq('platform', 'whatsapp').eq('external_id', external).maybeSingle()
    if (again) return again.id as string
    throw error
  }
  return created.id as string
}

// deno-lint-ignore no-explicit-any
export async function saveMedia(admin: any, token: string, messageId: string, media: NonNullable<WaMsg['media']>) {
  const ext = EXT[media.mime]
  if (!ext) return 'unsupported_type'
  const metaRes = await fetch(`${GRAPH}/${media.id}`, { headers: { Authorization: `Bearer ${token}` } })
  if (!metaRes.ok) return `meta_http_${metaRes.status}`
  const meta = await metaRes.json()
  if (meta.file_size && Number(meta.file_size) > MAX_FILE) return 'too_large'
  const fileRes = await fetch(meta.url, { headers: { Authorization: `Bearer ${token}` } })
  if (!fileRes.ok) return `download_http_${fileRes.status}`
  const bytes = new Uint8Array(await fileRes.arrayBuffer())
  if (bytes.length === 0 || bytes.length > MAX_FILE) return 'bad_size'
  const path = `${messageId}/${crypto.randomUUID()}.${ext}`
  const up = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: media.mime, upsert: false })
  if (up.error) return `upload_${up.error.message}`
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('')
  const { error } = await admin.from('communication_attachments').insert({
    message_id: messageId, storage_path: path, file_name: media.filename || `whatsapp.${ext}`,
    mime_type: media.mime, file_size: bytes.length, checksum: hash, upload_status: 'uploaded',
  })
  if (error) { await admin.storage.from(BUCKET).remove([path]); return `row_${error.message}` }
  return 'ok'
}

// deno-lint-ignore no-explicit-any
export async function ingest(admin: any, payload: unknown, token: string | undefined) {
  const msgs = extractMessages(payload)
  if (!msgs.length) return { saved: 0, skipped: 0 }

  const { data: accounts } = await admin.from('communication_accounts').select('contact_id, handle').eq('platform', 'whatsapp')
  const byPhone = new Map<string, string>()
  for (const a of accounts || []) byPhone.set(normPhone(a.handle), a.contact_id)

  let saved = 0, skipped = 0
  const newIds: string[] = []
  for (const m of msgs) {
    const { data: dup } = await admin.from('communication_messages').select('id').eq('platform', 'whatsapp').eq('external_message_id', m.wamid).maybeSingle()
    if (dup) { skipped++; continue }
    const contactId = byPhone.get(normPhone(m.peer)) || null
    const sourceId = await findOrCreateSource(admin, m, contactId)
    const when = new Date(m.ts).toISOString()
    const content = (m.text && m.text.trim()) || (m.media?.filename ? `${PLACEHOLDER[m.type] || '[附件]'} ${m.media.filename}` : PLACEHOLDER[m.type] || `[${m.type}]`)
    const { data: row, error } = await admin.from('communication_messages').insert({
      platform: 'whatsapp', source_id: sourceId, contact_id: contactId, external_message_id: m.wamid,
      direction: m.direction, message_content: content, occurred_at: when,
      sent_at: m.direction === 'outbound' ? when : null, capture_method: 'api',
      status: m.direction === 'outbound' ? 'archived' : 'unprocessed',
      raw_event_summary: { ...m.raw, peer_name: m.peerName, group_id: m.groupId },
    }).select('id').single()
    if (error) {
      if (String(error.code) === '23505') { skipped++; continue }   // 重复推送
      throw error
    }
    saved++
    await admin.from('communication_sources').update({ last_message_at: when }).eq('id', sourceId)
    if (m.media) {
      const r = token ? await saveMedia(admin, token, row.id, m.media) : 'no_token'
      if (r !== 'ok') console.warn('media not saved', m.wamid, r)
    }
    if (m.text && m.text.trim()) newIds.push(row.id)
  }
  return { saved, skipped, newIds }
}
