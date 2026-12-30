import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  createAdminToken,
  getAdminCookieName,
  parseCookies,
  verifyAdminToken,
  verifyPassword,
} from "./_lib/auth.js";
import {
  checkRateLimit,
  sendTelegramAlert,
  verifyTurnstile,
} from "./_lib/security.js";
import {
  buildMediaObjectKey,
  buildMediaProxyUrl,
  deleteOwnedBlobByUrl,
  extractOwnedBlobKey,
  getBlobBucket,
  getStorageUsage,
  mapBlobErrorToHttp,
  sanitizeBlobKey,
  validateMediaForKind,
} from "./_lib/blob.js";

const app = new Hono().basePath("/api");

app.use("*", async (c, next) => {
  const rawAllowed = c.env?.ALLOWED_ORIGINS || "";
  const allowedList = rawAllowed
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const middleware = cors({
    origin: (origin) => {
      if (!origin) return origin;
      try {
        const reqOrigin = new URL(c.req.url).origin;
        if (origin === reqOrigin) return origin;
      } catch {}
      if (allowedList.includes(origin)) return origin;
      return null;
    },
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Range", "If-None-Match"],
    credentials: true,
    maxAge: 86400,
  });

  return middleware(c, next);
});

function getClientIp(c) {
  return (
    c.req.header("CF-Connecting-IP") ||
    c.req.header("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function getCafeBySlug(db, slug) {
  return db
    .prepare(
      "SELECT id, slug, name, tagline, google_place_id, whatsapp_number, admin_password_hash, booking_enabled, nutrition_enabled FROM cafes WHERE slug = ? LIMIT 1"
    )
    .bind(slug)
    .first();
}

function generateFourDigitCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

// ---------------------------------------------------------------------------
// Health & Menu
// ---------------------------------------------------------------------------

app.get("/health", async (c) => {
  try {
    await c.env.DB.prepare("SELECT 1 AS ok").first();
    const bucket = getBlobBucket(c.env);
    return c.json({
      ok: true,
      db: "connected",
      storage: bucket ? "connected" : "unconfigured",
      provider: "upstash_blob",
    });
  } catch (err) {
    return c.json({ ok: false, error: err?.message || "DB unavailable" }, 500);
  }
});

app.get("/media/*", async (c) => {
  const bucket = getBlobBucket(c.env);
  if (!bucket) {
    return c.json(
      { error: "Upstash Blob storage is not configured (missing UPSTASH_BLOB_TOKEN)." },
      503
    );
  }

  const rawKey = c.req.path.replace(/^\/api\/media\/?/, "");
  const key = sanitizeBlobKey(rawKey);
  if (!key) {
    return c.json({ error: "Invalid media key" }, 400);
  }

  const rangeHeader = c.req.header("Range");
  const ifNoneMatch = c.req.header("If-None-Match");

  try {
    const result = await bucket.get(key, {
      range: rangeHeader || null,
      ifNoneMatch: ifNoneMatch || null,
    });

    const headers = new Headers();
    headers.set("Content-Type", result.contentType || "application/octet-stream");
    headers.set("Accept-Ranges", "bytes");
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
    if (result.etag) headers.set("ETag", result.etag);

    if (result.range) {
      const { offset, length } = result.range;
      headers.set("Content-Range", `bytes ${offset}-${offset + length - 1}/${result.size}`);
      headers.set("Content-Length", String(length));
      return new Response(result.body, { status: 206, headers });
    }

    headers.set("Content-Length", String(result.size));
    return new Response(result.body, { status: 200, headers });
  } catch (err) {
    if (err?.code === "not_modified") {
      return new Response(null, { status: 304 });
    }
    const mapped = mapBlobErrorToHttp(err);
    return c.json({ error: mapped.error }, mapped.status);
  }
});

app.get("/menu/:slug", async (c) => {
  const slug = c.req.param("slug");
  const db = c.env.DB;
  const cafe = await getCafeBySlug(db, slug);
  if (!cafe) {
    return c.json({ error: "Cafe not found" }, 404);
  }

  const catRes = await db
    .prepare(
      `SELECT id, slug, name, italic_subtitle, description, section_label,
              video_url, video_duration_label, poster_url, default_item_id, sort_order
       FROM categories WHERE cafe_id = ? ORDER BY sort_order ASC`
    )
    .bind(cafe.id)
    .all();

  const itemRes = await db
    .prepare(
      `SELECT id, category_id, name, description, price, image_url,
              is_available, is_bestseller, is_chef_special, tags_json,
              serving_size, nutrition_json, sort_order
       FROM items WHERE cafe_id = ? ORDER BY sort_order ASC`
    )
    .bind(cafe.id)
    .all();

  const itemsByCategory = new Map();
  let chefSpecialId = null;

  for (const row of itemRes.results || []) {
    if (row.is_chef_special === 1 && row.is_available === 1 && !chefSpecialId) {
      chefSpecialId = row.id;
    }
    const mapped = {
      id: row.id,
      name: row.name,
      description: row.description,
      price: row.price,
      image: row.image_url,
      isAvailable: row.is_available === 1,
      isBestseller: row.is_bestseller === 1,
      isChefSpecial: row.is_chef_special === 1,
      tags: safeJsonParse(row.tags_json, []),
      servingSize: row.serving_size || "",
      nutrition: safeJsonParse(row.nutrition_json, null),
    };
    if (!itemsByCategory.has(row.category_id)) {
      itemsByCategory.set(row.category_id, []);
    }
    itemsByCategory.get(row.category_id).push(mapped);
  }

  const categories = (catRes.results || []).map((cat) => {
    const allItems = itemsByCategory.get(cat.id) || [];
    const availableItems = allItems.filter((item) => item.isAvailable);
    return {
      id: cat.slug,
      dbId: cat.id,
      name: cat.name,
      italicSubtitle: cat.italic_subtitle,
      description: cat.description,
      sectionLabel: cat.section_label || `CHOOSE YOUR ${cat.name.toUpperCase()}`,
      videoUrl: cat.video_url || "",
      videoDurationLabel: cat.video_duration_label || "0:12",
      poster: cat.poster_url,
      thumbnail: cat.poster_url,
      defaultItemId: cat.default_item_id || availableItems[0]?.id || allItems[0]?.id || "",
      items: availableItems.length > 0 ? availableItems : allItems,
    };
  });

  c.header("Cache-Control", "no-store, max-age=0");
  return c.json({
    cafe: {
      id: cafe.id,
      slug: cafe.slug,
      name: cafe.name,
      tagline: cafe.tagline,
      googlePlaceId: cafe.google_place_id || "",
      whatsappNumber: cafe.whatsapp_number || "",
      bookingEnabled: cafe.booking_enabled === 1,
      nutritionEnabled: cafe.nutrition_enabled === 1,
      chefSpecialId,
    },
    categories,
  });
});

// ---------------------------------------------------------------------------
// Table Order Sheet Sessions & Item-Level Reviews
// ---------------------------------------------------------------------------

const sessionSchema = z.object({
  cafeSlug: z.string().min(1).max(80),
  sessionId: z.string().max(80).optional(),
  tableLabel: z.string().max(32).optional().nullable(),
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        name: z.string().min(1).max(120),
        quantity: z.number().int().min(1).max(50),
      })
    )
    .min(1)
    .max(40),
});

