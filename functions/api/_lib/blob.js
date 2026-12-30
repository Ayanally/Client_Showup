import { BlobError, Bucket } from "@upstash/blob";

const IMAGE_MIME_MAP = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
};

const VIDEO_MIME_MAP = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 45 * 1024 * 1024;

// Free-tier safety caps kept comfortably below Upstash Blob's 1 GB / 2,000-op free limits
const DEFAULT_MAX_STORAGE_MB = 950;
const DEFAULT_MAX_MONTHLY_OPS = 1800;
const DEFAULT_WARN_THRESHOLD_PCT = 80;

export function getBlobBucket(env) {
  const token =
    typeof env?.UPSTASH_BLOB_TOKEN === "string"
      ? env.UPSTASH_BLOB_TOKEN.trim()
      : "";
  if (!token || token.startsWith("replace-with-")) return null;
  try {
    return new Bucket({
      token,
      cache: "immutable",
      enableTelemetry: false,
    });
  } catch (err) {
    console.error("Upstash Blob init error:", err?.message || err);
    return null;
  }
}

export function getQuotaConfig(env) {
  const maxStorageMbRaw = Number(env?.BLOB_MAX_STORAGE_MB);
  const maxMonthlyOpsRaw = Number(env?.BLOB_MAX_MONTHLY_OPS);
  const warnPctRaw = Number(env?.BLOB_WARN_THRESHOLD_PCT);

  const maxStorageMb =
    Number.isFinite(maxStorageMbRaw) && maxStorageMbRaw > 0
      ? maxStorageMbRaw
      : DEFAULT_MAX_STORAGE_MB;
  const maxMonthlyOps =
    Number.isFinite(maxMonthlyOpsRaw) && maxMonthlyOpsRaw > 0
      ? Math.floor(maxMonthlyOpsRaw)
      : DEFAULT_MAX_MONTHLY_OPS;
  const warnThresholdPct =
    Number.isFinite(warnPctRaw) && warnPctRaw > 0 && warnPctRaw < 100
      ? warnPctRaw
      : DEFAULT_WARN_THRESHOLD_PCT;

  return {
    limitMb: maxStorageMb,
    limitBytes: Math.round(maxStorageMb * 1024 * 1024),
    monthlyOpsLimit: maxMonthlyOps,
    warnThresholdPct,
  };
}

export async function getStorageUsage(db, env) {
  const cfg = getQuotaConfig(env);
  const [sizeRow, opsRow, monthAssetsRow] = await Promise.all([
    db
      .prepare(
        "SELECT COALESCE(SUM(size_bytes), 0) AS used_bytes, COUNT(*) AS asset_count FROM media_assets"
      )
      .first()
      .catch(() => ({ used_bytes: 0, asset_count: 0 })),
    db
      .prepare(
        `SELECT COUNT(*) AS monthly_ops FROM analytics_events
         WHERE event_type = 'media_upload'
           AND created_at >= strftime('%Y-%m-01 00:00:00', 'now')`
      )
      .first()
      .catch(() => ({ monthly_ops: 0 })),
    db
      .prepare(
        `SELECT COUNT(*) AS monthly_assets FROM media_assets
         WHERE created_at >= strftime('%Y-%m-01 00:00:00', 'now')`
      )
      .first()
      .catch(() => ({ monthly_assets: 0 })),
  ]);

  const usedBytes = Number(sizeRow?.used_bytes || 0);
  const assetCount = Number(sizeRow?.asset_count || 0);
  const monthlyOps = Math.max(
    Number(opsRow?.monthly_ops || 0),
    Number(monthAssetsRow?.monthly_assets || 0)
  );

  const usedPct = Math.min(
    100,
    Math.round((usedBytes / Math.max(1, cfg.limitBytes)) * 100)
  );
  const opsPct = Math.min(
    100,
    Math.round((monthlyOps / Math.max(1, cfg.monthlyOpsLimit)) * 100)
  );

  return {
    provider: "upstash_blob",
    usedBytes,
    limitBytes: cfg.limitBytes,
    limitMb: cfg.limitMb,
    assetCount,
    monthlyOps,
    monthlyOpsLimit: cfg.monthlyOpsLimit,
    usedPct,
    opsPct,
    warnThresholdPct: cfg.warnThresholdPct,
    isNearLimit:
      usedPct >= cfg.warnThresholdPct || opsPct >= cfg.warnThresholdPct,
    isLimitReached:
      usedBytes >= cfg.limitBytes || monthlyOps >= cfg.monthlyOpsLimit,
  };
}

export function inferMediaExtension(mimeType, fileName = "") {
  const cleanMime = String(mimeType || "").toLowerCase().split(";")[0].trim();
  if (IMAGE_MIME_MAP[cleanMime]) {
    return {
      isVideo: false,
      contentType: cleanMime,
      ext: IMAGE_MIME_MAP[cleanMime],
    };
  }
  if (VIDEO_MIME_MAP[cleanMime]) {
    return {
      isVideo: true,
      contentType: cleanMime,
      ext: VIDEO_MIME_MAP[cleanMime],
    };
  }

  const extMatch = String(fileName).toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch?.[1];
  if (ext === "jpg" || ext === "jpeg")
    return { isVideo: false, contentType: "image/jpeg", ext: "jpg" };
  if (ext === "png")
    return { isVideo: false, contentType: "image/png", ext: "png" };
  if (ext === "webp")
    return { isVideo: false, contentType: "image/webp", ext: "webp" };
  if (ext === "avif")
    return { isVideo: false, contentType: "image/avif", ext: "avif" };
  if (ext === "gif")
    return { isVideo: false, contentType: "image/gif", ext: "gif" };
  if (ext === "mp4")
    return { isVideo: true, contentType: "video/mp4", ext: "mp4" };
  if (ext === "webm")
    return { isVideo: true, contentType: "video/webm", ext: "webm" };
  if (ext === "mov")
    return { isVideo: true, contentType: "video/quicktime", ext: "mov" };

  return null;
}

