export async function registerPwa() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return null
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  } catch (error) {
    console.warn('VibeWave offline support could not be registered.', error)
    return null
  }
}