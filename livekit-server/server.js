import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { createClient } from '@supabase/supabase-js'
import { AccessToken } from 'livekit-server-sdk'

const app = express()
app.disable('x-powered-by')
app.use(helmet())
app.use(express.json({ limit: '16kb' }))

const PORT = Number(process.env.PORT || 10000)
const LIVEKIT_URL = process.env.LIVEKIT_URL
const LIVEKIT_API_KEY = process.env.LIVEKIT_API_KEY
const LIVEKIT_API_SECRET = process.env.LIVEKIT_API_SECRET
const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY
const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'https://vibewave-06x2.onrender.com')
  .split(',')
  .map(value => value.trim())
  .filter(Boolean)

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true)
    return callback(new Error('Origin not allowed'))
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'],
  maxAge: 600,
}))

const tokenLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many Live requests. Please wait a moment and try again.' },
})

function configurationReady() {
  return Boolean(LIVEKIT_URL && LIVEKIT_API_KEY && LIVEKIT_API_SECRET && SUPABASE_URL && SUPABASE_ANON_KEY)
}

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'vibewave-livekit-api', configured: configurationReady() })
})

app.post('/api/livekit/token', tokenLimiter, async (req, res) => {
  try {
    if (!configurationReady()) {
      return res.status(503).json({ error: 'Live streaming is not configured yet.' })
    }

    const authorization = req.headers.authorization || ''
    const match = authorization.match(/^Bearer\s+(.+)$/i)
    if (!match) return res.status(401).json({ error: 'Sign in to VibeWave before joining Live.' })

    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authorization } },
    })
    const { data: userData, error: userError } = await supabase.auth.getUser(match[1])
    if (userError || !userData?.user) {
      return res.status(401).json({ error: 'Your VibeWave session is invalid or expired. Please sign in again.' })
    }

    const accountCheck = await supabase.rpc('vw_my_account_status', {
      // The function derives the account from the authenticated JWT.
    }).catch(() => ({ data: null, error: { message: 'Account status could not be checked.' } }))

    if (accountCheck.error || (accountCheck.data?.status && accountCheck.data.status !== 'active')) {
      return res.status(403).json({ error: 'Your VibeWave account is not active for Live.' })
    }

    const roomName = String(req.body?.roomName || '').trim()
    const role = req.body?.role === 'viewer' ? 'viewer' : 'host'
    if (!/^[A-Za-z0-9_-]{3,64}$/.test(roomName)) {
      return res.status(400).json({ error: 'Room name must be 3–64 characters and use only letters, numbers, hyphens or underscores.' })
    }

    const identity = userData.user.id
    const participantName = String(
      userData.user.user_metadata?.full_name ||
      userData.user.user_metadata?.username ||
      userData.user.email ||
      'VibeWave creator'
    ).slice(0, 80)

    const accessToken = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity,
      name: participantName,
      ttl: '1h',
    })
    accessToken.addGrant({
      roomJoin: true,
      room: roomName,
      canSubscribe: true,
      canPublish: role === 'host',
      canPublishData: true,
    })

    const token = await accessToken.toJwt()
    return res.json({
      token,
      serverUrl: LIVEKIT_URL,
      roomName,
      identity,
      role,
      expiresIn: 3600,
    })
  } catch (error) {
    console.error('LiveKit token error:', error?.message || error)
    return res.status(500).json({ error: 'Could not prepare your Live session. Please try again.' })
  }
})

app.listen(PORT, '0.0.0.0', () => {
  console.log(`VibeWave LiveKit API listening on port ${PORT}`)
})
