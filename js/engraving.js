// Draws the engraved mountain background on both sides of the column.
// The tone map is a small grayscale image: bright = sky, dark = mountain.
const MAP_URL = "assets/teton-tone.webp";
const MAP = {
  split: 505,   // map x that meets the column on both sides
  summit: 207,  // map y of the highest peak
};
const SKY_TONE = 226;     // gray level of the top of the map
const SUMMIT_AT = 0.55;   // where the peak sits, as a fraction of window height
const MIN_SCALE = 0.925;  // CSS pixels per map pixel
const GAP = 5;            // CSS pixels between lines
const MIN_SIDE = 24;      // don't draw if the space beside the column is smaller

const canvas = document.getElementById("engraving");
const copy = document.getElementById("engraving-genie"); // used by the scroll effect
const effectToggle = document.getElementById("genie-motion");
const column = document.querySelector("main");
const map = new Image();
let queued = 0;

// joinX is where the column edge sits inside this strip, in device pixels.
function toneFor(sideW, joinX, scale, dpr, h) {
  const c = document.createElement("canvas");
  c.width = sideW;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  const s = scale * dpr;
  const x = joinX - MAP.split * s;
  const y = Math.round(SUMMIT_AT * h - MAP.summit * s);
  const w = map.naturalWidth * s;
  const mh = Math.round(map.naturalHeight * s);
  // Extend the flat top and bottom rows to fill tall windows.
  if (y > 0) ctx.drawImage(map, 0, 0, map.naturalWidth, 1, x, 0, w, y + 1);
  ctx.drawImage(map, x, y, w, mh);
  const end = y + mh;
  if (end < h) {
    ctx.drawImage(map, 0, map.naturalHeight - 1, map.naturalWidth, 1, x, end - 1, w, h - end + 1);
  }
  return ctx.getImageData(0, 0, sideW, h).data;
}

function drawSide(ctx, x0, w, joinX, o) {
  const { h, dpr, scale, rgb, light } = o;
  const tone = toneFor(w, joinX, scale, dpr, h);
  // Some privacy modes scramble canvas data. The top left is always light sky,
  // so if it isn't, leave the background plain.
  if (tone[3] !== 255 || Math.abs(tone[0] - SKY_TONE) > 24) return;
  const out = ctx.createImageData(w, h);
  const px = out.data;
  const gap = GAP * dpr;
  const unit = dpr / 2;
  const maxWidth = (light ? 5.2 : 5.4) * unit;

  // Tone -> line width and strength, worked out once per gray level.
  const half = new Float32Array(256);
  const strength = new Float32Array(256);
  const shift = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    const g = v / 255;
    let t = g;
    if (light) {
      // Extra contrast, so sunlit peaks still stand out from the sky.
      const c = Math.min(1, Math.max(0, (1 - g - 0.17) / 0.5));
      t = 0.9 * c * c * (3 - 2 * c);
    }
    half[v] = (0.5 * unit + Math.pow(t, 1.15) * maxWidth) / 2;
    strength[v] = light ? 0.14 + 0.86 * t : 0.4 + 0.6 * t;
    shift[v] = (light ? -t : g) * gap;
  }

  for (let y = 0; y < h; y++) {
    const sky = light ? 1 : 0.12 + 0.88 * Math.pow(Math.min(1, y / (h * 0.52)), 1.3);
    // Fade the lower slopes, sooner in light mode so they don't fight the text.
    const foot = light
      ? Math.min(1, Math.max(0.4, (h * 1.08 - y) / (h * 0.4)))
      : Math.min(1, Math.max(0.45, (h * 1.15 - y) / (h * 0.3)));
    const row = sky * foot * 255;
    for (let x = 0, i = y * w * 4; x < w; x++, i += 4) {
      const v = tone[i];
      let p = (y + shift[v]) % gap;
      if (p < 0) p += gap;
      const cover = half[v] - Math.abs(p - gap / 2) + 0.5;
      if (cover <= 0) continue;
      px[i] = rgb[0];
      px[i + 1] = rgb[1];
      px[i + 2] = rgb[2];
      px[i + 3] = (cover < 1 ? cover : 1) * strength[v] * row;
    }
  }
  ctx.putImageData(out, x0, 0);
}

export function drawEngraving() {
  if (!canvas || !column || !map.naturalWidth) return;
  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.clientWidth;
  const w = Math.round(cssW * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (!w || !h) return;
  canvas.width = w;
  canvas.height = h;

  const left = column.offsetLeft;
  const right = cssW - left - column.offsetWidth;
  const ctx = canvas.getContext("2d");

  if (Math.min(left, right) >= MIN_SIDE) {
    const style = getComputedStyle(canvas);
    const options = {
      h,
      dpr,
      scale: Math.max(MIN_SCALE, Math.max(left, right) / MAP.split),
      rgb: style.color.match(/[\d.]+/g).slice(0, 3).map(Number),
      light: style.getPropertyValue("--engraving-light").trim() === "1",
    };
    const leftJoin = left * dpr;
    const rightJoin = (left + column.offsetWidth) * dpr;
    // The scroll effect bends the background over the column, so when it's on,
    // draw all the way to the middle. Otherwise only draw what can be seen.
    const full = Boolean(copy && effectToggle?.checked);
    const lw = full ? Math.round(w / 2) : Math.ceil(leftJoin);
    const rx = full ? lw : Math.floor(rightJoin);
    drawSide(ctx, 0, lw, leftJoin, options);
    drawSide(ctx, rx, w - rx, rightJoin - rx, options);
  }

  if (copy) {
    copy.width = w;
    copy.height = h;
    copy.getContext("2d").drawImage(canvas, 0, 0);
  }
}

function queueDraw() {
  cancelAnimationFrame(queued);
  queued = requestAnimationFrame(drawEngraving);
}

if (canvas) {
  map.onload = drawEngraving;
  map.src = MAP_URL;
  window.addEventListener("resize", queueDraw);
  effectToggle?.addEventListener("change", drawEngraving);
  // Redraw right away on a theme change, so the new theme's lines are ready
  // before the page transition takes its picture.
  new MutationObserver(drawEngraving).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
}
