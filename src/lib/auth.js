import {
  EmailAuthProvider,
  TotpMultiFactorGenerator,
  createUserWithEmailAndPassword,
  getMultiFactorResolver,
  multiFactor,
  onAuthStateChanged as firebaseOnAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth'
import { firebaseAuth, firebaseApp, isFirebaseConfigured } from './firebase'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { cloudflareApi } from './cloudflare'
import { supabase } from './supabase'

const PENDING_PROFILE_KEY = 'vibewave.firebase.pending-profile.v1'
const PROFILE_ID_KEY = 'vibewave.firebase.profile-id.v1'
let pendingTotpSecret = null
let pendingMfaResolver = null

function auth() {
  if (!isFirebaseConfigured || !firebaseAuth) {
    throw new Error('Firebase Authentication is not configured. Check the VITE_FIREBASE_* settings.')
  }
  return firebaseAuth
}

function normalizedEmail(value) {
  return String(value || '').trim().toLowerCase()
}

function readPendingProfile() {
  try {
    const value = JSON.parse(window.localStorage.getItem(PENDING_PROFILE_KEY) || 'null')
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

function savePendingProfile(email, profile) {
  try {
    window.localStorage.setItem(PENDING_PROFILE_KEY, JSON.stringify({
      email: normalizedEmail(email),
      profile: {
        username: String(profile?.username || '').trim().toLowerCase(),
        fullName: String(profile?.fullName || '').trim(),
        phone: String(profile?.phone || '').trim(),
        country: String(profile?.country || '').trim(),
        city: String(profile?.city || '').trim(),
        dateOfBirth: String(profile?.dateOfBirth || '').trim(),
        gender: String(profile?.gender || '').trim(),
      },
      savedAt: new Date().toISOString(),
    }))
  } catch {
    throw new Error('This browser could not save your registration details. Enable site storage and try again.')
  }
}

function clearPendingProfile() {
  try { window.localStorage.removeItem(PENDING_PROFILE_KEY) } catch {}
}

async function syncVibeWaveAdminClaims(user) {
  if (!firebaseApp) throw new Error('Firebase Functions are not configured.')
  const functions = getFunctions(firebaseApp, 'us-central1')
  const syncClaims = httpsCallable(functions, 'syncVibeWaveAdminClaims')
  await syncClaims()
  await user.getIdToken(true)
}

async function provisionVerifiedUser(user) {
  await reload(user)
  if (!user.emailVerified) {
    throw new Error('Verify your email using the link we sent before continuing.')
  }
  const token = await user.getIdToken(true)
  const pending = readPendingProfile()
  const profile = pending.email === normalizedEmail(user.email) ? pending.profile : {}
  const result = await cloudflareApi.provisionAuth({ profile, accessToken: token })
  const linked = result?.user
  if (!linked?.id) throw new Error('VibeWave could not confirm your profile ID. Please try again.')
  if (!supabase) throw new Error('VibeWave profile storage is not configured.')
  const { data: linkedId, error } = await supabase.rpc('vw_link_firebase_profile', {
    p_profile_id: linked.id,
    p_username: linked.username || profile.username || '',
    p_full_name: linked.full_name || profile.fullName || '',
    p_phone: linked.phone || profile.phone || null,
    p_country: linked.country || profile.country || null,
    p_city: linked.city || profile.city || null,
    p_date_of_birth: linked.date_of_birth || profile.dateOfBirth || null,
    p_gender: linked.gender || profile.gender || null,
  })
  if (error) throw new Error('Your Firebase account is verified, but the existing VibeWave data profile could not be linked. ' + error.message)
  if (linkedId && linkedId !== linked.id) throw new Error('The Firebase account linked to a different VibeWave profile ID. Contact support before continuing.')
  try { window.localStorage.setItem(PROFILE_ID_KEY, JSON.stringify({ uid: user.uid, id: linked.id })) } catch {}
  clearPendingProfile()
  return result
}

function storedProfileId(user) {
  if (!user) return null
  try {
    const value = JSON.parse(window.localStorage.getItem(PROFILE_ID_KEY) || 'null')
    return value?.uid === user.uid && typeof value.id === 'string' ? value.id : null
  } catch {
    return null
  }
}

function wrapUser(user) {
  if (!user) return null
  const profileId = storedProfileId(user) || user.uid
  const wrapped = Object.create(user)
  Object.defineProperty(wrapped, 'id', { value: profileId, enumerable: true })
  return wrapped
}

async function makeSession(user) {
  if (!user) return null
  await reload(user)
  if (user.emailVerified && !storedProfileId(user)) {
    await provisionVerifiedUser(user)
  }
  return { user: wrapUser(user), access_token: await user.getIdToken() }
}

export async function signUpWithEmail({ email, password, profile, emailRedirectTo }) {
  const client = auth()
  const normalized = normalizedEmail(email)
  savePendingProfile(normalized, profile)
  const credential = await createUserWithEmailAndPassword(client, normalized, password)
  if (profile?.fullName) await updateProfile(credential.user, { displayName: String(profile.fullName).trim() })
  await sendEmailVerification(credential.user, emailRedirectTo ? { url: emailRedirectTo, handleCodeInApp: false } : undefined)
  return { user: credential.user, accountCreated: true, verificationSent: true, alreadyConfirmed: false }
}

export async function signInWithEmail({ email, password }) {
  const client = auth()
  try {
    const credential = await signInWithEmailAndPassword(client, normalizedEmail(email), password)
    await reload(credential.user)
    if (!credential.user.emailVerified) {
      const error = new Error('Your email is not verified yet. Open the verification link we sent, then sign in again.')
      error.code = 'auth/email-not-verified'
      throw error
    }
    const profile = await provisionVerifiedUser(credential.user)
    return { user: credential.user, profile, requiresMfa: false }
  } catch (error) {
    if (error?.code === 'auth/multi-factor-auth-required') {
      pendingMfaResolver = getMultiFactorResolver(client, error)
      return { user: null, requiresMfa: true }
    }
    throw error
  }
}

export async function getSession() {
  const user = auth().currentUser
  return { data: { session: await makeSession(user) }, error: null }
}

export function onAuthStateChange(callback) {
  const unsubscribe = firebaseOnAuthStateChanged(auth(), async user => {
    try {
      callback(user ? 'SIGNED_IN' : 'SIGNED_OUT', await makeSession(user))
    } catch {
      callback(user ? 'SIGNED_IN' : 'SIGNED_OUT', user?.emailVerified ? null : (user ? { user: wrapUser(user), access_token: null } : null))
    }
  })
  return { data: { subscription: { unsubscribe } } }
}

export async function getUser() {
  const user = auth().currentUser
  if (user?.emailVerified && !storedProfileId(user)) {
    await provisionVerifiedUser(user)
  }
  return { data: { user: wrapUser(user) }, error: null }
}

export async function signOut() {
  pendingMfaResolver = null
  pendingTotpSecret = null
  await firebaseSignOut(auth())
}

export async function verifyEmailSignup({ email }) {
  const user = auth().currentUser
  if (!user || normalizedEmail(user.email) !== normalizedEmail(email)) {
    throw new Error('Sign in with the email address you registered, then open its verification link.')
  }
  const result = await provisionVerifiedUser(user)
  return { user, profile: result }
}

export async function resendSignupEmail({ email, redirectTo }) {
  const user = auth().currentUser
  if (!user || normalizedEmail(user.email) !== normalizedEmail(email)) {
    throw new Error('Sign in with this email first, then request another verification link.')
  }
  await reload(user)
  if (user.emailVerified) throw new Error('This email is already verified. You can sign in.')
  await sendEmailVerification(user, redirectTo ? { url: redirectTo, handleCodeInApp: false } : undefined)
  return { verificationSent: true }
}

export async function requestPasswordReset({ email, redirectTo }) {
  await sendPasswordResetEmail(auth(), normalizedEmail(email), redirectTo ? { url: redirectTo, handleCodeInApp: false } : undefined)
  return { accepted: true }
}

export async function updateAccountPassword({ password }) {
  const user = auth().currentUser
  if (!user) throw new Error('Open the password-reset link from Firebase first, then return to VibeWave.')
  await updatePassword(user, password)
  return { user }
}

export async function enrollAdminTotp({ password }) {
  const user = auth().currentUser
  if (!user?.email) throw new Error('Sign in with the administrator email first.')
  if (!password) throw new Error('Enter your current password again to set up administrator two-factor authentication.')
  const credential = EmailAuthProvider.credential(user.email, password)
  await reauthenticateWithCredential(user, credential)
  const session = await multiFactor(user).getSession()
  pendingTotpSecret = await TotpMultiFactorGenerator.generateSecret(session)
  return {
    factorId: 'pending-firebase-totp',
    qrCode: null,
    secret: pendingTotpSecret.secretKey,
    qrCodeUrl: pendingTotpSecret.generateQrCodeUrl(user.email, 'VibeWave Admin'),
  }
}

export async function verifyTotp({ code }) {
  const otp = String(code || '').replace(/\s/g, '')
  if (!/^\d{6}$/.test(otp)) throw new Error('Enter the current 6-digit authenticator code.')
  if (pendingTotpSecret) {
    const user = auth().currentUser
    if (!user) throw new Error('Your administrator session expired. Sign in again.')
    const assertion = TotpMultiFactorGenerator.assertionForEnrollment(pendingTotpSecret, otp)
    await multiFactor(user).enroll(assertion, 'VibeWave Admin')
    pendingTotpSecret = null
    await user.getIdToken(true)
    return { enrolled: true, user }
  }
  if (pendingMfaResolver) {
    const hint = pendingMfaResolver.hints.find(item => item.factorId === TotpMultiFactorGenerator.FACTOR_ID)
    if (!hint) throw new Error('No supported authenticator factor is enrolled for this account.')
    const assertion = TotpMultiFactorGenerator.assertionForSignIn(hint.uid, otp)
    const credential = await pendingMfaResolver.resolveSignIn(assertion)
    pendingMfaResolver = null
    await provisionVerifiedUser(credential.user)
    await syncVibeWaveAdminClaims(credential.user)
    await credential.user.getIdToken(true)
    return { user: credential.user }
  }
  throw new Error('No administrator authenticator challenge is active. Sign in again.')
}

export async function getAuthStatus() {
  const user = auth().currentUser
  if (!user) throw new Error('Sign in required.')
  await reload(user)
  if (!user.emailVerified) throw new Error('Verify your email address first.')
  return cloudflareApi.getAuthStatus({ accessToken: await user.getIdToken(true) })
}

export async function verifyAdminAccess() {
  const user = auth().currentUser
  if (!user) throw new Error('Sign in required.')
  const status = await getAuthStatus()
  if (!status.is_admin) throw new Error('Admin access denied.')
  if (Number(status.mfa_level || 0) < 2) throw new Error('Complete Firebase authenticator verification before opening the admin panel.')
  await syncVibeWaveAdminClaims(user)
  return user
}

export async function sendPhoneOtp() {
  throw new Error('SMS verification is not enabled in Firebase for this VibeWave project yet. Phone number entry remains optional; email verification is required.')
}

export async function verifyPhoneOtp() {
  throw new Error('SMS verification is not enabled in Firebase for this VibeWave project yet. Your account can be activated with verified email.')
}
