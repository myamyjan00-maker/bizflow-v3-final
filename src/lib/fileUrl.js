import { supabase } from './supabase'

// 文件在 storage 里的路径：新记录用 storage_path；旧的 ssm-files 记录从公开链接里拆出来
export function fileStoragePath(f) {
  if (f?.storage_path) return f.storage_path
  const url = f?.file_url || f?.legacy_url || ''
  const part = url.split('/ssm-files/')[1]
  return part ? decodeURIComponent(part.split('?')[0]) : null
}

// 所有文件（包括 ssm-files）都用「登录后才有效、5 分钟过期」的链接打开，不再使用公开链接
export async function getFileUrl(f, seconds = 300) {
  const bucket = f?.bucket || 'ssm-files'
  const path = fileStoragePath(f)
  if (!path) throw new Error('找不到文件路径')
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, seconds)
  if (error) throw error
  return data.signedUrl
}

export async function uploadIcFile(file, ownerId) {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
  const path = `${ownerId}/${Date.now()}_IC.${ext}`
  const { error } = await supabase.storage.from('owner-ic').upload(path, file, { contentType: file.type || undefined })
  if (error) throw error
  return path
}

// ATM 卡照片等敏感文件：存进私有桶 private-files
export async function uploadPrivateFile(file, folder, tag) {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
  const path = `${folder}/${Date.now()}_${tag}.${ext}`
  const { error } = await supabase.storage.from('private-files').upload(path, file, { contentType: file.type || undefined })
  if (error) throw error
  return path
}
