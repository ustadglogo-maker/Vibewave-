import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'

// These values identify the Firebase Web App. They are public client configuration,
// not service-account credentials. Environment variables allow staging and production
// to use separate Firebase projects without changing source code.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDc0kNdrrhKB24H2XO1OTbcnXKwsWu5q8I',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'vibewave-b97c1.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'vibewave-b97c1',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'vibewave-b97c1.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '1046700646924',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:1046700646924:web:0e11d499bd47cb23db8429',
}

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId &&
  firebaseConfig.appId
)

export const firebaseApp = isFirebaseConfigured
  ? (getApps().length ? getApp() : initializeApp(firebaseConfig))
  : null

export const firebaseAuth = firebaseApp ? getAuth(firebaseApp) : null
