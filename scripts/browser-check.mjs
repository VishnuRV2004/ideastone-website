import { chromium, firefox, webkit, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { createApp } from "../server.mjs";
import { routes } from "../lib/routes.mjs";
const dataDir = mkdtempSync(join(tmpdir(), "ideastone-browser-"));
const output = resolve(process.env.QA_OUTPUT_DIR || "test-results");
mkdirSync(output, { recursive: true });
const app = await createApp({ dataDir, config: {} });
await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + app.server.address().port;
const report = {
  date: new Date().toISOString(),
  engines: [],
  responsive: [],
  flows: [],
  accessibility: [],
  consoleErrors: [],
};
let browser;
try {
  for (const [engine, type] of Object.entries({ chromium, firefox, webkit })) {
    if (
      process.env.BROWSER_ENGINES &&
      !process.env.BROWSER_ENGINES.split(",").includes(engine)
    )
      continue;
    browser = await type.launch({ headless: true });
    const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
      }),
      page = await context.newPage();
    page.on("pageerror", (e) =>
      report.consoleErrors.push({ engine, message: e.message }),
    );
    for (const width of [320, 375, 390, 430, 768, 1024, 1366, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of Object.keys(routes)) {
        const response = await page.goto(base + path);
        expect(response.status()).toBe(200);
        await expect(page.locator("h1")).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          `${engine} ${path} at ${width}`,
        ).toBe(true);
        report.responsive.push({ engine, width, path, passed: true });
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + "/");
    const cookieNotice = page.getByRole("complementary", {
      name: "Cookie preferences",
    });
    const measurementCookie = async () =>
      (await context.cookies(base)).find(
        ({ name }) => name === "ideastone-measurement",
      );
    await expect(cookieNotice).toBeVisible();
    expect(await measurementCookie()).toBeUndefined();
    expect(
      await page.evaluate(() => sessionStorage.getItem("ideastone-session")),
    ).toBeNull();
    await cookieNotice.getByRole("button", { name: "Essential only" }).click();
    expect(await measurementCookie()).toMatchObject({
      value: "no",
      sameSite: "Lax",
      path: "/",
    });
    await page.reload();
    await expect(cookieNotice).toBeHidden();
    await page
      .getByRole("button", { name: "Open navigation", exact: true })
      .click();
    await expect(
      page.getByRole("navigation", { name: "Main navigation" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("navigation", { name: "Main navigation" }),
    ).toBeHidden();
    await page.getByRole("button", { name: "Let’s talk", exact: true }).click();
    await expect(page.locator("input[name=name]")).toBeFocused();
    await page.locator("input[name=name]").fill("Preserve this entry");
    await page
      .getByRole("button", { name: "Open navigation", exact: true })
      .click();
    await page.keyboard.press("Escape");
    await expect(page.locator("input[name=name]")).toHaveValue(
      "Preserve this entry",
    );
    await page
      .getByRole("button", { name: "Privacy choices", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Essential only", exact: true })
      .click();
    await expect(page.locator("input[name=name]")).toHaveValue(
      "Preserve this entry",
    );
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(
        base +
          "/products/ideaerp?utm_source=browser-check&utm_medium=automated&utm_campaign=isolated",
      );
      await page
        .getByRole("button", { name: "Discuss IdeaERP", exact: true })
        .click();
      await page.getByRole("button", { name: /^Send enquiry/ }).click();
      await expect(
        page.locator("input[aria-invalid=true],textarea[aria-invalid=true]"),
      ).toHaveCount(4);
      await page.locator("input[name=name]").fill("Browser QA");
      await page
        .locator("input[name=email]")
        .fill("browser-qa@example.invalid");
      await page.locator("input[name=phone]").fill("9000000000");
      await page
        .locator("textarea[name=requirement]")
        .fill(
          "Isolated automated browser check of the durable enquiry workflow.",
        );
      const keys = [];
      let fail = true;
      await page.route("**/api/enquiries", async (route) => {
        keys.push(route.request().headers()["idempotency-key"]);
        if (fail) {
          fail = false;
          await route.abort("failed");
        } else {
          await new Promise((r) => setTimeout(r, 100));
          await route.continue();
        }
      });
      await page.getByRole("button", { name: /^Send enquiry/ }).click();
      await expect(page.locator(".form-message")).not.toBeEmpty();
      await expect(page.locator("input[name=email]")).toHaveValue(
        "browser-qa@example.invalid",
      );
      await page.getByRole("button", { name: /^Send enquiry/ }).click();
      await expect(page.locator(".form-success")).toBeVisible();
      expect(keys[0]).toBe(keys[1]);
      expect(keys.length).toBe(2);
      const reference = await page.locator(".reference strong").innerText();
      const record = app.store.db
        .prepare("SELECT * FROM leads WHERE id=?")
        .get(reference);
      expect(record.service).toBe("IdeaERP");
      expect(JSON.parse(record.attribution).utmSource).toBe("browser-check");
      expect(JSON.parse(record.attribution).device).toBe(
        width === 390 ? "mobile" : "desktop",
      );
      expect(
        app.store.db
          .prepare("SELECT COUNT(*) AS n FROM outbox WHERE lead_id=?")
          .get(reference).n,
      ).toBe(2);
      report.flows.push({
        engine,
        width,
        reference,
        checks: [
          "four field validation",
          "network failure",
          "value preservation",
          "idempotent retry",
          "database record",
          "context and attribution",
          "two queued notifications",
        ],
        passed: true,
      });
      await page.unroute("**/api/enquiries");
      if (engine === "chromium")
        await page.screenshot({
          path: join(output, `enquiry-success-${width}.png`),
          fullPage: true,
        });
    }
    const voicePath = "/solutions/ai-voice-call-automation";
    const demo = page.getByRole("region", {
      name: "AI voice automation demonstration",
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base + "/");
    const mosaic = page.getByRole("navigation", { name: "Our capabilities" });
    await expect(mosaic.getByRole("link")).toHaveCount(4);
    await expect(demo).toHaveCount(0);
    await expect(mosaic.locator(".cap-diagram")).toHaveCount(4);
    const supportsWebGL = await page.evaluate(() =>
      Boolean(document.createElement("canvas").getContext("webgl2")),
    );
    const playback = page.locator(".cap-motion-toggle");
    if (supportsWebGL) {
      await expect(mosaic).toHaveAttribute("data-3d", "ready", {
        timeout: 8000,
      });
      await expect(playback).toHaveAccessibleName("Pause animations");
      await playback.focus();
      await page.keyboard.press("Enter");
      await expect(playback).toHaveAccessibleName("Play animations");
      await page.keyboard.press("Enter");
      await expect(playback).toHaveAccessibleName("Pause animations");
    } else {
      await expect(playback).toBeHidden();
      await expect(mosaic.locator(".cap-diagram").first()).toHaveCSS(
        "opacity",
        "1",
      );
    }
    const capabilityStage = page.locator(".cap-stage");
    for (const chapter of ["software", "ai", "devices", "fabrication", "ai"]) {
      await page
        .locator("#work-" + chapter)
        .evaluate((element) =>
          element.scrollIntoView({ block: "center", behavior: "instant" }),
        );
      await expect(capabilityStage).toHaveAttribute("data-active", chapter);
    }
    await expect(
      capabilityStage.locator('[data-shot="ai"] li').first(),
    ).toHaveCSS("animation-name", "cap-node-in");
    await expect
      .poll(() =>
        capabilityStage.evaluate((element) =>
          Math.abs(
            element.getBoundingClientRect().top -
              parseFloat(getComputedStyle(element).top),
          ),
        ),
      )
      .toBeLessThan(2);
    const voiceDemoLink = page.getByRole("link", {
      name: "Watch the voice workflow",
    });
    await expect(voiceDemoLink).toHaveAttribute(
      "href",
      voicePath + "#voice-workflow",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(capabilityStage).toBeHidden();
    await expect(page.locator("#work-fabrication > .cap-art")).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(playback).toBeHidden();
    await expect(mosaic.locator(".cap-mosaic-canvas")).toHaveCSS(
      "opacity",
      "0",
    );
    await expect(capabilityStage).toBeHidden();
    await expect(page.locator("#work-ai > .cap-art")).toBeVisible();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.goto(base + voicePath);
      await expect(
        demo.getByRole("heading", { name: "Answer the call" }),
      ).toBeVisible();
      await expect(
        demo.getByRole("button", { name: "Play demo" }),
      ).toBeVisible();
      const { pin, start, travel } = await demo.evaluate((element) => {
        const panel = element.querySelector(".demo-sticky");
        const pin = parseFloat(getComputedStyle(panel).top);
        return {
          pin,
          start: element.getBoundingClientRect().top + scrollY - pin,
          travel: element.offsetHeight - panel.offsetHeight,
        };
      });
      await expect(
        page.getByRole("link", { name: /See an AI call in action/ }),
      ).toHaveAttribute("href", "#voice-workflow");
      const aperture = () =>
        demo.evaluate((el) =>
          parseFloat(el.style.getPropertyValue("--aperture")),
        );
      await page.mouse.move(120, 190);
      await page.mouse.wheel(0, Math.round(start + travel * 0.11));
      await expect.poll(aperture).toBeGreaterThan(0.17);
      expect(await aperture()).toBeLessThan(0.65);
      await page.mouse.wheel(0, Math.round(travel * 0.2));
      await expect.poll(aperture).toBe(1);
      await expect(
        demo.getByRole("heading", { name: "Answer the call" }),
      ).toBeVisible();
      await page.mouse.wheel(0, Math.round(travel * 0.12));
      await expect
        .poll(() =>
          demo.evaluate((el) => {
            const weights = [...el.querySelectorAll(".story-content")]
              .slice(0, 2)
              .map((node) => Number(getComputedStyle(node).opacity));
            return weights.every((weight) => weight > 0.24 && weight < 0.78);
          }),
        )
        .toBe(true);
      await page.mouse.wheel(0, Math.round(travel * 0.09));
      await expect
        .poll(() =>
          demo.evaluate((el) =>
            parseFloat(el.style.getPropertyValue("--demo-scroll")),
          ),
        )
        .toBeGreaterThan(0.48);
      await expect(demo.getByRole("button", { name: "Book" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      const middle = await demo.evaluate((element) => ({
        progress: parseFloat(element.style.getPropertyValue("--demo-scroll")),
        top: element.querySelector(".demo-sticky").getBoundingClientRect().top,
      }));
      expect(middle.progress).toBeGreaterThan(0.48);
      expect(middle.progress).toBeLessThan(0.57);
      expect(middle.top).toBeCloseTo(pin, 0);
      await page.mouse.wheel(0, Math.round(travel * 0.24));
      await expect(
        demo.getByRole("heading", { name: "Log the result" }),
      ).toBeVisible();
      if (engine === "chromium" && width === 1440) {
        await page.screenshot({
          path: join(output, "software-demo-scroll.png"),
          animations: "disabled",
        });
      }
      await page.mouse.wheel(0, Math.round(travel * 0.18));
      await expect.poll(aperture).toBeLessThan(0.7);
      expect(await aperture()).toBeGreaterThan(0.2);
      await page.mouse.wheel(0, Math.round(-travel * 0.42));
      await expect(
        demo.getByRole("heading", { name: "Book the appointment" }),
      ).toBeVisible();
      await page.evaluate(() =>
        document
          .getElementById("voice-service-overview")
          .scrollIntoView({ behavior: "instant" }),
      );
      await expect(
        page.locator("#voice-service-overview").getByRole("heading").first(),
      ).toBeInViewport();
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base + voicePath);
    const preview = page.getByRole("link", {
      name: /See an AI call in action/,
    });
    await preview.scrollIntoViewIfNeeded();
    const bounds = await preview.boundingBox();
    await page.mouse.move(
      bounds.x + bounds.width * 0.7,
      bounds.y + bounds.height * 0.65,
    );
    await expect
      .poll(() =>
        preview.evaluate((el) => el.style.getPropertyValue("--signal-tilt-y")),
      )
      .not.toBe("");
    await page.mouse.move(12, 12);
    await expect
      .poll(() =>
        preview.evaluate((el) => el.style.getPropertyValue("--signal-tilt-y")),
      )
      .toBe("");
    await page.goto(base + "/");
    const aiCard = page.locator("#ai-services .service-card").first();
    await aiCard.scrollIntoViewIfNeeded();
    await expect(aiCard).toHaveAttribute("data-revealed", "true");
    await page.goto(base + "/solutions");
    const groupLinks = page.getByRole("navigation", {
      name: "Jump to service groups",
    });
    await expect(groupLinks.getByRole("link")).toHaveCount(3);
    await groupLinks.getByRole("link", { name: /AI & automation/ }).click();
    await expect(page).toHaveURL(base + "/solutions#ai-services");
    await expect(aiCard).toBeInViewport();
    await aiCard.click();
    await expect(page).toHaveURL(base + "/solutions/ai-driven-software");
    await expect(
      page.locator(".service-detail-intro .service-icon"),
    ).toBeVisible();
    await page.goto(base + voicePath + "#voice-workflow");
    await demo.getByRole("button", { name: "Play demo" }).click();
    await expect(
      demo.getByRole("button", { name: "Pause demo" }),
    ).toBeVisible();
    await expect(
      demo.getByRole("heading", { name: "Book the appointment" }),
    ).toBeVisible();
    await demo.getByRole("button", { name: "Pause demo" }).click();
    await expect(demo.getByRole("button", { name: "Play demo" })).toBeVisible();
    await expect(demo).toHaveAttribute("data-manual", "true");
    await page.mouse.wheel(0, 90);
    await expect(demo).toHaveAttribute("data-manual", "false");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(base + voicePath);
    await expect(demo.getByRole("button", { name: "Play demo" })).toBeVisible();
    await page.evaluate(() =>
      window.scrollTo({ top: 205, behavior: "instant" }),
    );
    await expect(
      demo.getByRole("heading", { name: "Answer the call" }),
    ).toBeVisible();
    await demo.getByRole("button", { name: "Log" }).focus();
    await page.keyboard.press("Enter");
    await expect(
      demo.getByRole("heading", { name: "Log the result" }),
    ).toBeVisible();
    expect(
      await demo
        .locator('.story-content[aria-hidden="false"] .story-caption')
        .evaluate((node) => getComputedStyle(node).animationName),
    ).toBe("none");
    report.softwareDemoChecks ??= [];
    report.softwareDemoChecks.push({
      engine,
      playOnRequest: true,
      pause: true,
      desktopAndMobileScroll: true,
      reverseScroll: true,
      pinnedPanel: true,
      progressLine: true,
      capabilityShowcase: true,
      capability3d: supportsWebGL
        ? "WebGL and keyboard controls"
        : "static fallback",
      nextSectionVisible: true,
      expandingAndClosingAperture: true,
      overlappingChapterBlend: true,
      keyboard: true,
      pointerDepth: true,
      staggeredServiceReveal: true,
      reducedMotion: true,
    });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(base + "/");
    await page.getByRole("button", { name: "Discuss your project" }).click();
    await expect(page.locator(".service-context")).toContainText(
      "General enquiry",
    );
    await page.goto(base + "/industries");
    expect(
      await page
        .locator(".industry-nodes i")
        .evaluateAll(
          (nodes) =>
            new Set(nodes.map((node) => getComputedStyle(node).borderColor))
              .size,
        ),
    ).toBe(4);
    await page.getByRole("tab", { name: /Manufacturing/ }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("tab", { name: /Retail/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Privacy-appropriate event checks: no events before opt-in; consent then emits only the defined dimensions.
    expect(
      app.store.db.prepare("SELECT COUNT(*) AS n FROM events").get().n,
    ).toBe(0);
    await page
      .getByRole("button", { name: "Privacy choices", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
    const eventResponse = page.waitForResponse(
      (r) => r.url().endsWith("/api/events") && r.status() === 200,
    );
    await page.getByRole("button", { name: /Allow measurement/ }).click();
    await eventResponse;
    await expect(page.getByRole("dialog")).toBeHidden();
    expect(await measurementCookie()).toMatchObject({ value: "yes" });
    await page
      .getByRole("button", { name: "Privacy choices", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Essential only", exact: true })
      .click();
    expect(await measurementCookie()).toMatchObject({ value: "no" });
    expect(
      await page.evaluate(() => sessionStorage.getItem("ideastone-session")),
    ).toBeNull();
    await page.reload();
    await expect(cookieNotice).toBeHidden();
    app.store.db.prepare("DELETE FROM events").run();
    if (engine === "chromium") {
      const eventNames = () =>
        app.store.db
          .prepare("SELECT DISTINCT name FROM events ORDER BY name")
          .all()
          .map(({ name }) => name);
      await page
        .getByRole("button", { name: "Privacy choices", exact: true })
        .click();
      await page.getByRole("button", { name: /Allow measurement/ }).click();
      await page.goto(base + "/solutions/process-automation");
      await expect.poll(eventNames).toContain("service_view");
      await page.goto(base + "/products/crm");
      await expect.poll(eventNames).toContain("product_view");
      await page.goto(base + "/solutions/3d-printing");
      await page
        .getByRole("button", {
          name: "Request a 3D printing quote",
          exact: true,
        })
        .first()
        .click();
      await expect(page.locator(".service-context")).toContainText(
        "3D printing",
      );
      await expect(page.locator("#requirement-hint")).toContainText(
        "dimensions",
      );
      await page.locator(".enquiry-form").scrollIntoViewIfNeeded();
      await expect.poll(eventNames).toContain("enquiry_form_view");

      await page.getByRole("button", { name: /^Send enquiry/ }).click();
      await page.locator("input[name=name]").fill("Analytics QA");
      await page
        .locator("input[name=email]")
        .fill("analytics-qa@example.invalid");
      await page.locator("input[name=phone]").fill("9000000000");
      await page
        .locator("textarea[name=requirement]")
        .fill("An isolated check that analytics excludes enquiry details.");
      await page.route("**/api/enquiries", (r) => r.abort("failed"), {
        times: 1,
      });
      await page.getByRole("button", { name: /^Send enquiry/ }).click();
      await expect(page.locator(".form-message")).not.toBeEmpty();
      await page.getByRole("button", { name: /^Send enquiry/ }).click();
      await expect(page.locator(".form-success")).toBeVisible();
      const quote = app.store.db
        .prepare("SELECT service, attribution FROM leads WHERE email = ?")
        .get("analytics-qa@example.invalid");
      expect(quote.service).toBe("3D printing");
      expect(JSON.parse(quote.attribution).sourcePage).toBe(
        "/solutions/3d-printing",
      );
      report.printQuoteSaved = true;
      const expected = [
        "page_view",
        "service_view",
        "product_view",
        "primary_cta_click",
        "enquiry_form_view",
        "enquiry_form_start",
        "form_validation_error",
        "enquiry_submit_success",
        "enquiry_submit_failure",
      ];
      await expect.poll(eventNames).toEqual([...expected].sort());
      const events = app.store.db.prepare("SELECT * FROM events").all();
      expect(new Set(events.map((x) => x.name))).toEqual(new Set(expected));
      expect(JSON.stringify(events)).not.toContain(
        "analytics-qa@example.invalid",
      );
      expect(JSON.stringify(events)).not.toContain("Analytics QA");
      report.analyticsEvents = expected;
      await page
        .getByRole("button", { name: "Privacy choices", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Essential only", exact: true })
        .click();
      app.store.db.prepare("DELETE FROM events").run();
    }
    if (engine === "chromium") {
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        for (const path of [
          "/",
          "/about",
          "/solutions",
          "/solutions/ai-driven-software",
          "/solutions/ai-automation",
          "/solutions/ai-enabled-apps",
          "/solutions/ai-voice-call-automation",
          "/solutions/custom-firmware",
          "/solutions/3d-printing",
          "/solutions/pos-hardware",
          "/solutions/thermal-receipt-printers",
          "/products",
          "/industries",
          "/innovation",
          "/contact",
          "/privacy",
        ]) {
          await page.goto(base + path);
          await page.evaluate(() => document.fonts.ready);
          const axe = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
            .analyze();
          report.accessibility.push({
            path,
            width,
            violations: axe.violations.map((v) => ({
              id: v.id,
              impact: v.impact,
              description: v.description,
              nodes: v.nodes.map((n) => ({
                target: n.target,
                summary: n.failureSummary,
              })),
            })),
          });
          await page.screenshot({
            path: join(
              output,
              `${path === "/" ? "home" : path.slice(1).replaceAll("/", "-")}-${width}.png`,
            ),
            fullPage: true,
          });
        }
      }
    }
    const missing = await page.goto(base + "/not-a-page");
    expect(missing.status()).toBe(404);
    report.engines.push({ engine, version: browser.version(), passed: true });
    await browser.close();
    browser = null;
  }
  expect(report.consoleErrors).toEqual([]);
  const serious = report.accessibility.flatMap((x) =>
    x.violations
      .filter((v) => ["critical", "serious"].includes(v.impact))
      .map((v) => ({ ...v, path: x.path, width: x.width })),
  );
  report.seriousAccessibilityFindings = serious;
  writeFileSync(
    join(output, "browser-report.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(
    JSON.stringify(
      {
        engines: report.engines,
        responsiveChecks: report.responsive.length,
        enquiryFlows: report.flows.length,
        consoleErrors: report.consoleErrors,
        accessibilityFindings: report.accessibility
          .filter((x) => x.violations.length)
          .map((x) => ({
            path: x.path,
            width: x.width,
            violations: x.violations,
          })),
        report: join(output, "browser-report.json"),
      },
      null,
      2,
    ),
  );
  expect(serious, "Serious accessibility findings").toEqual([]);
} finally {
  writeFileSync(
    join(output, "browser-report.json"),
    JSON.stringify(report, null, 2),
  );
  if (browser) await browser.close();
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
}
