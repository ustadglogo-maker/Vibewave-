import { supabase, isSupabaseConfigured } from './supabase'

function client() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('VibeWave authentication is not configured yet. Add the Supabase project URL and publishable key.')
  }
  return supabase
}

export async function signUpWithEmail({ email, password, profile }) {
  const db = client()
  const { data, error } = await db.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      data: {
        username: profile.username?.trim().toLowerCase(),
        full_name: profile.fullName?.trim(),
        phone: profile.phone?.trim(),
        country: profile.country,
        city: profile.city,
        date_of_birth: profile.dateOfBirth,
        gender: profile.gender,
      },
    },
  })
  if (error) throw error
  return data
}

export async function signInWithEmail({ email, password }) {
  const db = client()
  const { data, error } = await db.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  })
  if (error) throw error

  const { data: assurance, error: assuranceError } =
    await db.auth.mfa.getAuthenticatorAssuranceLevel()
  if (assuranceError) throw assuranceError

  return {
    ...data,
    requiresMfa: assurance.nextLevel === 'aal2' &&
      assurance.currentLevel !== 'aal2',
  }
}

export async function enrollAdminTotp() {
  const db = client()
  const { data, error } = await db.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: 'VibeWave Admin',
  })
  if (error) throw error
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret }
}

export async function verifyTotp({ factorId, code }) {
  const db = client()
  const { data: challenge, error: challengeError } =
    await db.auth.mfa.challenge({ factorId })
  if (challengeError) throw challengeError

  const { data, error } = await db.auth.mfa.verify({
    factorId,
    challengeId: challenge.id,
    code: String(code).replace(/\s/g, ''),
  })
  if (error) throw error
  return data
}

export async function verifyAdminAccess() {
  const db = client()
  const { data: userData, error: userError } = await db.auth.getUser()
  if (userError) throw userError
  if (!userData.user) throw new Error('Sign in required.')

  // Authorization must come from server-managed app_metadata, never user_metadata.
  if (userData.user.app_metadata?.role !== 'admin') {
    throw new Error('Admin access denied.')
  }

  const { data: assurance, error: assuranceError } =
    await db.auth.mfa.getAuthenticatorAssuranceLevel()
  if (assuranceError) throw assuranceError
  if (assurance.currentLevel !== 'aal2') {
    throw new Error('Complete administrator two-factor authentication first.')
  }
  return userData.user
}

export async function getSession() {
  const db = client()
  const { data, error } = await db.auth.getSession()
  if (error) throw error
  return data.session
}

export async function signOut() {
  const db = client()
  const { error } = await db.auth.signOut()
  if (error) throw error
}
