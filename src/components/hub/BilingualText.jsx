import { useState } from 'react'
import { LANG_SHORT } from '../../lib/i18n'

// 统一的双语显示：原文永远保留可看；有译文时按个人设置并排或先显示译文。
// translation: message_translations 的一行（可为空）
export default function BilingualText({ text, lang, readerLang, translation, settings, t, className = '' }) {
  const [showOriginal, setShowOriginal] = useState(false)
  const [copied, setCopied] = useState(false)
  if (!text) return null

  const sameLang = !lang || lang === readerLang || lang === 'unknown'
  const hasTr = !!translation?.translated_text && !sameLang && settings?.translate_mode !== 'off'
  const trStatus = translation?.status
  const badge = trStatus === 'needs_review' || trStatus === 'failed'
    ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-600">{t('needs_review')}</span>
    : trStatus === 'approved' || trStatus === 'edited'
      ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-100 text-green-700">{t('reviewed_by')}</span>
      : <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-600">{t('ai_translated')}</span>

  const copy = async (s) => {
    try { await navigator.clipboard.writeText(s); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* 忽略 */ }
  }

  const Original = (
    <div>
      <div className="flex items-center gap-1.5 mb-1">
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">{LANG_SHORT[lang] || '?'}</span>
        <span className="text-[10px] text-slate-400">{t('original')}</span>
      </div>
      <p className="text-sm whitespace-pre-wrap break-words text-slate-800 dark:text-slate-100">{text}</p>
    </div>
  )

  if (!hasTr) return <div className={className}>{Original}</div>

  const Translated = (
    <div className="rounded-lg bg-teal-50/60 dark:bg-teal-950/30 px-3 py-2">
      <div className="flex items-center gap-1.5 mb-1">
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-100 text-teal-700">{LANG_SHORT[readerLang]}</span>
        {badge}
        <button onClick={() => copy(translation.translated_text)} className="ml-auto text-[11px] text-teal-600 hover:underline">
          {copied ? t('copied') : t('copy')}
        </button>
      </div>
      <p className="text-sm whitespace-pre-wrap break-words text-slate-800 dark:text-slate-100">{translation.translated_text}</p>
    </div>
  )

  if (settings?.display_mode === 'translation_first') {
    return (
      <div className={`space-y-2 ${className}`}>
        {Translated}
        <button onClick={() => setShowOriginal(s => !s)} className="text-[11px] text-slate-500 hover:text-teal-600">
          {showOriginal ? '▾' : '▸'} {t('show_original')}
        </button>
        {showOriginal && Original}
      </div>
    )
  }
  return <div className={`space-y-2 ${className}`}>{Original}{Translated}</div>
}
