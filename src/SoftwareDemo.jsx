import { useEffect, useRef, useState } from "react";
import "./software-demo.css";

const steps = [
  {
    label: "Answer",
    title: "Answer the call",
    description:
      "An AI voice agent picks up and understands the caller’s request.",
  },
  {
    label: "Book",
    title: "Book the appointment",
    description:
      "The agent finds an available slot and confirms it with the caller.",
  },
  {
    label: "Log",
    title: "Log the result",
    description:
      "Your team gets the booking and a summary. Complex calls can go to a person.",
  },
];

const signal = [
  12, 22, 15, 34, 52, 31, 65, 88, 44, 74, 100, 56, 90, 64, 87, 48, 70, 33, 52,
  27, 41, 21, 27, 12,
];

function Waveform() {
  return (
    <div className="demo-waveform" aria-hidden="true">
      {signal.map((height, index) => (
        <i
          key={index}
          style={{
            "--bar-height": height + "%",
            "--bar-delay": index * 19 + "ms",
          }}
        />
      ))}
    </div>
  );
}

export function VoicePreview() {
  const preview = useRef(null);
  useEffect(() => {
    const element = preview.current;
    const motion = matchMedia(
      "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
    );
    let frame = 0;
    let point;
    function update() {
      frame = 0;
      const bounds = element.getBoundingClientRect();
      const x = (point.clientX - bounds.left) / bounds.width;
      const y = (point.clientY - bounds.top) / bounds.height;
      element.style.setProperty("--signal-light-x", `${x * 100}%`);
      element.style.setProperty("--signal-light-y", `${y * 100}%`);
      element.style.setProperty("--signal-tilt-x", `${(0.5 - y) * 7}deg`);
      element.style.setProperty("--signal-tilt-y", `${(x - 0.5) * 9}deg`);
    }
    function move(event) {
      if (!motion.matches || event.pointerType !== "mouse") return;
      point = event;
      if (!frame) frame = requestAnimationFrame(update);
    }
    function reset() {
      cancelAnimationFrame(frame);
      frame = 0;
      for (const property of [
        "--signal-light-x",
        "--signal-light-y",
        "--signal-tilt-x",
        "--signal-tilt-y",
      ]) {
        element.style.removeProperty(property);
      }
    }
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerleave", reset);
    motion.addEventListener("change", reset);
    return () => {
      reset();
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerleave", reset);
      motion.removeEventListener("change", reset);
    };
  }, []);
  return (
    <a href="#voice-workflow" className="voice-preview" ref={preview}>
      <div className="voice-preview-face">
        <span className="voice-preview-brand">
          <i /> AI voice automation
        </span>
        <div className="voice-preview-signal">
          <Waveform />
        </div>
        <strong>
          See an AI call in action <span aria-hidden="true">↓</span>
        </strong>
      </div>
    </a>
  );
}

function CallScreen() {
  return (
    <div className="demo-visual demo-call">
      <div className="demo-visual-label">
        <span className="demo-live-dot" /> Incoming call
        <span>AI agent connected</span>
      </div>
      <Waveform />
      <div className="demo-call-quote">
        <span>Caller</span>
        <strong>“I’d like to book a consultation.”</strong>
      </div>
    </div>
  );
}

function BookingScreen() {
  return (
    <div className="demo-visual demo-booking">
      <div className="demo-visual-label">
        Available times <span>Consultation</span>
      </div>
      <div className="demo-times">
        <span>10:00</span>
        <strong>
          10:30 <b aria-hidden="true">✓</b>
        </strong>
        <span>11:00</span>
      </div>
      <div className="demo-call-quote">
        <span>AI agent</span>
        <strong>“You’re booked for 10:30.”</strong>
      </div>
    </div>
  );
}

function SummaryScreen() {
  return (
    <div className="demo-visual demo-summary">
      <div className="demo-visual-label">
        Call complete <span>Summary saved</span>
      </div>
      <dl className="demo-summary-list">
        <div>
          <dt>Request</dt>
          <dd>Consultation</dd>
        </div>
        <div>
          <dt>Result</dt>
          <dd>Booked for 10:30</dd>
        </div>
        <div>
          <dt>Next step</dt>
          <dd>Ready for your team</dd>
        </div>
      </dl>
    </div>
  );
}

