import { createClient } from '@supabase/supabase-js'

// The publishable key is designed for browser use. Keep privileged service keys server-side only.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://qjlyxztjoiucosucrmeg.supabase.co'
const publishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_vj1KUmM6fmSNNtDkS_5rqg_FHlgIMWS'

export const isSupabaseConfigured = Boolean(url && publishableKey)
export const supabase = isSupabaseConfigured
  ? createClient(url, publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null
