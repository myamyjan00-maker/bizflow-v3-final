import { createClient } from '@supabase/supabase-js'

// 本地测试环境可在 .env.local 设置 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY；生产不设置，沿用下面的值
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://oibmfebyubfrhmnpxspf.supabase.co'
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9pYm1mZWJ5dWJmcmhtbnB4c3BmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEyMjM5ODYsImV4cCI6MjA5Njc5OTk4Nn0.-iVtbscSH5iVx4VhXdOa78kT6hiPFfrflHUcTs9x3PM'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
