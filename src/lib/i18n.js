import { useEffect, useState, useCallback } from 'react'
import { supabase } from './supabase'

// Communication Hub 界面文字：中文 / Bahasa Melayu / English
// 旧页面仍是中文；Hub 页面按每个人的「界面语言」显示。
export const LANGS = { zh: '中文', ms: 'Bahasa Melayu', en: 'English' }
export const LANG_SHORT = { zh: 'ZH', ms: 'BM', en: 'EN', ta: 'TA', mixed: 'MIX', unknown: '?' }

const D = {
  // 导航
  nav_inbox:        { zh: '沟通收件箱', ms: 'Peti Masuk', en: 'Inbox' },
  nav_tasks:        { zh: '任务中心', ms: 'Pusat Tugasan', en: 'Tasks' },
  nav_handover:     { zh: '工作交接', ms: 'Serahan Kerja', en: 'Handover' },
  nav_people:       { zh: '联系人', ms: 'Kenalan', en: 'Contacts' },
  nav_language:     { zh: '语言设置', ms: 'Tetapan Bahasa', en: 'Language' },

  // 通用
  save:             { zh: '保存', ms: 'Simpan', en: 'Save' },
  cancel:           { zh: '取消', ms: 'Batal', en: 'Cancel' },
  close:            { zh: '关闭', ms: 'Tutup', en: 'Close' },
  add:              { zh: '新增', ms: 'Tambah', en: 'Add' },
  edit:             { zh: '编辑', ms: 'Sunting', en: 'Edit' },
  search:           { zh: '搜索', ms: 'Cari', en: 'Search' },
  loading:          { zh: '加载中…', ms: 'Memuatkan…', en: 'Loading…' },
  empty:            { zh: '暂无资料', ms: 'Tiada rekod', en: 'Nothing here' },
  saved:            { zh: '已保存', ms: 'Disimpan', en: 'Saved' },
  failed:           { zh: '操作失败', ms: 'Gagal', en: 'Failed' },
  required:         { zh: '请填写必填项', ms: 'Sila isi ruangan wajib', en: 'Please fill in required fields' },
  reason:           { zh: '原因', ms: 'Sebab', en: 'Reason' },
  reason_required:  { zh: '请填写原因', ms: 'Sila nyatakan sebab', en: 'Please give a reason' },
  original:         { zh: '原文', ms: 'Teks asal', en: 'Original' },
  translation:      { zh: '译文', ms: 'Terjemahan', en: 'Translation' },
  ai_translated:    { zh: 'AI 已翻译', ms: 'Diterjemah AI', en: 'AI translated' },
  needs_review:     { zh: '需人工核对', ms: 'Perlu semakan', en: 'Needs review' },
  reviewed_by:      { zh: '已审核', ms: 'Disemak', en: 'Reviewed' },
  show_original:    { zh: '显示原文', ms: 'Tunjuk teks asal', en: 'Show original' },
  copy:             { zh: '复制', ms: 'Salin', en: 'Copy' },
  copied:           { zh: '已复制', ms: 'Disalin', en: 'Copied' },
  translate:        { zh: '翻译', ms: 'Terjemah', en: 'Translate' },
  translating:      { zh: '翻译中…', ms: 'Sedang menterjemah…', en: 'Translating…' },
  retranslate:      { zh: '重新翻译', ms: 'Terjemah semula', en: 'Re-translate' },
  approve_tr:       { zh: '审核通过', ms: 'Luluskan', en: 'Approve' },
  edit_tr:          { zh: '修改译文', ms: 'Ubah terjemahan', en: 'Edit translation' },
  tr_unavailable:   { zh: '翻译服务未开通', ms: 'Terjemahan belum diaktifkan', en: 'Translation not set up' },
  tr_failed:        { zh: '翻译失败', ms: 'Terjemahan gagal', en: 'Translation failed' },
  tr_numbers_warn:  { zh: '号码或金额可能有变，请对照原文', ms: 'Nombor/amaun mungkin berubah, semak teks asal', en: 'Numbers may differ — check the original' },
  file:             { zh: '附件', ms: 'Lampiran', en: 'Attachment' },
  open_file:        { zh: '打开', ms: 'Buka', en: 'Open' },
  case:             { zh: '关联案件', ms: 'Kes', en: 'Case' },
  none:             { zh: '无', ms: 'Tiada', en: 'None' },
  you:              { zh: '你', ms: 'Anda', en: 'You' },

  // 平台与来源
  all:              { zh: '全部', ms: 'Semua', en: 'All' },
  whatsapp:         { zh: 'WhatsApp', ms: 'WhatsApp', en: 'WhatsApp' },
  wechat:           { zh: '微信', ms: 'WeChat', en: 'WeChat' },
  internal:         { zh: '内部', ms: 'Dalaman', en: 'Internal' },
  direct:           { zh: '一对一', ms: 'Peribadi', en: 'Direct' },
  group:            { zh: '群组', ms: 'Kumpulan', en: 'Group' },
  manual_import:    { zh: '人工导入', ms: 'Import manual', en: 'Manual import' },
  upload_import:    { zh: '上传导入', ms: 'Import muat naik', en: 'Uploaded' },
  api_live:         { zh: 'API 接收', ms: 'Diterima API', en: 'Received via API' },

  // 收件箱
  inbox_title:      { zh: '沟通收件箱', ms: 'Peti Masuk', en: 'Communication Inbox' },
  inbox_sub:        { zh: 'WhatsApp 与微信的工作信息，转成任务后可追踪', ms: 'Mesej kerja WhatsApp & WeChat', en: 'Work messages from WhatsApp & WeChat' },
  unprocessed:      { zh: '未处理', ms: 'Belum diproses', en: 'Unprocessed' },
  tasked:           { zh: '已转任务', ms: 'Jadi tugasan', en: 'Tasked' },
  archived:         { zh: '已归档', ms: 'Diarkib', en: 'Archived' },
  agents:           { zh: 'Agent', ms: 'Ejen', en: 'Agents' },
  staff_group:      { zh: '员工', ms: 'Kakitangan', en: 'Staff' },
  import_wechat:    { zh: '导入微信消息', ms: 'Import mesej WeChat', en: 'Import WeChat message' },
  import_message:   { zh: '导入消息', ms: 'Import mesej', en: 'Import message' },
  platform:         { zh: '平台', ms: 'Platform', en: 'Platform' },
  source:           { zh: '聊天来源', ms: 'Sumber', en: 'Chat' },
  new_source:       { zh: '新建聊天来源', ms: 'Sumber baharu', en: 'New chat' },
  source_name:      { zh: '聊天名称（联系人或群名）', ms: 'Nama sumber', en: 'Chat name' },
  contact:          { zh: '联系人', ms: 'Kenalan', en: 'Contact' },
  message_text:     { zh: '消息内容（贴上原文）', ms: 'Kandungan mesej', en: 'Message text' },
  occurred_at:      { zh: '发生时间（可选）', ms: 'Masa berlaku (pilihan)', en: 'When it happened (optional)' },
  attach_files:     { zh: '附件（图片 / PDF，单个最大 10MB）', ms: 'Lampiran (gambar / PDF, maks 10MB)', en: 'Attachments (image / PDF, max 10MB)' },
  to_task:          { zh: '转成任务', ms: 'Jadikan tugasan', en: 'Make task' },
  archive:          { zh: '归档', ms: 'Arkib', en: 'Archive' },
  unarchive:        { zh: '取消归档', ms: 'Nyaharkib', en: 'Unarchive' },
  link_case:        { zh: '关联案件', ms: 'Pautkan kes', en: 'Link case' },
  correction:       { zh: '新增更正', ms: 'Tambah pembetulan', en: 'Add correction' },
  correction_of:    { zh: '更正了上一条消息', ms: 'Membetulkan mesej sebelum ini', en: 'Corrects an earlier message' },
  pick_message:     { zh: '选择左边的一条消息', ms: 'Pilih satu mesej', en: 'Pick a message' },
  file_too_big:     { zh: '文件超过 10MB', ms: 'Fail melebihi 10MB', en: 'File is over 10MB' },
  file_bad_type:    { zh: '只接受图片、PDF、Word', ms: 'Hanya gambar, PDF, Word', en: 'Only images, PDF, Word' },

  reply:            { zh: '回复', ms: 'Balas', en: 'Reply' },
  reply_ph:         { zh: '写下回复内容…', ms: 'Tulis balasan…', en: 'Write a reply…' },
  send_whatsapp:    { zh: '用 WhatsApp 发送', ms: 'Hantar melalui WhatsApp', en: 'Send via WhatsApp' },
  copy_text:        { zh: '复制回复内容', ms: 'Salin balasan', en: 'Copy reply' },
  send_wa_group:    { zh: '用 WhatsApp 发到群组', ms: 'Hantar ke kumpulan WhatsApp', en: 'Send to WhatsApp group' },
  wa_group_hint:    { zh: 'WhatsApp 会打开并填好内容：选这个群组，按发送', ms: 'WhatsApp dibuka dengan teks: pilih kumpulan ini, tekan hantar', en: 'WhatsApp opens with the text filled in — pick this group and press send' },
  wa_group_sent:    { zh: '已打开 WhatsApp，请选择群组「{name}」后发送；回复已记录', ms: 'WhatsApp dibuka — pilih kumpulan "{name}" dan hantar. Balasan direkodkan', en: 'WhatsApp opened — pick the group "{name}" and send. Reply recorded' },
  copy_wechat:      { zh: '复制，去微信发送', ms: 'Salin untuk WeChat', en: 'Copy for WeChat' },
  reply_recorded:   { zh: '回复已记录到对话', ms: 'Balasan direkodkan', en: 'Reply recorded' },
  reply_copied:     { zh: '已复制，请到微信贴上发送；回复已记录', ms: 'Disalin; tampal di WeChat. Balasan direkodkan', en: 'Copied — paste it in WeChat. Reply recorded' },
  no_wa_number:     { zh: '这个联系人没有 WhatsApp 号码（或是群组），已改为复制内容', ms: 'Tiada nombor WhatsApp; teks disalin', en: 'No WhatsApp number (or a group); text copied instead' },
  wa_hint:          { zh: 'WhatsApp 会打开并填好内容，按发送即可', ms: 'WhatsApp akan dibuka dengan teks; tekan hantar', en: 'WhatsApp opens with the text filled in — press send' },
  thread:           { zh: '对话记录', ms: 'Perbualan', en: 'Conversation' },
  sent_by_us:       { zh: '我方回复', ms: 'Balasan kami', en: 'Our reply' },

  // 任务
  tasks_title:      { zh: '任务中心', ms: 'Pusat Tugasan', en: 'Task Center' },
  tasks_sub:        { zh: '交待、确认接收、进度、审核', ms: 'Arahan, terima, kemajuan, semakan', en: 'Assign, accept, progress, review' },
  new_task:         { zh: '新建任务', ms: 'Tugasan baharu', en: 'New task' },
  title:            { zh: '标题', ms: 'Tajuk', en: 'Title' },
  details:          { zh: '内容', ms: 'Butiran', en: 'Details' },
  assignee:         { zh: '负责人', ms: 'Pegawai bertugas', en: 'Assignee' },
  due:              { zh: '截止时间', ms: 'Tarikh akhir', en: 'Due' },
  priority:         { zh: '优先级', ms: 'Keutamaan', en: 'Priority' },
  requires_proof:   { zh: '完成时必须上传证明', ms: 'Wajib muat naik bukti', en: 'Proof required' },
  source_message:   { zh: '来源消息', ms: 'Mesej sumber', en: 'Source message' },
  progress:         { zh: '进度记录', ms: 'Rekod kemajuan', en: 'Progress' },
  add_progress:     { zh: '汇报进度', ms: 'Lapor kemajuan', en: 'Report progress' },
  progress_text:    { zh: '写下进度或问题', ms: 'Tulis kemajuan atau isu', en: 'Write progress or issues' },
  attach_proof:     { zh: '附上证明（可选）', ms: 'Lampirkan bukti (pilihan)', en: 'Attach proof (optional)' },
  extension:        { zh: '申请延期', ms: 'Mohon lanjutan', en: 'Request extension' },
  created:          { zh: '建立', ms: 'Dicipta', en: 'Created' },
  acknowledged:     { zh: '确认接收', ms: 'Diterima', en: 'Accepted' },
  overdue:          { zh: '已逾期', ms: 'Lewat', en: 'Overdue' },
  due_today:        { zh: '今日到期', ms: 'Hari ini', en: 'Due today' },
  mine:             { zh: '我的', ms: 'Saya', en: 'Mine' },
  publish:          { zh: '发布给负责人', ms: 'Hantar kepada pegawai', en: 'Publish' },
  accept:           { zh: '确认接收', ms: 'Terima', en: 'Accept' },
  start_waiting:    { zh: '标记等待资料', ms: 'Menunggu maklumat', en: 'Waiting for info' },
  resume:           { zh: '继续处理', ms: 'Sambung', en: 'Resume' },
  submit_done:      { zh: '提交完成', ms: 'Hantar siap', en: 'Submit as done' },
  approve_done:     { zh: '确认完成', ms: 'Sahkan siap', en: 'Approve' },
  send_back:        { zh: '退回', ms: 'Pulangkan', en: 'Send back' },
  reopen:           { zh: '重开', ms: 'Buka semula', en: 'Reopen' },
  cancel_task:      { zh: '取消任务', ms: 'Batalkan tugasan', en: 'Cancel task' },
  restore:          { zh: '恢复', ms: 'Pulihkan', en: 'Restore' },
  need_assignee:    { zh: '先选择负责人', ms: 'Pilih pegawai dahulu', en: 'Pick an assignee first' },
  draft_hint:       { zh: '草稿只有老板看得到；发布后负责人才会收到', ms: 'Draf hanya dilihat bos', en: 'Drafts are only visible to admins' },
  handover_this:    { zh: '交接给别人', ms: 'Serah kepada orang lain', en: 'Hand over' },

  // 状态
  st_draft:                { zh: '草稿', ms: 'Draf', en: 'Draft' },
  st_pending_acceptance:   { zh: '待确认接收', ms: 'Menunggu diterima', en: 'Awaiting acceptance' },
  st_in_progress:          { zh: '处理中', ms: 'Sedang diproses', en: 'In progress' },
  st_waiting_info:         { zh: '等待资料', ms: 'Menunggu maklumat', en: 'Waiting for info' },
  st_submitted_for_review: { zh: '待审核', ms: 'Menunggu semakan', en: 'Awaiting review' },
  st_completed:            { zh: '已完成', ms: 'Selesai', en: 'Completed' },
  st_cancelled:            { zh: '已取消', ms: 'Dibatalkan', en: 'Cancelled' },
  pr_low:    { zh: '低', ms: 'Rendah', en: 'Low' },
  pr_normal: { zh: '普通', ms: 'Biasa', en: 'Normal' },
  pr_high:   { zh: '高', ms: 'Tinggi', en: 'High' },
  pr_urgent: { zh: '紧急', ms: 'Segera', en: 'Urgent' },

  // 交接
  handover_title:   { zh: '工作交接', ms: 'Serahan Kerja', en: 'Handover' },
  handover_sub:     { zh: '新负责人确认后才生效', ms: 'Berkuat kuasa selepas pengambil alih sahkan', en: 'Takes effect once the new owner confirms' },
  from_user:        { zh: '原负责人', ms: 'Pegawai asal', en: 'From' },
  to_user:          { zh: '新负责人', ms: 'Pegawai baharu', en: 'To' },
  done_part:        { zh: '已完成的部分', ms: 'Sudah siap', en: 'Done so far' },
  pending_part:     { zh: '尚未完成的部分', ms: 'Belum siap', en: 'Still to do' },
  waiting_for:      { zh: '等待什么资料', ms: 'Menunggu apa', en: 'Waiting for' },
  next_step:        { zh: '下一步应该做什么', ms: 'Langkah seterusnya', en: 'Next step' },
  for_me:           { zh: '待我接手', ms: 'Untuk saya', en: 'For me' },
  sent_by_me:       { zh: '我发出的', ms: 'Dihantar saya', en: 'Sent by me' },
  confirm_takeover: { zh: '确认接手', ms: 'Sahkan ambil alih', en: 'Confirm takeover' },
  reject:           { zh: '拒绝', ms: 'Tolak', en: 'Reject' },
  withdraw:         { zh: '撤回', ms: 'Tarik balik', en: 'Withdraw' },
  hs_pending:   { zh: '待确认', ms: 'Menunggu', en: 'Pending' },
  hs_accepted:  { zh: '已接手', ms: 'Diterima', en: 'Accepted' },
  hs_rejected:  { zh: '已拒绝', ms: 'Ditolak', en: 'Rejected' },
  hs_cancelled: { zh: '已撤回', ms: 'Ditarik balik', en: 'Withdrawn' },

  // 联系人
  people_title:     { zh: '联系人档案', ms: 'Kenalan', en: 'Contacts' },
  people_sub:       { zh: '同一个人的 WhatsApp 和微信归在一个档案', ms: 'Satu profil untuk WhatsApp & WeChat', en: 'One profile per person across WhatsApp & WeChat' },
  code:             { zh: '编号', ms: 'Kod', en: 'Code' },
  name:             { zh: '名称', ms: 'Nama', en: 'Name' },
  aliases:          { zh: '别名（用逗号分开）', ms: 'Nama lain (pisah dengan koma)', en: 'Aliases (comma separated)' },
  role:             { zh: '身份', ms: 'Peranan', en: 'Role' },
  role_agent:       { zh: 'Agent', ms: 'Ejen', en: 'Agent' },
  role_staff:       { zh: '员工', ms: 'Kakitangan', en: 'Staff' },
  role_owner:       { zh: 'Owner', ms: 'Pemilik', en: 'Owner' },
  role_other:       { zh: '其他', ms: 'Lain-lain', en: 'Other' },
  pref_lang:        { zh: '对外沟通语言', ms: 'Bahasa komunikasi', en: 'Preferred language' },
  linked_login:     { zh: '对应的系统员工账号', ms: 'Akaun kakitangan', en: 'Staff login' },
  accounts:         { zh: '平台账号', ms: 'Akaun platform', en: 'Platform accounts' },
  handle:           { zh: '电话 / 微信号', ms: 'No. telefon / ID WeChat', en: 'Phone / WeChat ID' },
  active:           { zh: '启用', ms: 'Aktif', en: 'Active' },
  inactive:         { zh: '停用', ms: 'Tidak aktif', en: 'Inactive' },
  notes:            { zh: '备注', ms: 'Catatan', en: 'Notes' },

  // 语言设置
  lang_title:       { zh: '个人语言设置', ms: 'Tetapan Bahasa Peribadi', en: 'Personal language settings' },
  ui_language:      { zh: '系统显示语言', ms: 'Bahasa paparan', en: 'Display language' },
  translate_mode:   { zh: '收到其他语言时', ms: 'Bila menerima bahasa lain', en: 'When content is in another language' },
  tm_auto:          { zh: '自动翻译', ms: 'Terjemah automatik', en: 'Translate automatically' },
  tm_on_click:      { zh: '点击才翻译', ms: 'Terjemah bila diklik', en: 'Translate on click' },
  tm_off:           { zh: '不翻译', ms: 'Jangan terjemah', en: 'Don’t translate' },
  display_mode:     { zh: '显示方式', ms: 'Cara paparan', en: 'Display' },
  dm_side_by_side:  { zh: '原文 + 译文并排', ms: 'Asal + terjemahan', en: 'Original + translation' },
  dm_translation_first: { zh: '先显示译文（原文可展开）', ms: 'Terjemahan dahulu', en: 'Translation first' },
  translate_soon:   { zh: '自动翻译将在翻译服务上线后生效；目前先显示原文。', ms: 'Terjemahan automatik akan aktif kemudian; kini teks asal dipaparkan.', en: 'Automatic translation turns on once the translation service is live; originals show for now.' },
}

export function translate(lang, key, vars) {
  const row = D[key]
  let s = row ? (row[lang] || row.zh) : key
  if (vars) Object.entries(vars).forEach(([k, v]) => { s = s.replace(`{${k}}`, v) })
  return s
}

// 读取当前用户的语言设置（没有就用默认值）
export function useHubLang(currentUser) {
  const [settings, setSettings] = useState({ ui_language: 'zh', translate_mode: 'auto', display_mode: 'side_by_side' })
  const reload = useCallback(async () => {
    if (!currentUser || !['super_admin', 'admin', 'staff'].includes(currentUser.role)) return
    const { data } = await supabase.from('user_language_settings').select('ui_language, translate_mode, display_mode').eq('user_id', currentUser.id).maybeSingle()
    if (data) setSettings(data)
  }, [currentUser])
  useEffect(() => { reload() }, [reload])
  const t = useCallback((k, v) => translate(settings.ui_language, k, v), [settings.ui_language])
  return { lang: settings.ui_language, settings, t, reload }
}
