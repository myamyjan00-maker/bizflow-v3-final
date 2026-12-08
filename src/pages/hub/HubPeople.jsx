import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Modal, Field, Inp, Sel, Textarea } from '../../components/UI'
import { PLATFORM_ICON, loadDirectory, errMsg } from '../../lib/hub'
import { LANGS } from '../../lib/i18n'

// 联系人档案（只有老板）：同一个人的 WhatsApp 和微信账号归在同一个档案
export default function HubPeople({ hub, toast }) {
  const { t } = hub
  const [contacts, setContacts] = useState([])
  const [accounts, setAccounts] = useState([])
  const [directory, setDirectory] = useState([])
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const [edit, setEdit] = useState(null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    const [{ data: c }, { data: a }, dir] = await Promise.all([
      supabase.from('communication_contacts').select('*').order('code'),
      supabase.from('communication_accounts').select('*').order('created_at'),
      loadDirectory(),
    ])
    setContacts(c || []); setAccounts(a || []); setDirectory(dir); setLoading(false)
  }
  useEffect(() => { load() }, [])

  const shown = contacts.filter(c => (!role || c.role === role)
    && (!q || `${c.code} ${c.name} ${(c.aliases || []).join(' ')} ${accounts.filter(a => a.contact_id === c.id).map(a => a.handle).join(' ')}`.toLowerCase().includes(q.toLowerCase())))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">{t('people_title')}</h1>
          <p className="text-xs text-slate-500">{t('people_sub')}</p>
        </div>
        <button onClick={() => setEdit({})} className="px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700">＋ {t('add')}</button>
      </div>
      <div className="flex gap-2">
        <select value={role} onChange={e => setRole(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
          <option value="">{t('role')}: {t('all')}</option>
          {['agent', 'staff', 'owner', 'other'].map(r => <option key={r} value={r}>{t(`role_${r}`)}</option>)}
        </select>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('search')} className="ml-auto px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs w-56" />
      </div>
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
            <tr>{['code', 'name', 'role', 'pref_lang', 'accounts', 'active'].map(k => <th key={k} className="px-4 py-2 text-left font-medium">{t(k)}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading && <tr><td colSpan={6} className="px-4 py-6 text-slate-400">{t('loading')}</td></tr>}
            {!loading && shown.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-slate-400">{t('empty')}</td></tr>}
            {shown.map(c => (
              <tr key={c.id} onClick={() => setEdit(c)} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer">
                <td className="px-4 py-2 font-mono text-xs">{c.code}</td>
                <td className="px-4 py-2 font-medium text-slate-800 dark:text-slate-100">{c.name}</td>
                <td className="px-4 py-2 text-xs">{t(`role_${c.role}`)}</td>
                <td className="px-4 py-2 text-xs">{LANGS[c.preferred_language] || c.preferred_language}</td>
                <td className="px-4 py-2 text-xs">{accounts.filter(a => a.contact_id === c.id).map(a => <span key={a.id} className="mr-2">{PLATFORM_ICON[a.platform]} {a.handle}</span>)}</td>
                <td className="px-4 py-2 text-xs">{c.is_active ? t('active') : <span className="text-slate-400">{t('inactive')}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && <ContactModal contact={edit} accounts={accounts.filter(a => a.contact_id === edit.id)} directory={directory} t={t} toast={toast}
        onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load() }} />}
    </div>
  )
}

function ContactModal({ contact, accounts, directory, t, toast, onClose, onSaved }) {
  const isNew = !contact.id
  const [f, setF] = useState({
    code: contact.code || '', name: contact.name || '', aliases: (contact.aliases || []).join(', '),
    role: contact.role || 'agent', preferred_language: contact.preferred_language || 'zh',
    staff_user_id: contact.staff_user_id || '', notes: contact.notes || '', is_active: contact.is_active ?? true,
  })
  const [acc, setAcc] = useState(accounts.map(a => ({ ...a })))
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))

  const save = async () => {
    if (!f.code.trim() || !f.name.trim()) { toast(t('required'), 'error'); return }
    setBusy(true)
    try {
      const payload = {
        code: f.code.trim(), name: f.name.trim(),
        aliases: f.aliases.split(/[,，]/).map(s => s.trim()).filter(Boolean),
        role: f.role, preferred_language: f.preferred_language,
        staff_user_id: f.role === 'staff' ? (f.staff_user_id || null) : null,
        notes: f.notes.trim() || null, is_active: f.is_active,
      }
      let id = contact.id
      if (isNew) {
        const { data, error } = await supabase.from('communication_contacts').insert(payload).select('id').single()
        if (error) throw error
        id = data.id
      } else {
        const { error } = await supabase.from('communication_contacts').update(payload).eq('id', id)
        if (error) throw error
      }
      for (const a of acc) {
        if (!a.handle?.trim()) continue
        const row = { contact_id: id, platform: a.platform, handle: a.handle.trim(), display_name: a.display_name || null }
        const { error } = a.id
          ? await supabase.from('communication_accounts').update(row).eq('id', a.id)
          : await supabase.from('communication_accounts').insert(row)
        if (error) throw error
      }
      toast(t('saved')); onSaved()
    } catch (e) { toast(`${t('failed')}: ${errMsg(e)}`, 'error') }
    setBusy(false)
  }

  return (
    <Modal title={isNew ? `${t('add')} ${t('contact')}` : `${f.name} · ${f.code}`} onClose={onClose} wide>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`${t('code')} *`}><Inp value={f.code} onChange={v => set('code', v)} placeholder="AG-001 / ST-001" /></Field>
        <Field label={`${t('name')} *`}><Inp value={f.name} onChange={v => set('name', v)} /></Field>
        <Field label={t('role')}>
          <Sel value={f.role} onChange={v => set('role', v || 'agent')} options={['agent', 'staff', 'owner', 'other'].map(r => ({ value: r, label: t(`role_${r}`) }))} />
        </Field>
        <Field label={t('pref_lang')}>
          <Sel value={f.preferred_language} onChange={v => set('preferred_language', v || 'zh')} options={Object.entries(LANGS).map(([v, l]) => ({ value: v, label: l }))} />
        </Field>
        {f.role === 'staff' && (
          <Field label={t('linked_login')} span2>
            <Sel value={f.staff_user_id} onChange={v => set('staff_user_id', v)} options={directory.filter(d => d.role === 'staff').map(d => ({ value: d.id, label: d.display_name }))} />
          </Field>
        )}
        <Field label={t('aliases')} span2><Inp value={f.aliases} onChange={v => set('aliases', v)} /></Field>
        <Field label={t('notes')} span2><Textarea rows={2} value={f.notes} onChange={v => set('notes', v)} /></Field>
        <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={e => set('is_active', e.target.checked)} /> {t('active')}</label>

        <div className="col-span-2 space-y-2">
          <p className="text-xs font-medium text-slate-500">{t('accounts')}</p>
          {acc.map((a, i) => (
            <div key={a.id || i} className="flex gap-2">
              <select value={a.platform} disabled={!!a.id} onChange={e => setAcc(p => p.map((x, j) => j === i ? { ...x, platform: e.target.value } : x))}
                className="px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                <option value="whatsapp">WhatsApp</option><option value="wechat">WeChat</option>
              </select>
              <div className="flex-1"><Inp value={a.handle} onChange={v => setAcc(p => p.map((x, j) => j === i ? { ...x, handle: v } : x))} placeholder={t('handle')} /></div>
            </div>
          ))}
          <div className="flex gap-2">
            <button onClick={() => setAcc(p => [...p, { platform: 'whatsapp', handle: '' }])} className="px-3 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-slate-800">＋ WhatsApp</button>
            <button onClick={() => setAcc(p => [...p, { platform: 'wechat', handle: '' }])} className="px-3 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-slate-800">＋ WeChat</button>
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800">{t('cancel')}</button>
        <button disabled={busy} onClick={save} className="px-4 py-2 rounded-lg text-sm bg-teal-600 text-white disabled:opacity-50">{t('save')}</button>
      </div>
    </Modal>
  )
}
