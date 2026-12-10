const DEFAULT_DEV_API_URL = "https://vibewave-api-staging.chatza.workers.dev";

export const cloudflareApiUrl = () => {
  const configured = String(import.meta.env.VITE_CLOUDFLARE_API_URL || "").trim();
  const apiUrl = configured || (import.meta.env.DEV ? DEFAULT_DEV_API_URL : "");
  if (apiUrl === "same-origin") return "";
  if (!apiUrl) {
    throw new Error("VibeWave API URL is missing from this build. Configure VITE_CLOUDFLARE_API_URL for the correct environment.");
  }
  if (!/^https:\/\//i.test(apiUrl)) {
    throw new Error("VibeWave API URL must use HTTPS or the same-origin staging proxy.");
  }
  return apiUrl.replace(/\/$/, "");
};

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${cloudflareApiUrl()}${path}`, {
      ...options,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
      credentials: options.credentials || "omit",
    });
  } catch (cause) {
    const error = new Error(`Could not reach the VibeWave server (${path}). This is a network or browser-origin connection failure. Check your connection and retry. Original error: ${cause?.message || "Network request failed"}`);
    error.cause = cause;
    error.code = "VIBEWAVE_API_NETWORK_ERROR";
    throw error;
  }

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
  uploadMediaAsset: async ({ file, accessToken, onProgress }) => {
    if (!file) throw new Error("Choose a file to upload.");
    if (!accessToken) throw new Error("Sign in before uploading.");
    if (file.size > 1024 * 1024 * 1024) throw new Error("Files must be 1 GB or smaller.");
    const headers = accessToken ? { Authorization: "Bearer " + accessToken } : {};
    const chunkSize = 8 * 1024 * 1024;
    if (file.size > chunkSize) {
      const expectedParts = Math.ceil(file.size / chunkSize);
      const session = await request("/api/media/multipart/start", {
        method: "POST", headers,
        body: JSON.stringify({ filename: file.name || "upload", content_type: file.type || "application/octet-stream", size_bytes: file.size, expected_parts: expectedParts }),
      });
      const sessionId = session.upload_session_id;
      if (!sessionId) throw new Error("Cloudflare did not create an upload session.");
      let uploadedBytes = 0;
      const sendPart = (partNumber, blob) => new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", cloudflareApiUrl() + "/api/media/multipart/" + encodeURIComponent(sessionId) + "/parts/" + partNumber);
        xhr.setRequestHeader("Authorization", "Bearer " + accessToken);
        xhr.setRequestHeader("Content-Type", "application/octet-stream");
        xhr.upload.onprogress = event => {
          if (event.lengthComputable && typeof onProgress === "function") onProgress(Math.round((uploadedBytes + event.loaded) / file.size * 100));
        };
        xhr.onload = () => {
          let payload = {};
          try { payload = JSON.parse(xhr.responseText || "{}"); } catch {}
          if (xhr.status >= 200 && xhr.status < 300) resolve(payload);
          else reject(new Error(payload.error || "Upload part " + partNumber + " failed (" + xhr.status + ")"));
        };
        xhr.onerror = () => reject(new Error("Network error while uploading part " + partNumber + "."));
        xhr.send(blob);
      });
      try {
        for (let partNumber = 1; partNumber <= expectedParts; partNumber++) {
          const start = (partNumber - 1) * chunkSize;
          const blob = file.slice(start, Math.min(start + chunkSize, file.size));
          await sendPart(partNumber, blob);
          uploadedBytes += blob.size;
          if (typeof onProgress === "function") onProgress(Math.round(uploadedBytes / file.size * 100));
        }
        return await request("/api/media/multipart/" + encodeURIComponent(sessionId) + "/complete", {
          method: "POST", headers,
          body: JSON.stringify({}),
        });
      } catch (error) {
        await request("/api/media/multipart/" + encodeURIComponent(sessionId), { method: "DELETE", headers }).catch(() => {});
        throw error;
      }
    }
    return new Promise((resolve, reject) => {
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
    });
  },
  publishMediaAssets: ({ mediaAssetId, thumbnailAssetId = null, title = "", caption = "", accessToken }) => request("/api/media/publish", {
    method: "POST",
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
    body: JSON.stringify({ media_asset_id: mediaAssetId, thumbnail_asset_id: thumbnailAssetId, title, caption }),
  }),
  listMyMediaAssets: ({ accessToken, limit = 50, before = null } = {}) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (before) params.set("before", before);
    return request("/api/me/media?" + params.toString(), { headers: accessToken ? { Authorization: "Bearer " + accessToken } : {} });
  },
  downloadMediaAsset: async ({ assetId, accessToken }) => {
    if (!assetId || !accessToken) throw new Error("A file and signed-in session are required.");
    const response = await fetch(cloudflareApiUrl() + "/api/media/" + encodeURIComponent(assetId), {
      headers: { Authorization: "Bearer " + accessToken },
      cache: "no-store",
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || "Could not download this file (" + response.status + ")");
    }
    return response.blob();
  },
  getMediaAssetUrl: (assetId) => cloudflareApiUrl() + "/api/media/" + encodeURIComponent(assetId),
  deleteMediaAsset: ({ assetId, accessToken }) => request("/api/media/" + encodeURIComponent(assetId), {
    method: "DELETE",
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
  }),

  provisionAuth: ({ profile = {}, accessToken }) => {
    if (!accessToken) throw new Error("A verified Firebase sign-in is required.");
    return request("/api/auth/provision", {
      method: "POST",
      headers: { Authorization: "Bearer " + accessToken },
      body: JSON.stringify({ profile }),
    });
  },
  getAuthStatus: ({ accessToken }) => {
    if (!accessToken) throw new Error("A verified Firebase sign-in is required.");
    return request("/api/me/auth-status", {
      headers: { Authorization: "Bearer " + accessToken },
    });
  },
  getIntegrationStatus: () => request("/api/integrations/status"),
  createLiveKitToken: ({ room, mode = "join", accessToken }) => {
    if (!room) throw new Error("A LiveKit room name is required.");
    if (!accessToken) throw new Error("Sign in before joining a live room.");
    return request("/api/livekit/token", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ room, mode }),
    });
  },
  endLiveKitRoom: ({ room, accessToken }) => {
    if (!room || !accessToken) throw new Error("A signed-in host and room are required.");
    return request("/api/livekit/end", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ room }),
    });
  },
  getMyChats: ({ accessToken }) => request("/api/me/chats", {
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
  }),
  startChat: ({ username, accessToken }) => request("/api/chats", {
    method: "POST",
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
    body: JSON.stringify({ username }),
  }),
  getChatMessages: ({ chatId, accessToken, limit = 50 }) => request("/api/chats/" + encodeURIComponent(chatId) + "/messages?limit=" + encodeURIComponent(limit), {
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
  }),
  sendChatMessage: ({ chatId, body, accessToken }) => request("/api/chats/" + encodeURIComponent(chatId) + "/messages", {
    method: "POST",
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
    body: JSON.stringify({ body }),
  }),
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
  getMyCreatorDashboard: async ({ accessToken }) => {
    const payload = await request("/api/me/creator-dashboard", {
      headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
    });
    const mediaUrl = (value) => value ? cloudflareApiUrl() + value : "";
    const mapVideo = (video) => ({
      ...video,
      media_url: mediaUrl(video.media_url),
      thumbnail_url: mediaUrl(video.thumbnail_url),
      preview_url: mediaUrl(video.media_url),
    });
    return {
      ...payload,
      videos: (payload.videos || []).map(mapVideo),
      saved_videos: (payload.saved_videos || []).map(mapVideo),
      liked_videos: (payload.liked_videos || []).map(mapVideo),
    };
  },
  submitReport: ({ targetType, targetId, reason, accessToken }) => request("/api/reports", {
    method: "POST",
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
    body: JSON.stringify({ target_type: targetType, target_id: targetId, reason }),
  }),
  getMyProfile: ({ accessToken }) => request("/api/me/profile", {
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
  }),
  updateMyProfile: ({ profile, accessToken }) => request("/api/me/profile", {
    method: "PATCH",
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
    body: JSON.stringify(profile || {}),
  }),
  getMyNotifications: ({ accessToken }) => request("/api/me/notifications", { headers: accessToken ? { Authorization: "Bearer " + accessToken } : {} }),

  getAdminDashboard: ({ accessToken }) => request("/api/admin/dashboard", {
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
  }),
  getAdminUsers: ({ search = "", status = "All", limit = 250, accessToken }) => {
    const params = new URLSearchParams({ search, status, limit: String(limit) });
    return request("/api/admin/users?" + params.toString(), {
      headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
    });
  },
  adminUserAction: ({ userId, action, reason, accessToken }) => request("/api/admin/users/" + encodeURIComponent(userId) + "/actions", {
    method: "POST",
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
    body: JSON.stringify({ action, reason }),
  }),
  getAdminFeatureFlags: ({ accessToken }) => request("/api/admin/feature-flags", {
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
  }),
  setAdminFeatureFlag: ({ featureKey, enabled, countryCodes, startsAt, endsAt, reason, accessToken }) => request("/api/admin/feature-flags/" + encodeURIComponent(featureKey), {
    method: "PUT",
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
    body: JSON.stringify({ enabled, country_codes: countryCodes, starts_at: startsAt, ends_at: endsAt, reason }),
  }),
  getAdminSettings: ({ accessToken }) => request("/api/admin/settings", {
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
  }),
  saveAdminSetting: ({ settingKey, settingValue, expectedVersion, reason, accessToken }) => request("/api/admin/settings/" + encodeURIComponent(settingKey), {
    method: "PUT",
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
    body: JSON.stringify({ setting_value: settingValue, expected_version: expectedVersion, reason }),
  }),
  getAdminStations: ({ accessToken }) => request("/api/admin/radio/stations", {
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
  }),
  saveAdminStation: ({ station, accessToken }) => request("/api/admin/radio/stations", {
    method: station?.id ? "PUT" : "POST",
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
    body: JSON.stringify({ station_id: station?.id || null, name: station?.name, country: station?.country, stream_url: station?.stream_url, tier: station?.tier, genre: station?.genre || null, is_active: station?.is_active === true, reason: station?.reason }),
  }),
  getAdminReports: ({ status = "open", accessToken }) => request("/api/admin/reports?status=" + encodeURIComponent(status), {
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
  }),
  resolveAdminReport: ({ reportId, decision, reason, accessToken }) => request("/api/admin/reports/" + encodeURIComponent(reportId), {
    method: "PATCH",
    headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
    body: JSON.stringify({ decision, reason }),
  }),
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
