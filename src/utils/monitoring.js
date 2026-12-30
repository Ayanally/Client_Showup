import { reportClientError } from "../services/api";

let initialized = false;

function forwardToSentryIfConfigured(message, stack) {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn || typeof dsn !== "string") return;
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.replace(/\//g, "");
    const publicKey = url.username;
    if (!projectId || !publicKey) return;

    const endpoint = `${url.protocol}//${url.host}/api/${projectId}/envelope/?sentry_key=${publicKey}&sentry_version=7`;
    const header = JSON.stringify({
      event_id: crypto.randomUUID().replace(/-/g, ""),
      sent_at: new Date().toISOString(),
    });
    const itemHeader = JSON.stringify({ type: "event" });
    const eventBody = JSON.stringify({
      platform: "javascript",
      level: "error",
      message,
      extra: { stack, url: window.location.href },
    });

    fetch(endpoint, {
      method: "POST",
      keepalive: true,
      body: `${header}\n${itemHeader}\n${eventBody}`,
    }).catch(() => {});
  } catch {
    // Ignore malformed DSN
  }
}

export function logClientFailure(error, cafeSlug = null) {
  const message = String(error?.message || error || "Unknown UI error").slice(
    0,
    480
  );
  const stack = String(error?.stack || "").slice(0, 1800);
  const url = typeof window !== "undefined" ? window.location.href : "";

  reportClientError({ cafeSlug, message, stack, url });
  forwardToSentryIfConfigured(message, stack);
}

export function initClientMonitoring(getCafeSlug) {
  if (typeof window === "undefined" || initialized) return;
  initialized = true;

  window.addEventListener("error", (event) => {
    logClientFailure(
      event.error || event.message || "Window error",
      getCafeSlug?.()
    );
  });

  window.addEventListener("unhandledrejection", (event) => {
    logClientFailure(
      event.reason || "Unhandled promise rejection",
      getCafeSlug?.()
    );
  });

  const cfToken = import.meta.env.VITE_CF_ANALYTICS_TOKEN;
  if (cfToken && !document.querySelector("script[data-cf-beacon]")) {
    const script = document.createElement("script");
    script.defer = true;
    script.src = "https://static.cloudflareinsights.com/beacon.min.js";
    script.setAttribute("data-cf-beacon", JSON.stringify({ token: cfToken }));
    document.head.appendChild(script);
  }
}
