import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { LANGS } from '../../lib/i18n'
import { errMsg } from '../../lib/hub'

// 个人语言设置：界面语言、翻译方式、显示方式
export default function HubLanguage({ currentUser, hub, toast }) {
  const { t, settings, reload } = hub
  const [f, setF] = useState(settings)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setF(settings) }, [settings])

  const save = async () => {
    setBusy(true)
    const { error } = await supabase.from('user_language_settings').upsert({
      user_id: currentUser.id, ui_language: f.ui_language, translate_mode: f.translate_mode, display_mode: f.display_mode,
    })
    setBusy(false)
    if (error) { toast(`${t('failed')}: ${errMsg(error)}`, 'error'); return }
    toast(t('saved')); reload()
  }

  const Group = ({ label, k, options }) => (
    <div className="space-y-2">
      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, l]) => (
          <button key={v} onClick={() => setF(p => ({ ...p, [k]: v }))}
            className={`px-4 py-2 rounded-xl text-sm border ${f[k] === v ? 'bg-teal-600 text-white border-teal-600' : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'}`}>{l}</button>
        ))}
      </div>
    </div>
  )

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">{t('lang_title')}</h1>
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-6">
        <Group label={t('ui_language')} k="ui_language" options={Object.entries(LANGS)} />
        <Group label={t('translate_mode')} k="translate_mode" options={['auto', 'on_click', 'off'].map(v => [v, t(`tm_${v}`)])} />
        <Group label={t('display_mode')} k="display_mode" options={['side_by_side', 'translation_first'].map(v => [v, t(`dm_${v}`)])} />
        <p className="text-xs text-slate-400">{t('translate_soon')}</p>
        <button disabled={busy} onClick={save} className="px-5 py-2 rounded-lg bg-teal-600 text-white text-sm disabled:opacity-50">{t('save')}</button>
      </div>
    </div>
  )
}
