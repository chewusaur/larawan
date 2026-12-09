/* Camera mirror, filters, timestamp, and live strip frame preview. */
(() => {
  const originalDrawCover = window.drawCover;
  if (typeof originalDrawCover !== "function") return;

  const previewFrame = document.querySelector(".preview-frame");
  const cameraActions = document.querySelector(".camera-actions");
  const frameGroup = document.querySelector(".frame-group");
  const captionInput = document.querySelector("#strip-caption");
  const settings = { mirrored: true, filter: "normal", timestamp: false, stamp: "'98" };

  const mirrorButton = document.createElement("button");
  mirrorButton.type = "button";
  mirrorButton.className = "button button-light mirror-toggle";
  mirrorButton.textContent = "↔ Mirror on";
  mirrorButton.setAttribute("aria-pressed", "true");
  mirrorButton.setAttribute("aria-label", "Toggle mirrored camera and photos");
  cameraActions.append(mirrorButton);

  const effectBar = document.createElement("div");
  effectBar.className = "camera-effects";
  effectBar.innerHTML = `
    <label class="select-label" for="effect-filter">CAMERA FILTER</label>
    <select id="effect-filter" aria-label="Camera filter">
      <option value="normal">Normal</option><option value="retro">90s Retro</option>
      <option value="indie">Indie / Film</option><option value="y2k">Y2K Flash</option>
      <option value="bw">B&amp;W Classic</option><option value="sepia">Vintage Sepia</option>
      <option value="dreamy">Soft Dreamy / Warm</option><option value="fisheye">Fisheye</option>
    </select>
    <label class="stamp-toggle"><input type="checkbox" id="effect-timestamp"><span>Disposable date stamp</span></label>
    <input id="effect-stamp-text" type="text" maxlength="16" value="'98" aria-label="Date stamp text" hidden>
  `;
  previewFrame.insertAdjacentElement("afterend", effectBar);

  const previewWrap = document.createElement("div");
  previewWrap.className = "live-frame-preview";
  previewWrap.innerHTML = '<p class="select-label">LIVE STRIP FRAME PREVIEW</p><canvas id="frame-preview" width="220" height="430" aria-label="Selected strip frame preview"></canvas>';
  frameGroup.insertAdjacentElement("afterend", previewWrap);

  const style = document.createElement("style");
  style.textContent = `
    .camera-actions { flex-wrap: wrap; }
    .mirror-toggle { flex: 0 0 auto; padding: 0 12px; }
    .camera-effects { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px 10px; align-items:center; margin:12px 1px; }
    .camera-effects > .select-label { grid-column:1 / -1; }
    .camera-effects select, #effect-stamp-text { min-width:0; min-height:38px; padding:0 10px; border:1px solid #e5dfd5; border-radius:5px; background:#fffdfa; color:#4f4b45; font:inherit; font-size:11px; }
    .stamp-toggle { display:flex; align-items:center; gap:6px; color:#625e57; font-size:10px; }
    .stamp-toggle input { accent-color:#c97753; }
    #effect-stamp-text { grid-column:1 / -1; }
    #effect-stamp-text:not([hidden]) { display:block; }
    .live-frame-preview { display:grid; justify-items:start; gap:8px; margin:-5px 0 20px; }
    #frame-preview { display:block; width:min(100%,220px); height:auto; border-radius:5px; box-shadow:0 8px 22px rgba(49,39,31,.12); }
    @media(max-width:420px) { .camera-effects { grid-template-columns:1fr; } .mirror-toggle { flex:1 1 100%; } }
  `;
  document.head.append(style);

  const filterCss = {
    normal: "none",
    retro: "sepia(.25) saturate(.78) contrast(.88) brightness(1.06)",
    indie: "sepia(.12) saturate(.76) contrast(1.1) brightness(.98)",
    y2k: "saturate(1.22) contrast(1.3) brightness(1.08)",
    bw: "grayscale(1) contrast(1.35)",
    sepia: "sepia(.82) contrast(1.08) saturate(.85)",
    dreamy: "sepia(.18) saturate(1.08) brightness(1.1) contrast(.84)",
    fisheye: "none",
  };
  const filterSelect = effectBar.querySelector("#effect-filter");
  const stampToggle = effectBar.querySelector("#effect-timestamp");
  const stampInput = effectBar.querySelector("#effect-stamp-text");
  mirrorButton.addEventListener("click", () => {
    settings.mirrored = !settings.mirrored;
    mirrorButton.textContent = settings.mirrored ? "↔ Mirror on" : "↔ Mirror off";
    mirrorButton.setAttribute("aria-pressed", String(settings.mirrored));
  });
  filterSelect.addEventListener("change", () => { settings.filter = filterSelect.value; });
  stampToggle.addEventListener("change", () => {
    settings.timestamp = stampToggle.checked;
    stampInput.hidden = !settings.timestamp;
  });
  stampInput.addEventListener("input", () => { settings.stamp = stampInput.value.trim() || "'98"; });
  window.LarawanCameraEffects = settings;

  // Precompute the fisheye remap once. Older mobile browsers lack canvas
  // context filters, so effects have a lightweight pixel-transform fallback.
  const fishCanvas = document.createElement("canvas");
  fishCanvas.width = 320;
  fishCanvas.height = 240;
  const fishContext = fishCanvas.getContext("2d", { willReadFrequently: true });
  const pixelCount = fishCanvas.width * fishCanvas.height;
  const remap = new Int32Array(pixelCount);
  const cx = (fishCanvas.width - 1) / 2;
  const cy = (fishCanvas.height - 1) / 2;
  const radius = Math.hypot(cx, cy);
  for (let y = 0; y < fishCanvas.height; y += 1) {
    for (let x = 0; x < fishCanvas.width; x += 1) {
      const nx = (x - cx) / radius;
      const ny = (y - cy) / radius;
      const factor = 1 - 0.24 * (nx * nx + ny * ny);
      const sx = Math.round(cx + nx * factor * radius);
      const sy = Math.round(cy + ny * factor * radius);
      remap[y * fishCanvas.width + x] = sx >= 0 && sx < fishCanvas.width && sy >= 0 && sy < fishCanvas.height
        ? sy * fishCanvas.width + sx : -1;
    }
  }
  function fisheyeSource(video) {
    fishContext.drawImage(video, 0, 0, fishCanvas.width, fishCanvas.height);
    const image = fishContext.getImageData(0, 0, fishCanvas.width, fishCanvas.height);
    const source = image.data;
    const warped = new Uint8ClampedArray(source.length);
    for (let pixel = 0; pixel < pixelCount; pixel += 1) {
      const fromPixel = remap[pixel];
      const to = pixel * 4;
      if (fromPixel >= 0) {
        const from = fromPixel * 4;
        warped[to] = source[from];
        warped[to + 1] = source[from + 1];
        warped[to + 2] = source[from + 2];
        warped[to + 3] = 255;
      } else {
        warped[to + 3] = 255;
      }
    }
    image.data.set(warped);
    fishContext.putImageData(image, 0, 0);
    return fishCanvas;
  }

  function fallbackFilter(context, width, height, filter) {
    if (filter === "normal" || filter === "fisheye") return;
    try {
      const image = context.getImageData(0, 0, width, height);
      const data = image.data;
      for (let i = 0; i < data.length; i += 4) {
        let r = data[i];
        let g = data[i + 1];
        let b = data[i + 2];
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        if (filter === "bw") { r = g = b = gray; }
        if (filter === "sepia") {
          r = 0.393 * r + 0.769 * g + 0.189 * b;
          g = 0.349 * r + 0.686 * g + 0.168 * b;
          b = 0.272 * r + 0.534 * g + 0.131 * b;
        }
        if (filter === "retro") { r = r * 1.05 + 12; g = g * .98 + 5; b = b * .88 - 2; }
        if (filter === "indie") { r = r * .94 + 8; g = g * .96 + 7; b = b * .92 + 9; }
        if (filter === "y2k") { r = (r - 128) * 1.22 + 145; g = (g - 128) * 1.18 + 140; b = (b - 128) * 1.2 + 150; }
        if (filter === "dreamy") { r = r * .88 + 30; g = g * .9 + 25; b = b * .86 + 16; }
        if (["retro", "indie", "y2k", "dreamy"].includes(filter)) {
          r = (r - 128) * (filter === "retro" ? .88 : 1) + 128;
          g = (g - 128) * (filter === "retro" ? .88 : 1) + 128;
          b = (b - 128) * (filter === "retro" ? .88 : 1) + 128;
        }
        data[i] = Math.max(0, Math.min(255, r));
        data[i + 1] = Math.max(0, Math.min(255, g));
        data[i + 2] = Math.max(0, Math.min(255, b));
      }
      context.putImageData(image, 0, 0);
    } catch (error) {
      console.warn("Camera filter fallback unavailable", error);
    }
  }

  window.drawCover = function drawCoverWithMobileEffects(context, image, width, height, mirror = true) {
    if (!(image instanceof HTMLVideoElement)) return originalDrawCover(context, image, width, height, mirror);
    const isFisheye = settings.filter === "fisheye";
    const source = isFisheye ? fisheyeSource(image) : image;
    const supportsCanvasFilter = typeof context.filter === "string";
    const previousFilter = supportsCanvasFilter ? context.filter : "none";
    if (supportsCanvasFilter) context.filter = filterCss[settings.filter] || "none";
    originalDrawCover(context, source, width, height, settings.mirrored);
    if (supportsCanvasFilter) context.filter = previousFilter;
    else fallbackFilter(context, width, height, settings.filter);

    if (settings.timestamp) {
      context.save();
      context.font = `700 ${Math.max(12, Math.round(width * .042))}px ui-monospace, monospace`;
      context.textAlign = "right";
      context.textBaseline = "bottom";
      context.lineWidth = Math.max(1, width * .005);
      context.strokeStyle = "rgba(80,35,12,.58)";
      context.fillStyle = "#ff9b45";
      const x = width - Math.max(8, width * .025);
      const y = height - Math.max(8, height * .025);
      context.strokeText(settings.stamp, x, y);
      context.fillText(settings.stamp, x, y);
      context.restore();
    }
  };

  // Mobile CPUs benefit from sampling the Live Photo rolling buffer at ~7 fps;
  // the displayed preview itself continues updating at the normal camera rate.
  const originalSetInterval = window.setInterval.bind(window);
  window.setInterval = (callback, delay, ...args) => originalSetInterval(callback, callback?.name === "bufferLiveFrame" ? 140 : delay, ...args);

  const frameCanvas = document.querySelector("#frame-preview");
  const frameContext = frameCanvas.getContext("2d");
  function updateFramePreview() {
    const name = document.querySelector('input[name="frame"]:checked')?.value || "white";
    const palette = {
      white: ["#fff", "#68645d", "#d58d69"], black: ["#292a31", "#f4eee6", "#e9a47e"],
      blush: ["#edc3b6", "#634841", "#995f50"], cream: ["#e9d8ae", "#655944", "#9b7951"],
      checkered: ["#f3e7ed", "#655564", "#bd8ca7"], gingham: ["#f2d5d9", "#674b50", "#bd7782"],
      stars: ["#51456d", "#fff1c8", "#f3c772"],
    }[name];
    const ctx = frameContext;
    const w = frameCanvas.width;
    const h = frameCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = palette[0];
    ctx.fillRect(0, 0, w, h);
    if (name === "checkered" || name === "gingham") {
      for (let y = 8; y < h - 46; y += 18) for (let x = 8; x < w - 8; x += 18) {
        if ((Math.floor(x / 18) + Math.floor(y / 18)) % 2) {
          ctx.fillStyle = name === "checkered" ? "#e5d7ee" : "#e8b6c0";
          ctx.fillRect(x, y, 18, 18);
        }
      }
    } else if (name === "stars") {
      const gradient = ctx.createLinearGradient(0, 0, w, h);
      gradient.addColorStop(0, "#41365f"); gradient.addColorStop(1, "#d28b9b");
      ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 3; i += 1) {
      const y = 12 + i * 112;
      const gradient = ctx.createLinearGradient(12, y, w - 12, y + 100);
      gradient.addColorStop(0, ["#d7a58d", "#80918a", "#d5a77e"][i]);
      gradient.addColorStop(1, ["#574a53", "#c2a48e", "#757d89"][i]);
      ctx.fillStyle = gradient; ctx.fillRect(12, y, w - 24, 100);
      ctx.fillStyle = "rgba(255,255,255,.2)"; ctx.beginPath(); ctx.arc(w / 2, y + 35, 18, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(w / 2 - 30, y + 60, 60, 24);
    }
    ctx.fillStyle = palette[1]; ctx.font = "700 10px Arial, sans-serif"; ctx.textAlign = "left";
    ctx.fillText("✳ LARAWAN", 12, h - 21);
    ctx.textAlign = "right"; ctx.fillText(captionInput.value.trim() || "Your date", w - 12, h - 21);
    ctx.fillStyle = palette[2]; ctx.fillRect(12, h - 12, w - 24, 2);
    ctx.strokeStyle = "rgba(35,34,31,.12)"; ctx.strokeRect(.5, .5, w - 1, h - 1);
  }
  document.querySelectorAll('input[name="frame"]').forEach((input) => input.addEventListener("change", updateFramePreview));
  captionInput.addEventListener("input", updateFramePreview);
  updateFramePreview();
})();
