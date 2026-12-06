const DEFAULT_API_URL = "https://vibewave-api.chatza.workers.dev";

export const cloudflareApiUrl = () =>
  (import.meta.env.VITE_CLOUDFLARE_API_URL || DEFAULT_API_URL).replace(/\/$/, "");

async function request(path, options = {}) {
  const response = await fetch(`${cloudflareApiUrl()}${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
    credentials: "omit",
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || `VibeWave API request failed (${response.status})`);
    error.status = response.status;
    error.requestId = payload.request_id || null;
    throw error;
  }
  return payload;
}

export const cloudflareApi = {
  health: () => request("/health"),
  getPublicSettings: () => request("/api/public/settings"),
  getRadioStations: () => request("/api/radio/stations"),
  getVideoComments: ({ videoId, limit = 50, cursor = null }) => {
    if (!videoId) throw new Error("A video id is required.");
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set("cursor", cursor);
    return request(`/api/videos/${encodeURIComponent(videoId)}/comments?${params.toString()}`);
  },
  getFeed: ({ limit = 20, cursor = null, feedMode = "for_you" } = {}) => {
    const params = new URLSearchParams({ limit: String(limit), feed_mode: feedMode });
    if (cursor) params.set("cursor", cursor);
    return request(`/api/feed?${params.toString()}`);
  },
};

export default cloudflareApi;
