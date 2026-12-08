import { supabase } from './supabase'

export const HUB_BUCKET = 'communication-files'
export const HUB_ROLES = ['super_admin', 'admin', 'staff']
export const isHubAdmin = (u) => ['super_admin', 'admin'].includes(u?.role)
export const canUseHub = (u) => HUB_ROLES.includes(u?.role)

export const TASK_STATUSES = ['draft', 'pending_acceptance', 'in_progress', 'waiting_info', 'submitted_for_review', 'completed', 'cancelled']
export const STATUS_COLORS = {
  draft: 'bg-slate-100 text-slate-600',
  pending_acceptance: 'bg-amber-100 text-amber-700',
  in_progress: 'bg-blue-100 text-blue-700',
  waiting_info: 'bg-purple-100 text-purple-700',
  submitted_for_review: 'bg-teal-100 text-teal-700',
  completed: 'bg-green-100 text-green-700',
  cancelled: 'bg-red-100 text-red-600',
}
export const PRIORITY_COLORS = {
  low: 'text-slate-400', normal: 'text-slate-600', high: 'text-orange-600', urgent: 'text-red-600 font-bold',
}
export const PLATFORM_ICON = { whatsapp: '🟢', wechat: '💬', internal: '🏢' }

const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
export const MAX_FILE = 10 * 1024 * 1024

export function checkFile(file) {
  if (file.size > MAX_FILE) return 'file_too_big'
  if (!ALLOWED_TYPES.includes(file.type)) return 'file_bad_type'
  return null
}

async function sha256(file) {
  const buf = await file.arrayBuffer()
  const hash = await crypto.subtle.digest('SHA-256', buf)
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('')
}

// 上传到私有 bucket：路径 = {任务或消息 id}/{随机 uuid}.{扩展名}，不含任何文件名或号码
export async function uploadHubFile(file, { taskId = null, messageId = null, caseId = null } = {}) {
  const folder = taskId || messageId
  const ext = ((file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin').slice(0, 5)
  const path = `${folder}/${crypto.randomUUID()}.${ext}`
  const { error: upErr } = await supabase.storage.from(HUB_BUCKET).upload(path, file, { contentType: file.type })
  if (upErr) throw upErr
  // id 由前端生成、插入时不回读：员工的读取权限要等这条记录存在后才成立，同一语句内回读会被拒绝
  const id = crypto.randomUUID()
  const { error } = await supabase.from('communication_attachments').insert({
    id, task_id: taskId, message_id: messageId, case_id: caseId,
    storage_path: path, file_name: file.name, mime_type: file.type, file_size: file.size,
    checksum: await sha256(file),
  })
  if (error) throw error
  return id
}

export async function openHubFile(path) {
  const { data, error } = await supabase.storage.from(HUB_BUCKET).createSignedUrl(path, 300)
  if (error) throw error
  window.open(data.signedUrl, '_blank', 'noopener')
}

// 员工和管理员的名单（id → 显示名称），由数据库函数返回，不读取 users 表其他字段
export async function loadDirectory() {
  const { data, error } = await supabase.rpc('hub_directory')
  if (error) return []
  return data || []
}

// 按读者语言取译文：{ [entity_id + field]: row }
export async function loadTranslations(entityType, ids, lang) {
  if (!ids.length) return {}
  const { data } = await supabase.from('message_translations')
    .select('id, entity_id, field, translated_text, status, reviewed_at, validation_issues')
    .eq('entity_type', entityType).eq('target_language', lang).in('entity_id', ids)
    .order('created_at', { ascending: true })
  const map = {}
  ;(data || []).forEach(r => { map[`${r.entity_id}:${r.field}`] = r })
  return map
}

// 请服务端翻译（同一条内容同一时间只请求一次；服务端已有译文会直接跳过）
const _inflight = new Map()
export function requestTranslation(entityType, entityId, force = false) {
  const key = `${entityType}:${entityId}:${force ? 'f' : ''}`
  if (_inflight.has(key)) return _inflight.get(key)
  const p = supabase.functions.invoke('translate-message', { body: { entity_type: entityType, entity_id: entityId, force } })
    .then(({ data, error }) => { if (error) throw error; return data })
    .finally(() => { if (force) _inflight.delete(key) })
  _inflight.set(key, p)
  p.catch(() => _inflight.delete(key))
  return p
}
// 保存后在背景翻译，不阻塞操作，失败也不影响保存
export function translateInBackground(entityType, entityId) {
  if (entityId) requestTranslation(entityType, entityId).catch(() => {})
}

export async function loadOneTranslation(entityType, entityId, field, lang) {
  const { data } = await supabase.from('message_translations')
    .select('id, entity_id, field, translated_text, status, reviewed_at, validation_issues')
    .eq('entity_type', entityType).eq('entity_id', entityId).eq('field', field).eq('target_language', lang)
    .order('created_at', { ascending: false }).limit(1)
  return data?.[0] || null
}

export function isOverdue(task) {
  return task.due_at && !['completed', 'cancelled'].includes(task.status) && new Date(task.due_at) < new Date()
}

export function fmtDT(d, lang = 'zh') {
  if (!d) return '—'
  const locale = lang === 'ms' ? 'ms-MY' : lang === 'en' ? 'en-MY' : 'zh-CN'
  return new Date(d).toLocaleString(locale, { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

// datetime-local 输入框 ↔ 马来西亚时间
export function toLocalInput(iso) {
  if (!iso) return ''
  const d = new Date(new Date(iso).getTime() + 8 * 3600 * 1000)
  return d.toISOString().slice(0, 16)
}
export function fromLocalInput(v) {
  return v ? new Date(v + ':00+08:00').toISOString() : null
}

export function errMsg(e) {
  return e?.message || String(e)
}

// 粗略判断语言：汉字占多数 → zh；常见马来文词 → ms；其余先标 unknown，等翻译服务识别
const MS_WORDS = /\b(saya|sudah|belum|tidak|dengan|untuk|akaun|esok|sila|terima|kasih|dokumen|boleh|dan|yang|ini|itu)\b/i
export function guessLang(text) {
  if (!text) return 'unknown'
  const s = text.replace(/\s/g, '')
  if (!s) return 'unknown'
  const cjk = (s.match(/[一-鿿]/g) || []).length
  if (cjk / s.length > 0.3) return 'zh'
  if (MS_WORDS.test(text)) return 'ms'
  if (/^[\x00-\x7F\s]+$/.test(text)) return 'en'
  return 'unknown'
}
