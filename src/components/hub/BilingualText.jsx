import { useEffect, useState } from 'react'
import { LANG_SHORT } from '../../lib/i18n'
import { supabase } from '../../lib/supabase'
import { requestTranslation, loadOneTranslation, errMsg } from '../../lib/hub'

// 统一的双语显示：原文永远保留可看；有译文时按个人设置并排或先显示译文。
// translation: message_translations 的一行（可为空）
// entityType / entityId / field：传入后可自动或点击翻译；admin 可修改、审核、重新翻译。
export default function BilingualText({ text, lang, readerLang, translation, settings, t, className = '', entityType, entityId, field, admin = false }) {
  const [showOriginal, setShowOriginal] = useState(false)
  const [copied, setCopied] = useState(false)
  const [tr, setTr] = useState(translation || null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')

  useEffect(() => { setTr(translation || null); setNote(''); setEditing(false) }, [translation, entityId, field, readerLang])

  const mode = settings?.translate_mode || 'auto'
  const canTranslate = !!(entityType && entityId && field)
  const sameLang = !!lang && lang !== 'unknown' && lang === readerLang
  const wantTr = !!text && !sameLang && mode !== 'off'

  const run = async (force = false) => {
    if (!canTranslate) return
    setBusy(true); setNote('')
    try {
      await requestTranslation(entityType, entityId, force)
      const row = await loadOneTranslation(entityType, entityId, field, readerLang)
      setTr(row)
    } catch (e) {
      const m = String(e?.context?.status || '') === '503' || /503/.test(errMsg(e)) ? t('tr_unavailable') : t('tr_failed')
      setNote(m)
    }
    setBusy(false)
  }

  // 「自动翻译」模式：没有译文时自动请求一次
  useEffect(() => {
    if (wantTr && canTranslate && !translation && mode === 'auto') run(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityId, field, readerLang, wantTr])

  if (!text) return null

  const saveEdit = async (approve) => {
    setBusy(true)
    const { data, error } = await supabase.rpc('hub_review_translation', { p_id: tr.id, p_text: approve === 'only' ? null : draft, p_approve: true })
    setBusy(false)
    if (error) { setNote(errMsg(error)); return }
    setTr(data); setEditing(false)
  }

  const copy = async (s) => {
    try { await navigator.clipboard.writeText(s); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* 忽略 */ }
  }

  const Original = (
    <div>
      <div className="flex items-center gap-1.5 mb-1">
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">{LANG_SHORT[lang] || '?'}</span>
        <span className="text-[10px] text-slate-400">{t('original')}</span>
        {wantTr && canTranslate && !tr?.translated_text && (
          <button disabled={busy} onClick={() => run(false)} className="ml-auto text-[11px] text-teal-600 hover:underline disabled:text-slate-400">
            {busy ? t('translating') : `🌐 ${t('translate')}`}
          </button>
        )}
      </div>
      <p className="text-sm whitespace-pre-wrap break-words text-slate-800 dark:text-slate-100">{text}</p>
      {note && <p className="text-[11px] text-red-500 mt-1">{note}</p>}
    </div>
  )

  const hasTr = wantTr && !!tr?.translated_text
  if (!hasTr) return <div className={className}>{Original}</div>

  const st = tr.status
  const badge = st === 'needs_review' || st === 'failed'
    ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-600">{t('needs_review')}</span>
    : st === 'approved' || st === 'edited'
      ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-100 text-green-700">{t('reviewed_by')}</span>
      : <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-600">{t('ai_translated')}</span>

  const Translated = (
    <div className={`rounded-lg px-3 py-2 ${st === 'needs_review' ? 'bg-red-50/70 dark:bg-red-950/30' : 'bg-teal-50/60 dark:bg-teal-950/30'}`}>
      <div className="flex items-center gap-1.5 mb-1 flex-wrap">
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-100 text-teal-700">{LANG_SHORT[readerLang]}</span>
        {badge}
        <span className="ml-auto flex gap-2">
          {admin && !editing && st === 'needs_review' && (
            <button disabled={busy} onClick={() => saveEdit('only')} className="text-[11px] text-green-700 hover:underline">{t('approve_tr')}</button>
          )}
          {admin && !editing && (
            <button onClick={() => { setDraft(tr.translated_text); setEditing(true) }} className="text-[11px] text-slate-500 hover:underline">{t('edit_tr')}</button>
          )}
          {admin && !editing && (
            <button disabled={busy} onClick={() => run(true)} className="text-[11px] text-slate-500 hover:underline">{busy ? t('translating') : t('retranslate')}</button>
          )}
          <button onClick={() => copy(tr.translated_text)} className="text-[11px] text-teal-600 hover:underline">
            {copied ? t('copied') : t('copy')}
          </button>
        </span>
      </div>
      {st === 'needs_review' && <p className="text-[11px] text-red-600 mb-1">⚠ {t('tr_numbers_warn')}</p>}
      {editing ? (
        <div className="space-y-1.5">
          <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={4}
            className="w-full text-sm rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2" />
          <div className="flex gap-2 justify-end">
            <button onClick={() => setEditing(false)} className="text-xs px-2 py-1 rounded border">{t('cancel')}</button>
            <button disabled={busy || !draft.trim()} onClick={() => saveEdit('edit')} className="text-xs px-2 py-1 rounded bg-teal-600 text-white disabled:opacity-50">{t('save')}</button>
          </div>
        </div>
      ) : (
        <p className="text-sm whitespace-pre-wrap break-words text-slate-800 dark:text-slate-100">{tr.translated_text}</p>
      )}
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