app.post("/session", async (c) => {
  const ip = getClientIp(c);
  if (!checkRateLimit(`session:${ip}`, 40, 60_000)) {
    return c.json({ error: "Too many requests" }, 429);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = sessionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid order sheet payload" }, 400);
  }

  const { cafeSlug, sessionId, tableLabel, items } = parsed.data;
  const db = c.env.DB;
  const cafe = await getCafeBySlug(db, cafeSlug);
  if (!cafe) {
    return c.json({ error: "Cafe not found" }, 404);
  }

  const serializedItems = JSON.stringify(items);

  if (sessionId) {
    const existing = await db
      .prepare("SELECT id, short_code, created_at FROM sessions WHERE id = ? AND cafe_id = ?")
      .bind(sessionId, cafe.id)
      .first();

    if (existing) {
      await db
        .prepare(
          "UPDATE sessions SET items_json = ?, table_label = COALESCE(?, table_label), updated_at = datetime('now') WHERE id = ?"
        )
        .bind(serializedItems, tableLabel || null, existing.id)
        .run();

      await db
        .prepare(
          "INSERT INTO analytics_events (cafe_id, event_type, table_label, metadata_json) VALUES (?, 'order_sheet_open', ?, ?)"
        )
        .bind(cafe.id, tableLabel || null, JSON.stringify({ itemCount: items.length }))
        .run();

      return c.json({
        sessionId: existing.id,
        shortCode: existing.short_code,
        createdAt: existing.created_at,
      });
    }
  }

  const newId = crypto.randomUUID();
  const shortCode = generateFourDigitCode();

  await db
    .prepare(
      "INSERT INTO sessions (id, cafe_id, short_code, table_label, items_json) VALUES (?, ?, ?, ?, ?)"
    )
    .bind(newId, cafe.id, shortCode, tableLabel || null, serializedItems)
    .run();

  await db
    .prepare(
      "INSERT INTO analytics_events (cafe_id, event_type, table_label, metadata_json) VALUES (?, 'order_sheet_open', ?, ?)"
    )
    .bind(cafe.id, tableLabel || null, JSON.stringify({ itemCount: items.length }))
    .run();

  return c.json(
    {
      sessionId: newId,
      shortCode,
      createdAt: new Date().toISOString(),
    },
    201
  );
});

app.get("/session/:id", async (c) => {
  const id = c.req.param("id");
  const row = await c.env.DB.prepare(
    "SELECT id, cafe_id, short_code, table_label, items_json, ratings_json, created_at, rated_at FROM sessions WHERE id = ? LIMIT 1"
  )
    .bind(id)
    .first();

  if (!row) {
    return c.json({ error: "Session not found" }, 404);
  }

  return c.json({
    sessionId: row.id,
    shortCode: row.short_code,
    tableLabel: row.table_label,
    items: safeJsonParse(row.items_json, []),
    ratings: safeJsonParse(row.ratings_json, null),
    createdAt: row.created_at,
    ratedAt: row.rated_at,
  });
});

const ratingSchema = z.object({
  cafeSlug: z.string().min(1).max(80),
  sessionId: z.string().min(1).max(80),
  turnstileToken: z.string().optional(),
  ratings: z
    .array(
      z.object({
        itemId: z.string().min(1).max(80),
        stars: z.number().int().min(1).max(5),
      })
    )
    .min(1)
    .max(40),
});