export function validateMediaForKind(kind, file) {
  const info = inferMediaExtension(file?.type, file?.name);
  if (!info) {
    return {
      ok: false,
      error:
        "Unsupported file format. Use JPG, PNG, WebP, AVIF, GIF, MP4, WebM, or MOV.",
    };
  }

  if ((kind === "dish_photo" || kind === "category_poster") && info.isVideo) {
    return {
      ok: false,
      error:
        "Dish photos and posters must be image files (JPG, PNG, WebP, AVIF, GIF).",
    };
  }
  if (kind === "category_video" && !info.isVideo) {
    return {
      ok: false,
      error: "Category reels must be MP4, WebM, or MOV video files.",
    };
  }

  const maxBytes = info.isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      error: `File is too large. Maximum allowed size is ${maxMb} MB.`,
    };
  }
  if (file.size <= 0) {
    return { ok: false, error: "Uploaded file is empty." };
  }

  return { ok: true, ...info };
}

export function buildMediaObjectKey(cafeSlug, kind, ext) {
  const safeSlug = String(cafeSlug || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
  const folderMap = {
    dish_photo: "dishes",
    category_video: "videos",
    category_poster: "posters",
    general: "uploads",
  };
  const folder = folderMap[kind] || "uploads";
  const stamp = Date.now().toString(36);
  const rand = crypto.randomUUID().slice(0, 8);
  return `cafes/${safeSlug}/${folder}/${stamp}-${rand}.${ext}`;
}

export function buildMediaProxyUrl(objectKey) {
  return `/api/media/${objectKey}`;
}

export function sanitizeBlobKey(rawKey) {
  if (!rawKey || typeof rawKey !== "string") return null;
  try {
    const decoded = decodeURIComponent(rawKey).replace(/^\/+/, "");
    if (!decoded || decoded.includes("..") || decoded.includes("\\")) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function extractOwnedBlobKey(url, cafeSlug) {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  const safeSlug = String(cafeSlug || "").replace(/[^a-zA-Z0-9_-]/g, "_");
  const requiredPrefix = `cafes/${safeSlug}/`;

  let candidate = null;
  if (trimmed.startsWith("/api/media/")) {
    candidate = trimmed.slice("/api/media/".length);
  } else {
    const apiIdx = trimmed.indexOf("/api/media/");
    if (apiIdx !== -1) {
      candidate = trimmed.slice(apiIdx + "/api/media/".length);
    }
  }

  const sanitized = sanitizeBlobKey(candidate);
  if (!sanitized || !sanitized.startsWith(requiredPrefix)) {
    return null;
  }
  return sanitized;
}

export async function deleteOwnedBlobByUrl(db, bucket, url, cafeId, cafeSlug) {
  const ownedKey = extractOwnedBlobKey(url, cafeSlug);
  if (!ownedKey) return false;

  if (bucket) {
    await bucket.del(ownedKey).catch(() => {});
  }
  await db
    .prepare("DELETE FROM media_assets WHERE cafe_id = ? AND object_key = ?")
    .bind(cafeId, ownedKey)
    .run()
    .catch(() => {});
  return true;
}

export function mapBlobErrorToHttp(err) {
  if (BlobError.is(err)) {
    const msgLower = String(err.message || "").toLowerCase();
    if (
      err.code === "rate_limited" ||
      err.code === "mint_backoff" ||
      err.status === 429 ||
      err.status === 402 ||
      msgLower.includes("limit") ||
      msgLower.includes("quota")
    ) {
      return {
        status: 429,
        error:
          "Upstash Blob free-tier quota or rate limit was reached. Uploads are safely paused with $0 charges until the limit resets or unused media is deleted.",
      };
    }
    if (err.code === "too_large" || err.status === 413) {
      return { status: 413, error: "File exceeds maximum allowed upload size." };
    }
    if (err.code === "content_type_not_allowed") {
      return { status: 400, error: "File content type is not allowed." };
    }
    if (err.code === "unauthorized" || err.code === "forbidden") {
      return {
        status: 502,
        error:
          "Upstash Blob credentials were rejected. Verify UPSTASH_BLOB_TOKEN in Cloudflare environment secrets.",
      };
    }
    if (err.code === "not_found") {
      return { status: 404, error: "Media file not found." };
    }
    if (err.code === "range_not_satisfiable") {
      return { status: 416, error: "Requested byte range is out of bounds." };
    }
    return {
      status: err.status >= 400 && err.status < 600 ? err.status : 502,
      error: err.message || "Storage operation failed.",
    };
  }

  return {
    status: 502,
    error: "Object storage request failed cleanly without incurring charges.",
  };
}
