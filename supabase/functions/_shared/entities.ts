// 敏感实体保护：发给 AI 之前，把号码、金额、日期、编号等换成 ⟦E1⟧ 这类占位符；
// 原值只留在本次请求的内存里。翻译回来后逐个还原，并检查占位符是否完整、有没有多出来的数字。

export type Token = { key: string; value: string; kind: string }

// 顺序很重要：越具体的越先匹配
const PATTERNS: { kind: string; re: RegExp }[] = [
  { kind: 'url', re: /https?:\/\/[^\s<>"'，。]+/gi },
  { kind: 'email', re: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi },
  { kind: 'ref', re: /\b(?:CASE-\d{4}-\d{3,6}|TASK-\d{6}-\d{3,6}|COM-[A-Z0-9-]+|[A-Z]{2,5}-\d{2,}[A-Z0-9-]*)\b/gi },
  { kind: 'ic', re: /(?<!\d)\d{6}-\d{2}-\d{4}(?!\d)/g },
  { kind: 'amount', re: /(?:RM|MYR|USD|SGD|\$)\s?\d[\d,]*(?:\.\d{1,2})?(?:\s?(?:k|K|mil))?/g },
  { kind: 'phone', re: /(?<![\d+])(?:\+?60|0)1\d[-\s]?\d{3,4}[-\s]?\d{4}(?!\d)/g },
  { kind: 'date', re: /(?<!\d)(?:\d{4}[/.-]\d{1,2}[/.-]\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})(?!\d)/g },
  { kind: 'time', re: /(?<!\d)\d{1,2}:\d{2}(?:\s?[ap]\.?m\.?)?(?![\d])/gi },
  { kind: 'number', re: /\d[\d,.\-/]*\d|\d/g },
]

export function protect(text: string, keepTerms: string[] = []): { masked: string; tokens: Token[] } {
  const tokens: Token[] = []
  let masked = text
  const take = (kind: string) => (m: string) => {
    const key = `⟦E${tokens.length + 1}⟧`
    tokens.push({ key, value: m, kind })
    return key
  }
  // 词汇库里「不翻译」的词也当作占位符，保证原样保留
  const terms = [...keepTerms].filter(Boolean).sort((a, b) => b.length - a.length)
  for (const term of terms) {
    const esc = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = /^[A-Za-z0-9]/.test(term) ? new RegExp(`(?<![A-Za-z0-9])${esc}(?![A-Za-z0-9])`, 'gi') : new RegExp(esc, 'g')
    masked = masked.replace(re, take('term'))
  }
  for (const { kind, re } of PATTERNS) {
    masked = masked.split(/(⟦E\d+⟧)/).map(part => part.startsWith('⟦E') ? part : part.replace(re, take(kind))).join('')
  }
  return { masked, tokens }
}

export function validate(translatedMasked: string, tokens: Token[]): string[] {
  const issues: string[] = []
  for (const t of tokens) {
    const n = translatedMasked.split(t.key).length - 1
    if (n === 0) issues.push(`missing ${t.kind} ${t.key}`)
    if (n > 1) issues.push(`duplicated ${t.kind} ${t.key}`)
  }
  const unknown = translatedMasked.match(/⟦E\d+⟧/g)?.filter(k => !tokens.some(t => t.key === k)) || []
  if (unknown.length) issues.push(`unknown token ${[...new Set(unknown)].join(',')}`)
  // 占位符以外不应出现任何阿拉伯数字（原文的数字都已换成占位符）
  const outside = translatedMasked.replace(/⟦E\d+⟧/g, '')
  if (/\d/.test(outside)) issues.push('new digits outside tokens')
  return issues
}

export function restore(translatedMasked: string, tokens: Token[]): string {
  let out = translatedMasked
  // 先换长的 key（E12 在 E1 之前），避免部分替换
  for (const t of [...tokens].sort((a, b) => b.key.length - a.key.length)) out = out.split(t.key).join(t.value)
  return out
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
}