app.post("/rating", async (c) => {
  const ip = getClientIp(c);
  if (!checkRateLimit(`rating:${ip}`, 20, 60_000)) {
    return c.json({ error: "Too many rating requests" }, 429);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = ratingSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid rating payload" }, 400);
  }

  const turnstile = await verifyTurnstile(
    parsed.data.turnstileToken,
    ip,
    c.env.TURNSTILE_SECRET_KEY
  );
  if (!turnstile.ok) {
    return c.json({ error: "Human verification failed" }, 403);
  }

  const db = c.env.DB;
  const cafe = await getCafeBySlug(db, parsed.data.cafeSlug);
  if (!cafe) return c.json({ error: "Cafe not found" }, 404);

  const session = await db
    .prepare("SELECT id, rated_at FROM sessions WHERE id = ? AND cafe_id = ?")
    .bind(parsed.data.sessionId, cafe.id)
    .first();

  if (!session) {
    return c.json({ error: "Order session not found" }, 404);
  }
  if (session.rated_at) {
    return c.json({ error: "Ratings already submitted for this session" }, 409);
  }

  await db
    .prepare(
      "UPDATE sessions SET ratings_json = ?, rated_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
    )
    .bind(JSON.stringify(parsed.data.ratings), session.id)
    .run();

  await db
    .prepare(
      "INSERT INTO analytics_events (cafe_id, event_type, metadata_json) VALUES (?, 'rating_submit', ?)"
    )
    .bind(cafe.id, JSON.stringify({ count: parsed.data.ratings.length }))
    .run();

  return c.json({ ok: true });
});

const feedbackSchema = z.object({
  cafeSlug: z.string().min(1).max(80),
  sessionId: z.string().max(80).optional().nullable(),
  guestName: z.string().max(80).optional(),
  guestContact: z.string().max(80).optional(),
  message: z.string().trim().min(3).max(1000),
  turnstileToken: z.string().optional(),
});

