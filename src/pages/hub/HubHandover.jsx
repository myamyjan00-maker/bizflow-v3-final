import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Modal, Field, Sel, Textarea } from '../../components/UI'
import BilingualText from '../../components/hub/BilingualText'
import { isHubAdmin, loadDirectory, loadTranslations, guessLang, fmtDT, errMsg } from '../../lib/hub'

const FIELDS = ['done_part', 'pending_part', 'waiting_for', 'next_step']
const HS_COLORS = { pending: 'bg-amber-100 text-amber-700', accepted: 'bg-green-100 text-green-700', rejected: 'bg-red-100 text-red-600', cancelled: 'bg-slate-100 text-slate-500' }

export default function HubHandover({ currentUser, hub, toast, onNavigate }) {
  const { t, lang, settings } = hub
  const admin = isHubAdmin(currentUser)
  const [rows, setRows] = useState([])
  const [tasks, setTasks] = useState({})
  const [directory, setDirectory] = useState([])
  const [tr, setTr] = useState({})
  const [tab, setTab] = useState('for_me')
  const [loading, setLoading] = useState(true)
  const [reject, setReject] = useState(null)
  const [reason, setReason] = useState('')

  const load = async () => {
    setLoading(true)
    const [{ data }, dir] = await Promise.all([
      supabase.from('communication_handover').select('*').order('created_at', { ascending: false }).limit(300),
      loadDirectory(),
    ])
    const list = data || []
    setRows(list); setDirectory(dir)
    const taskIds = [...new Set(list.map(r => r.task_id).filter(Boolean))]
    if (taskIds.length) {
      const { data: tk } = await supabase.from('communication_tasks').select('id, code, title_original').in('id', taskIds)
      setTasks(Object.fromEntries((tk || []).map(x => [x.id, x])))
    }
    setTr(await loadTranslations('handover', list.map(r => r.id), lang))
    setLoading(false)
  }
  useEffect(() => { load() }, [lang])

  const nameOf = useMemo(() => Object.fromEntries(directory.map(d => [d.id, d.display_name])), [directory])
  const me = currentUser.id
  const tabs = admin ? ['for_me', 'sent_by_me', 'all'] : ['for_me', 'sent_by_me']
  const shown = rows.filter(r => tab === 'all' ? true : tab === 'for_me' ? r.to_user === me : r.from_user === me || r.created_by === me)
  const pendingForMe = rows.filter(r => r.to_user === me && r.status === 'pending').length

  const respond = async (id, accept, why) => {
    const { error } = await supabase.rpc('hub_handover_respond', { p_handover: id, p_accept: accept, p_reason: why || null })
    if (error) { toast(`${t('failed')}: ${errMsg(error)}`, 'error'); return }
    toast(t('saved')); setReject(null); setReason(''); load()
  }
  const withdraw = async (id) => {
    const { error } = await supabase.from('communication_handover').update({ status: 'cancelled' }).eq('id', id)
    if (error) { toast(`${t('failed')}: ${errMsg(error)}`, 'error'); return }
    toast(t('saved')); load()
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">{t('handover_title')}</h1>
        <p className="text-xs text-slate-500">{t('handover_sub')}</p>
      </div>
      <div className="flex gap-2">
        {tabs.map(k => (
          <button key={k} onClick={() => setTab(k)} className={`px-3 py-1.5 rounded-lg text-xs font-medium ${tab === k ? 'bg-teal-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'}`}>
            {t(k)}{k === 'for_me' && pendingForMe > 0 && <span className="ml-1 px-1.5 rounded-full bg-red-500 text-white text-[10px]">{pendingForMe}</span>}
          </button>
        ))}
      </div>

      {loading && <p className="text-sm text-slate-400">{t('loading')}</p>}
      {!loading && shown.length === 0 && <p className="text-sm text-slate-400">{t('empty')}</p>}
      <div className="space-y-3">
        {shown.map(r => {
          const task = tasks[r.task_id]
          return (
            <div key={r.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className={`text-[11px] px-2 py-0.5 rounded-full ${HS_COLORS[r.status]}`}>{t(`hs_${r.status}`)}</span>
                {task && <button onClick={() => onNavigate('hub_tasks', task.id)} className="font-mono text-xs text-teal-600 hover:underline">{task.code}</button>}
                {task && <span className="text-slate-700 dark:text-slate-200 truncate">{task.title_original}</span>}
                <span className="ml-auto text-xs text-slate-400">{fmtDT(r.created_at, lang)}</span>
              </div>
              <p className="text-xs text-slate-500">
                {t('from_user')}: <b>{r.from_user === me ? t('you') : nameOf[r.from_user] || '—'}</b> → {t('to_user')}: <b>{r.to_user === me ? t('you') : nameOf[r.to_user] || '—'}</b>
                {r.confirmed_at && <> · {fmtDT(r.confirmed_at, lang)}</>}
              </p>
              <div className="grid md:grid-cols-2 gap-3">
                {FIELDS.map(k => r[k] && (
                  <div key={k}>
                    <p className="text-[11px] font-medium text-slate-500 mb-1">{t(k)}</p>
                    <BilingualText text={r[k]} lang={r.language} readerLang={lang} translation={tr[`${r.id}:${k}`]} settings={settings} t={t} entityType="handover" entityId={r.id} field={k} admin={admin} />
                  </div>
                ))}
              </div>
              {r.reject_reason && <p className="text-xs text-red-600">{t('reason')}: {r.reject_reason}</p>}
              {r.status === 'pending' && (
                <div className="flex gap-2">
                  {r.to_user === me && <>
                    <button onClick={() => respond(r.id, true)} className="px-3 py-2 rounded-lg text-sm bg-teal-600 text-white">{t('confirm_takeover')}</button>
                    <button onClick={() => setReject(r.id)} className="px-3 py-2 rounded-lg text-sm bg-red-50 text-red-600">{t('reject')}</button>
                  </>}
                  {(r.from_user === me || admin) && r.to_user !== me && (
                    <button onClick={() => withdraw(r.id)} className="px-3 py-2 rounded-lg text-sm bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">{t('withdraw')}</button>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {reject && (
        <Modal title={t('reject')} onClose={() => setReject(null)}>
          <Field label={`${t('reason')} *`}><Textarea rows={3} value={reason} onChange={setReason} /></Field>
          <div className="flex justify-end gap-2 mt-4">
            <button onClick={() => setReject(null)} className="px-4 py-2 rounded-lg text-sm text-slate-600">{t('cancel')}</button>
            <button disabled={!reason.trim()} onClick={() => respond(reject, false, reason.trim())} className="px-4 py-2 rounded-lg text-sm bg-red-600 text-white disabled:opacity-50">{t('reject')}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

// 从任务详情发起交接：七项固定内容（原负责人、新负责人、四段说明，确认人与日期由系统记录）
export function HandoverForm({ task, currentUser, directory, t, toast, onClose, onSaved }) {
  const [f, setF] = useState({ to_user: '', done_part: '', pending_part: '', waiting_for: '', next_step: '' })
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const candidates = directory.filter(d => d.role === 'staff' && d.id !== task.assignee_id)

  const save = async () => {
    if (!f.to_user || !f.pending_part.trim() || !f.next_step.trim()) { toast(t('required'), 'error'); return }
    setBusy(true)
    const text = FIELDS.map(k => f[k]).join(' ')
    const { error } = await supabase.from('communication_handover').insert({
      task_id: task.id, from_user: task.assignee_id, to_user: f.to_user,
      done_part: f.done_part.trim() || null, pending_part: f.pending_part.trim(),
      waiting_for: f.waiting_for.trim() || null, next_step: f.next_step.trim(),
      language: guessLang(text),
    })
    setBusy(false)
    if (error) { toast(`${t('failed')}: ${errMsg(error)}`, 'error'); return }
    toast(t('saved')); onSaved()
  }

  return (
    <Modal title={`⇄ ${t('handover_this')} · ${task.code}`} onClose={onClose} wide>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('from_user')}>
          <p className="px-3 py-2 text-sm text-slate-700 dark:text-slate-200">{directory.find(d => d.id === task.assignee_id)?.display_name || '—'}</p>
        </Field>
        <Field label={`${t('to_user')} *`}>
          <Sel value={f.to_user} onChange={v => set('to_user', v)} options={candidates.map(d => ({ value: d.id, label: d.display_name }))} />
        </Field>
        <Field label={t('done_part')} span2><Textarea rows={2} value={f.done_part} onChange={v => set('done_part', v)} /></Field>
        <Field label={`${t('pending_part')} *`} span2><Textarea rows={2} value={f.pending_part} onChange={v => set('pending_part', v)} /></Field>
        <Field label={t('waiting_for')} span2><Textarea rows={2} value={f.waiting_for} onChange={v => set('waiting_for', v)} /></Field>
        <Field label={`${t('next_step')} *`} span2><Textarea rows={2} value={f.next_step} onChange={v => set('next_step', v)} /></Field>
        <p className="col-span-2 text-xs text-slate-400">{t('handover_sub')}</p>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800">{t('cancel')}</button>
        <button disabled={busy} onClick={save} className="px-4 py-2 rounded-lg text-sm bg-teal-600 text-white disabled:opacity-50">{t('save')}</button>
      </div>
    </Modal>
  )
}
