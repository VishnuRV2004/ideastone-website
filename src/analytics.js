const preferenceKey = "ideastone-measurement";
const sessionKey = "ideastone-session";
const preferenceAge = 180 * 24 * 60 * 60;
let temporaryChoice = null;
let session = "";

function readPreference() {
  try {
    const entry = document.cookie
      .split(";")
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith(preferenceKey + "="));
    const value = entry?.slice(preferenceKey.length + 1);
    return value === "yes" || value === "no" ? value : null;
  } catch {
    return null;
  }
}

function savePreference(value) {
  try {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie =
      preferenceKey +
      "=" +
      value +
      "; Max-Age=" +
      preferenceAge +
      "; Path=/; SameSite=Lax" +
      secure;
    return readPreference() === value;
  } catch {
    return false;
  }
}

// Transfer existing browser preferences without asking returning visitors again.
try {
  const previous = localStorage.getItem(preferenceKey);
  if (previous === "yes" || previous === "no") {
    if (readPreference() || savePreference(previous))
      localStorage.removeItem(preferenceKey);
    else temporaryChoice = previous;
  }
} catch {}

export function getMeasurementChoice() {
  return temporaryChoice ?? readPreference();
}

function clearSession() {
  session = "";
  try {
    sessionStorage.removeItem(sessionKey);
  } catch {}
}

export function setMeasurement(allowed) {
  const value = allowed ? "yes" : "no";
  temporaryChoice = savePreference(value) ? null : value;
  try {
    localStorage.removeItem(preferenceKey);
  } catch {}
  if (!allowed) clearSession();
}

function measurementSession() {
  if (!session) {
    try {
      session = sessionStorage.getItem(sessionKey) || crypto.randomUUID();
      sessionStorage.setItem(sessionKey, session);
    } catch {
      session ||= crypto.randomUUID?.() || "";
    }
  }
  return session;
}

export function device() {
  return innerWidth < 600 ? "mobile" : innerWidth < 1100 ? "tablet" : "desktop";
}

export function track(name, service = "General enquiry") {
  if (getMeasurementChoice() !== "yes") {
    if (session) clearSession();
    return;
  }
  if (import.meta.env.VITE_FORM_ENDPOINT) return; // static hosting has no /api/events
  const id = measurementSession();
  if (!id) return;
  fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      page: location.pathname,
      service,
      device: device(),
      session: id,
    }),
    keepalive: true,
  }).catch(() => {});
}

// Enquiry attribution stays with this tab as visitors explore service pages. No contact fields are stored here.
try {
  const query = new URLSearchParams(location.search);
  if (!sessionStorage.getItem("ideastone-entry") || query.has("utm_source"))
    sessionStorage.setItem(
      "ideastone-entry",
      JSON.stringify({
        utmSource: query.get("utm_source"),
        utmMedium: query.get("utm_medium"),
        utmCampaign: query.get("utm_campaign"),
        referrer: document.referrer,
      }),
    );
} catch {}
