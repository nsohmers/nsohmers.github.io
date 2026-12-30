import { drawEngraving } from "./engraving.js";
import {
  readPreference,
  reducedMotion,
  savePreference,
} from "./preferences.js";
import { clamp, smoothstep } from "./utils.js";

const STORAGE_KEY = "genie-scroll-enabled";
// The panel's background stays put, so it always reaches the borders.
const LEAVES =
  "h1, .byline, .intro > p, .profile-photo, .tab-row, .entries li, .prose p, footer p";
const INTERACTIVE = "input, textarea, select, button, [contenteditable='true']";

const MAX_PINCH = 0.06; // fraction of the page width, per side
const SCROLL_RATE = 18; // higher catches up with the target faster
const SQUEEZE_RATE = 8;
const SETTLED_PX = 0.25;
const LINE_PX = 16;
const ARROW_PX = 40;
const PAGE_FRACTION = 0.88;

// Matches the .motion-toggle media query in style.css.
const desktopPointer = matchMedia(
  "(min-width: 992px) and (hover: hover) and (pointer: fine)",
);

const falloff = (distance, radius) =>
  1 - smoothstep(Math.abs(distance) / radius);

/** Frame-rate independent smoothing factor. */
const approach = (rate, dt) => 1 - Math.exp(-dt * rate);

const maxScroll = () =>
  Math.max(
    0,
    Math.max(
      document.documentElement.scrollHeight,
      document.body.scrollHeight,
    ) - innerHeight,
  );

const wheelPixels = ({ deltaY, deltaMode }) => {
  if (deltaMode === WheelEvent.DOM_DELTA_LINE) return deltaY * LINE_PX;
  if (deltaMode === WheelEvent.DOM_DELTA_PAGE) return deltaY * innerHeight;
  return deltaY;
};

/** Where a key press should scroll to, or null if it isn't a scroll key. */
const keyDestination = ({ key, shiftKey }, current) => {
  const pageStep = innerHeight * PAGE_FRACTION;
  switch (key) {
    case "ArrowDown":
      return current + ARROW_PX;
    case "ArrowUp":
      return current - ARROW_PX;
    case "PageDown":
      return current + pageStep;
    case "PageUp":
      return current - pageStep;
    case " ":
      return current + (shiftKey ? -pageStep : pageStep);
    case "Home":
      return 0;
    case "End":
      return maxScroll();
    default:
      return null;
  }
};

/** Draws the pinch: narrows the content and bends the page edges to match. */
function createPinch() {
  const page = document.querySelector("main");
  const leftPath = document.getElementById("genie-left");
  const rightPath = document.getElementById("genie-right");
  const leftBorder = document.getElementById("genie-left-border");
  const rightBorder = document.getElementById("genie-right-border");
  const bentEngraving = document.getElementById("engraving-genie");
  // Looked up each time because the tabs replace their content.
  const findLeaves = () => [...document.querySelectorAll(LEAVES)];

  const clear = () => {
    // Empty paths should hide this too, but Firefox ignores them during the
    // theme wipe and would cover the whole page.
    bentEngraving.hidden = true;
    for (const path of [leftPath, rightPath, leftBorder, rightBorder])
      path.setAttribute("d", "");
    for (const element of findLeaves())
      element.style.removeProperty("transform");
  };

  /** @param {number} strength from 0 (flat) to 1 (fully pinched) */
  return (strength) => {
    const amount = strength * MAX_PINCH;
    if (amount < 0.0001) {
      clear();
      return;
    }

    const width = innerWidth;
    const height = innerHeight;
    const bounds = page.getBoundingClientRect();
    const radius = 0.6 * Math.max(width, height);
    const weightAt = (y) => falloff(y - height / 2, radius);

    // Measure every leaf before writing any styles, to avoid layout thrash.
    const leaves = findLeaves();
    const scales = leaves.map((element) => {
      const rect = element.getBoundingClientRect();
      return 1 - 2 * amount * weightAt((rect.top + rect.bottom) / 2);
    });

    const step = Math.max(height / 120, 4);
    const rows = [];
    for (let y = 0; y < height; y += step) rows.push(y);
    rows.push(height);
    const edgePoints = (edgeX, direction) =>
      rows.map((y) => {
        const inset = bounds.width * amount * weightAt(y);
        return `${edgeX + direction * inset} ${y}`;
      });
    const edgePath = (outerX, edgeX, direction) => {
      const points = edgePoints(edgeX, direction).join(" L ");
      return `M ${outerX} 0 L ${points} L ${outerX} ${height} Z`;
    };
    // A stroke is centered on its path, and the border sits inside the edge.
    const borderPath = (edgeX, direction) => {
      const center = edgeX + (direction * page.clientLeft) / 2;
      return `M ${edgePoints(center, direction).join(" L ")}`;
    };

    leaves.forEach((element, i) => {
      element.style.transform = `scaleX(${scales[i]})`;
    });
    leftPath.setAttribute("d", edgePath(0, bounds.left, 1));
    rightPath.setAttribute("d", edgePath(width, bounds.right, -1));
    leftBorder.setAttribute("d", borderPath(bounds.left, 1));
    rightBorder.setAttribute("d", borderPath(bounds.right, -1));
    bentEngraving.hidden = false;
  };
}