app.post("/feedback", async (c) => {
  const ip = getClientIp(c);
  if (!checkRateLimit(`feedback:${ip}`, 15, 60_000)) {
    return c.json({ error: "Too many feedback submissions" }, 429);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = feedbackSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Please write at least 3 characters" }, 400);
  }

  const turnstile = await verifyTurnstile(
    parsed.data.turnstileToken,
    ip,
    c.env.TURNSTILE_SECRET_KEY
  );
  if (!turnstile.ok) {
    return c.json({ error: "Human verification failed" }, 403);
  }

  const db = c.env.DB;
  const cafe = await getCafeBySlug(db, parsed.data.cafeSlug);
  if (!cafe) return c.json({ error: "Cafe not found" }, 404);

  const feedbackId = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO private_feedback (id, cafe_id, session_id, guest_name, guest_contact, message) VALUES (?, ?, ?, ?, ?, ?)"
    )
    .bind(
      feedbackId,
      cafe.id,
      parsed.data.sessionId || null,
      parsed.data.guestName?.trim() || null,
      parsed.data.guestContact?.trim() || null,
      parsed.data.message
    )
    .run();

  await db
    .prepare(
      "INSERT INTO analytics_events (cafe_id, event_type) VALUES (?, 'feedback_submit')"
    )
    .bind(cafe.id)
    .run();

  await sendTelegramAlert(
    c.env,
    `One4All Private Feedback (${cafe.name}):\n${parsed.data.message}`
  );

  const cleanWa = (cafe.whatsapp_number || "").replace(/\D/g, "");
  const whatsappUrl = cleanWa
    ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(
        `Hi ${cafe.name} team — feedback from my visit:\n${parsed.data.message}`
      )}`
    : null;

  return c.json({ ok: true, id: feedbackId, whatsappUrl }, 201);
});

// ---------------------------------------------------------------------------
// Analytics, Error Monitoring & Optional Reservations (Friend's Module Slot)
// ---------------------------------------------------------------------------

const analyticsSchema = z.object({
  cafeSlug: z.string().min(1).max(80),
  eventType: z.enum([
    "menu_scan",
    "menu_view",
    "order_sheet_open",
    "google_review_click",
  ]),
  tableLabel: z.string().max(32).optional().nullable(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

app.post("/analytics/event", async (c) => {
  const ip = getClientIp(c);
  if (!checkRateLimit(`analytics:${ip}`, 120, 60_000)) {
    return c.json({ ok: true });
  }

  const body = await c.req.json().catch(() => null);
  const parsed = analyticsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid analytics event" }, 400);
  }

  const cafe = await getCafeBySlug(c.env.DB, parsed.data.cafeSlug);
  if (!cafe) return c.json({ ok: true });

  await c.env.DB.prepare(
    "INSERT INTO analytics_events (cafe_id, event_type, table_label, metadata_json) VALUES (?, ?, ?, ?)"
  )
    .bind(
      cafe.id,
      parsed.data.eventType,
      parsed.data.tableLabel || null,
      parsed.data.metadata ? JSON.stringify(parsed.data.metadata) : null
    )
    .run();

  return c.json({ ok: true });
});

const errorLogSchema = z.object({
  cafeSlug: z.string().max(80).optional().nullable(),
  message: z.string().min(1).max(500),
  stack: z.string().max(2000).optional().nullable(),
  url: z.string().max(400).optional().nullable(),
});

app.post("/monitoring/error", async (c) => {
  const ip = getClientIp(c);
  if (!checkRateLimit(`err:${ip}`, 20, 60_000)) {
    return c.json({ ok: true });
  }
  const body = await c.req.json().catch(() => null);
  const parsed = errorLogSchema.safeParse(body);
  if (!parsed.success) return c.json({ ok: false }, 400);

  await c.env.DB.prepare(
    "INSERT INTO client_errors (cafe_slug, message, stack, url, user_agent) VALUES (?, ?, ?, ?, ?)"
  )
    .bind(
      parsed.data.cafeSlug || null,
      parsed.data.message,
      parsed.data.stack || null,
      parsed.data.url || null,
      c.req.header("User-Agent")?.slice(0, 240) || null
    )
    .run();

  return c.json({ ok: true });
});

const reservationSchema = z.object({
  cafeSlug: z.string().min(1).max(80),
  guestName: z.string().trim().min(1).max(80),
  guestPhone: z.string().max(24).optional(),
  partySize: z.number().int().min(1).max(20),
  date: z.string().min(8).max(20),
  timeSlot: z.string().min(2).max(24),
  seating: z.string().max(40).optional(),
});

app.post("/reservations", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = reservationSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid reservation details" }, 400);
  }

  const cafe = await getCafeBySlug(c.env.DB, parsed.data.cafeSlug);
  if (!cafe) return c.json({ error: "Cafe not found" }, 404);
  if (cafe.booking_enabled !== 1) {
    return c.json(
      { error: "Table booking is not enabled for this cafe yet" },
      403
    );
  }

  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO reservations (id, cafe_id, guest_name, guest_phone, party_size, reservation_date, slot_time, seating)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      cafe.id,
      parsed.data.guestName,
      parsed.data.guestPhone || null,
      parsed.data.partySize,
      parsed.data.date,
      parsed.data.timeSlot,
      parsed.data.seating || null
    )
    .run();

  return c.json({ ok: true, id }, 201);
});

// ---------------------------------------------------------------------------
// Cafe Admin Dashboard & Menu Editor (/api/admin/:slug/*)
// ---------------------------------------------------------------------------

async function requireAdmin(c, next) {
  const slug = c.req.param("slug");
  const cookies = parseCookies(c.req.header("Cookie") || "");
  const token = cookies[getAdminCookieName(slug)];
  const valid = await verifyAdminToken(token, slug, c.env);
  if (!valid) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  await next();
}

app.post("/admin/:slug/login", async (c) => {
  const ip = getClientIp(c);
  if (!checkRateLimit(`admin-login:${ip}`, 10, 60_000)) {
    return c.json({ error: "Too many login attempts" }, 429);
  }

  const slug = c.req.param("slug");
  const body = await c.req.json().catch(() => null);
  const password = body?.password;
  if (typeof password !== "string" || !password) {
    return c.json({ error: "Password required" }, 400);
  }

  const cafe = await getCafeBySlug(c.env.DB, slug);
  if (!cafe) return c.json({ error: "Cafe not found" }, 404);

  const ok = await verifyPassword(password, cafe.admin_password_hash);
  if (!ok) {
    return c.json({ error: "Invalid password" }, 401);
  }

  const token = await createAdminToken(slug, c.env);
  const cookieName = getAdminCookieName(slug);
  const isHttps = c.req.url.startsWith("https://");
  const cookieParts = [
    `${cookieName}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${60 * 60 * 12}`,
  ];
  if (isHttps) cookieParts.push("Secure");

  c.header("Set-Cookie", cookieParts.join("; "));
  return c.json({ ok: true, cafeName: cafe.name });
});

app.post("/admin/:slug/logout", (c) => {
  const slug = c.req.param("slug");
  c.header(
    "Set-Cookie",
    `${getAdminCookieName(slug)}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
  return c.json({ ok: true });
});

