/* Interactive camera mirror, filter, timestamp, and strip-frame preview controls. */
(() => {
  const cameraButton = document.querySelector("#camera-button");
  const cameraActions = document.querySelector(".camera-actions");
  const studioPanel = document.querySelector(".studio-panel");
  const previewFrame = document.querySelector(".preview-frame");
  const controlsPanel = document.querySelector(".controls-panel");
  const frameGroup = document.querySelector(".frame-group");
  const mirrorButton = document.createElement("button");
  mirrorButton.type = "button";
  mirrorButton.className = "button button-light mirror-toggle";
  mirrorButton.textContent = "↔ Mirror on";
  mirrorButton.setAttribute("aria-pressed", "true");
  mirrorButton.setAttribute("aria-label", "Toggle mirrored camera preview and photos");
  cameraActions.append(mirrorButton);

  const filterBar = document.createElement("div");
  filterBar.className = "filter-bar";
  filterBar.innerHTML = `
    <label class="select-label" for="camera-filter">CAMERA FILTER</label>
    <select id="camera-filter" aria-label="Camera filter">
      <option value="normal">Normal</option>
      <option value="retro">90s Retro</option>
      <option value="indie">Indie / Film</option>
      <option value="y2k">Y2K Flash</option>
      <option value="bw">B&amp;W Classic</option>
      <option value="sepia">Vintage Sepia</option>
      <option value="dreamy">Soft Dreamy / Warm</option>
      <option value="fisheye">Fisheye</option>
    </select>
    <label class="timestamp-toggle"><input id="camera-timestamp" type="checkbox"><span>Disposable date stamp</span></label>
    <input id="timestamp-text" class="timestamp-text" type="text" maxlength="16" value="'98" aria-label="Timestamp text" hidden>
  `;
  previewFrame.insertAdjacentElement("afterend", filterBar);

  const framePreview = document.createElement("div");
  framePreview.className = "frame-preview-wrap";
  framePreview.innerHTML = '<p class="select-label">LIVE STRIP FRAME PREVIEW</p><canvas id="frame-preview" width="220" height="430" aria-label="Preview of selected photo strip frame"></canvas>';
  frameGroup.insertAdjacentElement("afterend", framePreview);

  const style = document.createElement("style");
  style.textContent = `
    .camera-actions { flex-wrap: wrap; }
    .camera-actions .camera-button { min-width: 150px; }
    .mirror-toggle { flex: 0 0 auto; padding: 0 12px; }
    .filter-bar { display: grid; grid-template-columns: 1fr auto; gap: 8px 10px; align-items: center; margin: 11px 1px 0; }
    .filter-bar > .select-label { grid-column: 1 / -1; }
    .filter-bar select, .timestamp-text { min-width: 0; min-height: 38px; padding: 0 10px; border: 1px solid #e5dfd5; border-radius: 5px; background: #fffdfa; color: #4f4b45; font: inherit; font-size: 11px; }
    .timestamp-toggle { display: flex; align-items: center; gap: 6px; color: #625e57; font-size: 10px; }
    .timestamp-toggle input { accent-color: #c97753; }
    .timestamp-text { grid-column: 1 / -1; }
    .timestamp-text:not([hidden]) { display: block; }
    .frame-preview-wrap { display: grid; justify-items: start; gap: 8px; margin: -5px 0 20px; }
    #frame-preview { display: block; width: min(100%, 220px); height: auto; border-radius: 5px; box-shadow: 0 8px 22px rgba(49,39,31,.12); }
    @media (max-width: 420px) { .mirror-toggle { flex: 1 1 100%; } .filter-bar { grid-template-columns: 1fr; } }
  `;
  document.head.append(style);

  let mirrored = true;
  let filterName = "normal";
  const filterSelect = filterBar.querySelector("#camera-filter");
  const timestampToggle = filterBar.querySelector("#camera-timestamp");
  const timestampText = filterBar.querySelector("#timestamp-text");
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

  mirrorButton.addEventListener("click", () => {
    mirrored = !mirrored;
    mirrorButton.textContent = mirrored ? "↔ Mirror on" : "↔ Mirror off";
    mirrorButton.setAttribute("aria-pressed", String(mirrored));
    const liveCanvas = document.querySelector("#live-preview");
    if (liveCanvas) renderPreviewAgain();
  });

  filterSelect.addEventListener("change", () => {
    filterName = filterSelect.value;
    renderPreviewAgain();
  });
  timestampToggle.addEventListener("change", () => {
    timestampText.hidden = !timestampToggle.checked;
    renderPreviewAgain();
  });
  timestampText.addEventListener("input", renderPreviewAgain);

  function renderPreviewAgain() {
    // app.js redraws the camera preview on its next timer tick. This immediate
    // call avoids waiting for that tick when the camera is already active.
    if (window.__larawanOriginalInterval) return;
    const video = document.querySelector("#camera-preview");
    const canvas = document.querySelector("#live-preview");
    if (video?.srcObject?.active && video.readyState >= 2 && canvas) {
      const context = canvas.getContext("2d");
      if (context) {
        canvas.width = 320;
        canvas.height = 240;
        drawFrame(context, video, 0, 0, 320, 240);
      }
    }
  }

  const originalScale = CanvasRenderingContext2D.prototype.scale;
  CanvasRenderingContext2D.prototype.scale = function patchedScale(x, y) {
    // drawCover in app.js mirrors with scale(-1, 1); skip only that transform
    // when the user has switched mirroring off.
    if (!mirrored && x === -1 && y === 1) return;
    return originalScale.call(this, x, y);
  };

  const originalDrawImage = CanvasRenderingContext2D.prototype.drawImage;
  const fishCanvas = document.createElement("canvas");
  fishCanvas.width = 320;
  fishCanvas.height = 240;
  const fishContext = fishCanvas.getContext("2d", { willReadFrequently: true });

  function fisheyeFrame(video) {
    fishContext.filter = "none";
    fishContext.drawImage(video, 0, 0, fishCanvas.width, fishCanvas.height);
    const source = fishContext.getImageData(0, 0, fishCanvas.width, fishCanvas.height);
    const input = source.data;
    const output = new Uint8ClampedArray(input.length);
    const width = fishCanvas.width;
    const height = fishCanvas.height;
    const cx = (width - 1) / 2;
    const cy = (height - 1) / 2;
    const radius = Math.sqrt(cx * cx + cy * cy);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const nx = (x - cx) / radius;
        const ny = (y - cy) / radius;
        const r2 = nx * nx + ny * ny;
        const factor = 1 + 0.32 * r2;
        const sx = Math.round(cx + nx * factor * radius);
        const sy = Math.round(cy + ny * factor * radius);
        const target = (y * width + x) * 4;
        if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
          const from = (sy * width + sx) * 4;
          output[target] = input[from];
          output[target + 1] = input[from + 1];
          output[target + 2] = input[from + 2];
          output[target + 3] = input[from + 3];
        }
      }
    }
    source.data.set(output);
    fishContext.putImageData(source, 0, 0);
    return fishCanvas;
  }

  function destinationRect(args) {
    if (args.length >= 9) return { x: args[5], y: args[6], width: args[7], height: args[8] };
    if (args.length >= 5) return { x: args[1], y: args[2], width: args[3], height: args[4] };
    return { x: 0, y: 0, width: args[0].videoWidth || args[0].width, height: args[0].videoHeight || args[0].height };
  }

  function addTimestamp(context, rect) {
    if (!timestampToggle.checked) return;
    const scale = Math.max(0.65, Math.min(rect.width / 320, rect.height / 240));
    const label = timestampText.value.trim() || "'98";
    const canvasWidth = context.canvas.width;
    const canvasHeight = context.canvas.height;
    context.save();
    // Cancel drawCover's mirror transform while drawing legible date text.
    if (mirrored) {
      context.translate(canvasWidth, 0);
      context.scale(-1, 1);
    }
    context.font = `700 ${Math.round(15 * scale)}px ui-monospace, monospace`;
    context.textAlign = "right";
    context.textBaseline = "bottom";
    context.lineWidth = Math.max(1, scale * 2);
    context.strokeStyle = "rgba(80,35,12,.55)";
    context.fillStyle = "#ff9b45";
    const x = Math.min(canvasWidth - 8, rect.x + rect.width - 8);
    const y = Math.min(canvasHeight - 7, rect.y + rect.height - 7);
    context.strokeText(label, x, y);
    context.fillText(label, x, y);
    context.restore();
  }

  CanvasRenderingContext2D.prototype.drawImage = function patchedDrawImage(image, ...args) {
    if (!(image instanceof HTMLVideoElement)) return originalDrawImage.call(this, image, ...args);
    const previousFilter = this.filter;
    this.filter = filterCss[filterName] || "none";
    const rect = destinationRect([image, ...args]);
    if (filterName === "fisheye") {
      const warped = fisheyeFrame(image);
      this.filter = "none";
      originalDrawImage.call(this, warped, rect.x, rect.y, rect.width, rect.height);
    } else {
      originalDrawImage.call(this, image, ...args);
    }
    this.filter = previousFilter;
    addTimestamp(this, rect);
  };

  function drawFrame(context, video, x, y, width, height) {
    context.save();
    if (mirrored) {
      context.translate(x + width, y);
      context.scale(-1, 1);
      context.drawImage(video, 0, 0, width, height);
    } else {
      context.drawImage(video, x, y, width, height);
    }
    context.restore();
  }

  const frameCanvas = document.querySelector("#frame-preview");
  const frameContext = frameCanvas.getContext("2d");
  function updateFramePreview() {
    const name = document.querySelector('input[name="frame"]:checked')?.value || "white";
    const frame = {
      white: ["#fff", "#68645d", "#d58d69"],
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
    ctx.fillStyle = frame[0];
    ctx.fillRect(0, 0, w, h);
    if (name === "checkered" || name === "gingham") {
      for (let y = 8; y < h - 46; y += 18) {
        for (let x = 8; x < w - 8; x += 18) {
          if ((Math.floor(x / 18) + Math.floor(y / 18)) % 2) {
            ctx.fillStyle = name === "checkered" ? "#e5d7ee" : "#e8b6c0";
            ctx.fillRect(x, y, 18, 18);
          }
        }
      }
    }
    const pad = 12;
    for (let i = 0; i < 3; i += 1) {
      const y = pad + i * 112;
      const gradient = ctx.createLinearGradient(pad, y, w - pad, y + 100);
      gradient.addColorStop(0, ["#d7a58d", "#80918a", "#d5a77e"][i]);
      gradient.addColorStop(1, ["#574a53", "#c2a48e", "#757d89"][i]);
      ctx.fillStyle = gradient;
      ctx.fillRect(pad, y, w - pad * 2, 100);
      ctx.fillStyle = "rgba(255,255,255,.16)";
      ctx.beginPath();
      ctx.arc(w / 2, y + 35, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(w / 2 - 30, y + 60, 60, 24);
    }
    ctx.fillStyle = frame[1];
    ctx.font = "700 10px Arial, sans-serif";
    ctx.fillText("✳ LARAWAN", 12, h - 21);
    ctx.fillStyle = frame[2];
    ctx.fillRect(12, h - 12, w - 24, 2);
    ctx.strokeStyle = "rgba(35,34,31,.12)";
    ctx.strokeRect(.5, .5, w - 1, h - 1);
  }
  document.querySelectorAll('input[name="frame"]').forEach((input) => input.addEventListener("change", updateFramePreview));
  captionInput.addEventListener("input", updateFramePreview);
  updateFramePreview();
})();
