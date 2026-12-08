import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Modal, Field, Textarea } from '../../components/UI'
import BilingualText from '../../components/hub/BilingualText'
import TaskForm from '../../components/hub/TaskForm'
import { HandoverForm } from './HubHandover'
import {
  STATUS_COLORS, PRIORITY_COLORS, PLATFORM_ICON, isHubAdmin, isOverdue, checkFile, uploadHubFile,
  openHubFile, loadDirectory, loadTranslations, guessLang, fmtDT, errMsg,
} from '../../lib/hub'

const TABS = ['active', 'pending_acceptance', 'in_progress', 'waiting_info', 'submitted_for_review', 'completed', 'cancelled', 'draft']

export default function HubTasks({ currentUser, hub, toast, initialTaskId, onNavigate }) {
  const { t, lang } = hub
  const admin = isHubAdmin(currentUser)
  const [tasks, setTasks] = useState([])
  const [directory, setDirectory] = useState([])
  const [cases, setCases] = useState([])
  const [translations, setTranslations] = useState({})
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('active')
  const [assignee, setAssignee] = useState('')
  const [onlyOverdue, setOnlyOverdue] = useState(false)
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState(initialTaskId || null)
  const [form, setForm] = useState(null)   // null | 'new' | task

  const load = async () => {
    setLoading(true)
    const [{ data: tk }, dir, cs] = await Promise.all([
      supabase.from('communication_tasks').select('*').order('created_at', { ascending: false }).limit(500),
      loadDirectory(),
      admin ? supabase.from('cases').select('id, case_no, ssm(ssm_name)').order('created_at', { ascending: false }) : Promise.resolve({ data: [] }),
    ])
    const list = tk || []
    setTasks(list); setDirectory(dir); setCases(cs.data || [])
    setTranslations(await loadTranslations('task', list.map(x => x.id), lang))
    setLoading(false)
  }
  useEffect(() => { load() }, [lang])
  useEffect(() => { if (initialTaskId) setOpenId(initialTaskId) }, [initialTaskId])

  const nameOf = useMemo(() => Object.fromEntries(directory.map(d => [d.id, d.display_name])), [directory])
  const caseById = useMemo(() => Object.fromEntries(cases.map(c => [c.id, c])), [cases])

  const tabs = admin ? TABS : TABS.filter(x => x !== 'draft')
  const inTab = (x) => tab === 'active' ? !['draft', 'completed', 'cancelled'].includes(x.status) : x.status === tab
  const filtered = tasks.filter(x => inTab(x)
    && (!assignee || x.assignee_id === assignee)
    && (!onlyOverdue || isOverdue(x))
    && (!q || `${x.code} ${x.title_original} ${x.body_original || ''}`.toLowerCase().includes(q.toLowerCase())))
  const countOf = (k) => tasks.filter(x => k === 'active' ? !['draft', 'completed', 'cancelled'].includes(x.status) : x.status === k).length

  const today = new Date().toDateString()
  const stats = {
    pending: tasks.filter(x => x.status === 'pending_acceptance').length,
    review: tasks.filter(x => x.status === 'submitted_for_review').length,
    overdue: tasks.filter(isOverdue).length,
    today: tasks.filter(x => x.due_at && new Date(x.due_at).toDateString() === today && !['completed', 'cancelled'].includes(x.status)).length,
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">{t('tasks_title')}</h1>
          <p className="text-xs text-slate-500">{t('tasks_sub')}</p>
        </div>
        {admin && <button onClick={() => setForm('new')} className="px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700">＋ {t('new_task')}</button>}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[['pending', 'st_pending_acceptance', 'pending_acceptance'], ['review', 'st_submitted_for_review', 'submitted_for_review'],
          ['overdue', 'overdue', null], ['today', 'due_today', null]].map(([k, label, goTab]) => (
          <button key={k} onClick={() => { if (goTab) { setTab(goTab); setOnlyOverdue(false) } else if (k === 'overdue') { setTab('active'); setOnlyOverdue(true) } }}
            className="text-left bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
            <p className="text-xs text-slate-500">{t(label)}</p>
            <p className={`text-2xl font-bold ${k === 'overdue' && stats[k] ? 'text-red-600' : 'text-slate-800 dark:text-slate-100'}`}>{stats[k]}</p>
          </button>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map(k => (
          <button key={k} onClick={() => { setTab(k); setOnlyOverdue(false) }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${tab === k ? 'bg-teal-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'}`}>
            {k === 'active' ? t('all') : t(`st_${k}`)} <span className="opacity-70">{countOf(k)}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        {admin && (
          <select value={assignee} onChange={e => setAssignee(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
            <option value="">{t('assignee')}: {t('all')}</option>
            {directory.filter(d => d.role === 'staff').map(d => <option key={d.id} value={d.id}>{d.display_name}</option>)}
          </select>
        )}
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={onlyOverdue} onChange={e => setOnlyOverdue(e.target.checked)} /> {t('overdue')}
        </label>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('search')}
          className="ml-auto px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs w-48" />
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {loading && <p className="p-6 text-sm text-slate-400">{t('loading')}</p>}
        {!loading && filtered.length === 0 && <p className="p-6 text-sm text-slate-400">{t('empty')}</p>}
        {filtered.map(x => {
          const tr = translations[`${x.id}:title_original`]
          const title = tr?.translated_text && x.original_language !== lang && hub.settings.translate_mode !== 'off' ? tr.translated_text : x.title_original
          return (
            <button key={x.id} onClick={() => setOpenId(x.id)} className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-mono text-[11px] text-slate-400">{x.code}</span>
              <span className={`text-[11px] px-2 py-0.5 rounded-full ${STATUS_COLORS[x.status]}`}>{t(`st_${x.status}`)}</span>
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100 flex-1 min-w-[12rem] truncate">{title}</span>
              <span className={`text-xs ${PRIORITY_COLORS[x.priority]}`}>{t(`pr_${x.priority}`)}</span>
              <span className="text-xs text-slate-500">{x.assignee_id ? (x.assignee_id === currentUser.id ? t('you') : nameOf[x.assignee_id] || '—') : '—'}</span>
              <span className={`text-xs ${isOverdue(x) ? 'text-red-600 font-medium' : 'text-slate-400'}`}>{x.due_at ? fmtDT(x.due_at, lang) : ''}{isOverdue(x) && ` · ${t('overdue')}`}</span>
              {x.case_id && caseById[x.case_id] && <span className="text-[11px] text-slate-400">{caseById[x.case_id].case_no}</span>}
            </button>
          )
        })}
      </div>

      {openId && (
        <TaskDetail taskId={openId} currentUser={currentUser} hub={hub} toast={toast} nameOf={nameOf} directory={directory}
          caseById={caseById} onClose={() => setOpenId(null)} onChanged={load}
          onEdit={(task) => { setOpenId(null); setForm(task) }} onNavigate={onNavigate} />
      )}
      {form && (
        <TaskForm task={form === 'new' ? null : form} directory={directory} cases={cases} t={t} toast={toast}
          onClose={() => setForm(null)} onSaved={(id) => { setForm(null); load(); setOpenId(id) }} />
      )}
    </div>
  )
}

function TaskDetail({ taskId, currentUser, hub, toast, nameOf, directory, caseById, onClose, onChanged, onEdit, onNavigate }) {
  const { t, lang, settings } = hub
  const admin = isHubAdmin(currentUser)
  const [task, setTask] = useState(null)
  const [updates, setUpdates] = useState([])
  const [files, setFiles] = useState([])
  const [source, setSource] = useState(null)
  const [tr, setTr] = useState({})
  const [pendingHandover, setPendingHandover] = useState(null)
  const [ask, setAsk] = useState(null)       // { to, label, needReason }
  const [note, setNote] = useState('')
  const [noteKind, setNoteKind] = useState('progress')
  const [proof, setProof] = useState(null)
  const [busy, setBusy] = useState(false)
  const [handover, setHandover] = useState(false)

  const load = async () => {
    const { data: tk, error } = await supabase.from('communication_tasks').select('*').eq('id', taskId).maybeSingle()
    if (error || !tk) { toast(t('empty'), 'error'); onClose(); return }
    setTask(tk)
    const [{ data: up }, { data: fl }, { data: ho }] = await Promise.all([
      supabase.from('communication_task_updates').select('*').eq('task_id', taskId).order('created_at'),
      supabase.from('communication_attachments').select('id, storage_path, file_name, created_at, uploaded_by').eq('task_id', taskId).order('created_at'),
      supabase.from('communication_handover').select('id, to_user, from_user, status').eq('task_id', taskId).eq('status', 'pending').maybeSingle(),
    ])
    setUpdates(up || []); setFiles(fl || []); setPendingHandover(ho || null)
    if (tk.source_message_id) {
      const { data: m } = await supabase.from('communication_messages').select('id, platform, message_content, original_language, received_at, occurred_at').eq('id', tk.source_message_id).maybeSingle()
      setSource(m || null)
    } else setSource(null)
    const [taskTr, updTr, msgTr] = await Promise.all([
      loadTranslations('task', [taskId], lang),
      loadTranslations('task_update', (up || []).map(u => u.id), lang),
      tk.source_message_id ? loadTranslations('message', [tk.source_message_id], lang) : Promise.resolve({}),
    ])
    setTr({ ...taskTr, ...updTr, ...msgTr })
  }
  useEffect(() => { load() }, [taskId, lang])

  if (!task) return null
  const mine = task.assignee_id === currentUser.id && currentUser.role === 'staff'
  const s = task.status

  const actions = []
  if (admin) {
    if (s === 'draft') actions.push({ to: 'pending_acceptance', label: 'publish', primary: true })
    if (s === 'submitted_for_review') actions.push({ to: 'completed', label: 'approve_done', primary: true }, { to: 'in_progress', label: 'send_back', needReason: true })
    if (s === 'completed') actions.push({ to: 'in_progress', label: 'reopen', needReason: true })
    if (s === 'cancelled') actions.push({ to: task.assignee_id ? 'pending_acceptance' : 'draft', label: 'restore', needReason: true })
    if (s === 'waiting_info') actions.push({ to: 'in_progress', label: 'resume' })
    if (s === 'in_progress') actions.push({ to: 'waiting_info', label: 'start_waiting' })
    if (!['completed', 'cancelled'].includes(s)) actions.push({ to: 'cancelled', label: 'cancel_task', needReason: true, danger: true })
  } else if (mine) {
    if (s === 'pending_acceptance') actions.push({ to: 'in_progress', label: 'accept', primary: true })
    if (s === 'in_progress') actions.push({ to: 'submitted_for_review', label: 'submit_done', primary: true }, { to: 'waiting_info', label: 'start_waiting' })
    if (s === 'waiting_info') actions.push({ to: 'in_progress', label: 'resume', primary: true }, { to: 'submitted_for_review', label: 'submit_done' })
  }

  const transition = async (to, reason) => {
    setBusy(true)
    const { error } = await supabase.rpc('hub_task_transition', { p_task: task.id, p_to: to, p_reason: reason || null })
    setBusy(false)
    if (error) { toast(`${t('failed')}: ${errMsg(error)}`, 'error'); return false }
    toast(t('saved')); setAsk(null); load(); onChanged()
    return true
  }

  const postUpdate = async () => {
    if (!note.trim() && !proof) { toast(t('required'), 'error'); return }
    setBusy(true)
    try {
      let proofId = null
      if (proof) proofId = await uploadHubFile(proof, { taskId: task.id, caseId: task.case_id })
      const { error } = await supabase.from('communication_task_updates').insert({
        task_id: task.id, kind: noteKind, content_original: note.trim() || null,
        language: guessLang(note), proof_attachment_id: proofId,
      })
      if (error) throw error
      setNote(''); setProof(null); setNoteKind('progress'); toast(t('saved')); load()
    } catch (e) { toast(`${t('failed')}: ${errMsg(e)}`, 'error') }
    setBusy(false)
  }

  const canPost = (mine && ['in_progress', 'waiting_info'].includes(s)) || (admin && !['completed', 'cancelled', 'draft'].includes(s))
  const handoverForMe = pendingHandover && pendingHandover.to_user === currentUser.id

  return (
    <Modal title={`${task.code}`} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLORS[s]}`}>{t(`st_${s}`)}</span>
          <span className={`text-xs ${PRIORITY_COLORS[task.priority]}`}>{t('priority')}: {t(`pr_${task.priority}`)}</span>
          {isOverdue(task) && <span className="text-xs text-red-600 font-medium">{t('overdue')}</span>}
        </div>

        {handoverForMe && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800 flex items-center gap-2">
            ⇄ {t('for_me')}
            <button onClick={() => { onClose(); onNavigate('hub_handover') }} className="ml-auto text-xs underline">{t('nav_handover')} →</button>
          </div>
        )}

        <BilingualText text={task.title_original} lang={task.original_language} readerLang={lang} translation={tr[`${task.id}:title_original`]} settings={settings} t={t} entityType="task" entityId={task.id} field="title_original" admin={admin} className="font-medium" />
        {task.body_original && <BilingualText text={task.body_original} lang={task.original_language} readerLang={lang} translation={tr[`${task.id}:body_original`]} settings={settings} t={t} entityType="task" entityId={task.id} field="body_original" admin={admin} />}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <Info label={t('assignee')} value={task.assignee_id ? (nameOf[task.assignee_id] || '—') : '—'} />
          <Info label={t('due')} value={fmtDT(task.due_at, lang)} danger={isOverdue(task)} />
          <Info label={t('acknowledged')} value={task.acknowledged_at ? fmtDT(task.acknowledged_at, lang) : '—'} />
          <Info label={t('case')} value={task.case_id ? (caseById[task.case_id]?.case_no || '✓') : t('none')} />
        </div>
        {task.requires_proof && <p className="text-xs text-amber-700">📎 {t('requires_proof')}</p>}
        {task.status_reason && <p className="text-xs text-slate-500">{t('reason')}: {task.status_reason}</p>}

        {source && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
            <p className="text-xs font-medium text-slate-500 mb-2">{PLATFORM_ICON[source.platform]} {t('source_message')} · {fmtDT(source.occurred_at || source.received_at, lang)}</p>
            <BilingualText text={source.message_content} lang={source.original_language} readerLang={lang} translation={tr[`${source.id}:message_content`]} settings={settings} t={t} entityType="message" entityId={source.id} field="message_content" admin={admin} />
          </div>
        )}

        {files.length > 0 && (
          <div>
            <p className="text-xs font-medium text-slate-500 mb-1">{t('file')}</p>
            {files.map(f => (
              <button key={f.id} onClick={() => openHubFile(f.storage_path).catch(e => toast(errMsg(e), 'error'))} className="block text-sm text-teal-600 hover:underline">
                📎 {f.file_name || f.storage_path.split('/').pop()} <span className="text-xs text-slate-400">· {nameOf[f.uploaded_by] || ''} {fmtDT(f.created_at, lang)}</span>
              </button>
            ))}
          </div>
        )}

        <div>
          <p className="text-xs font-medium text-slate-500 mb-2">{t('progress')}</p>
          <div className="space-y-2 border-l-2 border-slate-200 dark:border-slate-700 pl-3">
            <p className="text-xs text-slate-400">{fmtDT(task.created_at, lang)} · {t('created')} · {nameOf[task.created_by] || ''}</p>
            {updates.map(u => (
              <div key={u.id} className="text-sm">
                <p className="text-xs text-slate-400">
                  {fmtDT(u.created_at, lang)} · {u.author_id === currentUser.id ? t('you') : (nameOf[u.author_id] || '—')}
                  {u.kind === 'status_change' && <> · <b>{t(`st_${u.from_status}`)} → {t(`st_${u.to_status}`)}</b></>}
                  {u.kind === 'extension_request' && <> · <b className="text-amber-600">{t('extension')}</b></>}
                  {u.proof_attachment_id && ' · 📎'}
                </p>
                {u.content_original && (
                  <BilingualText text={u.content_original} lang={u.language} readerLang={lang} translation={tr[`${u.id}:content_original`]} settings={settings} t={t} entityType="task_update" entityId={u.id} field="content_original" admin={admin} className="mt-1" />
                )}
              </div>
            ))}
          </div>
        </div>

        {canPost && (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 space-y-2">
            <div className="flex gap-2">
              {['progress', 'extension_request'].map(k => (
                <button key={k} onClick={() => setNoteKind(k)} className={`px-2 py-1 rounded text-xs ${noteKind === k ? 'bg-teal-600 text-white' : 'bg-white dark:bg-slate-900 text-slate-600'}`}>
                  {k === 'progress' ? t('add_progress') : t('extension')}
                </button>
              ))}
            </div>
            <Textarea rows={3} value={note} onChange={setNote} placeholder={t('progress_text')} />
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                📎 {proof ? proof.name : t('attach_proof')}
                <input type="file" accept="image/*,.pdf,.doc,.docx" className="hidden" onChange={e => {
                  const file = e.target.files[0]; e.target.value = ''
                  if (!file) return
                  const bad = checkFile(file); if (bad) { toast(t(bad), 'error'); return }
                  setProof(file)
                }} />
              </label>
              {proof && <button onClick={() => setProof(null)} className="text-xs text-red-500">✕</button>}
              <button disabled={busy} onClick={postUpdate} className="ml-auto px-3 py-1.5 rounded-lg text-sm bg-teal-600 text-white disabled:opacity-50">{t('save')}</button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          {actions.map(a => (
            <button key={a.label} disabled={busy}
              onClick={() => a.needReason ? setAsk(a) : transition(a.to)}
              className={`px-3 py-2 rounded-lg text-sm disabled:opacity-50 ${a.primary ? 'bg-teal-600 text-white hover:bg-teal-700' : a.danger ? 'bg-red-50 text-red-600' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'}`}>
              {t(a.label)}
            </button>
          ))}
          {admin && !['completed', 'cancelled'].includes(s) && (
            <button onClick={() => onEdit(task)} className="px-3 py-2 rounded-lg text-sm bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">{t('edit')}</button>
          )}
          {(mine || admin) && task.assignee_id && ['pending_acceptance', 'in_progress', 'waiting_info'].includes(s) && !pendingHandover && (
            <button onClick={() => setHandover(true)} className="px-3 py-2 rounded-lg text-sm bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">⇄ {t('handover_this')}</button>
          )}
        </div>
      </div>

      {ask && <ReasonModal t={t} title={t(ask.label)} busy={busy} onClose={() => setAsk(null)} onOk={(r) => transition(ask.to, r)} />}
      {handover && (
        <HandoverForm task={task} currentUser={currentUser} directory={directory} t={t} toast={toast}
          onClose={() => setHandover(false)} onSaved={() => { setHandover(false); load(); onChanged() }} />
      )}
    </Modal>
  )
}

function Info({ label, value, danger }) {
  return (
    <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3 py-2">
      <p className="text-[10px] text-slate-400">{label}</p>
      <p className={`text-xs font-medium ${danger ? 'text-red-600' : 'text-slate-700 dark:text-slate-200'}`}>{value}</p>
    </div>
  )
}

export function ReasonModal({ t, title, busy, onClose, onOk }) {
  const [r, setR] = useState('')
  return (
    <Modal title={title} onClose={onClose}>
      <Field label={`${t('reason')} *`}><Textarea rows={3} value={r} onChange={setR} /></Field>
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800">{t('cancel')}</button>
        <button disabled={busy || !r.trim()} onClick={() => onOk(r.trim())} className="px-4 py-2 rounded-lg text-sm bg-teal-600 text-white disabled:opacity-50">{t('save')}</button>
      </div>
    </Modal>
  )
}
