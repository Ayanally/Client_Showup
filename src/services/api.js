const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

async function requestJson(path, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      ...options,
      signal: controller.signal,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchCafeMenu(slug) {
  return requestJson(`/api/menu/${encodeURIComponent(slug)}`, {
    cache: "no-store",
  });
}

export async function createOrUpdateSession(payload) {
  return requestJson("/api/session", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchSession(sessionId) {
  return requestJson(`/api/session/${encodeURIComponent(sessionId)}`);
}

export async function submitItemRatings(payload) {
  return requestJson("/api/rating", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function submitPrivateFeedback(payload) {
  return requestJson("/api/feedback", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function submitReservation(payload) {
  return requestJson("/api/reservations", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function trackAnalyticsEvent(payload) {
  if (typeof window === "undefined") return;
  try {
    fetch(`${API_BASE}/api/analytics/event`, {
      method: "POST",
      credentials: "include",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => {});
  } catch {
    // Ignore analytics network errors silently
  }
}

export function reportClientError(payload) {
  if (typeof window === "undefined") return;
  try {
    fetch(`${API_BASE}/api/monitoring/error`, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => {});
  } catch {
    // Ignore monitoring errors silently
  }
}

// --- Admin APIs ---

export async function adminLogin(slug, password) {
  return requestJson(`/api/admin/${encodeURIComponent(slug)}/login`, {
    method: "POST",
    body: JSON.stringify({ password }),
  });
}

export async function adminLogout(slug) {
  return requestJson(`/api/admin/${encodeURIComponent(slug)}/logout`, {
    method: "POST",
  });
}

export async function fetchAdminDashboard(slug) {
  return requestJson(`/api/admin/${encodeURIComponent(slug)}/dashboard`, {
    cache: "no-store",
  });
}

export async function updateAdminSettings(slug, settings) {
  return requestJson(`/api/admin/${encodeURIComponent(slug)}/settings`, {
    method: "PATCH",
    body: JSON.stringify(settings),
  });
}

export async function createAdminItem(slug, item) {
  return requestJson(`/api/admin/${encodeURIComponent(slug)}/items`, {
    method: "POST",
    body: JSON.stringify(item),
  });
}

export async function updateAdminItem(slug, itemId, patch) {
  return requestJson(
    `/api/admin/${encodeURIComponent(slug)}/items/${encodeURIComponent(itemId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    }
  );
}

export async function deleteAdminItem(slug, itemId) {
  return requestJson(
    `/api/admin/${encodeURIComponent(slug)}/items/${encodeURIComponent(itemId)}`,
    {
      method: "DELETE",
    }
  );
}

export async function updateAdminCategoryMedia(slug, categoryId, patch) {
  return requestJson(
    `/api/admin/${encodeURIComponent(slug)}/categories/${encodeURIComponent(
      categoryId
    )}`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    }
  );
}

export async function uploadAdminMedia(slug, { file, kind = "general", targetId = "" }) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("kind", kind);
  if (targetId) {
    formData.append("targetId", targetId);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);

  try {
    const res = await fetch(
      `${API_BASE}/api/admin/${encodeURIComponent(slug)}/media/upload`,
      {
        method: "POST",
        credentials: "include",
        body: formData,
        signal: controller.signal,
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error || `Upload failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function deleteAdminMedia(slug, assetId) {
  return requestJson(
    `/api/admin/${encodeURIComponent(slug)}/media/${encodeURIComponent(assetId)}`,
    {
      method: "DELETE",
    }
  );
}
