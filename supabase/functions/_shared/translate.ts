import { protect, restore, validate, sha256Hex } from './entities.ts'

export const LANGS = ['zh', 'ms', 'en'] as const
export type Lang = typeof LANGS[number]
export const PROMPT_VERSION = 'v1-2026-12-08'

export type GlossaryRow = { term_key: string; zh: string | null; ms: string | null; en: string | null; do_not_translate: boolean }
export type FieldResult = { detected: string; hash: string; rows: { target: Lang; text: string | null; draft: string | null; status: string; issues: string[]; error?: string }[] }

const SYSTEM = `You translate short internal work messages for a Malaysian company that registers companies (SSM) and opens business bank accounts for clients. Staff are Chinese and Malay; agents bring clients.

Languages: zh = Simplified Chinese, ms = Bahasa Melayu (Malaysia), en = English.

Rules:
1. Tokens such as ⟦E3⟧ stand for numbers, amounts, IC numbers, phone numbers, account numbers, dates, case numbers and names that must not change. Copy every token exactly once, unchanged, into every translation. Never write the value a token stands for, and never add digits of your own: write counts as words (e.g. "tiga", "three", "三").
2. Follow the glossary exactly when a term appears.
3. Keep the meaning, the instructions and the level of politeness. Do not add, explain or drop information. Keep line breaks.
4. Understand Malaysian colloquial writing (e.g. sy = saya, dh/dah = sudah, x/tak = tidak, blh = boleh, mcm = macam) and Chinese shorthand used in chats.
5. detected_lang is the main language of the input: zh, ms, en or mixed.

Reply with JSON only, no other text:
{"detected_lang":"zh|ms|en|mixed","translations":{"zh":"...","ms":"...","en":"..."}}`

function glossaryText(gl: GlossaryRow[]): string {
  const rows = gl.filter(g => !g.do_not_translate && (g.zh || g.ms || g.en))
  if (!rows.length) return ''
  return '\nGlossary (use these exact renderings):\n' + rows.map(g => `- ${g.term_key}: zh=${g.zh ?? '-'} | ms=${g.ms ?? '-'} | en=${g.en ?? '-'}`).join('\n')
}

async function callModel(masked: string, gl: GlossaryRow[], apiKey: string, model: string) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model, max_tokens: 4000, temperature: 0,
      system: SYSTEM + glossaryText(gl),
      messages: [{ role: 'user', content: `Translate into zh, ms and en:\n<<<\n${masked}\n>>>` }],
    }),
  })
  if (!res.ok) throw new Error(`model HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const body = await res.json()
  const raw = (body.content || []).map((c: { text?: string }) => c.text || '').join('').trim()
  const json = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  const parsed = JSON.parse(json)
  if (typeof parsed !== 'object' || !parsed.translations || typeof parsed.translations !== 'object') throw new Error('bad JSON shape')
  return parsed as { detected_lang: string; translations: Record<string, unknown> }
}

// 翻译一段文字到另外两种语言（三种里扣掉原文语言）
export async function translateField(text: string, hintLang: string, gl: GlossaryRow[], apiKey: string, model: string): Promise<FieldResult> {
  const hash = await sha256Hex(text)
  const keep = gl.filter(g => g.do_not_translate).map(g => g.term_key)
  const { masked, tokens } = protect(text, keep)
  let parsed: { detected_lang: string; translations: Record<string, unknown> }
  try {
    parsed = await callModel(masked, gl, apiKey, model)
  } catch (e) {
    const targets = LANGS.filter(l => l !== hintLang)
    return { detected: hintLang, hash, rows: targets.map(t => ({ target: t, text: null, draft: null, status: 'failed', issues: [], error: String((e as Error).message || e).slice(0, 300) })) }
  }
  const detected = ['zh', 'ms', 'en', 'mixed'].includes(parsed.detected_lang) ? parsed.detected_lang : (hintLang || 'unknown')
  const targets = LANGS.filter(l => l !== detected)
  const rows = targets.map(t => {
    const out = parsed.translations[t]
    if (typeof out !== 'string' || !out.trim()) return { target: t, text: null, draft: null, status: 'failed', issues: ['empty translation'] }
    const issues = validate(out, tokens)
    const restored = restore(out, tokens)
    // 校验不过：保存为需人工核对（不能用来发送）
    return { target: t, text: restored, draft: restored, status: issues.length ? 'needs_review' : 'auto', issues }
  })
  return { detected, hash, rows }
}