/** Smooth desktop scrolling that pinches the page while it moves. */
export function initGenieScroll() {
  const toggle = document.getElementById("genie-motion");
  const drawPinch = createPinch();

  let hasSavedChoice = false;
  let currentScroll = scrollY;
  let targetScroll = scrollY;
  let squeeze = 0;
  let frame = 0;
  let lastFrameTime = 0;

  const enabled = () => desktopPointer.matches && toggle.checked;

  const syncToNativeScroll = () => {
    currentScroll = targetScroll = scrollY;
  };

  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    squeeze = 0;
    syncToNativeScroll();
    drawPinch(0);
  };

  const stopIfDisabled = () => {
    if (!enabled()) stop();
  };

  const step = (time) => {
    if (!enabled()) {
      stop();
      return;
    }
    const dt = Math.min((time - lastFrameTime) / 1000, 0.05);
    lastFrameTime = time;

    currentScroll += (targetScroll - currentScroll) * approach(SCROLL_RATE, dt);
    if (Math.abs(targetScroll - currentScroll) < SETTLED_PX)
      currentScroll = targetScroll;
    window.scrollTo(0, currentScroll);

    // The pinch follows how far the page is lagging behind its target.
    const lag = Math.abs(targetScroll - currentScroll);
    const targetSqueeze = clamp((lag - 6) / 140, 0, 1);
    squeeze += (targetSqueeze - squeeze) * approach(SQUEEZE_RATE, dt);

    const settled =
      lag < SETTLED_PX && Math.abs(targetSqueeze - squeeze) < 0.001;
    if (settled) {
      frame = 0;
      drawPinch(0);
      return;
    }
    drawPinch(squeeze);
    frame = requestAnimationFrame(step);
  };

  /** Returns whether the scroll was taken over from the browser. */
  const scrollTo = (destination) => {
    if (!enabled()) return false;
    if (!frame) syncToNativeScroll();
    const next = clamp(destination, 0, maxScroll());
    if (Math.abs(next - targetScroll) < SETTLED_PX) return false;
    targetScroll = next;
    if (!frame) {
      lastFrameTime = performance.now();
      frame = requestAnimationFrame(step);
    }
    return true;
  };

  const handleWheel = (event) => {
    const { ctrlKey, metaKey, shiftKey, deltaY } = event;
    if (!enabled() || ctrlKey || metaKey || shiftKey || deltaY === 0) return;

    if (!frame) syncToNativeScroll();

    // fixes overscrolling from weird bounce back
    event.preventDefault();
    const next = clamp(targetScroll + wheelPixels(event), 0, maxScroll());
    if (next !== targetScroll) scrollTo(next);
  };

  const handleKeydown = (event) => {
    const { altKey, ctrlKey, metaKey, target } = event;
    if (!enabled() || event.defaultPrevented) return;
    if (altKey || ctrlKey || metaKey) return;
    if (target instanceof Element && target.closest(INTERACTIVE)) return;

    const destination = keyDestination(event, frame ? targetScroll : scrollY);
    if (destination !== null && scrollTo(destination)) event.preventDefault();
  };

  const handleAnchorClick = (event) => {
    const { altKey, ctrlKey, metaKey, shiftKey, target } = event;
    if (!enabled() || event.defaultPrevented || event.button !== 0) return;
    if (altKey || ctrlKey || metaKey || shiftKey) return;
    if (!(target instanceof Element)) return;

    const anchor = target.closest("a[href^='#']");
    if (!anchor || anchor.target || anchor.hasAttribute("download")) return;
    const section = document.getElementById(anchor.hash.slice(1));
    if (!section) return;
    if (!scrollTo(scrollY + section.getBoundingClientRect().top)) return;
    event.preventDefault();
    history.pushState(null, "", anchor.hash);
  };

  /** Hands control back to the browser when the scrollbar is grabbed. */
  const handlePointerDown = ({ clientX }) => {
    const viewportWidth = document.documentElement.clientWidth;
    const scrollbarWidth = innerWidth - viewportWidth;
    if (scrollbarWidth <= 0) return;
    if (clientX < scrollbarWidth || clientX >= viewportWidth) stop();
  };

  const handleNativeScroll = () => {
    if (!frame) syncToNativeScroll();
  };

  const handleMediaChange = () => {
    if (!hasSavedChoice) toggle.checked = !reducedMotion.matches;
    drawEngraving(); // how much it draws depends on the toggle
    stopIfDisabled();
  };

  const savedChoice = readPreference(STORAGE_KEY, ["true", "false"]);
  hasSavedChoice = savedChoice !== null;
  toggle.checked = hasSavedChoice
    ? savedChoice === "true"
    : !reducedMotion.matches;
  drawEngraving();

  toggle.addEventListener("change", () => {
    hasSavedChoice = true;
    savePreference(STORAGE_KEY, String(toggle.checked));
    stopIfDisabled();
  });
  desktopPointer.addEventListener("change", handleMediaChange);
  reducedMotion.addEventListener("change", handleMediaChange);
  document.addEventListener("click", handleAnchorClick);
  window.addEventListener("pointerdown", handlePointerDown, true);
  window.addEventListener("keydown", handleKeydown);
  window.addEventListener("wheel", handleWheel, { passive: false });
  window.addEventListener("scroll", handleNativeScroll, { passive: true });
  window.addEventListener("resize", stopIfDisabled);
}
