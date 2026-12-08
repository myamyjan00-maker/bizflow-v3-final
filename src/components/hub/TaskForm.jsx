import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Modal, Field, Inp, Sel, Textarea } from '../UI'
import { guessLang, toLocalInput, fromLocalInput, errMsg, translateInBackground } from '../../lib/hub'

// 新建 / 编辑任务（只有老板）。新任务一律是草稿；「保存并发布」会再走状态机发布。
export default function TaskForm({ task, sourceMessage, directory, cases, t, toast, onClose, onSaved }) {
  const staff = directory.filter(d => d.role === 'staff')
  const [f, setF] = useState(() => task ? {
    title_original: task.title_original, body_original: task.body_original || '', assignee_id: task.assignee_id || '',
    due_at: toLocalInput(task.due_at), priority: task.priority, case_id: task.case_id || '', requires_proof: task.requires_proof,
  } : {
    title_original: '', body_original: sourceMessage?.message_content || '', assignee_id: '',
    due_at: '', priority: 'normal', case_id: sourceMessage?.case_id || '', requires_proof: false,
  })
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const canPublish = !task || task.status === 'draft'

  const save = async (publish) => {
    if (!f.title_original.trim()) { toast(t('required'), 'error'); return }
    if (publish && !f.assignee_id) { toast(t('need_assignee'), 'error'); return }
    setBusy(true)
    try {
      const payload = {
        title_original: f.title_original.trim(),
        body_original: f.body_original.trim() || null,
        original_language: guessLang(`${f.title_original} ${f.body_original}`),
        assignee_id: f.assignee_id || null,
        due_at: fromLocalInput(f.due_at),
        priority: f.priority,
        case_id: f.case_id || null,
        requires_proof: f.requires_proof,
      }
      let id = task?.id
      if (task) {
        const { error } = await supabase.from('communication_tasks').update(payload).eq('id', task.id)
        if (error) throw error
      } else {
        const { data, error } = await supabase.from('communication_tasks')
          .insert({ ...payload, source_message_id: sourceMessage?.id || null }).select('id').single()
        if (error) throw error
        id = data.id
        if (sourceMessage) {
          await supabase.from('communication_messages').update({ status: 'tasked', task_id: id }).eq('id', sourceMessage.id)
        }
      }
      translateInBackground('task', id)
      if (publish) {
        const { error } = await supabase.rpc('hub_task_transition', { p_task: id, p_to: 'pending_acceptance', p_reason: null })
        if (error) throw error
      }
      toast(t('saved'))
      onSaved(id)
    } catch (e) { toast(`${t('failed')}: ${errMsg(e)}`, 'error') }
    setBusy(false)
  }

  return (
    <Modal title={task ? `${t('edit')} · ${task.code}` : t('new_task')} onClose={onClose} wide>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`${t('title')} *`} span2><Inp value={f.title_original} onChange={v => set('title_original', v)} /></Field>
        <Field label={t('details')} span2><Textarea rows={5} value={f.body_original} onChange={v => set('body_original', v)} /></Field>
        <Field label={t('assignee')}>
          <Sel value={f.assignee_id} onChange={v => set('assignee_id', v)} options={staff.map(s => ({ value: s.id, label: s.display_name }))} />
        </Field>
        <Field label={t('due')}><Inp type="datetime-local" value={f.due_at} onChange={v => set('due_at', v)} /></Field>
        <Field label={t('priority')}>
          <Sel value={f.priority} onChange={v => set('priority', v || 'normal')}
            options={['low', 'normal', 'high', 'urgent'].map(p => ({ value: p, label: t(`pr_${p}`) }))} />
        </Field>
        <Field label={t('case')}>
          <Sel value={f.case_id} onChange={v => set('case_id', v)}
            options={cases.map(c => ({ value: c.id, label: `${c.case_no || ''} ${c.ssm?.ssm_name || ''}`.trim() }))} />
        </Field>
        <label className="col-span-2 flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
          <input type="checkbox" checked={f.requires_proof} onChange={e => set('requires_proof', e.target.checked)} />
          {t('requires_proof')}
        </label>
        {staff.length === 0 && (
          <p className="col-span-2 text-xs text-amber-600">还没有员工账号：先到「设置」新增角色为「员工」的账号，才能指派任务。</p>
        )}
        <p className="col-span-2 text-xs text-slate-400">{t('draft_hint')}</p>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800">{t('cancel')}</button>
        <button disabled={busy} onClick={() => save(false)} className="px-4 py-2 rounded-lg text-sm bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 disabled:opacity-50">{t('save')}</button>
        {canPublish && (
          <button disabled={busy} onClick={() => save(true)} className="px-4 py-2 rounded-lg text-sm bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50">
            {t('save')} + {t('publish')}
          </button>
        )}
      </div>
    </Modal>
  )
}