app.get("/admin/:slug/dashboard", requireAdmin, async (c) => {
  const slug = c.req.param("slug");
  const db = c.env.DB;
  const cafe = await getCafeBySlug(db, slug);
  if (!cafe) return c.json({ error: "Cafe not found" }, 404);

  const [catRes, itemRes, sessionRes, feedbackRes, eventsRes, errorsRes, mediaRes, storageUsage] =
    await Promise.all([
      db
        .prepare(
          "SELECT id, slug, name, video_url, poster_url, sort_order FROM categories WHERE cafe_id = ? ORDER BY sort_order ASC"
        )
        .bind(cafe.id)
        .all(),
      db
        .prepare(
          `SELECT id, category_id, name, description, price, image_url,
                  is_available, is_bestseller, is_chef_special, tags_json, sort_order
           FROM items WHERE cafe_id = ? ORDER BY sort_order ASC`
        )
        .bind(cafe.id)
        .all(),
      db
        .prepare(
          "SELECT ratings_json FROM sessions WHERE cafe_id = ? AND ratings_json IS NOT NULL"
        )
        .bind(cafe.id)
        .all(),
      db
        .prepare(
          "SELECT id, guest_name, guest_contact, message, created_at FROM private_feedback WHERE cafe_id = ? ORDER BY created_at DESC LIMIT 40"
        )
        .bind(cafe.id)
        .all(),
      db
        .prepare(
          "SELECT event_type, COUNT(*) AS total FROM analytics_events WHERE cafe_id = ? GROUP BY event_type"
        )
        .bind(cafe.id)
        .all(),
      db
        .prepare(
          "SELECT id, message, url, created_at FROM client_errors WHERE cafe_slug = ? OR cafe_slug IS NULL ORDER BY created_at DESC LIMIT 15"
        )
        .bind(slug)
        .all(),
      db
        .prepare(
          `SELECT id, object_key, public_url, media_kind, target_type, target_id,
                  original_filename, content_type, size_bytes, created_at
           FROM media_assets WHERE cafe_id = ? ORDER BY created_at DESC LIMIT 60`
        )
        .bind(cafe.id)
        .all()
        .catch(() => ({ results: [] })),
      getStorageUsage(db, c.env),
    ]);

  const itemNameMap = new Map();
  for (const it of itemRes.results || []) {
    itemNameMap.set(it.id, it.name);
  }

  const ratingAgg = new Map();
  for (const s of sessionRes.results || []) {
    const entries = safeJsonParse(s.ratings_json, []);
    for (const r of entries) {
      if (!r?.itemId || typeof r?.stars !== "number") continue;
      const cur = ratingAgg.get(r.itemId) || { sum: 0, count: 0 };
      cur.sum += r.stars;
      cur.count += 1;
      ratingAgg.set(r.itemId, cur);
    }
  }

  const itemRatings = Array.from(ratingAgg.entries())
    .map(([itemId, agg]) => ({
      itemId,
      name: itemNameMap.get(itemId) || itemId,
      avgStars: Number((agg.sum / agg.count).toFixed(1)),
      ratingCount: agg.count,
    }))
    .sort((a, b) => b.avgStars - a.avgStars || b.ratingCount - a.ratingCount);

  const analytics = {};
  for (const ev of eventsRes.results || []) {
    analytics[ev.event_type] = ev.total;
  }

  c.header("Cache-Control", "no-store, max-age=0");
  return c.json({
    cafe: {
      slug: cafe.slug,
      name: cafe.name,
      tagline: cafe.tagline,
      googlePlaceId: cafe.google_place_id || "",
      whatsappNumber: cafe.whatsapp_number || "",
      bookingEnabled: cafe.booking_enabled === 1,
      nutritionEnabled: cafe.nutrition_enabled === 1,
    },
    analytics,
    storageConfigured: Boolean(getBlobBucket(c.env)),
    storageProvider: "upstash_blob",
    storageUsage,
    itemRatings,
    feedback: feedbackRes.results || [],
    errors: errorsRes.results || [],
    categories: (catRes.results || []).map((cat) => ({
      id: cat.id,
      slug: cat.slug,
      name: cat.name,
      videoUrl: cat.video_url || "",
      posterUrl: cat.poster_url || "",
      sortOrder: cat.sort_order,
    })),
    mediaAssets: (mediaRes.results || []).map((m) => ({
      id: m.id,
      objectKey: m.object_key,
      publicUrl: m.public_url,
      mediaKind: m.media_kind,
      targetType: m.target_type,
      targetId: m.target_id,
      originalFilename: m.original_filename,
      contentType: m.content_type,
      sizeBytes: m.size_bytes,
      createdAt: m.created_at,
    })),
    items: (itemRes.results || []).map((row) => ({
      id: row.id,
      categoryId: row.category_id,
      name: row.name,
      description: row.description,
      price: row.price,
      imageUrl: row.image_url,
      isAvailable: row.is_available === 1,
      isBestseller: row.is_bestseller === 1,
      isChefSpecial: row.is_chef_special === 1,
      tags: safeJsonParse(row.tags_json, []),
      sortOrder: row.sort_order,
    })),
  });
});

const settingsPatchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  tagline: z.string().trim().max(120).optional(),
  googlePlaceId: z.string().trim().max(120).optional(),
  whatsappNumber: z.string().trim().max(24).optional(),
  bookingEnabled: z.boolean().optional(),
  nutritionEnabled: z.boolean().optional(),
});

app.patch("/admin/:slug/settings", requireAdmin, async (c) => {
  const slug = c.req.param("slug");
  const body = await c.req.json().catch(() => null);
  const parsed = settingsPatchSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid settings" }, 400);

  const cafe = await getCafeBySlug(c.env.DB, slug);
  if (!cafe) return c.json({ error: "Cafe not found" }, 404);

  const d = parsed.data;
  await c.env.DB.prepare(
    `UPDATE cafes SET
      name = COALESCE(?, name),
      tagline = COALESCE(?, tagline),
      google_place_id = COALESCE(?, google_place_id),
      whatsapp_number = COALESCE(?, whatsapp_number),
      booking_enabled = COALESCE(?, booking_enabled),
      nutrition_enabled = COALESCE(?, nutrition_enabled)
     WHERE id = ?`
  )
    .bind(
      d.name ?? null,
      d.tagline ?? null,
      d.googlePlaceId ?? null,
      d.whatsappNumber ?? null,
      d.bookingEnabled === undefined ? null : d.bookingEnabled ? 1 : 0,
      d.nutritionEnabled === undefined ? null : d.nutritionEnabled ? 1 : 0,
      cafe.id
    )
    .run();

  return c.json({ ok: true });
});

