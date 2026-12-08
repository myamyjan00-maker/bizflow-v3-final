import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Modal, Field, Inp, Sel, Textarea } from '../../components/UI'
import BilingualText from '../../components/hub/BilingualText'
import TaskForm from '../../components/hub/TaskForm'
import {
  PLATFORM_ICON, checkFile, uploadHubFile, openHubFile, loadDirectory, loadTranslations, translateInBackground, isHubAdmin,
  guessLang, fromLocalInput, fmtDT, errMsg,
} from '../../lib/hub'

// 沟通收件箱（只有老板）：WhatsApp + 微信消息，人工导入，转任务
export default function HubInbox({ currentUser, hub, toast, onNavigate }) {
  const { t, lang, settings } = hub
  const [messages, setMessages] = useState([])
  const [contacts, setContacts] = useState([])
  const [accounts, setAccounts] = useState([])
  const [sources, setSources] = useState([])
  const [cases, setCases] = useState([])
  const [directory, setDirectory] = useState([])
  const [attachments, setAttachments] = useState({})
  const [translations, setTranslations] = useState({})
  const [loading, setLoading] = useState(true)
  const [platform, setPlatform] = useState('all')
  const [status, setStatus] = useState('unprocessed')
  const [who, setWho] = useState('all')
  const [q, setQ] = useState('')
  const [selId, setSelId] = useState(null)
  const [importing, setImporting] = useState(null)   // null | {} | { correctsId }
  const [taskFrom, setTaskFrom] = useState(null)

  const load = async () => {
    setLoading(true)
    const [{ data: m }, { data: c }, { data: s }, { data: cs }, dir, { data: ac }] = await Promise.all([
      supabase.from('communication_messages')
        .select('id, platform, source_id, contact_id, direction, message_content, original_language, occurred_at, received_at, sent_at, case_id, task_id, capture_method, status, corrects_message_id, created_by')
        .order('received_at', { ascending: false }).limit(300),
      supabase.from('communication_contacts').select('id, code, name, role, preferred_language, is_active').order('name'),
      supabase.from('communication_sources').select('id, platform, type, name, contact_id').order('name'),
      supabase.from('cases').select('id, case_no, ssm(ssm_name)').order('created_at', { ascending: false }),
      loadDirectory(),
      supabase.from('communication_accounts').select('id, contact_id, platform, handle'),
    ])
    setAccounts(ac || [])
    const msgs = m || []
    setMessages(msgs); setContacts(c || []); setSources(s || []); setCases(cs || []); setDirectory(dir)
    const ids = msgs.map(x => x.id)
    if (ids.length) {
      const { data: att } = await supabase.from('communication_attachments').select('id, message_id, storage_path, file_name, mime_type').in('message_id', ids)
      const map = {}; (att || []).forEach(a => { (map[a.message_id] ||= []).push(a) })
      setAttachments(map)
      setTranslations(await loadTranslations('message', ids, lang))
    }
    setLoading(false)
  }
  useEffect(() => { load() }, [lang])

  const contactById = useMemo(() => Object.fromEntries(contacts.map(c => [c.id, c])), [contacts])
  const sourceById = useMemo(() => Object.fromEntries(sources.map(s => [s.id, s])), [sources])
  const caseById = useMemo(() => Object.fromEntries(cases.map(c => [c.id, c])), [cases])

  const filtered = messages.filter(m => {
    if (m.direction === 'outbound') return false
    if (platform !== 'all' && m.platform !== platform) return false
    if (status !== 'all' && m.status !== status) return false
    if (who !== 'all' && contactById[m.contact_id]?.role !== who) return false
    if (q) {
      const s = q.toLowerCase()
      const hay = `${m.message_content} ${contactById[m.contact_id]?.name || ''} ${sourceById[m.source_id]?.name || ''}`.toLowerCase()
      if (!hay.includes(s)) return false
    }
    return true
  })
  const sel = messages.find(m => m.id === selId)
  const thread = sel ? messages
    .filter(m => sel.source_id ? m.source_id === sel.source_id : (m.contact_id && m.contact_id === sel.contact_id))
    .sort((a, b) => new Date(a.occurred_at || a.received_at) - new Date(b.occurred_at || b.received_at))
    .slice(-20) : []
  const counts = { unprocessed: messages.filter(m => m.status === 'unprocessed').length }

  const update = async (id, patch) => {
    const { error } = await supabase.from('communication_messages').update(patch).eq('id', id)
    if (error) { toast(`${t('failed')}: ${errMsg(error)}`, 'error'); return }
    toast(t('saved')); load()
  }

  const Chip = ({ active, onClick, children }) => (
    <button onClick={onClick} className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${active ? 'bg-teal-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'}`}>{children}</button>
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">{t('inbox_title')}</h1>
          <p className="text-xs text-slate-500">{t('inbox_sub')}</p>
        </div>
        <button onClick={() => setImporting({})} className="px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700">＋ {t('import_wechat')}</button>
      </div>

      <div className="flex flex-wrap gap-2">
        {['all', 'whatsapp', 'wechat'].map(p => <Chip key={p} active={platform === p} onClick={() => setPlatform(p)}>{p !== 'all' && PLATFORM_ICON[p]} {t(p)}</Chip>)}
        <span className="w-px bg-slate-200 dark:bg-slate-700 mx-1" />
        {['unprocessed', 'tasked', 'archived', 'all'].map(s => (
          <Chip key={s} active={status === s} onClick={() => setStatus(s)}>
            {t(s)}{s === 'unprocessed' && counts.unprocessed > 0 && <span className="ml-1 px-1.5 rounded-full bg-red-500 text-white text-[10px]">{counts.unprocessed}</span>}
          </Chip>
        ))}
        <span className="w-px bg-slate-200 dark:bg-slate-700 mx-1" />
        {[['all', 'all'], ['agent', 'agents'], ['staff', 'staff_group']].map(([v, k]) => <Chip key={v} active={who === v} onClick={() => setWho(v)}>{t(k)}</Chip>)}
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('search')}
          className="ml-auto px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs w-48" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-[70vh] overflow-y-auto">
          {loading && <p className="p-6 text-sm text-slate-400">{t('loading')}</p>}
          {!loading && filtered.length === 0 && <p className="p-6 text-sm text-slate-400">{t('empty')}</p>}
          {filtered.map(m => {
            const c = contactById[m.contact_id]; const s = sourceById[m.source_id]
            return (
              <button key={m.id} onClick={() => setSelId(m.id)}
                className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 ${selId === m.id ? 'bg-teal-50 dark:bg-teal-950/30' : ''}`}>
                <div className="flex items-center gap-2">
                  <span>{PLATFORM_ICON[m.platform]}</span>
                  <span className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">{c?.name || s?.name || '—'}</span>
                  {s?.type === 'group' && <span className="text-[10px] px-1.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">{t('group')}</span>}
                  {c && <span className="text-[10px] text-slate-400">{t(`role_${c.role}`)}</span>}
                  <span className="ml-auto text-[11px] text-slate-400 whitespace-nowrap">{fmtDT(m.occurred_at || m.received_at, lang)}</span>
                </div>
                <p className="text-xs text-slate-500 mt-1 line-clamp-2">{m.message_content}</p>
                <div className="flex gap-2 mt-1 text-[10px] text-slate-400">
                  <span>{m.capture_method === 'api' ? t('api_live') : m.capture_method === 'upload' ? t('upload_import') : t('manual_import')}</span>
                  {m.case_id && <span>· {caseById[m.case_id]?.case_no}</span>}
                  {attachments[m.id]?.length > 0 && <span>· 📎 {attachments[m.id].length}</span>}
                  {m.status === 'tasked' && <span className="text-teal-600">· {t('tasked')}</span>}
                </div>
              </button>
            )
          })}
        </div>

        <div className="lg:col-span-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 min-h-[40vh]">
          {!sel && <p className="text-sm text-slate-400">{t('pick_message')}</p>}
          {sel && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="text-base">{PLATFORM_ICON[sel.platform]}</span>
                <b className="text-sm text-slate-800 dark:text-slate-100">{contactById[sel.contact_id]?.name || sourceById[sel.source_id]?.name}</b>
                {sourceById[sel.source_id] && <span>· {sourceById[sel.source_id].name} ({t(sourceById[sel.source_id].type)})</span>}
                <span>· {fmtDT(sel.occurred_at || sel.received_at, lang)}</span>
                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">
                  {sel.capture_method === 'api' ? t('api_live') : sel.capture_method === 'upload' ? t('upload_import') : t('manual_import')}
                </span>
              </div>
              {sel.corrects_message_id && <p className="text-xs text-purple-600">↺ {t('correction_of')}</p>}
              <BilingualText text={sel.message_content} lang={sel.original_language} readerLang={lang}
                translation={translations[`${sel.id}:message_content`]} settings={settings} t={t}
                entityType="message" entityId={sel.id} field="message_content" admin={isHubAdmin(currentUser)} />
              {attachments[sel.id]?.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-slate-500">{t('file')}</p>
                  {attachments[sel.id].map(a => (
                    <button key={a.id} onClick={() => openHubFile(a.storage_path).catch(e => toast(errMsg(e), 'error'))}
                      className="block text-sm text-teal-600 hover:underline">📎 {a.file_name || a.storage_path.split('/').pop()}</button>
                  ))}
                </div>
              )}
              {thread.length > 1 && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/40 p-3 space-y-2 max-h-72 overflow-y-auto">
                  <p className="text-xs font-medium text-slate-500">{t('thread')}</p>
                  {thread.map(m => (
                    <div key={m.id} className={`flex ${m.direction === 'outbound' ? 'justify-end' : 'justify-start'}`}>
                      <div onClick={() => m.direction !== 'outbound' && setSelId(m.id)}
                        className={`max-w-[85%] rounded-xl px-3 py-2 text-sm whitespace-pre-wrap break-words cursor-pointer ${m.direction === 'outbound' ? 'bg-teal-600 text-white' : m.id === sel.id ? 'bg-white dark:bg-slate-900 ring-2 ring-teal-500' : 'bg-white dark:bg-slate-900'}`}>
                        {m.message_content}
                        <p className={`text-[10px] mt-1 ${m.direction === 'outbound' ? 'text-teal-100' : 'text-slate-400'}`}>
                          {m.direction === 'outbound' && `${t('sent_by_us')} · `}{fmtDT(m.sent_at || m.occurred_at || m.received_at, lang)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <ReplyBox sel={sel} source={sourceById[sel.source_id]} contact={contactById[sel.contact_id]}
                accounts={accounts} t={t} toast={toast} onSent={load} />
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Field label={t('link_case')}>
                  <Sel value={sel.case_id || ''} onChange={v => update(sel.id, { case_id: v || null })}
                    options={cases.map(c => ({ value: c.id, label: `${c.case_no || ''} ${c.ssm?.ssm_name || ''}`.trim() }))} />
                </Field>
                <Field label={t('contact')}>
                  <Sel value={sel.contact_id || ''} onChange={v => update(sel.id, { contact_id: v || null })}
                    options={contacts.map(c => ({ value: c.id, label: `${c.name} (${c.code})` }))} />
                </Field>
              </div>
              <div className="flex flex-wrap gap-2">
                {sel.task_id
                  ? <button onClick={() => onNavigate('hub_tasks', sel.task_id)} className="px-3 py-2 rounded-lg text-sm bg-teal-50 text-teal-700">→ {t('nav_tasks')}</button>
                  : <button onClick={() => setTaskFrom(sel)} className="px-3 py-2 rounded-lg text-sm bg-teal-600 text-white hover:bg-teal-700">{t('to_task')}</button>}
                {sel.status !== 'archived'
                  ? <button onClick={() => update(sel.id, { status: 'archived' })} className="px-3 py-2 rounded-lg text-sm bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">{t('archive')}</button>
                  : <button onClick={() => update(sel.id, { status: sel.task_id ? 'tasked' : 'unprocessed' })} className="px-3 py-2 rounded-lg text-sm bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">{t('unarchive')}</button>}
                {sel.capture_method !== 'api' && (
                  <button onClick={() => setImporting({ correctsId: sel.id, platform: sel.platform, sourceId: sel.source_id, contactId: sel.contact_id })}
                    className="px-3 py-2 rounded-lg text-sm bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">{t('correction')}</button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {importing && (
        <ImportModal init={importing} contacts={contacts} sources={sources} t={t} toast={toast}
          onClose={() => setImporting(null)} onSaved={(id) => { setImporting(null); setStatus('unprocessed'); setSelId(id); load() }} />
      )}
      {taskFrom && (
        <TaskForm sourceMessage={taskFrom} directory={directory} cases={cases} t={t} toast={toast}
          onClose={() => setTaskFrom(null)} onSaved={() => { setTaskFrom(null); load() }} />
      )}
    </div>
  )
}

// 回复：WhatsApp 打开并预填内容（由你按发送）；微信复制内容。两种都记录为我方回复。
function waNumber(handle) {
  const d = (handle || '').replace(/\D/g, '')
  if (!d) return null
  if (d.startsWith('60')) return d
  if (d.startsWith('0')) return `6${d}`
  return d
}

function ReplyBox({ sel, source, contact, accounts, t, toast, onSent }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setText('') }, [sel.id])

  const isGroup = source?.type === 'group'
  const wa = !isGroup && sel.platform === 'whatsapp'
    ? waNumber(accounts.find(a => a.contact_id === sel.contact_id && a.platform === 'whatsapp')?.handle)
    : null

  const record = async () => {
    const { error } = await supabase.from('communication_messages').insert({
      platform: sel.platform, source_id: sel.source_id, contact_id: sel.contact_id,
      direction: 'outbound', message_content: text.trim(), original_language: guessLang(text),
      capture_method: 'manual', sent_at: new Date().toISOString(), status: 'archived', case_id: sel.case_id,
    })
    if (error) throw error
    if (sel.status === 'unprocessed') {
      await supabase.from('communication_messages').update({ status: 'archived' }).eq('id', sel.id)
    }
  }

  const copy = async () => {
    try { await navigator.clipboard.writeText(text.trim()); return true } catch { return false }
  }

  const send = async () => {
    if (!text.trim()) { toast(t('required'), 'error'); return }
    setBusy(true)
    try {
      if (sel.platform === 'whatsapp' && wa) {
        // 先打开窗口再写记录，避免浏览器拦截弹窗
        window.open(`https://wa.me/${wa}?text=${encodeURIComponent(text.trim())}`, '_blank', 'noopener')
        await record()
        toast(t('reply_recorded'))
      } else if (sel.platform === 'whatsapp') {
        // 群组或没有号码：打开 WhatsApp 选择聊天对象（内容已填好），同时复制一份备用
        window.open(`https://wa.me/?text=${encodeURIComponent(text.trim())}`, '_blank', 'noopener')
        await copy()
        await record()
        toast(t('wa_group_sent', { name: source?.name || contact?.name || '' }))
      } else {
        await copy()
        await record()
        toast(sel.platform === 'whatsapp' ? t('no_wa_number') : t('reply_copied'))
      }
      setText(''); onSent()
    } catch (e) { toast(`${t('failed')}: ${errMsg(e)}`, 'error') }
    setBusy(false)
  }

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
      <p className="text-xs font-medium text-slate-500">{t('reply')} · {contact?.name || source?.name || ''}</p>
      <Textarea rows={3} value={text} onChange={setText} placeholder={t('reply_ph')} />
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[11px] text-slate-400 flex-1">{sel.platform === 'whatsapp' ? (wa ? t('wa_hint') : t('wa_group_hint')) : ''}</p>
        <button disabled={busy || !text.trim()} onClick={send}
          className="px-4 py-2 rounded-lg text-sm bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50">
          {sel.platform === 'whatsapp' ? (wa ? `🟢 ${t('send_whatsapp')}` : `🟢 ${t('send_wa_group')}`) : `💬 ${t('copy_wechat')}`}
        </button>
      </div>
    </div>
  )
}

// 人工导入：选平台 / 聊天来源 / 联系人，贴原文，可附图片或 PDF
function ImportModal({ init, contacts, sources, t, toast, onClose, onSaved }) {
  const [f, setF] = useState({
    platform: init.platform || 'wechat', source_id: init.sourceId || '', contact_id: init.contactId || '',
    text: '', occurred_at: '', newSource: false, source_name: '', source_type: 'direct',
  })
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const platformSources = sources.filter(s => s.platform === f.platform)

  const pickFiles = (list) => {
    const ok = []
    for (const file of list) {
      const bad = checkFile(file)
      if (bad) { toast(`${file.name}: ${t(bad)}`, 'error'); continue }
      ok.push(file)
    }
    setFiles(p => [...p, ...ok])
  }

  const save = async () => {
    if (!f.text.trim() && files.length === 0) { toast(t('required'), 'error'); return }
    if (f.newSource && !f.source_name.trim()) { toast(t('required'), 'error'); return }
    setBusy(true)
    try {
      let sourceId = f.source_id || null
      if (f.newSource) {
        const { data, error } = await supabase.from('communication_sources').insert({
          platform: f.platform, type: f.source_type, name: f.source_name.trim(),
          contact_id: f.source_type === 'direct' ? (f.contact_id || null) : null,
        }).select('id').single()
        if (error) throw error
        sourceId = data.id
      }
      const text = f.text.trim() || `[${files.map(x => x.name).join(', ')}]`
      const { data: msg, error } = await supabase.from('communication_messages').insert({
        platform: f.platform, source_id: sourceId, contact_id: f.contact_id || null,
        direction: 'inbound', message_content: text, original_language: guessLang(f.text),
        occurred_at: fromLocalInput(f.occurred_at), capture_method: f.text.trim() ? 'manual' : 'upload',
        corrects_message_id: init.correctsId || null,
      }).select('id').single()
      if (error) throw error
      for (const file of files) {
        await uploadHubFile(file, { messageId: msg.id })
      }
      translateInBackground('message', msg.id)
      if (sourceId) await supabase.from('communication_sources').update({ last_message_at: new Date().toISOString() }).eq('id', sourceId)
      toast(t('saved'))
      onSaved(msg.id)
    } catch (e) { toast(`${t('failed')}: ${errMsg(e)}`, 'error') }
    setBusy(false)
  }

  return (
    <Modal title={init.correctsId ? t('correction') : t('import_message')} onClose={onClose} wide>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('platform')}>
          <Sel value={f.platform} onChange={v => { set('platform', v || 'wechat'); set('source_id', '') }}
            options={[{ value: 'wechat', label: t('wechat') }, { value: 'whatsapp', label: t('whatsapp') }]} />
        </Field>
        <Field label={t('contact')}>
          <Sel value={f.contact_id} onChange={v => set('contact_id', v)} options={contacts.filter(c => c.is_active).map(c => ({ value: c.id, label: `${c.name} (${c.code})` }))} />
        </Field>
        {!f.newSource ? (
          <Field label={t('source')} span2>
            <div className="flex gap-2">
              <div className="flex-1">
                <Sel value={f.source_id} onChange={v => set('source_id', v)} options={platformSources.map(s => ({ value: s.id, label: `${s.name} · ${t(s.type)}` }))} />
              </div>
              <button onClick={() => set('newSource', true)} className="px-3 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 whitespace-nowrap">＋ {t('new_source')}</button>
            </div>
          </Field>
        ) : (
          <>
            <Field label={t('source_name')}><Inp value={f.source_name} onChange={v => set('source_name', v)} /></Field>
            <Field label={`${t('direct')} / ${t('group')}`}>
              <Sel value={f.source_type} onChange={v => set('source_type', v || 'direct')} options={[{ value: 'direct', label: t('direct') }, { value: 'group', label: t('group') }]} />
            </Field>
          </>
        )}
        <Field label={t('message_text')} span2><Textarea rows={6} value={f.text} onChange={v => set('text', v)} /></Field>
        <Field label={t('occurred_at')}><Inp type="datetime-local" value={f.occurred_at} onChange={v => set('occurred_at', v)} /></Field>
        <Field label={t('attach_files')}>
          <input type="file" multiple accept="image/*,.pdf,.doc,.docx" onChange={e => { pickFiles([...e.target.files]); e.target.value = '' }} className="text-xs" />
        </Field>
        {files.length > 0 && (
          <div className="col-span-2 flex flex-wrap gap-2">
            {files.map((x, i) => (
              <span key={i} className="text-xs px-2 py-1 rounded bg-slate-100 dark:bg-slate-800">
                📎 {x.name} <button onClick={() => setFiles(p => p.filter((_, j) => j !== i))} className="ml-1 text-red-500">✕</button>
              </span>
            ))}
          </div>
        )}
        <p className="col-span-2 text-xs text-slate-400">🔒 {t('manual_import')}：内容会标注为人工导入，原文保存后不能修改，更正请用「{t('correction')}」。</p>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800">{t('cancel')}</button>
        <button disabled={busy} onClick={save} className="px-4 py-2 rounded-lg text-sm bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50">{t('save')}</button>
      </div>
    </Modal>
  )
}
