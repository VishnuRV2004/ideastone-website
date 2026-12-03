import { useEffect, useRef, useState } from "react";
import { validateEnquiry } from "../lib/validation.mjs";
import { services } from "../lib/services.mjs";
import { track, device } from "./analytics";
// Static hosting (no Node server): set VITE_FORM_ENDPOINT at build time to send enquiries by email.
const STATIC_FORM_ENDPOINT = import.meta.env.VITE_FORM_ENDPOINT || "";
export default function EnquiryForm({ context = "General enquiry" }) {
  const enquiryHint = services.find(
    ({ name }) => name === context,
  )?.enquiryHint;
  const [values, setValues] = useState({
    name: "",
    email: "",
    countryCode: "+91",
    phone: "",
    requirement: "",
    companyWebsite: "",
  });
  const [errors, setErrors] = useState({}),
    [status, setStatus] = useState("idle"),
    [message, setMessage] = useState(""),
    [reference, setReference] = useState("");
  const form = useRef(null),
    submission = useRef(null),
    locked = useRef(false),
    started = useRef(false),
    attribution = useRef(null);
  useEffect(() => {
    submission.current = null;
    attribution.current = null;
  }, [context]);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          track("enquiry_form_view", context);
          observer.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    if (form.current) observer.observe(form.current);
    return () => observer.disconnect();
  }, [context]);
  function change(e) {
    const { name, value } = e.target;
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((v) => ({ ...v, [name]: undefined }));
    submission.current = null;
    attribution.current = null;
    if (!started.current) {
      track("enquiry_form_start", context);
      started.current = true;
    }
  }
  async function submit(e) {
    e.preventDefault();
    if (locked.current) return;
    const result = validateEnquiry({ ...values, service: context });
    setErrors(result.errors);
    if (!result.valid) {
      track("form_validation_error", context);
      setMessage("Please check the highlighted fields.");
      const first = Object.keys(result.errors)[0];
      form.current.elements[first]?.focus();
      return;
    }
    locked.current = true;
    setStatus("loading");
    setMessage("");
    submission.current ||=
      globalThis.crypto?.randomUUID?.() ||
      Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
    if (!attribution.current) {
      let entry = {};
      try {
        entry = JSON.parse(sessionStorage.getItem("ideastone-entry") || "{}");
      } catch {}
      attribution.current = {
        ...entry,
        sourcePage: location.pathname,
        sourceURL: location.href,
        device: device(),
      };
    }
    const controller = new AbortController(),
      timeout = setTimeout(() => controller.abort(), 15000);
    try {
      if (STATIC_FORM_ENDPOINT) {
        if (values.companyWebsite) throw new Error("Your enquiry could not be sent.");
        const ref =
          "IDE-" +
          new Date().toISOString().slice(0, 10).replace(/-/g, "") +
          "-" +
          submission.current.slice(0, 6).toUpperCase();
        const response = await fetch(STATIC_FORM_ENDPOINT, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            _subject: "Website enquiry " + ref + " — " + context,
            _template: "table",
            _captcha: "false",
            _replyto: values.email,
            Reference: ref,
            Service: context,
            Name: values.name,
            Email: values.email,
            Phone: values.countryCode + " " + values.phone,
            Requirement: values.requirement,
            "Source page": attribution.current.sourceURL,
            Device: attribution.current.device,
          }),
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || String(data.success) !== "true")
          throw new Error(
            "Your enquiry could not be sent. Please retry or email info@ideastone.in.",
          );
        setReference(ref);
        setStatus("success");
        track("enquiry_submit_success", context);
        return;
      }
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": submission.current,
        },
        body: JSON.stringify({
          ...values,
          service: context,
          attribution: attribution.current,
        }),
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) {
        if (data.errors) setErrors(data.errors);
        if (response.status === 409) {
          submission.current = null;
          attribution.current = null;
        }
        throw new Error(
          data.message || "Your enquiry could not be saved. Please try again.",
        );
      }
      if (!/^IDE-/.test(data.reference))
        throw new Error("We could not confirm your enquiry. Please try again.");
      setReference(data.reference);
      setStatus("success");
      track("enquiry_submit_success", context);
    } catch (error) {
      setStatus("error");
      setMessage(
        error.name === "AbortError"
          ? "We could not confirm the save in time. Retry with the same details, or email info@ideastone.in."
          : error.message ||
              "Connection lost. Please retry or email info@ideastone.in.",
      );
      track("enquiry_submit_failure", context);
    } finally {
      clearTimeout(timeout);
      locked.current = false;
    }
  }
  if (status === "success")
    return (
      <div className="form-success" role="status">
        <span className="success-check">✓</span>
        <span className="eyebrow">A CONVERSATION STARTS HERE</span>
        <h3>
          Thank you.
          <br />
          Let’s move forward.
        </h3>
        <p>
          Thank you for contacting Ideastone Technologies. Your enquiry has been
          received. Our team will review your requirement and get in touch.
        </p>
        <div className="reference">
          <span>Your enquiry reference</span>
          <strong>{reference}</strong>
        </div>
        <button
          className="text-link"
          onClick={() => {
            setStatus("idle");
            setValues({
              name: "",
              email: "",
              countryCode: "+91",
              phone: "",
              requirement: "",
              companyWebsite: "",
            });
            submission.current = null;
            attribution.current = null;
            started.current = false;
          }}
        >
          Send another enquiry <span>↗</span>
        </button>
      </div>
    );
  const error = (name) => (
    <span id={`${name}-error`} className="field-error">
      {errors[name]}
    </span>
  );
  return (
    <form
      ref={form}
      className="enquiry-form"
      onSubmit={submit}
      noValidate
      aria-label="Discuss your requirement"
      aria-busy={status === "loading"}
    >
      <div className="form-top">
        <span className="eyebrow">TELL US WHAT YOU HAVE IN MIND</span>
        <span className="form-marker" aria-hidden="true">
          ↗
        </span>
      </div>
      <fieldset className="form-grid" disabled={status === "loading"}>
        <label>
          Full name <span aria-hidden="true">*</span>
          <input
            name="name"
            autoComplete="name"
            value={values.name}
            onChange={change}
            placeholder="Your full name"
            maxLength={100}
            aria-invalid={!!errors.name}
            aria-describedby="name-error"
            required
          />
          {error("name")}
        </label>
        <label>
          Email address <span aria-hidden="true">*</span>
          <input
            name="email"
            type="email"
            autoComplete="email"
            value={values.email}
            onChange={change}
            placeholder="you@company.com"
            maxLength={254}
            aria-invalid={!!errors.email}
            aria-describedby="email-error"
            required
          />
          {error("email")}
        </label>
        <label>
          Phone number <span aria-hidden="true">*</span>
          <span className={`phone-input ${errors.phone ? "has-error" : ""}`}>
            <select
              name="countryCode"
              autoComplete="tel-country-code"
              aria-label="Phone country code"
              value={
                [
                  "+91",
                  "+1",
                  "+44",
                  "+61",
                  "+971",
                  "+65",
                  "+60",
                  "+49",
                  "+33",
                  "+81",
                  "+94",
                  "+966",
                ].includes(values.countryCode)
                  ? values.countryCode
                  : "custom"
              }
              onChange={change}
            >
              {[
                ["+91", "IN"],
                ["+1", "US/CA"],
                ["+44", "UK"],
                ["+61", "AU"],
                ["+971", "AE"],
                ["+65", "SG"],
                ["+60", "MY"],
                ["+49", "DE"],
                ["+33", "FR"],
                ["+81", "JP"],
                ["+94", "LK"],
                ["+966", "SA"],
                ["custom", "Other"],
              ].map(([code, country]) => (
                <option key={code} value={code}>
                  {country} {code === "custom" ? "" : code}
                </option>
              ))}
            </select>
            {values.countryCode === "custom" ||
            ![
              "+91",
              "+1",
              "+44",
              "+61",
              "+971",
              "+65",
              "+60",
              "+49",
              "+33",
              "+81",
              "+94",
              "+966",
            ].includes(values.countryCode) ? (
              <input
                className="custom-code"
                aria-label="International calling code"
                placeholder="+code"
                value={
                  values.countryCode === "custom" ? "" : values.countryCode
                }
                onChange={(e) => {
                  setValues((v) => ({ ...v, countryCode: e.target.value }));
                  submission.current = null;
                  attribution.current = null;
                }}
              />
            ) : null}
            <input
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="Your phone number"
              value={values.phone}
              onChange={change}
              aria-invalid={!!errors.phone}
              aria-describedby="phone-error"
              maxLength={24}
              required
            />
          </span>
          {error("phone")}
        </label>
        <div className="service-context">
          <span>Let’s talk about</span>
          <strong>{context}</strong>
          <span className="context-indicator" aria-hidden="true">
            ↙
          </span>
        </div>
        <label className="full-field">
          Describe your requirement <span aria-hidden="true">*</span>
          {enquiryHint && (
            <span id="requirement-hint" className="requirement-hint">
              {enquiryHint}
            </span>
          )}
          <textarea
            name="requirement"
            rows="4"
            placeholder="Tell us about your business, the challenge, or the solution you need…"
            value={values.requirement}
            onChange={change}
            minLength={20}
            maxLength={4000}
            aria-invalid={!!errors.requirement}
            aria-describedby={
              enquiryHint
                ? "requirement-hint requirement-error"
                : "requirement-error"
            }
            required
          />
          {error("requirement")}
          <span className="character-count">
            {values.requirement.length} / 4,000
          </span>
        </label>
      </fieldset>
      <div className="honeypot" aria-hidden="true">
        <label>
          Company website
          <input
            name="companyWebsite"
            tabIndex="-1"
            autoComplete="off"
            value={values.companyWebsite}
            onChange={change}
          />
        </label>
      </div>
      <p className="privacy-note">
        We’ll use these details to respond to your enquiry. Read our{" "}
        <a href="/privacy">Privacy Policy</a>. All four fields are required.
      </p>
      <p className="form-message" role="alert">
        {message}
      </p>
      <button
        className="button primary submit-button"
        disabled={status === "loading"}
        type="submit"
      >
        {status === "loading" ? (
          <>
            <span className="spinner" /> Saving your enquiry…
          </>
        ) : (
          <>
            Send enquiry <span aria-hidden="true">↗</span>
          </>
        )}
      </button>
      <span className="form-assurance">
        No account needed. Just a conversation.
      </span>
    </form>
  );
}