const createItemSchema = z.object({
  categoryId: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240).default(""),
  price: z.number().int().min(1).max(50000),
  imageUrl: z.string().trim().max(500).default(""),
  isBestseller: z.boolean().default(false),
  tags: z.array(z.string().max(24)).max(10).default(["veg"]),
});

app.post("/admin/:slug/items", requireAdmin, async (c) => {
  const slug = c.req.param("slug");
  const body = await c.req.json().catch(() => null);
  const parsed = createItemSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid item payload" }, 400);

  const cafe = await getCafeBySlug(c.env.DB, slug);
  if (!cafe) return c.json({ error: "Cafe not found" }, 404);

  const d = parsed.data;
  const itemSlug = d.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const id = `${itemSlug || "dish"}-${crypto.randomUUID().slice(0, 6)}`;

  await c.env.DB.prepare(
    `INSERT INTO items (
      id, cafe_id, category_id, name, description, price, image_url,
      is_available, is_bestseller, is_chef_special, tags_json, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 0, ?, 99)`
  )
    .bind(
      id,
      cafe.id,
      d.categoryId,
      d.name,
      d.description,
      d.price,
      d.imageUrl,
      d.isBestseller ? 1 : 0,
      JSON.stringify(d.tags)
    )
    .run();

  return c.json({ ok: true, id }, 201);
});

const patchItemSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(240).optional(),
  price: z.number().int().min(1).max(50000).optional(),
  imageUrl: z.string().trim().max(500).optional(),
  isAvailable: z.boolean().optional(),
  isBestseller: z.boolean().optional(),
  isChefSpecial: z.boolean().optional(),
  tags: z.array(z.string().max(24)).max(10).optional(),
});

app.patch("/admin/:slug/items/:itemId", requireAdmin, async (c) => {
  const slug = c.req.param("slug");
  const itemId = c.req.param("itemId");
  const body = await c.req.json().catch(() => null);
  const parsed = patchItemSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid update payload" }, 400);

  const cafe = await getCafeBySlug(c.env.DB, slug);
  if (!cafe) return c.json({ error: "Cafe not found" }, 404);

  const existingItem = await c.env.DB.prepare(
    "SELECT id, image_url FROM items WHERE id = ? AND cafe_id = ?"
  )
    .bind(itemId, cafe.id)
    .first();
  if (!existingItem) return c.json({ error: "Item not found" }, 404);

  const d = parsed.data;
  if (
    d.imageUrl !== undefined &&
    existingItem.image_url &&
    existingItem.image_url !== d.imageUrl
  ) {
    await deleteOwnedBlobByUrl(
      c.env.DB,
      getBlobBucket(c.env),
      existingItem.image_url,
      cafe.id,
      slug
    );
  }

  if (d.isChefSpecial === true) {
    await c.env.DB.prepare(
      "UPDATE items SET is_chef_special = 0 WHERE cafe_id = ?"
    )
      .bind(cafe.id)
      .run();
  }

  await c.env.DB.prepare(
    `UPDATE items SET
      name = COALESCE(?, name),
      description = COALESCE(?, description),
      price = COALESCE(?, price),
      image_url = COALESCE(?, image_url),
      is_available = COALESCE(?, is_available),
      is_bestseller = COALESCE(?, is_bestseller),
      is_chef_special = COALESCE(?, is_chef_special),
      tags_json = COALESCE(?, tags_json)
     WHERE id = ? AND cafe_id = ?`
  )
    .bind(
      d.name ?? null,
      d.description ?? null,
      d.price ?? null,
      d.imageUrl ?? null,
      d.isAvailable === undefined ? null : d.isAvailable ? 1 : 0,
      d.isBestseller === undefined ? null : d.isBestseller ? 1 : 0,
      d.isChefSpecial === undefined ? null : d.isChefSpecial ? 1 : 0,
      d.tags === undefined ? null : JSON.stringify(d.tags),
      itemId,
      cafe.id
    )
    .run();

  return c.json({ ok: true });
});

app.delete("/admin/:slug/items/:itemId", requireAdmin, async (c) => {
  const slug = c.req.param("slug");
  const itemId = c.req.param("itemId");
  const cafe = await getCafeBySlug(c.env.DB, slug);
  if (!cafe) return c.json({ error: "Cafe not found" }, 404);

  const existingItem = await c.env.DB.prepare(
    "SELECT id, image_url FROM items WHERE id = ? AND cafe_id = ?"
  )
    .bind(itemId, cafe.id)
    .first();

  if (existingItem?.image_url) {
    await deleteOwnedBlobByUrl(
      c.env.DB,
      getBlobBucket(c.env),
      existingItem.image_url,
      cafe.id,
      slug
    );
  }

  await c.env.DB.prepare("DELETE FROM items WHERE id = ? AND cafe_id = ?")
    .bind(itemId, cafe.id)
    .run();

  return c.json({ ok: true });
});

const patchCategoryMediaSchema = z.object({
  videoUrl: z.string().trim().max(500).optional(),
  posterUrl: z.string().trim().max(500).optional(),
  videoDurationLabel: z.string().trim().max(24).optional(),
});

