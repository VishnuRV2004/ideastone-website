import { useEffect } from "react";

function connectServicePages(main, preference) {
  let marked;
  function clear() {
    if (marked) delete marked.dataset.serviceTransfer;
    marked = null;
  }
  function leave({ activation, viewTransition }) {
    clear();
    if (!viewTransition || !activation?.entry?.url || preference.matches)
      return;
    const next = new URL(activation.entry.url);
    if (next.origin !== location.origin) return;
    const card = [
      ...main.querySelectorAll(".service-directory .service-card"),
    ].find((link) => link.pathname === next.pathname);
    const icon = card?.querySelector(".service-icon");
    const bounds = icon?.getBoundingClientRect();
    if (!bounds || bounds.bottom <= 0 || bounds.top >= innerHeight) return;
    marked = icon;
    icon.dataset.serviceTransfer = "";
    viewTransition.finished.then(clear, clear);
  }
  addEventListener("pageswap", leave);
  addEventListener("pageshow", clear);
  return () => {
    clear();
    removeEventListener("pageswap", leave);
    removeEventListener("pageshow", clear);
  };
}

const revealTargets = [
  ".intro-layout",
  ".cap-chapter",
  ".section-heading",
  ".service-group > h3",
  ".service-card",
  ".product-card",
  ".industry-tabs",
  ".industry-panel",
  ".approach-intro",
  ".process-list",
  ".innovation-art",
  ".innovation-inner > div:last-child",
  ".contact-intro",
];

export function useSiteMotion(path) {
  useEffect(() => {
    const main = document.querySelector("#main");
    if (!main || !("animate" in Element.prototype)) return;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const disconnectServicePages =
      path === "/solutions" ? connectServicePages(main, preference) : null;
    const running = new Set();
    const initialScroll = scrollY;

    const observer = new IntersectionObserver(
      (entries) => {
        const sequence = new Map();
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const item = entry.target;
          observer.unobserve(item);
          if (preference.matches) continue;

          const overview = item.classList.contains("intro-layout");
          if (overview)
            item.closest(".intro-section").classList.add("intro-arrived");
          item.dataset.revealed = "true";
          if (scrollY === initialScroll) continue;
          const slot = sequence.get(item.parentElement) || 0;
          sequence.set(item.parentElement, slot + 1);
          const card = item.matches(".service-card, .product-card");
          const chapter = item.classList.contains("cap-chapter");
          const serviceCard =
            path === "/solutions" && item.classList.contains("service-card");
          const offset =
            overview || chapter ? 48 : serviceCard ? 36 : card ? 27 : 35;
          const animation = item.animate(
            [
              {
                transform: `translateY(${offset}px) scale(${serviceCard ? 0.983 : 1})`,
              },
              { transform: "translateY(0) scale(1)" },
            ],
            {
              duration: overview || chapter ? 790 : 660,
              delay: Math.min(slot * 65, 195),
              easing: "cubic-bezier(.2,.68,.22,1)",
              fill: "backwards",
            },
          );
          running.add(animation);
          animation.onfinish = () => running.delete(animation);
        }
      },
      { threshold: 0.14 },
    );
    main
      .querySelectorAll(revealTargets.join(", "))
      .forEach((item) => observer.observe(item));
    function stopMotion() {
      if (preference.matches) {
        for (const animation of running) animation.cancel();
        running.clear();
      }
    }
    preference.addEventListener("change", stopMotion);
    return () => {
      observer.disconnect();
      disconnectServicePages?.();
      preference.removeEventListener("change", stopMotion);
      for (const animation of running) animation.cancel();
    };
  }, [path]);
}
