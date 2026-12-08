import { translateField, PROMPT_VERSION, type GlossaryRow } from './translate.ts'
import { sha256Hex } from './entities.ts'

export const FIELDS: Record<string, { table: string; fields: string[]; langCol: string | null }> = {
  message:     { table: 'communication_messages',     fields: ['message_content'], langCol: 'original_language' },
  task:        { table: 'communication_tasks',        fields: ['title_original', 'body_original'], langCol: 'original_language' },
  task_update: { table: 'communication_task_updates', fields: ['content_original'], langCol: 'language' },
  handover:    { table: 'communication_handover',     fields: ['done_part', 'pending_part', 'waiting_for', 'next_step'], langCol: 'language' },
}

// deno-lint-ignore no-explicit-any
export async function translateEntity(admin: any, entityType: string, entityId: string, force = false) {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return { status: 503, body: { error: 'translation_not_configured' } }
  const model = Deno.env.get('TRANSLATION_MODEL') || 'claude-haiku-5-5'
  const spec = FIELDS[entityType]
  if (!spec) return { status: 400, body: { error: 'bad_entity_type' } }

  const cols = ['id', ...spec.fields, ...(spec.langCol ? [spec.langCol] : [])].join(', ')
  const { data: row, error } = await admin.from(spec.table).select(cols).eq('id', entityId).maybeSingle()
  if (error || !row) return { status: 404, body: { error: 'not_found' } }

  const { data: gl } = await admin.from('translation_glossary').select('term_key, zh, ms, en, do_not_translate, updated_at').eq('active', true)
  const glossary = (gl || []) as (GlossaryRow & { updated_at: string })[]
  const glossaryVersion = glossary.reduce((m, g) => Math.max(m, Date.parse(g.updated_at) || 0), 0)

  const results: Record<string, unknown> = {}
  let detectedForEntity: string | null = null
  for (const field of spec.fields) {
    const text = (row as Record<string, string | null>)[field]
    if (!text || !text.trim()) continue
    const hint = spec.langCol ? (row as Record<string, string>)[spec.langCol] || 'unknown' : 'unknown'

    if (!force) {
      // 同一段原文（hash 相同）已经有两种译文就不再花钱重翻；任务草稿改过字就会重翻
      const h = await sha256Hex(text)
      const { data: existing } = await admin.from('message_translations').select('target_language')
        .eq('entity_type', entityType).eq('entity_id', entityId).eq('field', field)
        .eq('source_hash', h).neq('status', 'failed')
      if ((existing || []).length >= 2) { results[field] = 'cached'; continue }
    }

    const r = await translateField(text, hint, glossary, apiKey, model)
    detectedForEntity ||= r.detected
    for (const t of r.rows) {
      const payload = {
        entity_type: entityType, entity_id: entityId, field, source_language: r.detected,
        target_language: t.target, source_hash: r.hash, translated_text: t.text, ai_draft_text: t.draft,
        engine: 'anthropic', model, glossary_version: glossaryVersion, prompt_version: PROMPT_VERSION,
        status: t.status, validation_issues: t.issues.length ? t.issues : null, error: t.error || null,
      }
      // 已人工审核或修改过的译文不覆盖
      const { data: prev } = await admin.from('message_translations').select('id, status')
        .eq('entity_type', entityType).eq('entity_id', entityId).eq('field', field)
        .eq('target_language', t.target).eq('source_hash', r.hash).maybeSingle()
      if (prev && ['approved', 'edited'].includes(prev.status)) continue
      if (prev) await admin.from('message_translations').update(payload).eq('id', prev.id)
      else await admin.from('message_translations').insert(payload)
    }
    results[field] = r.rows.map(x => `${x.target}:${x.status}`)
  }

  // 原文语言还是 unknown 的，写入识别结果（数据库只允许从 unknown 改一次）
  if (spec.langCol && detectedForEntity && ['zh', 'ms', 'en', 'mixed'].includes(detectedForEntity)) {
    await admin.from(spec.table).update({ [spec.langCol]: detectedForEntity }).eq('id', entityId).eq(spec.langCol, 'unknown')
  }
  return { status: 200, body: { ok: true, detected: detectedForEntity, results } }
}
