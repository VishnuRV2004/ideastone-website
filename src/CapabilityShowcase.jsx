import { useEffect, useRef, useState } from "react";
import {
  softwareServices,
  aiServices,
  hardwareServices,
} from "../lib/services.mjs";
import "./capability-showcase.css";

const capabilities = [
  {
    id: "software",
    label: "Business software",
    title: "Run your operations in one place.",
    description:
      "Bring orders, inventory and customer relationships together with IdeaERP and CRM. We also build custom software and web applications around the way your team works.",
    links: [
      ["IdeaERP", "/products/ideaerp"],
      ["CRM", "/products/crm"],
      ...softwareServices.map(({ name, slug }) => [name, "/solutions/" + slug]),
    ],
  },
  {
    id: "ai",
    label: "AI & automation",
    title: "Give your team less repetitive work.",
    description:
      "Build AI into your apps and workflows to sort requests, collect details and handle routine phone calls. Your people can focus on the work that needs their judgment.",
    links: [
      ...aiServices.map(({ name, slug }) => [name, "/solutions/" + slug]),
      [
        "Watch the voice workflow",
        "/solutions/ai-voice-call-automation#voice-workflow",
      ],
    ],
  },
  {
    id: "devices",
    label: "Hardware & firmware",
    title: "Get the right setup for your devices and counters.",
    description:
      "Develop firmware for your boards and peripherals, or put together a checkout with POS terminals and thermal receipt printers that fit your billing software.",
    links: hardwareServices
      .filter(({ slug }) => slug !== "3d-printing")
      .map(({ name, slug }) => [name, "/solutions/" + slug]),
  },
  {
    id: "fabrication",
    label: "3D printing",
    title: "Turn a design into a part you can hold.",
    description:
      "Use our 3D print farm for prototypes, enclosures and small runs. Share a CAD file or your dimensions so we can discuss materials, finish, quantity and timing.",
    links: [["Request a 3D printing quote", "/solutions/3d-printing#enquiry"]],
  },
];

const orderSteps = ["Order received", "Stock reserved", "Invoice ready"];
const automationSteps = [
  "New enquiry",
  "Extract & route",
  "Confirm assignment",
];
const printLayers = Array.from({ length: 14 }, (_, layer) => layer);

function SoftwareScene() {
  return (
    <div className="cap-diagram order-diagram">
      <div className="order-title">
        <strong>Order #1042</strong>
        <span>Ready</span>
      </div>
      <ol>
        {orderSteps.map((step) => (
          <li key={step}>
            <span>{step}</span>
            <span className="order-check">✓</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function AutomationScene() {
  return (
    <ol className="cap-diagram automation-diagram">
      {automationSteps.map((step, index) => (
        <li key={step}>
          <span aria-hidden="true">{index + 1}</span>
          {step}
        </li>
      ))}
    </ol>
  );
}

function CheckoutScene() {
  return (
    <div className="cap-diagram checkout-diagram">
      <div className="checkout-terminal">
        <span>Checkout</span>
        <strong>₹480</strong>
        <span>Sale recorded</span>
      </div>
      <div className="checkout-printer">
        <span className="checkout-receipt" />
      </div>
    </div>
  );
}

function FabricationScene() {
  return (
    <div className="cap-diagram print-diagram">
      <div className="print-bed" />
      {printLayers.map((layer) => (
        <i key={layer} style={{ "--layer": layer }} />
      ))}
    </div>
  );
}

const artwork = {
  software: SoftwareScene,
  ai: AutomationScene,
  devices: CheckoutScene,
  fabrication: FabricationScene,
};

function Artwork({ capability }) {
  const Scene = artwork[capability];
  return (
    <div className="cap-art" data-capability={capability} aria-hidden="true">
      <Scene />
    </div>
  );
}

export function CapabilityMosaic() {
  const mosaic = useRef(null);
  const canvas = useRef(null);
  const manualPause = useRef(false);
  const updatePlayback = useRef(null);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const element = mosaic.current;
    const surface = canvas.current;
    const preference = matchMedia("(prefers-reduced-motion: no-preference)");
    let engine;
    let available = false;
    let requested = false;
    let visible = false;
    let disposed = false;

    function sync() {
      const show = available && preference.matches;
      setReady(show);
      engine?.setRunning(
        show && visible && !document.hidden && !manualPause.current,
      );
      if (!requested && preference.matches && visible) {
        requested = true;
        import("./capability-motion")
          .then(({ mountCapabilityMotion }) => {
            if (disposed) return;
            engine = mountCapabilityMotion(element, surface, (availableNow) => {
              available = availableNow;
              sync();
            });
            available = Boolean(engine);
            sync();
          })
          .catch(() => {
            // The inline illustrations remain visible if the renderer cannot load.
            available = false;
            sync();
          });
      }
    }

    updatePlayback.current = sync;
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        sync();
      },
      { threshold: 0.08 },
    );
    observer.observe(element);
    preference.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      disposed = true;
      updatePlayback.current = null;
      observer.disconnect();
      preference.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      engine?.dispose();
    };
  }, []);

  function togglePlayback() {
    manualPause.current = !manualPause.current;
    setPaused(manualPause.current);
    updatePlayback.current?.();
  }

  function tilt(event) {
    if (
      event.pointerType !== "mouse" ||
      !matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)")
        .matches
    )
      return;
    const element = mosaic.current;
    const bounds = element.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    element.style.setProperty("--mosaic-x", (x * 6).toFixed(1) + "deg");
    element.style.setProperty("--mosaic-y", (y * -5).toFixed(1) + "deg");
  }

  function resetTilt() {
    mosaic.current.style.removeProperty("--mosaic-x");
    mosaic.current.style.removeProperty("--mosaic-y");
  }

  return (
    <div className="cap-mosaic-wrap">
      <nav
        className="cap-mosaic"
        id="capability-mosaic"
        aria-label="Our capabilities"
        data-3d={ready ? "ready" : undefined}
        ref={mosaic}
        onPointerMove={tilt}
        onPointerLeave={resetTilt}
      >
        {capabilities.map(({ id, label }) => (
          <a className="cap-tile" href={"#work-" + id} key={id}>
            <Artwork capability={id} />
            <span className="cap-tile-label">
              {label} <span aria-hidden="true">↘</span>
            </span>
          </a>
        ))}
        <canvas className="cap-mosaic-canvas" ref={canvas} aria-hidden="true" />
      </nav>
      <button
        type="button"
        className="cap-motion-toggle"
        aria-controls="capability-mosaic"
        onClick={togglePlayback}
        hidden={!ready}
      >
        <span aria-hidden="true">{paused ? "▷" : "Ⅱ"}</span>
        {paused ? "Play animations" : "Pause animations"}
      </button>
    </div>
  );
}