app.patch("/admin/:slug/categories/:categoryId", requireAdmin, async (c) => {
  const slug = c.req.param("slug");
  const categoryId = c.req.param("categoryId");
  const body = await c.req.json().catch(() => null);
  const parsed = patchCategoryMediaSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid category media payload" }, 400);

  const cafe = await getCafeBySlug(c.env.DB, slug);
  if (!cafe) return c.json({ error: "Cafe not found" }, 404);

  const existing = await c.env.DB.prepare(
    "SELECT id, video_url, poster_url FROM categories WHERE id = ? AND cafe_id = ?"
  )
    .bind(categoryId, cafe.id)
    .first();
  if (!existing) return c.json({ error: "Category not found" }, 404);

  const bucket = getBlobBucket(c.env);
  const d = parsed.data;
  if (d.videoUrl !== undefined && existing.video_url && existing.video_url !== d.videoUrl) {
    await deleteOwnedBlobByUrl(c.env.DB, bucket, existing.video_url, cafe.id, slug);
  }
  if (d.posterUrl !== undefined && existing.poster_url && existing.poster_url !== d.posterUrl) {
    await deleteOwnedBlobByUrl(c.env.DB, bucket, existing.poster_url, cafe.id, slug);
  }

  await c.env.DB.prepare(
    `UPDATE categories SET
      video_url = COALESCE(?, video_url),
      poster_url = COALESCE(?, poster_url),
      video_duration_label = COALESCE(?, video_duration_label)
     WHERE id = ? AND cafe_id = ?`
  )
    .bind(
      d.videoUrl ?? null,
      d.posterUrl ?? null,
      d.videoDurationLabel ?? null,
      categoryId,
      cafe.id
    )
    .run();

  return c.json({ ok: true });
});

app.get("/admin/:slug/media", requireAdmin, async (c) => {
  const slug = c.req.param("slug");
  const cafe = await getCafeBySlug(c.env.DB, slug);
  if (!cafe) return c.json({ error: "Cafe not found" }, 404);

  const [res, storageUsage] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, object_key, public_url, media_kind, target_type, target_id,
              original_filename, content_type, size_bytes, created_at
       FROM media_assets WHERE cafe_id = ? ORDER BY created_at DESC LIMIT 80`
    )
      .bind(cafe.id)
      .all(),
    getStorageUsage(c.env.DB, c.env),
  ]);

  return c.json({
    storageConfigured: Boolean(getBlobBucket(c.env)),
    storageProvider: "upstash_blob",
    storageUsage,
    mediaAssets: (res.results || []).map((m) => ({
      id: m.id,
      objectKey: m.object_key,
      publicUrl: m.public_url,
      mediaKind: m.media_kind,
      targetType: m.target_type,
      targetId: m.target_id,
      originalFilename: m.original_filename,
      contentType: m.content_type,
      sizeBytes: m.size_bytes,
      createdAt: m.created_at,
    })),
  });
});

app.post("/admin/:slug/media/upload", requireAdmin, async (c) => {
  const bucket = getBlobBucket(c.env);
  if (!bucket) {
    return c.json(
      {
        error:
          "Upstash Blob storage is not configured. Add UPSTASH_BLOB_TOKEN to Cloudflare environment secrets or .dev.vars.",
      },
      503
    );
  }

  const slug = c.req.param("slug");
  const cafe = await getCafeBySlug(c.env.DB, slug);
  if (!cafe) return c.json({ error: "Cafe not found" }, 404);

  const formData = await c.req.formData().catch(() => null);
  if (!formData) {
    return c.json({ error: "Multipart form-data expected" }, 400);
  }

  const file = formData.get("file");
  const kind = String(formData.get("kind") || "general");
  const targetIdRaw = formData.get("targetId");
  const targetId = targetIdRaw ? String(targetIdRaw).trim() : null;

  if (!["dish_photo", "category_video", "category_poster", "general"].includes(kind)) {
    return c.json({ error: "Invalid media kind" }, 400);
  }
  if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
    return c.json({ error: "Missing file upload" }, 400);
  }

  const check = validateMediaForKind(kind, file);
  if (!check.ok) {
    return c.json({ error: check.error }, 400);
  }

  let targetType = null;
  let previousUrlToCleanup = null;

  if (kind === "dish_photo" && targetId) {
    const item = await c.env.DB.prepare(
      "SELECT id, image_url FROM items WHERE id = ? AND cafe_id = ?"
    )
      .bind(targetId, cafe.id)
      .first();
    if (!item) return c.json({ error: "Target dish not found" }, 404);
    targetType = "item";
    previousUrlToCleanup = item.image_url;
  } else if ((kind === "category_video" || kind === "category_poster") && targetId) {
    const cat = await c.env.DB.prepare(
      "SELECT id, video_url, poster_url FROM categories WHERE id = ? AND cafe_id = ?"
    )
      .bind(targetId, cafe.id)
      .first();
    if (!cat) return c.json({ error: "Target category not found" }, 404);
    targetType = "category";
    previousUrlToCleanup = kind === "category_video" ? cat.video_url : cat.poster_url;
  }

  // Free-tier quota protection pre-flight check (never allows silent overages)
  const usage = await getStorageUsage(c.env.DB, c.env);
  if (usage.monthlyOps >= usage.monthlyOpsLimit) {
    return c.json(
      {
        error: `Free-tier monthly write cap reached (${usage.monthlyOps}/${usage.monthlyOpsLimit}). Uploads are paused safely with $0 charges until next month.`,
        quotaExceeded: true,
        storageUsage: usage,
      },
      429
    );
  }

  let replacedBytes = 0;
  const oldOwnedKey = previousUrlToCleanup
    ? extractOwnedBlobKey(previousUrlToCleanup, slug)
    : null;
  if (oldOwnedKey) {
    const prevAsset = await c.env.DB.prepare(
      "SELECT size_bytes FROM media_assets WHERE cafe_id = ? AND object_key = ?"
    )
      .bind(cafe.id, oldOwnedKey)
      .first()
      .catch(() => null);
    replacedBytes = Number(prevAsset?.size_bytes || 0);
  }

  if (usage.usedBytes - replacedBytes + file.size > usage.limitBytes) {
    return c.json(
      {
        error: `Free-tier storage cap (${usage.limitMb} MB) reached. Delete unused media files in Media Library to free space while staying on the $0 Upstash plan.`,
        quotaExceeded: true,
        storageUsage: usage,
      },
      429
    );
  }

  const objectKey = buildMediaObjectKey(slug, kind, check.ext);
  const publicUrl = buildMediaProxyUrl(objectKey);
  const buffer = await file.arrayBuffer();

  try {
    await bucket.put(objectKey, buffer, {
      contentType: check.contentType,
      cache: "immutable",
      metadata: {
        cafeid: cafe.id,
        cafeslug: slug,
        kind,
        targetid: targetId || "",
      },
    });
  } catch (err) {
    const mapped = mapBlobErrorToHttp(err);
    return c.json({ error: mapped.error, quotaExceeded: mapped.status === 429 }, mapped.status);
  }

  const assetId = crypto.randomUUID();
  const safeFilename = String(file.name || `upload.${check.ext}`).slice(0, 140);

  await Promise.all([
    c.env.DB.prepare(
      `INSERT INTO media_assets (
        id, cafe_id, cafe_slug, storage_provider, object_key, public_url,
        media_kind, target_type, target_id, original_filename, content_type, size_bytes
      ) VALUES (?, ?, ?, 'upstash_blob', ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        assetId,
        cafe.id,
        slug,
        objectKey,
        publicUrl,
        kind,
        targetType,
        targetId,
        safeFilename,
        check.contentType,
        file.size
      )
      .run(),
    c.env.DB.prepare(
      "INSERT INTO analytics_events (cafe_id, event_type, metadata_json) VALUES (?, 'media_upload', ?)"
    )
      .bind(cafe.id, JSON.stringify({ kind, bytes: file.size }))
      .run(),
  ]);

  if (targetType === "item" && targetId) {
    await c.env.DB.prepare(
      "UPDATE items SET image_url = ? WHERE id = ? AND cafe_id = ?"
    )
      .bind(publicUrl, targetId, cafe.id)
      .run();
  } else if (targetType === "category" && targetId) {
    const col = kind === "category_video" ? "video_url" : "poster_url";
    await c.env.DB.prepare(
      `UPDATE categories SET ${col} = ? WHERE id = ? AND cafe_id = ?`
    )
      .bind(publicUrl, targetId, cafe.id)
      .run();
  }

  if (previousUrlToCleanup && previousUrlToCleanup !== publicUrl) {
    await deleteOwnedBlobByUrl(
      c.env.DB,
      bucket,
      previousUrlToCleanup,
      cafe.id,
      slug
    );
  }

  const updatedUsage = await getStorageUsage(c.env.DB, c.env);

  return c.json(
    {
      ok: true,
      url: publicUrl,
      storageUsage: updatedUsage,
      asset: {
        id: assetId,
        objectKey,
        publicUrl,
        mediaKind: kind,
        targetType,
        targetId,
        originalFilename: safeFilename,
        contentType: check.contentType,
        sizeBytes: file.size,
      },
    },
    201
  );
});

