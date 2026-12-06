import { supabase, isSupabaseConfigured } from './supabase'

function client() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('VibeWave authentication is not configured yet. Add the Supabase project URL and publishable key.')
  }
  return supabase
}

export async function signUpWithEmail({ email, password, profile, emailRedirectTo }) {
  const db = client()
  const normalizedEmail = email.trim().toLowerCase()
  const { data, error } = await db.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      emailRedirectTo,
      data: {
        username: profile.username?.trim().toLowerCase(),
        full_name: profile.fullName?.trim(),
        phone: profile.phone?.trim() || null,
        country: profile.country,
        city: profile.city,
        date_of_birth: profile.dateOfBirth,
        gender: profile.gender,
      },
    },
  })
  if (error) throw error

  // Supabase deliberately returns an empty identities array for an existing
  // account in some signup flows. In that case, request a fresh confirmation
  // email instead of telling the person to wait for an email that was not sent.
  if (Array.isArray(data.user?.identities) && data.user.identities.length === 0) {
    const { data: resendData, error: resendError } = await db.auth.resend({
      type: 'signup',
      email: normalizedEmail,
      options: emailRedirectTo ? { emailRedirectTo } : undefined,
    })
    if (resendError) {
      if (/already confirmed|user is already confirmed/i.test(resendError.message || '')) {
        return { ...data, alreadyConfirmed: true, confirmationResent: false }
      }
      throw resendError
    }
    return { ...data, confirmationResent: true, resend: resendData }
  }

  return { ...data, confirmationResent: false }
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
    code: String(code).replace(/\\s/g, ''),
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

export async function verifyEmailSignup({ email, token }) {
  const db = client()
  const { data, error } = await db.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: String(token).replace(/\\s/g, ''),
    type: 'signup',
  })
  if (error) throw error
  return data
}

export async function resendSignupEmail({ email, redirectTo }) {
  const db = client()
  const { data, error } = await db.auth.resend({
    type: 'signup',
    email: email.trim().toLowerCase(),
    options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
  })
  if (error) throw error
  return data
}

export async function requestPasswordReset({ email, redirectTo }) {
  const db = client()
  const { data, error } = await db.auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
    redirectTo ? { redirectTo } : undefined,
  )
  if (error) throw error
  return data
}

export async function updateAccountPassword({ password }) {
  const db = client()
  const { data, error } = await db.auth.updateUser({ password })
  if (error) throw error
  return data
}

export async function sendPhoneOtp({ phone }) {
  const db = client()
  const normalizedPhone = String(phone || '').replace(/[\\s()-]/g, '')
  if (!/^\\+[1-9]\\d{7,14}$/.test(normalizedPhone)) {
    throw new Error('Enter a valid phone number with its international country code.')
  }
  const { data, error } = await db.functions.invoke('phone-otp', {
    body: { action: 'send', phone: normalizedPhone },
  })
  if (error) throw error
  if (data?.error) throw new Error(data.error)
  return data
}

export async function verifyPhoneOtp({ token }) {
  const db = client()
  const code = String(token || '').replace(/\\s/g, '')
  if (!/^\\d{6}$/.test(code)) throw new Error('Enter the 6-digit SMS code.')
  const { data, error } = await db.functions.invoke('phone-otp', {
    body: { action: 'verify', code },
  })
  if (error) throw error
  if (data?.error) throw new Error(data.error)
  return data
}