export default function CapabilityShowcase() {
  const gallery = useRef(null);
  const stage = useRef(null);

  useEffect(() => {
    const area = gallery.current;
    const stageElement = stage.current;
    const chapters = [...area.querySelectorAll(".cap-chapter")];
    const motion = matchMedia(
      "(min-width: 901px) and (min-height: 620px) and (prefers-reduced-motion: no-preference)",
    );
    let frame = 0;
    let active = -1;

    function render() {
      frame = 0;
      if (!motion.matches) return;
      const { top, height } = area.getBoundingClientRect();
      const readingLine = innerHeight * 0.53;
      const position = readingLine - top;
      const index = Math.max(
        0,
        chapters.findLastIndex((chapter) => chapter.offsetTop <= position),
      );
      const chapter = chapters[index];
      if (index !== active) {
        active = index;
        stageElement.dataset.active = chapter.dataset.chapter;
      }
      const progress = Math.min(1, Math.max(0, position / height));
      stageElement.style.setProperty("--work-progress", progress.toFixed(3));
    }

    function schedule() {
      if (!frame && motion.matches) frame = requestAnimationFrame(render);
    }

    const resize = new ResizeObserver(schedule);
    resize.observe(area);
    addEventListener("scroll", schedule, { passive: true });
    motion.addEventListener("change", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      removeEventListener("scroll", schedule);
      motion.removeEventListener("change", schedule);
    };
  }, []);

  return (
    <section
      id="our-work"
      className="cap-showcase"
      aria-labelledby="work-heading"
    >
      <div className="container">
        <div className="section-heading cap-section-heading">
          <div>
            <span className="eyebrow">
              <span className="orange-diamond" /> WHAT WE BUILD
            </span>
            <h2 id="work-heading">From software to the shop floor.</h2>
          </div>
          <p>
            Explore the systems, automation, devices and printed parts we can
            build for your business.
          </p>
        </div>
        <div className="cap-gallery" ref={gallery}>
          <div className="cap-chapters">
            {capabilities.map(({ id, label, title, description, links }) => (
              <article
                className="cap-chapter"
                id={"work-" + id}
                data-chapter={id}
                tabIndex={-1}
                key={id}
              >
                <Artwork capability={id} />
                <span className="cap-chapter-label">{label}</span>
                <h3>{title}</h3>
                <p>{description}</p>
                <ul className="cap-links">
                  {links.map(([name, href]) => (
                    <li key={href}>
                      <a href={href}>
                        {name} <span aria-hidden="true">↗</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
          <div
            className="cap-stage"
            ref={stage}
            data-active="software"
            aria-hidden="true"
          >
            <div className="cap-window">
              {capabilities.map(({ id, label }) => (
                <div className="cap-shot" data-shot={id} key={id}>
                  <Artwork capability={id} />
                  <span>{label} · Example</span>
                </div>
              ))}
            </div>
            <div className="cap-progress">
              <i />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
