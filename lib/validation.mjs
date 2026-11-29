import { services } from "./services.mjs";

export const SERVICES = [
  "General enquiry",
  ...services.map(({ name }) => name),
  "IdeaERP",
  "CRM",
  "Innovation",
];
export function validateEnquiry(input = {}) {
  const value = {};
  const errors = {};
  for (const field of ["name", "email", "phone", "countryCode", "requirement"])
    value[field] = typeof input[field] === "string" ? input[field].trim() : "";
  if (
    value.name.length < 2 ||
    value.name.length > 100 ||
    /[\x00-\x1f<>]/.test(value.name)
  )
    errors.name = "Enter your full name (2–100 characters).";
  if (
    value.email.length > 254 ||
    !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value.email)
  )
    errors.email = "Enter a valid email address.";
  if (!/^\+[1-9]\d{0,3}$/.test(value.countryCode))
    errors.phone = "Choose a valid country code.";
  value.phone = value.phone.replace(/[\s()-]/g, "");
  if (
    !/^\d{6,14}$/.test(value.phone) ||
    (value.countryCode + value.phone).length > 16
  )
    errors.phone = "Enter a phone number with 6–14 digits.";
  if (
    value.requirement.length < 20 ||
    value.requirement.length > 4000 ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value.requirement)
  )
    errors.requirement = "Describe your requirement in 20–4,000 characters.";
  value.service = SERVICES.includes(input.service)
    ? input.service
    : "General enquiry";
  return { value, errors, valid: Object.keys(errors).length === 0 };
}
export function safeAttribution(input = {}) {
  const clean = (v, max = 200) =>
    typeof v === "string" ? v.replace(/[\x00-\x1f<>]/g, "").slice(0, max) : "";
  let sourcePage = clean(input.sourcePage, 200);
  if (!/^\/[a-z0-9/\-]*$/i.test(sourcePage)) sourcePage = "/";
  let sourceURL = "",
    referrer = "";
  for (const field of ["sourceURL", "referrer"]) {
    try {
      const url = new URL(input[field]);
      if (["http:", "https:"].includes(url.protocol)) {
        const result = clean(url.origin + url.pathname, 500);
        if (field === "sourceURL") sourceURL = result;
        else referrer = clean(url.origin, 200);
      }
    } catch {}
  }
  return {
    sourcePage,
    sourceURL,
    referrer,
    utmSource: clean(input.utmSource),
    utmMedium: clean(input.utmMedium),
    utmCampaign: clean(input.utmCampaign),
    device: ["mobile", "tablet", "desktop"].includes(input.device)
      ? input.device
      : "unknown",
  };
}
