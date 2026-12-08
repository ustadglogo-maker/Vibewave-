import { createClient } from '@supabase/supabase-js'
import { firebaseAuth } from './firebase'

// Supabase remains the application's data API during the staged migration.
// It no longer owns sign-up, sign-in, password reset, email verification or sessions.
// The Supabase project must have the Firebase third-party Auth integration enabled
// before protected database calls can accept these tokens.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://qjlyxztjoiucosucrmeg.supabase.co'
const publishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_vj1KUmM6fmSNNtDkS_5rqg_FHlgIMWS'

export const isSupabaseConfigured = Boolean(url && publishableKey)
export const supabase = isSupabaseConfigured
  ? createClient(url, publishableKey, {
      accessToken: async () => {
        const user = firebaseAuth?.currentUser
        if (!user?.emailVerified) return null
        return user.getIdToken()
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  : null
