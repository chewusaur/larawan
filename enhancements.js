/* Mobile-safe camera controls and effects. Loaded after app.js so the same
   renderer is used by the live preview, captured stills, and Live Photo buffer. */
(() => {
  if (window.LarawanCameraEffects) return;
  const drawCoverOriginal = window.drawCover;
  const preview = document.querySelector(".preview-frame");
  const actions = document.querySelector(".camera-actions");
  const frameGroup = document.querySelector(".frame-group");
  const caption = document.querySelector("#strip-caption");
  if (typeof drawCoverOriginal !== "function" || !preview || !actions || !frameGroup || !caption) return;

  const state = { mirror: true, filter: "normal", timestamp: false, stamp: "'98" };
  const mirror = document.createElement("button");
  mirror.type = "button";
  mirror.className = "button button-light mirror-toggle";
  mirror.textContent = "↔ Mirror on";
  mirror.setAttribute("aria-pressed", "true");
  mirror.setAttribute("aria-label", "Toggle mirrored camera and photos");
  actions.append(mirror);

  const bar = document.createElement("div");
  bar.className = "camera-effects";
  bar.innerHTML = `
    <label class="select-label" for="effect-filter">CAMERA FILTER</label>
    <select id="effect-filter" aria-label="Camera filter">
      <option value="normal">Normal</option><option value="retro">90s Retro</option>
      <option value="indie">Indie / Film</option><option value="y2k">Y2K Flash</option>
      <option value="bw">B&amp;W Classic</option><option value="sepia">Vintage Sepia</option>
      <option value="dreamy">Soft Dreamy / Warm</option><option value="fisheye">Fisheye</option>
    </select>
    <label class="stamp-toggle"><input id="effect-timestamp" type="checkbox"><span>Disposable date stamp</span></label>
    <input id="effect-stamp" type="text" maxlength="16" value="'98" aria-label="Timestamp text" hidden>
  `;
  preview.insertAdjacentElement("afterend", bar);

  const frameWrap = document.createElement("div");
  frameWrap.className = "live-frame-preview";
  frameWrap.innerHTML = '<p class="select-label">LIVE STRIP FRAME PREVIEW</p><canvas id="frame-preview" width="220" height="430" aria-label="Preview of selected strip frame"></canvas>';
  frameGroup.insertAdjacentElement("afterend", frameWrap);

  const style = document.createElement("style");
  style.textContent = `
    .camera-actions{flex-wrap:wrap}.mirror-toggle{flex:0 0 auto;padding:0 12px}
    .camera-effects{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 10px;align-items:center;margin:12px 1px}
    .camera-effects>.select-label{grid-column:1/-1}
    .camera-effects select,#effect-stamp{min-width:0;min-height:40px;padding:0 10px;border:1px solid #e5dfd5;border-radius:5px;background:#fffdfa;color:#4f4b45;font:inherit;font-size:12px}
    .stamp-toggle{display:flex;align-items:center;gap:6px;color:#625e57;font-size:11px}.stamp-toggle input{accent-color:#c97753}
    #effect-stamp{grid-column:1/-1}#effect-stamp:not([hidden]){display:block}
    .live-frame-preview{display:grid;justify-items:start;gap:8px;margin:-5px 0 20px}
    #frame-preview{display:block;width:min(100%,220px);height:auto;border-radius:5px;box-shadow:0 8px 22px #31271f20}
    .preview-frame.has-camera #live-preview{display:block!important;visibility:visible!important}
    @media(max-width:420px){.camera-effects{grid-template-columns:1fr}.mirror-toggle{flex:1 1 100%}}
  `;
  document.head.append(style);

  const filterCss = {
    normal: "none", retro: "sepia(.25) saturate(.78) contrast(.88) brightness(1.06)",
    indie: "sepia(.12) saturate(.76) contrast(1.1) brightness(.98)",
    y2k: "saturate(1.22) contrast(1.3) brightness(1.08)", bw: "grayscale(1) contrast(1.35)",
    sepia: "sepia(.82) contrast(1.08) saturate(.85)",
    dreamy: "sepia(.18) saturate(1.08) brightness(1.1) contrast(.84)", fisheye: "none",
  };
  const filterSelect = bar.querySelector("#effect-filter");
  const timestampToggle = bar.querySelector("#effect-timestamp");
  const stampInput = bar.querySelector("#effect-stamp");
  mirror.addEventListener("click", () => {
    state.mirror = !state.mirror;
    mirror.textContent = state.mirror ? "↔ Mirror on" : "↔ Mirror off";
    mirror.setAttribute("aria-pressed", String(state.mirror));
  });
  filterSelect.addEventListener("change", () => { state.filter = filterSelect.value; });
  timestampToggle.addEventListener("change", () => {
    state.timestamp = timestampToggle.checked;
    stampInput.hidden = !state.timestamp;
  });
  stampInput.addEventListener("input", () => { state.stamp = stampInput.value.trim() || "'98"; });
  window.LarawanCameraEffects = state;

  // Precompute the fisheye lookup map. This avoids doing geometry work on every
  // mobile frame and keeps the effect lightweight on iOS/Android.
  const lens = document.createElement("canvas");
  lens.width = 320; lens.height = 240;
  const lensContext = lens.getContext("2d", { willReadFrequently: true });
  const lensMap = new Int32Array(lens.width * lens.height);
  const cx = (lens.width - 1) / 2, cy = (lens.height - 1) / 2, radius = Math.hypot(cx, cy);
  for (let y = 0; y < lens.height; y += 1) for (let x = 0; x < lens.width; x += 1) {
    const nx = (x - cx) / radius, ny = (y - cy) / radius;
    const scale = 1 - .24 * (nx * nx + ny * ny);
    const sx = Math.round(cx + nx * scale * radius), sy = Math.round(cy + ny * scale * radius);
    lensMap[y * lens.width + x] = sx >= 0 && sx < lens.width && sy >= 0 && sy < lens.height ? sy * lens.width + sx : -1;
  }
  function fisheye(video) {
    lensContext.drawImage(video, 0, 0, lens.width, lens.height);
    const image = lensContext.getImageData(0, 0, lens.width, lens.height);
    const input = image.data, output = new Uint8ClampedArray(input.length);
    for (let p = 0; p < lensMap.length; p += 1) {
      const src = lensMap[p] * 4, dst = p * 4;
      if (src >= 0) { output[dst] = input[src]; output[dst + 1] = input[src + 1]; output[dst + 2] = input[src + 2]; }
      output[dst + 3] = 255;
    }
    image.data.set(output); lensContext.putImageData(image, 0, 0); return lens;
  }
  function fallbackColors(ctx, width, height, filter) {
    if (filter === "normal" || filter === "fisheye") return;
    try {
      const image = ctx.getImageData(0, 0, width, height), d = image.data;
      for (let i = 0; i < d.length; i += 4) {
        let r = d[i], g = d[i + 1], b = d[i + 2];
        if (filter === "bw") r = g = b = .299 * r + .587 * g + .114 * b;
        else if (filter === "sepia") {
          const oldR = r, oldG = g, oldB = b;
          r = .393 * oldR + .769 * oldG + .189 * oldB;
          g = .349 * oldR + .686 * oldG + .168 * oldB;
          b = .272 * oldR + .534 * oldG + .131 * oldB;
        } else {
          const params = {
            retro: [1.05, .98, .88, 12, 5, 0, .88], indie: [.94, .96, .92, 8, 7, 9, 1.08],
            y2k: [1.22, 1.18, 1.2, 145, 140, 150, 1.2], dreamy: [.88, .9, .86, 30, 25, 16, .84],
          }[filter];
          if (params) {
            r = (r - 128) * params[0] * params[6] + 128 + params[3];
            g = (g - 128) * params[1] * params[6] + 128 + params[4];
            b = (b - 128) * params[2] * params[6] + 128 + params[5];
          }
        }
        d[i] = Math.max(0, Math.min(255, r)); d[i + 1] = Math.max(0, Math.min(255, g)); d[i + 2] = Math.max(0, Math.min(255, b));
      }
      ctx.putImageData(image, 0, 0);
    } catch (error) { console.warn("Camera effect fallback unavailable", error); }
  }

  window.drawCover = function drawCoverWithMobileEffects(ctx, image, width, height, mirror = true) {
    if (!(image instanceof HTMLVideoElement)) return drawCoverOriginal(ctx, image, width, height, mirror);
    const input = state.filter === "fisheye" ? fisheye(image) : image;
    const supportsFilter = "filter" in ctx;
    const oldFilter = supportsFilter ? ctx.filter : "none";
    if (supportsFilter) ctx.filter = filterCss[state.filter] || "none";
    drawCoverOriginal(ctx, input, width, height, state.mirror);
    if (supportsFilter) ctx.filter = oldFilter;
    else fallbackColors(ctx, width, height, state.filter);
    if (state.timestamp) {
      ctx.save(); ctx.font = `700 ${Math.max(12, Math.round(width * .042))}px ui-monospace,monospace`;
      ctx.textAlign = "right"; ctx.textBaseline = "bottom"; ctx.lineWidth = Math.max(1, width * .005);
      ctx.strokeStyle = "rgba(80,35,12,.58)"; ctx.fillStyle = "#ff9b45";
      ctx.strokeText(state.stamp, width - 8, height - 8); ctx.fillText(state.stamp, width - 8, height - 8); ctx.restore();
    }
  };

  // Paint shutter feedback through Web Animations where available, while keeping
  // the CSS animation fallback for older mobile Safari/Chrome.
  const flash = document.querySelector("#shutter-flash");
  if (flash) {
    const observer = new MutationObserver(() => {
      if (!flash.classList.contains("flash-active") || !flash.animate) return;
      flash.animate([{ opacity: 0 }, { opacity: .94, offset: .18 }, { opacity: 0 }], { duration: 220, easing: "ease-out" });
    });
    observer.observe(flash, { attributes: true, attributeFilter: ["class"] });
  }

  const frameCanvas = document.querySelector("#frame-preview"), frameCtx = frameCanvas.getContext("2d");
  function drawFramePreview() {
    const key = document.querySelector('input[name="frame"]:checked')?.value || "white";
    const colors = { white:["#fff","#68645d","#d58d69"],black:["#292a31","#f4eee6","#e9a47e"],blush:["#edc3b6","#634841","#995f50"],cream:["#e9d8ae","#655944","#9b7951"],checkered:["#f3e7ed","#655564","#bd8ca7"],gingham:["#f2d5d9","#674b50","#bd7782"],stars:["#51456d","#fff1c8","#f3c772"] }[key];
    const ctx = frameCtx, w = frameCanvas.width, h = frameCanvas.height;
    ctx.clearRect(0,0,w,h); ctx.fillStyle=colors[0]; ctx.fillRect(0,0,w,h);
    if (key === "checkered" || key === "gingham") for (let y=8;y<h-46;y+=18) for(let x=8;x<w-8;x+=18) if((x/18|0)+(y/18|0)&1){ctx.fillStyle=key==="checkered"?"#e5d7ee":"#e8b6c0";ctx.fillRect(x,y,18,18);}
    if (key === "stars") { const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,"#41365f");g.addColorStop(1,"#d28b9b");ctx.fillStyle=g;ctx.fillRect(0,0,w,h); }
    for(let i=0;i<3;i++){const y=12+i*112,g=ctx.createLinearGradient(12,y,w-12,y+100);g.addColorStop(0,["#d7a58d","#80918a","#d5a77e"][i]);g.addColorStop(1,["#574a53","#c2a48e","#757d89"][i]);ctx.fillStyle=g;ctx.fillRect(12,y,w-24,100);ctx.fillStyle="rgba(255,255,255,.2)";ctx.beginPath();ctx.arc(w/2,y+35,18,0,Math.PI*2);ctx.fill();ctx.fillRect(w/2-30,y+60,60,24);}
    ctx.fillStyle=colors[1];ctx.font="700 10px Arial,sans-serif";ctx.textAlign="left";ctx.fillText("✳ LARAWAN",12,h-21);ctx.textAlign="right";ctx.fillText(caption.value.trim()||"Your date",w-12,h-21);ctx.fillStyle=colors[2];ctx.fillRect(12,h-12,w-24,2);ctx.strokeStyle="#23221f20";ctx.strokeRect(.5,.5,w-1,h-1);
  }
  document.querySelectorAll('input[name="frame"]').forEach((input)=>input.addEventListener("change",drawFramePreview));
  caption.addEventListener("input",drawFramePreview);drawFramePreview();
})();
