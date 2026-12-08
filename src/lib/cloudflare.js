const DEFAULT_API_URL = "https://vibewave-api.chatza.workers.dev";

export const cloudflarePublicReadsEnabled = import.meta.env.VITE_CLOUDFLARE_PUBLIC_READS === "true";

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
    credentials: options.credentials || "omit",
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
  uploadMediaAsset: ({ file, accessToken, onProgress }) => new Promise((resolve, reject) => {
    if (!file) return reject(new Error("Choose a file to upload."));
    if (!accessToken) return reject(new Error("Sign in before uploading."));
    const params = new URLSearchParams({ filename: file.name || "upload" });
    const xhr = new XMLHttpRequest();
    xhr.open("POST", cloudflareApiUrl() + "/api/media/upload?" + params.toString());
    xhr.setRequestHeader("Authorization", "Bearer " + accessToken);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = event => {
      if (event.lengthComputable && typeof onProgress === "function") onProgress(Math.round(event.loaded / event.total * 100));
    };
    xhr.onload = () => {
      let payload = {};
      try { payload = JSON.parse(xhr.responseText || "{}"); } catch {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(payload);
      else reject(new Error(payload.error || "Media upload failed (" + xhr.status + ")"));
    };
    xhr.onerror = () => reject(new Error("Network error while uploading media."));
    xhr.send(file);
  }),
  publishMediaAssets: ({ mediaAssetId, thumbnailAssetId = null, title = "", caption = "", accessToken }) => request("/api/media/publish", {
    method: "POST",
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
    body: JSON.stringify({ media_asset_id: mediaAssetId, thumbnail_asset_id: thumbnailAssetId, title, caption }),
  }),
  getMediaAssetUrl: (assetId) => cloudflareApiUrl() + "/api/media/" + encodeURIComponent(assetId),
  deleteMediaAsset: ({ assetId, accessToken }) => request("/api/media/" + encodeURIComponent(assetId), {
    method: "DELETE",
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
  }),

  getIntegrationStatus: () => request("/api/integrations/status"),
  createLiveKitToken: ({ room, accessToken }) => {
    if (!room) throw new Error("A LiveKit room name is required.");
    return request("/api/livekit/token", {
      method: "POST",
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: JSON.stringify({ room }),
    });
  },
  getPublicSettings: () => request("/api/public/settings"),
  getRadioStations: () => request("/api/radio/stations"),
  getPublicProfile: (username) => {
    if (!username) throw new Error("A username is required.");
    return request(`/api/profiles/${encodeURIComponent(username)}`);
  },
  getPublicProfileVideos: ({ username, limit = 20, cursor = null }) => {
    if (!username) throw new Error("A username is required.");
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set("cursor", cursor);
    return request(`/api/profiles/${encodeURIComponent(username)}/videos?${params.toString()}`);
  },
  getSocialState: ({ videoIds = [], creatorIds = [], accessToken }) => {
    const params = new URLSearchParams();
    if (videoIds.length) params.set("video_ids", videoIds.join(","));
    if (creatorIds.length) params.set("creator_ids", creatorIds.join(","));
    return request(`/api/me/social-state?${params.toString()}`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    });
  },
  toggleVideoLike: ({ videoId, accessToken }) => request(`/api/videos/${encodeURIComponent(videoId)}/like`, {
    method: "POST", headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  }),
  toggleFollow: ({ userId, accessToken }) => request(`/api/users/${encodeURIComponent(userId)}/follow`, {
    method: "POST", headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  }),
  toggleSavedVideo: ({ videoId, accessToken }) => request(`/api/videos/${encodeURIComponent(videoId)}/save`, {
    method: "POST", headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  }),
  getVideoComments: ({ videoId, limit = 50, cursor = null }) => {
    if (!videoId) throw new Error("A video id is required.");
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set("cursor", cursor);
    return request(`/api/videos/${encodeURIComponent(videoId)}/comments?${params.toString()}`);
  },
  createVideoComment: ({ videoId, body, accessToken }) => {
    if (!videoId) throw new Error("A video id is required.");
    if (typeof body !== "string" || !body.trim()) throw new Error("Comment text is required.");
    if (body.trim().length > 1000) throw new Error("Comments must be 1,000 characters or fewer.");
    return request(`/api/videos/${encodeURIComponent(videoId)}/comments`, {
      method: "POST",
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: JSON.stringify({ body: body.trim() }),
    });
  },
  getMyNotifications: ({ accessToken }) => request("/api/me/notifications", { headers: accessToken ? { Authorization: "Bearer " + accessToken } : {} }),
  getAdminModerationQueue: ({ accessToken }) => request("/api/admin/moderation/queue", {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  }),
  decideAdminModeration: ({ targetType, targetId, decision, reason, accessToken }) => {
    if (!["comment", "video", "ad"].includes(targetType)) throw new Error("Unsupported moderation item.");
    if (!targetId || !["approved", "rejected", "sensitive"].includes(decision)) throw new Error("A target and valid decision are required.");
    return request(`/api/admin/moderation/${targetType}/${encodeURIComponent(targetId)}/decision`, {
      method: "POST",
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: JSON.stringify({ decision, reason }),
    });
  },
  analyzePostContent: ({ content = "", mediaUrl = null, accessToken }) => {
    if (typeof content !== "string" || content.trim().length > 8000) throw new Error("Post text must be 8,000 characters or fewer.");
    if (!content.trim() && !mediaUrl) throw new Error("Post text or an uploaded image is required for AI analysis.");
    return request("/api/content/analyze", {
      method: "POST",
      headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
      body: JSON.stringify({ content: content.trim(), media_url: mediaUrl || undefined }),
    });
  },
  getFeed: ({ limit = 20, cursor = null, feedMode = "for_you", accessToken } = {}) => {
    const params = new URLSearchParams({ limit: String(limit), feed_mode: feedMode });
    if (cursor) params.set("cursor", cursor);
    return request(`/api/feed?${params.toString()}`, { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} });
  },
};

export default cloudflareApi;
