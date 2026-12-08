import { supabase } from './supabase'

// 读取银行户口。Agent 走 agent_bank_accounts()：只返回自己案件的户口，密码类字段不会返回。
// 数据库还没执行 05 时（函数不存在），暂时沿用旧查询，前端可以先上线。
export async function loadBankAccounts(currentUser, { ssmId = null, columns = '*', ascending = true } = {}) {
  if (currentUser?.role === 'agent') {
    const r = await supabase.rpc('agent_bank_accounts', ssmId ? { p_ssm_id: ssmId } : {})
    if (!r.error || r.error.code !== 'PGRST202') return r
  }
  let q = supabase.from('bank_accounts').select(columns)
  if (ssmId) q = q.eq('ssm_id', ssmId)
  return q.order('created_at', { ascending })
}
