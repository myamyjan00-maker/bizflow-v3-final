import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { BANKS } from '../lib/constants'
import { Modal, Field, Inp, Sel } from '../components/UI'
import PayerSelect from '../components/PayerSelect'

const money = n => Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const todayStr = () => new Date().toISOString().slice(0, 10)

// 个人户口：帮顾客注册个人银行户口。顾客每个户口给 RM500（默认），我抽 RM150（默认），
// 剩下的付给别人（payee）。金额每笔都可以改。
export default function PersonalAccounts({ currentUser, toast }) {
  const [rows, setRows] = useState([])
  const [entries, setEntries] = useState([])
  const [ledger, setLedger] = useState(null) // account id
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState(null) // { item }
  const [search, setSearch] = useState('')
  const [fMonth, setFMonth] = useState('全部')
  const [fStatus, setFStatus] = useState('全部')
  const canEdit = ['super_admin', 'admin'].includes(currentUser.role)

  useEffect(() => { load() }, [])
  const load = async () => {
    setLoading(true)
    const [{ data, error }, { data: en }] = await Promise.all([
      supabase.from('personal_accounts').select('*').order('open_date', { ascending: false, nullsFirst: true }).order('created_at', { ascending: false }),
      supabase.from('personal_account_entries').select('*').order('entry_date', { ascending: true }).order('created_at', { ascending: true }),
    ])
    if (error) toast('读取失败：' + error.message, 'error')
    setRows(data || [])
    setEntries(en || [])
    setLoading(false)
  }

  // 每个户口：我抽（已抽 / 余额）、付给公司（应付 / 已付 / 余额），都从记账记录算出来
  const all = useMemo(() => rows.map(r => {
    const mine = entries.filter(e => e.account_id === r.id && e.kind === 'my_share')
    const comp = entries.filter(e => e.account_id === r.id && e.kind === 'company')
    const taken = mine.reduce((s, e) => s + Number(e.amount), 0)
    const paidCo = comp.reduce((s, e) => s + Number(e.amount), 0)
    const payout = Number(r.charge_amount || 0) - Number(r.my_share || 0)
    return { ...r, payout, taken, shareBal: Number(r.my_share || 0) - taken, paidCo, coBal: payout - paidCo,
      lastTake: mine.length ? mine[mine.length - 1].entry_date : null, lastPay: comp.length ? comp[comp.length - 1].entry_date : null }
  }), [rows, entries])
  const months = useMemo(() => ['全部', ...Array.from(new Set(all.map(r => r.open_date?.slice(0, 7)).filter(Boolean))).sort().reverse()], [all])

  const list = all.filter(r => {
    if (fMonth !== '全部' && r.open_date?.slice(0, 7) !== fMonth) return false
    if (fStatus === '未收款' && r.received_date) return false
    if (fStatus === '我还没抽' && r.shareBal <= 0) return false
    if (fStatus === '未付公司' && r.coBal <= 0) return false
    if (search) {
      const q = search.toLowerCase()
      if (![r.holder_name, r.holder_ic, r.account_no, r.bank_name, r.payee, r.phone].some(v => (v || '').toLowerCase().includes(q))) return false
    }
    return true
  })

  const sum = (arr, f) => arr.reduce((s, r) => s + f(r), 0)
  const received = sum(list.filter(r => r.received_date), r => Number(r.charge_amount))
  const notReceived = sum(list.filter(r => !r.received_date), r => Number(r.charge_amount))
  const myTotal = sum(list, r => Number(r.my_share))
  const myTaken = sum(list, r => r.taken)
  const myBal = sum(list, r => r.shareBal)
  const coPaid = sum(list, r => r.paidCo)
  const payoutDue = sum(list, r => r.coBal)

  const remove = async (r) => {
    if (!confirm(`删除 ${r.holder_name} 的 ${r.bank_name} 个人户口记录？`)) return
    const { error } = await supabase.from('personal_accounts').delete().eq('id', r.id)
    if (error) { toast('删除失败：' + error.message, 'error'); return }
    load()
  }

  const exportCsv = () => {
    const head = ['开户日期', '姓名', 'IC', '电话', '银行', '账号', '顾客付', '我抽', '已抽', '我抽余额', '应付公司', '已付公司', '还欠公司', '付给', '顾客付款日期', '备注']
    const body = list.map(r => [r.open_date, r.holder_name, r.holder_ic, r.phone, r.bank_name, r.account_no, r.charge_amount, r.my_share, r.taken, r.shareBal, r.payout, r.paidCo, r.coBal, r.payee, r.received_date, r.note])
    const csv = [head, ...body].map(l => l.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `个人户口_${todayStr()}.csv`
    a.click()
  }

  const Tile = ({ label, value, cls = 'text-slate-900 dark:text-white' }) => (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4">
      <p className={`text-xl font-black ${cls}`}>{value}</p>
      <p className="text-xs text-slate-500 mt-1">{label}</p>
    </div>
  )

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white">个人户口</h1>
          <p className="text-sm text-slate-500">帮顾客注册个人银行户口 · 默认顾客付 RM500，我抽 RM150</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportCsv} className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600">导出 CSV</button>
          {canEdit && <button onClick={() => setModal({ item: null })} className="px-4 py-2 text-sm font-bold rounded-xl bg-teal-600 hover:bg-teal-700 text-white">＋ 新增个人户口</button>}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Tile label="户口数量" value={list.length} />
        <Tile label="已收顾客款" value={`RM ${money(received)}`} cls="text-emerald-600" />
        <Tile label="顾客未付" value={`RM ${money(notReceived)}`} cls={notReceived > 0 ? 'text-red-600' : undefined} />
        <Tile label={`我抽 RM ${money(myTotal)} · 已抽 RM ${money(myTaken)}`} value={`余额 RM ${money(myBal)}`} cls={myBal > 0 ? 'text-teal-600' : undefined} />
        <Tile label={`付公司：已付 RM ${money(coPaid)}`} value={`还欠 RM ${money(payoutDue)}`} cls={payoutDue > 0 ? 'text-amber-600' : undefined} />
      </div>

      <div className="flex gap-2 flex-wrap">
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索 姓名 / IC / 账号 / 银行 / 付给谁"
          className="flex-1 min-w-[220px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500" />
        <select value={fMonth} onChange={e => setFMonth(e.target.value)} className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
          {months.map(m => <option key={m}>{m}</option>)}
        </select>
        <select value={fStatus} onChange={e => setFStatus(e.target.value)} className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
          {['全部', '未收款', '我还没抽', '未付公司'].map(m => <option key={m}>{m}</option>)}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800">
              {['开户日期', '姓名', '银行 / 账号', '顾客付', '我抽 (已抽 / 余额)', '付公司 (已付 / 还欠)', '状态', ''].map(h => (
                <th key={h} className="px-4 py-2.5 text-left text-[11px] font-semibold text-slate-500 whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={8} className="px-4 py-10 text-center text-xs text-slate-400">读取中…</td></tr>}
            {!loading && list.length === 0 && <tr><td colSpan={8} className="px-4 py-10 text-center text-xs text-slate-400">还没有记录</td></tr>}
            {list.map(r => (
              <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{r.open_date || <span className="text-amber-600 text-xs">未开户</span>}</td>
                <td className="px-4 py-2.5"><p className="font-medium text-slate-800 dark:text-slate-100">{r.holder_name}</p><p className="text-[11px] text-slate-400">{r.holder_ic || ''}{r.phone ? ` · ${r.phone}` : ''}</p></td>
                <td className="px-4 py-2.5"><p className="text-slate-700 dark:text-slate-200">{r.bank_name}</p><p className="text-[11px] text-slate-400 font-mono">{r.account_no || '—'}</p></td>
                <td className="px-4 py-2.5 whitespace-nowrap">{money(r.charge_amount)}</td>
                <td className="px-4 py-2.5 whitespace-nowrap text-xs">
                  <p className="font-semibold text-teal-600 text-sm">{money(r.my_share)}</p>
                  <p className="text-slate-500">已抽 {money(r.taken)}{r.lastTake ? ` (${r.lastTake})` : ''}</p>
                  <p className={r.shareBal > 0 ? 'text-amber-600' : 'text-emerald-600'}>余额 {money(r.shareBal)}</p>
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap text-xs">
                  <p className="text-sm text-slate-800 dark:text-slate-100">{money(r.payout)} <span className="text-[11px] text-slate-400">{r.payee ? `→ ${r.payee}` : ''}</span></p>
                  <p className="text-slate-500">已付 {money(r.paidCo)}{r.lastPay ? ` (${r.lastPay})` : ''}</p>
                  <p className={r.coBal > 0 ? 'text-amber-600' : 'text-emerald-600'}>还欠 {money(r.coBal)}</p>
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap text-[11px]">
                  <p className={r.received_date ? 'text-emerald-600' : 'text-red-500'}>{r.received_date ? `顾客已付 ${r.received_date}` : '顾客未付'}</p>
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap text-right">
                  {canEdit && <>
                    <button onClick={() => setLedger(r.id)} className="text-xs font-semibold text-teal-600 hover:text-teal-700 mr-3">记账</button>
                    <button onClick={() => setModal({ item: r })} className="text-xs text-slate-500 hover:text-slate-700 mr-3">编辑</button>
                    <button onClick={() => remove(r)} className="text-xs text-red-500 hover:text-red-600">删除</button>
                  </>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {ledger && <LedgerModal row={all.find(r => r.id === ledger)} entries={entries.filter(e => e.account_id === ledger)} currentUser={currentUser} toast={toast} onClose={() => setLedger(null)} onChanged={load} />}
      {modal && <PersonalModal item={modal.item} currentUser={currentUser} toast={toast} onClose={() => setModal(null)} onSaved={() => { setModal(null); load() }} />}
    </div>
  )
}

function PersonalModal({ item, currentUser, toast, onClose, onSaved }) {
  const [f, setF] = useState({
    holder_name: item?.holder_name || '', holder_ic: item?.holder_ic || '', phone: item?.phone || '',
    bank_name: item?.bank_name || '', account_no: item?.account_no || '', open_date: item?.open_date || todayStr(),
    charge_amount: item?.charge_amount ?? 500, my_share: item?.my_share ?? 150,
    received_date: item?.received_date || '', payee: item?.payee || '', note: item?.note || '',
  })
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const [busy, setBusy] = useState(false)
  const payout = (Number(f.charge_amount) || 0) - (Number(f.my_share) || 0)

  const save = async () => {
    if (!f.holder_name.trim()) { toast('请填姓名', 'error'); return }
    if (!f.bank_name) { toast('请选银行', 'error'); return }
    if (payout < 0) { toast('我抽的不能比顾客付的多', 'error'); return }
    setBusy(true)
    const payload = {
      holder_name: f.holder_name.trim(), holder_ic: f.holder_ic.replace(/\D/g, '') || null, phone: f.phone || null,
      bank_name: f.bank_name, account_no: f.account_no || null, open_date: f.open_date || null,
      charge_amount: Number(f.charge_amount) || 0, my_share: Number(f.my_share) || 0,
      received_date: f.received_date || null, payee: f.payee || null, note: f.note || null,
      updated_at: new Date(),
    }
    const { error } = item
      ? await supabase.from('personal_accounts').update(payload).eq('id', item.id)
      : await supabase.from('personal_accounts').insert({ ...payload, created_by: currentUser.id })
    setBusy(false)
    if (error) { toast('保存失败：' + error.message, 'error'); return }
    onSaved()
  }

  return (
    <Modal title={item ? '编辑个人户口' : '新增个人户口'} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="姓名 *"><Inp value={f.holder_name} onChange={v => set('holder_name', v)} /></Field>
        <Field label="IC"><Inp value={f.holder_ic} onChange={v => set('holder_ic', v)} /></Field>
        <Field label="电话"><Inp value={f.phone} onChange={v => set('phone', v)} /></Field>
        <Field label="银行 *"><Sel value={f.bank_name} onChange={v => set('bank_name', v)} options={BANKS} /></Field>
        <Field label="账号"><Inp value={f.account_no} onChange={v => set('account_no', v)} /></Field>
        <Field label="开户日期"><Inp type="date" value={f.open_date} onChange={v => set('open_date', v)} /></Field>
        <Field label="顾客付 (RM)"><Inp type="number" value={f.charge_amount} onChange={v => set('charge_amount', v)} /></Field>
        <Field label="我抽 (RM)"><Inp type="number" value={f.my_share} onChange={v => set('my_share', v)} /></Field>
        <div className="col-span-2 rounded-xl bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
          剩下要付出：<b className={payout < 0 ? 'text-red-600' : 'text-slate-900 dark:text-white'}>RM {money(payout)}</b>
        </div>
        <Field label="顾客付款日期"><Inp type="date" value={f.received_date} onChange={v => set('received_date', v)} /></Field>
        <Field label="剩下的付给谁（公司）"><PayerSelect value={f.payee} onChange={v => set('payee', v)} /></Field>
        <Field label="备注"><Inp value={f.note} onChange={v => set('note', v)} placeholder="（可选）" /></Field>
      </div>
      <div className="flex gap-2 justify-end pt-4 mt-4 border-t border-slate-200">
        <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100">取消</button>
        <button onClick={save} disabled={busy} className="px-5 py-2 rounded-xl text-sm font-bold bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-50">{busy ? '保存中...' : '保存'}</button>
      </div>
    </Modal>
  )
}

// 记账：我抽了多少、几时抽的；付给公司多少、几时付的。可以分几次。
function LedgerModal({ row, entries, currentUser, toast, onClose, onChanged }) {
  const [kind, setKind] = useState('my_share')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayStr())
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  if (!row) return null
  const bal = kind === 'my_share' ? row.shareBal : row.coBal

  const add = async () => {
    if (!(Number(amount) > 0)) { toast('请填金额', 'error'); return }
    if (Number(amount) > bal + 0.001 && !confirm(`金额比余额 RM ${money(bal)} 多，还是要记吗？`)) return
    setBusy(true)
    const { error } = await supabase.from('personal_account_entries').insert({ account_id: row.id, kind, amount: Number(amount), entry_date: date, note: note || null, created_by: currentUser.id })
    setBusy(false)
    if (error) { toast('保存失败：' + error.message, 'error'); return }
    setAmount(''); setNote(''); onChanged()
  }
  const del = async (e) => {
    if (!confirm('删除这笔记录？')) return
    const { error } = await supabase.from('personal_account_entries').delete().eq('id', e.id)
    if (error) { toast('删除失败：' + error.message, 'error'); return }
    onChanged()
  }
  const block = (k, title, total, done, balance) => (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
      <div className="flex items-center justify-between text-sm">
        <b>{title}</b>
        <span className="text-xs text-slate-500">应 {money(total)} · 已 {money(done)} · <b className={balance > 0 ? 'text-amber-600' : 'text-emerald-600'}>余额 {money(balance)}</b></span>
      </div>
      <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
        {entries.filter(e => e.kind === k).map(e => (
          <div key={e.id} className="flex items-center justify-between py-1.5 text-xs">
            <span className="text-slate-500">{e.entry_date}{e.note ? ` · ${e.note}` : ''}</span>
            <span><b>{money(e.amount)}</b> <button onClick={() => del(e)} className="ml-2 text-red-400 hover:text-red-600">删除</button></span>
          </div>
        ))}
        {entries.filter(e => e.kind === k).length === 0 && <p className="py-1.5 text-xs text-slate-400">还没有记录</p>}
      </div>
    </div>
  )

  return (
    <Modal title={`记账 · ${row.holder_name} · ${row.bank_name}`} onClose={onClose}>
      <div className="space-y-3">
        {block('my_share', '我抽', Number(row.my_share), row.taken, row.shareBal)}
        {block('company', `付给公司${row.payee ? '（' + row.payee + '）' : ''}`, row.payout, row.paidCo, row.coBal)}
        <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200 dark:border-slate-700">
          <Field label="记哪一项" span2><Sel value={kind} onChange={setKind} options={[{ value: 'my_share', label: '我抽了（我拿走）' }, { value: 'company', label: '付给公司' }]} /></Field>
          <Field label={`金额 (RM)，余额 ${money(bal)}`}><Inp type="number" value={amount} onChange={setAmount} /></Field>
          <Field label="日期"><Inp type="date" value={date} onChange={setDate} /></Field>
          <Field label="备注" span2><Inp value={note} onChange={setNote} placeholder="（可选）" /></Field>
        </div>
        <div className="flex gap-2 justify-end">
          <button onClick={() => setAmount(String(Math.max(bal, 0)))} className="px-3 py-2 rounded-xl text-xs text-slate-600 hover:bg-slate-100">填入余额</button>
          <button onClick={add} disabled={busy} className="px-5 py-2 rounded-xl text-sm font-bold bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-50">{busy ? '保存中...' : '＋ 记一笔'}</button>
        </div>
      </div>
    </Modal>
  )
}