const screens = [CallScreen, BookingScreen, SummaryScreen];
const scrollKeys = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
]);

// Each boundary describes a beat in the scroll story, from opening to handoff.
const chapterAt = (progress) =>
  progress >= 0.67 ? 2 : progress >= 0.42 ? 1 : 0;
function easeBetween(progress, start, end) {
  const amount = Math.min(1, Math.max(0, (progress - start) / (end - start)));
  return amount * amount * (3 - 2 * amount);
}

export default function SoftwareDemo() {
  const stage = useRef(null);
  const panel = useRef(null);
  const takingControl = useRef(false);
  const [active, setActive] = useState(0);
  const [manual, setManual] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const element = stage.current;
    const pinnedPanel = panel.current;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    let scrollTarget = 0;
    let displayed = -1;
    let previousChapter = 0;
    let pinTop = 0;
    let travel = 0;
    let frame = 0;
    let lastFrame = 0;
    let needsMeasure = true;

    function renderScroll(now) {
      frame = 0;
      if (!travel || preference.matches) return;
      if (needsMeasure) {
        needsMeasure = false;
        scrollTarget = Math.min(
          1,
          Math.max(0, (pinTop - element.getBoundingClientRect().top) / travel),
        );
      }
      const elapsed = lastFrame ? Math.min(32, now - lastFrame) : 16;
      lastFrame = now;
      const nextProgress =
        displayed < 0
          ? scrollTarget
          : displayed +
            (scrollTarget - displayed) * (1 - Math.exp(-elapsed / 48));
      const progress =
        Math.abs(scrollTarget - nextProgress) < 0.001
          ? scrollTarget
          : nextProgress;
      if (progress !== displayed) {
        displayed = progress;
        const opening = easeBetween(progress, 0.015, 0.25);
        const exiting = easeBetween(progress, 0.875, 1);
        const aperture = opening * (1 - exiting);
        const visibleCopy =
          easeBetween(progress, 0.13, 0.28) *
          (1 - easeBetween(progress, 0.895, 0.975));
        element.style.setProperty("--demo-scroll", progress.toFixed(3));
        element.style.setProperty("--aperture", aperture.toFixed(3));
        element.style.setProperty("--story-copy", visibleCopy.toFixed(3));
        element.style.setProperty(
          "--story-book",
          easeBetween(progress, 0.33, 0.51).toFixed(3),
        );
        element.style.setProperty(
          "--story-log",
          easeBetween(progress, 0.58, 0.76).toFixed(3),
        );
        element.dataset.ending = progress >= 0.87 ? "true" : "false";

        const next = chapterAt(progress);
        if (next !== previousChapter) {
          previousChapter = next;
          if (!takingControl.current) setActive(next);
        }
      }
      if (progress !== scrollTarget)
        frame = requestAnimationFrame(renderScroll);
      else lastFrame = 0;
    }

    function requestFrame() {
      needsMeasure = true;
      if (!frame && travel && !preference.matches)
        frame = requestAnimationFrame(renderScroll);
    }
    function measure() {
      pinTop = Number.parseFloat(getComputedStyle(pinnedPanel).top) || 0;
      travel = Math.max(0, element.offsetHeight - pinnedPanel.offsetHeight);
      requestFrame();
    }
    function updatePreference() {
      if (preference.matches) setPlaying(false);
      displayed = -1;
      measure();
    }
    function resumeScroll() {
      if (!takingControl.current || !travel || preference.matches) return;
      takingControl.current = false;
      setManual(false);
      setPlaying(false);
      setActive(chapterAt(displayed < 0 ? scrollTarget : displayed));
    }
    function handleScrollKey(event) {
      if (event.defaultPrevented || !scrollKeys.has(event.key)) return;
      if (
        event.target instanceof Element &&
        event.target.closest("input, textarea, select, [contenteditable=true]")
      )
        return;
      if (
        event.key === " " &&
        event.target instanceof Element &&
        event.target.closest("button, [role=button]")
      )
        return;
      resumeScroll();
    }
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.15 },
    );
    const resize = new ResizeObserver(measure);
    observer.observe(pinnedPanel);
    resize.observe(element);
    resize.observe(pinnedPanel);
    preference.addEventListener("change", updatePreference);
    addEventListener("scroll", requestFrame, { passive: true });
    addEventListener("wheel", resumeScroll, { passive: true });
    addEventListener("touchmove", resumeScroll, { passive: true });
    addEventListener("keydown", handleScrollKey);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      preference.removeEventListener("change", updatePreference);
      removeEventListener("scroll", requestFrame);
      removeEventListener("wheel", resumeScroll);
      removeEventListener("touchmove", resumeScroll);
      removeEventListener("keydown", handleScrollKey);
    };
  }, []);

  useEffect(() => {
    if (!playing || !inView || active === steps.length - 1) return;
    const timer = setTimeout(() => {
      setActive(active + 1);
      if (active + 1 === steps.length - 1) setPlaying(false);
    }, 2400);
    return () => clearTimeout(timer);
  }, [active, inView, playing]);

  function select(index) {
    takingControl.current = true;
    setManual(true);
    setPlaying(false);
    setActive(index);
  }
  function togglePlayback() {
    if (playing) {
      setPlaying(false);
      return;
    }
    takingControl.current = true;
    setManual(true);
    if (active === steps.length - 1) setActive(0);
    setPlaying(true);
  }

  return (
    <section
      className="software-stage"
      ref={stage}
      id="voice-workflow"
      data-manual={manual}
      data-chapter={active}
      aria-label="AI voice automation demonstration"
    >
      <div className="demo-sticky" ref={panel}>
        <div className="story-stage">
          <div className="story-opening" aria-hidden="true">
            <span className="story-opening-label">AI voice automation</span>
            <strong className="story-start-text">From the first ring</strong>
            <strong className="story-end-text">Ready for your team</strong>
            <span className="story-mobile-hint">Scroll to follow the call</span>
          </div>
          <div className="story-aperture">
            <div className="story-grid" aria-hidden="true" />
            <div className="story-signal" aria-hidden="true">
              <Waveform />
            </div>
            <div className="story-inner">
              <div className="story-frames" id="workflow-demo-panel">
                {steps.map((step, index) => {
                  const Screen = screens[index];
                  return (
                    <div
                      className="story-content"
                      key={step.label}
                      data-frame={index}
                      aria-hidden={index !== active}
                    >
                      <div className="story-caption">
                        <span className="story-kicker">
                          <i /> AI voice workflow
                        </span>
                        <h2>{step.title}</h2>
                        <p>{step.description}</p>
                      </div>
                      <div className="story-screen">
                        <div className="story-screen-top">
                          <span>Voice agent</span>
                          <span>Workflow example</span>
                        </div>
                        <Screen />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
        <div className="story-controls">
          <div className="story-progress" aria-hidden="true">
            <span />
          </div>
          <div className="story-controls-inner">
            <span className="story-scroll-hint">
              <span aria-hidden="true">↓</span> Scroll to follow the call
            </span>
            <div
              className="demo-progress"
              role="group"
              aria-label="Choose a workflow step"
            >
              {steps.map(({ label }, index) => (
                <button
                  key={label}
                  type="button"
                  className="demo-step"
                  aria-pressed={index === active}
                  aria-controls="workflow-demo-panel"
                  onClick={() => select(index)}
                >
                  <span className="demo-step-index" aria-hidden="true">
                    {index < active ? "✓" : "0" + (index + 1)}
                  </span>
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="demo-autoplay"
              onClick={togglePlayback}
            >
              <span aria-hidden="true">{playing ? "Ⅱ" : "▷"}</span>
              {playing
                ? "Pause demo"
                : active === steps.length - 1
                  ? "Replay demo"
                  : "Play demo"}
            </button>
            <a href="#voice-service-overview" className="story-skip">
              Skip demo <span aria-hidden="true">↓</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