app.delete("/admin/:slug/media/:assetId", requireAdmin, async (c) => {
  const slug = c.req.param("slug");
  const assetId = c.req.param("assetId");
  const cafe = await getCafeBySlug(c.env.DB, slug);
  if (!cafe) return c.json({ error: "Cafe not found" }, 404);

  const asset = await c.env.DB.prepare(
    "SELECT id, object_key, public_url FROM media_assets WHERE id = ? AND cafe_id = ?"
  )
    .bind(assetId, cafe.id)
    .first();
  if (!asset) return c.json({ error: "Media asset not found" }, 404);

  const bucket = getBlobBucket(c.env);
  if (bucket) {
    await bucket.del(asset.object_key).catch(() => {});
  }

  await Promise.all([
    c.env.DB.prepare("DELETE FROM media_assets WHERE id = ? AND cafe_id = ?")
      .bind(assetId, cafe.id)
      .run(),
    c.env.DB.prepare(
      "UPDATE items SET image_url = '' WHERE cafe_id = ? AND image_url = ?"
    )
      .bind(cafe.id, asset.public_url)
      .run(),
    c.env.DB.prepare(
      "UPDATE categories SET video_url = '' WHERE cafe_id = ? AND video_url = ?"
    )
      .bind(cafe.id, asset.public_url)
      .run(),
    c.env.DB.prepare(
      "UPDATE categories SET poster_url = '' WHERE cafe_id = ? AND poster_url = ?"
    )
      .bind(cafe.id, asset.public_url)
      .run(),
  ]);

  const updatedUsage = await getStorageUsage(c.env.DB, c.env);
  return c.json({ ok: true, storageUsage: updatedUsage });
});

export const onRequest = (context) => {
  return app.fetch(context.request, context.env, context);
};
