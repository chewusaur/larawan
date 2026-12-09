/* Camera presentation controls. drawCover is shared by the live preview, photo
   captures, and rolling Live Photo frames, so these settings stay in sync. */
(() => {
  const originalDrawCover = window.drawCover;
  if (typeof originalDrawCover !== "function") return;

  const previewFrame = document.querySelector(".preview-frame");
  const cameraActions = document.querySelector(".camera-actions");
  const frameGroup = document.querySelector(".frame-group");
  const captionInput = document.querySelector("#strip-caption");
  const effects = { mirrored: true, filter: "normal", timestamp: false, stamp: "'98" };

  const mirrorButton = document.createElement("button");
  mirrorButton.type = "button";
  mirrorButton.className = "button button-light mirror-toggle";
  mirrorButton.textContent = "↔ Mirror on";
  mirrorButton.setAttribute("aria-pressed", "true");
  mirrorButton.setAttribute("aria-label", "Toggle mirrored camera and photos");
  cameraActions.append(mirrorButton);

  const filters = document.createElement("div");
  filters.className = "camera-effects";
  filters.innerHTML = `
    <label class="select-label" for="effect-filter">CAMERA FILTER</label>
    <select id="effect-filter" aria-label="Camera filter">
      <option value="normal">Normal</option>
      <option value="retro">90s Retro</option>
      <option value="indie">Indie / Film</option>
      <option value="y2k">Y2K Flash</option>
      <option value="bw">B&amp;W Classic</option>
      <option value="sepia">Vintage Sepia</option>
      <option value="dreamy">Soft Dreamy / Warm</option>
      <option value="fisheye">Fisheye</option>
    </select>
    <label class="stamp-toggle"><input type="checkbox" id="effect-timestamp"><span>Disposable date stamp</span></label>
    <input id="effect-stamp-text" type="text" maxlength="16" value="'98" aria-label="Date stamp text" hidden>
  `;
  previewFrame.insertAdjacentElement("afterend", filters);

  const framePreviewWrap = document.createElement("div");
  framePreviewWrap.className = "live-frame-preview";
  framePreviewWrap.innerHTML = '<p class="select-label">LIVE STRIP FRAME PREVIEW</p><canvas id="frame-preview" width="220" height="430" aria-label="Selected strip frame preview"></canvas>';
  frameGroup.insertAdjacentElement("afterend", framePreviewWrap);

  const style = document.createElement("style");
  style.textContent = `
    .camera-actions { flex-wrap: wrap; }
    .mirror-toggle { flex: 0 0 auto; padding: 0 12px; }
    .camera-effects { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px 10px; align-items: center; margin: 12px 1px; }
    .camera-effects > .select-label { grid-column: 1 / -1; }
    .camera-effects select, #effect-stamp-text { min-width: 0; min-height: 38px; padding: 0 10px; border: 1px solid #e5dfd5; border-radius: 5px; background: #fffdfa; color: #4f4b45; font: inherit; font-size: 11px; }
    .stamp-toggle { display: flex; align-items: center; gap: 6px; color: #625e57; font-size: 10px; }
    .stamp-toggle input { accent-color: #c97753; }
    #effect-stamp-text { grid-column: 1 / -1; }
    #effect-stamp-text:not([hidden]) { display: block; }
    .live-frame-preview { display: grid; justify-items: start; gap: 8px; margin: -5px 0 20px; }
    #frame-preview { display: block; width: min(100%, 220px); height: auto; border-radius: 5px; box-shadow: 0 8px 22px rgba(49,39,31,.12); }
    @media (max-width: 420px) { .camera-effects { grid-template-columns: 1fr; } .mirror-toggle { flex: 1 1 100%; } }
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

  const filterSelect = filters.querySelector("#effect-filter");
  const timestampCheckbox = filters.querySelector("#effect-timestamp");
  const stampText = filters.querySelector("#effect-stamp-text");
  mirrorButton.addEventListener("click", () => {
    effects.mirrored = !effects.mirrored;
    mirrorButton.textContent = effects.mirrored ? "↔ Mirror on" : "↔ Mirror off";
    mirrorButton.setAttribute("aria-pressed", String(effects.mirrored));
  });
  filterSelect.addEventListener("change", () => { effects.filter = filterSelect.value; });
  timestampCheckbox.addEventListener("change", () => {
    effects.timestamp = timestampCheckbox.checked;
    stampText.hidden = !effects.timestamp;
  });
  stampText.addEventListener("input", () => { effects.stamp = stampText.value.trim() || "'98"; });
  window.LarawanCameraEffects = effects;

  // Barrel-warp the camera source to a small reusable 4:3 canvas. This avoids
  // patching Canvas APIs and applies identically anywhere app.js draws a frame.
  const fisheyeCanvas = document.createElement("canvas");
  fisheyeCanvas.width = 320;
  fisheyeCanvas.height = 240;
  const fisheyeContext = fisheyeCanvas.getContext("2d", { willReadFrequently: true });
  function fisheyeSource(video) {
    fisheyeContext.filter = "none";
    fisheyeContext.drawImage(video, 0, 0, fisheyeCanvas.width, fisheyeCanvas.height);
    const frame = fisheyeContext.getImageData(0, 0, fisheyeCanvas.width, fisheyeCanvas.height);
    const source = frame.data;
    const warped = new Uint8ClampedArray(source.length);
    const width = fisheyeCanvas.width;
    const height = fisheyeCanvas.height;
    const cx = (width - 1) / 2;
    const cy = (height - 1) / 2;
    const radius = Math.sqrt(cx * cx + cy * cy);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const nx = (x - cx) / radius;
        const ny = (y - cy) / radius;
        const r2 = nx * nx + ny * ny;
        const scale = 1 - 0.24 * r2;
        const sx = Math.round(cx + nx * scale * radius);
        const sy = Math.round(cy + ny * scale * radius);
        const to = (y * width + x) * 4;
        if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
          const from = (sy * width + sx) * 4;
          warped[to] = source[from];
          warped[to + 1] = source[from + 1];
          warped[to + 2] = source[from + 2];
          warped[to + 3] = source[from + 3];
        } else {
          warped[to + 3] = 255;
        }
      }
    }
    frame.data.set(warped);
    fisheyeContext.putImageData(frame, 0, 0);
    return fisheyeCanvas;
  }

  window.drawCover = function drawCoverWithEffects(context, image, width, height, mirror = true) {
    const isCameraVideo = image instanceof HTMLVideoElement;
    if (!isCameraVideo) return originalDrawCover(context, image, width, height, mirror);

    const source = effects.filter === "fisheye" ? fisheyeSource(image) : image;
    const priorFilter = context.filter;
    context.filter = filterCss[effects.filter] || "none";
    originalDrawCover(context, source, width, height, effects.mirrored);
    context.filter = priorFilter;

    if (effects.timestamp) {
      context.save();
      context.font = `700 ${Math.max(12, Math.round(width * 0.042))}px ui-monospace, monospace`;
      context.textAlign = "right";
      context.textBaseline = "bottom";
      context.lineWidth = Math.max(1, width * 0.005);
      context.strokeStyle = "rgba(80,35,12,.58)";
      context.fillStyle = "#ff9b45";
      const x = width - Math.max(8, width * 0.025);
      const y = height - Math.max(8, height * 0.025);
      context.strokeText(effects.stamp, x, y);
      context.fillText(effects.stamp, x, y);
      context.restore();
    }
  };

  const frameCanvas = document.querySelector("#frame-preview");
  const frameContext = frameCanvas.getContext("2d");
  function updateFramePreview() {
    const name = document.querySelector('input[name="frame"]:checked')?.value || "white";
    const palette = {
      white: ["#ffffff", "#68645d", "#d58d69"],
      black: ["#292a31", "#f4eee6", "#e9a47e"],
      blush: ["#edc3b6", "#634841", "#995f50"],
      cream: ["#e9d8ae", "#655944", "#9b7951"],
      checkered: ["#f3e7ed", "#655564", "#bd8ca7"],
      gingham: ["#f2d5d9", "#674b50", "#bd7782"],
      stars: ["#51456d", "#fff1c8", "#f3c772"],
    }[name];
    const ctx = frameContext;
    const w = frameCanvas.width;
    const h = frameCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = palette[0];
    ctx.fillRect(0, 0, w, h);
    if (["checkered", "gingham"].includes(name)) {
      for (let y = 8; y < h - 46; y += 18) {
        for (let x = 8; x < w - 8; x += 18) {
          if ((Math.floor(x / 18) + Math.floor(y / 18)) % 2) {
            ctx.fillStyle = name === "checkered" ? "#e5d7ee" : "#e8b6c0";
            ctx.fillRect(x, y, 18, 18);
          }
        }
      }
    } else if (name === "stars") {
      const gradient = ctx.createLinearGradient(0, 0, w, h);
      gradient.addColorStop(0, "#41365f");
      gradient.addColorStop(1, "#d28b9b");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    }
    const pad = 12;
    for (let i = 0; i < 3; i += 1) {
      const y = pad + i * 112;
      const gradient = ctx.createLinearGradient(pad, y, w - pad, y + 100);
      gradient.addColorStop(0, ["#d7a58d", "#80918a", "#d5a77e"][i]);
      gradient.addColorStop(1, ["#574a53", "#c2a48e", "#757d89"][i]);
      ctx.fillStyle = gradient;
      ctx.fillRect(pad, y, w - pad * 2, 100);
      ctx.fillStyle = "rgba(255,255,255,.2)";
      ctx.beginPath();
      ctx.arc(w / 2, y + 35, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(w / 2 - 30, y + 60, 60, 24);
    }
    ctx.fillStyle = palette[1];
    ctx.font = "700 10px Arial, sans-serif";
    ctx.fillText("✳ LARAWAN", 12, h - 21);
    ctx.fillText(captionInput.value.trim() || "Your date", w - 12, h - 21);
    ctx.textAlign = "left";
    ctx.fillStyle = palette[2];
    ctx.fillRect(12, h - 12, w - 24, 2);
    ctx.strokeStyle = "rgba(35,34,31,.12)";
    ctx.strokeRect(.5, .5, w - 1, h - 1);
  }
  document.querySelectorAll('input[name="frame"]').forEach((input) => input.addEventListener("change", updateFramePreview));
  captionInput.addEventListener("input", updateFramePreview);
  updateFramePreview();
})();
