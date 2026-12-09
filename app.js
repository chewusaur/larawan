const video = document.querySelector("#camera-preview");
const previewFrame = document.querySelector(".preview-frame");
const livePreview = document.querySelector("#live-preview");
const placeholder = document.querySelector("#camera-placeholder");
const cameraButton = document.querySelector("#camera-button");
const cameraMessage = document.querySelector("#camera-message");
const captureButton = document.querySelector("#capture-button");
const captureLabel = document.querySelector("#capture-label");
const timerSelect = document.querySelector("#timer-duration");
const countdownNote = document.querySelector("#countdown-note");
const countdown = document.querySelector("#countdown");
const shutterFlash = document.querySelector("#shutter-flash");
const soundButton = document.querySelector("#sound-button");
const resultSection = document.querySelector("#result-section");
const stripCanvas = document.querySelector("#photo-strip");
const liveStripCanvas = document.querySelector("#live-strip");
const staticTab = document.querySelector("#static-tab");
const liveTab = document.querySelector("#live-tab");
const staticPanel = document.querySelector("#static-panel");
const livePanel = document.querySelector("#live-panel");
const downloadButton = document.querySelector("#download-button");
const downloadLiveButton = document.querySelector("#download-live-button");
const retakeButton = document.querySelector("#retake-button");
const undoStickerButton = document.querySelector("#undo-sticker");
const downloadMessage = document.querySelector("#download-message");
const captionInput = document.querySelector("#strip-caption");
const fontSelect = document.querySelector("#caption-font");

const frames = {
  white: { color: "#ffffff", ink: "#68645d", accent: "#d58d69" },
  black: { color: "#292a31", ink: "#f4eee6", accent: "#e9a47e" },
  blush: { color: "#edc3b6", ink: "#634841", accent: "#995f50" },
  cream: { color: "#e9d8ae", ink: "#655944", accent: "#9b7951" },
  checkered: { color: "#f3e7ed", ink: "#655564", accent: "#bd8ca7" },
  gingham: { color: "#f2d5d9", ink: "#674b50", accent: "#bd7782" },
  stars: { color: "#51456d", ink: "#fff1c8", accent: "#f3c772" },
};

let stream = null;
<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-K5RVCSDB"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
</script>
let previewTimer = null;
let liveCaptureTimer = null;
let liveStripTimer = null;
let photos = [];
let liveClips = [];
let rollingFrames = [];
let stickers = [];
let activeSticker = null;
let isTakingPhotos = false;
let soundEnabled = false;
let audioContext = null;
const liveBufferDuration = 1800;
const liveFrameInterval = 75;
const liveFrameWidth = 240;
const liveFrameHeight = 180;

timerSelect.addEventListener("change", () => {
  countdownNote.textContent = `A ${timerSelect.value}-second countdown before every shot`;
});

function selectedValue(name) {
  return document.querySelector(`input[name="${name}"]:checked`).value;
}

function localDate(date = new Date()) {
  return new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(date);
}

captionInput.value = localDate();

function setCameraMessage(message, isError = false) {
  cameraMessage.textContent = message;
  cameraMessage.classList.toggle("is-error", isError);
}

function cameraErrorMessage(error) {
  if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
    return "Camera permission was denied. Allow camera access in your browser settings, then try again.";
  }
  if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
    return "No camera was found. Connect a camera and try again.";
  }
  if (error.name === "NotReadableError" || error.name === "TrackStartError") {
    return "Your camera is already in use by another app. Close it there and try again.";
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return "Camera access is not available here. Open this page on HTTPS or localhost in a supported browser.";
  }
  return "We couldn’t start the camera. Check your camera connection and browser permissions, then try again.";
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setCameraMessage(cameraErrorMessage({ name: "UnsupportedError" }), true);
    return;
  }

  cameraButton.disabled = true;
  cameraButton.textContent = "Connecting…";
  setCameraMessage("Connecting to your camera…");

  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user" } });
    video.srcObject = stream;
    await video.play();
    placeholder.hidden = true;
    previewFrame.classList.add("has-camera");
    cameraButton.hidden = true;
    captureButton.disabled = false;
    setCameraMessage("You’re all set. Your photos stay right here on your device.");
    renderLivePreview();
    previewTimer = window.setInterval(renderLivePreview, 67);
    liveCaptureTimer = window.setInterval(bufferLiveFrame, liveFrameInterval);
  } catch (error) {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    setCameraMessage(cameraErrorMessage(error), true);
    cameraButton.disabled = false;
    cameraButton.textContent = "Try camera again";
  }
}

cameraButton.addEventListener("click", startCamera);

function drawCover(context, image, width, height, mirror = true) {
  const sourceRatio = image.videoWidth
    ? image.videoWidth / image.videoHeight
    : image.width / image.height;
  const targetRatio = width / height;
  let sx = 0;
  let sy = 0;
  let sourceWidth = image.videoWidth || image.width;
  let sourceHeight = image.videoHeight || image.height;

  if (sourceRatio > targetRatio) {
    sourceWidth = sourceHeight * targetRatio;
    sx = ((image.videoWidth || image.width) - sourceWidth) / 2;
  } else {
    sourceHeight = sourceWidth / targetRatio;
    sy = ((image.videoHeight || image.height) - sourceHeight) / 2;
  }

  context.save();
  if (mirror) {
    context.translate(width, 0);
    context.scale(-1, 1);
  }
  context.drawImage(image, sx, sy, sourceWidth, sourceHeight, 0, 0, width, height);
  context.restore();
}

function renderCameraFrame(source, destination, width, height) {
  destination.width = width;
  destination.height = height;
  const context = destination.getContext("2d");
  if (!context) throw new Error("Your browser couldn’t draw the photo.");
  drawCover(context, source, width, height);
}

function renderLivePreview() {
  if (!stream || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
  try {
    renderCameraFrame(video, livePreview, 320, 240);
  } catch (error) {
    setCameraMessage(error.message || "The live camera preview could not be rendered.", true);
  }
}

function bufferLiveFrame() {
  if (!stream || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
  const snapshot = document.createElement("canvas");
  snapshot.width = liveFrameWidth;
  snapshot.height = liveFrameHeight;
  const context = snapshot.getContext("2d");
  if (!context) return;
  drawCover(context, video, liveFrameWidth, liveFrameHeight);
  const now = performance.now();
  rollingFrames.push({ canvas: snapshot, time: now });
  while (rollingFrames.length && rollingFrames[0].time < now - liveBufferDuration) rollingFrames.shift();
}

function wait(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function playShutterSound() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!soundEnabled || !AudioContextClass) return;

  try {
    audioContext ??= new AudioContextClass();
    if (audioContext.state === "suspended") {
      audioContext.resume().catch(() => {
        soundEnabled = false;
        soundButton.setAttribute("aria-pressed", "false");
        soundButton.textContent = "♫ Sound off";
        setCameraMessage("The browser blocked audio playback. Tap Sound on again to retry.", true);
      });
    }

    const now = audioContext.currentTime;
    const noiseBuffer = audioContext.createBuffer(1, Math.floor(audioContext.sampleRate * 0.045), audioContext.sampleRate);
    const noise = noiseBuffer.getChannelData(0);
    for (let index = 0; index < noise.length; index += 1) noise[index] = (Math.random() * 2 - 1) * (1 - index / noise.length);
    const noiseSource = audioContext.createBufferSource();
    const noiseGain = audioContext.createGain();
    noiseSource.buffer = noiseBuffer;
    noiseGain.gain.setValueAtTime(0.24, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    noiseSource.connect(noiseGain).connect(audioContext.destination);
    noiseSource.start(now);

    const tone = audioContext.createOscillator();
    const toneGain = audioContext.createGain();
    tone.type = "sine";
    tone.frequency.setValueAtTime(1450, now);
    tone.frequency.exponentialRampToValueAtTime(560, now + 0.055);
    toneGain.gain.setValueAtTime(0.18, now);
    toneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    tone.connect(toneGain).connect(audioContext.destination);
    tone.start(now);
    tone.stop(now + 0.065);
  } catch {
    setCameraMessage("Shutter sound is unavailable in this browser. You can still take photos.", true);
    soundEnabled = false;
    soundButton.setAttribute("aria-pressed", "false");
    soundButton.textContent = "♫ Sound off";
  }
}

soundButton.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundButton.setAttribute("aria-pressed", String(soundEnabled));
  soundButton.textContent = soundEnabled ? "♫ Sound on" : "♫ Sound off";
});

function triggerShutter() {
  shutterFlash.classList.remove("flash-active");
  void shutterFlash.offsetWidth;
  shutterFlash.classList.add("flash-active");
  playShutterSound();
}

async function runCountdown() {
  countdown.hidden = false;
  for (let seconds = Number(timerSelect.value); seconds > 0; seconds -= 1) {
    countdown.textContent = String(seconds);
    await wait(1000);
  }
  const shutterTime = performance.now();
  const clip = rollingFrames
    .filter((frame) => frame.time >= shutterTime - liveBufferDuration)
    .map((frame) => frame.canvas);
  const shutterFrame = document.createElement("canvas");
  shutterFrame.width = liveFrameWidth;
  shutterFrame.height = liveFrameHeight;
  const shutterContext = shutterFrame.getContext("2d");
  if (!shutterContext) throw new Error("Your browser couldn’t capture the Live Photo frame.");
  drawCover(shutterContext, video, liveFrameWidth, liveFrameHeight);
  clip.push(shutterFrame);
  countdown.hidden = true;
  triggerShutter();
  await wait(100);
  return clip;
}

function capturePhoto() {
  if (!video.videoWidth || !video.videoHeight) throw new Error("The camera preview is not ready yet.");
  const photo = document.createElement("canvas");
  renderCameraFrame(video, photo, 732, 549);
  photos.push(photo);
}

async function takePhotos() {
  if (isTakingPhotos) return;

  isTakingPhotos = true;
  photos = [];
  liveClips = [];
  stickers = [];
  const shotCount = Number(selectedValue("shot-count"));
  captureButton.disabled = true;
  cameraButton.disabled = true;
  resultSection.hidden = true;

  try {
    for (let shot = 0; shot < shotCount; shot += 1) {
      captureLabel.textContent = `Get ready… ${shot + 1} of ${shotCount}`;
      const clip = await runCountdown();
      capturePhoto();
      liveClips.push(clip);
    }
    renderStrip();
    showResultTab("static");
    resultSection.hidden = false;
    resultSection.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    setCameraMessage(error.message || "We couldn’t capture the photos. Please try again.", true);
    photos = [];
  } finally {
    countdown.hidden = true;
    captureLabel.textContent = "Take my photos";
    captureButton.disabled = false;
    cameraButton.disabled = false;
    isTakingPhotos = false;
  }
}

captureButton.addEventListener("click", takePhotos);

function drawPattern(context, width, height, frameName) {
  if (frameName === "checkered" || frameName === "gingham") {
    const cell = 28;
    const first = frameName === "checkered" ? "#f8edf1" : "#f7e5e7";
    const second = frameName === "checkered" ? "#e5d7ee" : "#e8b6c0";
    for (let y = 0; y < height; y += cell) {
      for (let x = 0; x < width; x += cell) {
        const parity = (Math.floor(x / cell) + Math.floor(y / cell)) % 2;
        context.fillStyle = parity ? second : first;
        context.fillRect(x, y, cell, cell);
      }
    }
    if (frameName === "gingham") {
      context.fillStyle = "rgba(255, 255, 255, .18)";
      for (let x = 7; x < width; x += 28) context.fillRect(x, 0, 7, height);
      for (let y = 7; y < height; y += 28) context.fillRect(0, y, width, 7);
    }
    return;
  }

  if (frameName === "stars") {
    const gradient = context.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, "#41365f");
    gradient.addColorStop(0.55, "#766092");
    gradient.addColorStop(1, "#d28b9b");
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    for (let index = 0; index < 38; index += 1) {
      const x = (index * 173 + 47) % width;
      const y = (index * 257 + 89) % height;
      const radius = index % 4 === 0 ? 7 : 3;
      drawStar(context, x, y, radius, index % 3 === 0 ? "#ffe8a5" : "rgba(255,255,255,.82)");
    }
  }
}

function fitCaption(context, text, maxWidth) {
  let fontSize = 19;
  const fontFamily = {
    sans: "Arial, sans-serif",
    typewriter: "'Courier New', monospace",
    script: "'Brush Script MT', 'Segoe Script', cursive",
  }[fontSelect.value];
  const weight = fontSelect.value === "script" ? "italic" : "600";
  while (fontSize > 11) {
    context.font = `${weight} ${fontSize}px ${fontFamily}`;
    if (context.measureText(text).width <= maxWidth) break;
    fontSize -= 1;
  }
  let clipped = text;
  while (clipped && context.measureText(clipped).width > maxWidth) clipped = `${clipped.slice(0, -2)}…`;
  return clipped;
}

function drawStickers(context, width, height) {
  stickers.forEach((sticker) => {
    context.save();
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = `${Math.round(sticker.size * width)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    context.shadowColor = "rgba(36, 25, 30, .32)";
    context.shadowBlur = Math.max(3, width * 0.008);
    context.fillText(sticker.symbol, sticker.x * width, sticker.y * height);
    context.restore();
  });
}

function drawStripLayout(context, width, photoFrames) {
  const padding = 34;
  const photoWidth = width - padding * 2;
  const photoHeight = Math.round(photoWidth * 3 / 4);
  const gap = 18;
  const footerHeight = 78;
  const height = padding * 2 + photoFrames.length * photoHeight + (photoFrames.length - 1) * gap + footerHeight;
  if (context.canvas.width !== width) context.canvas.width = width;
  if (context.canvas.height !== height) context.canvas.height = height;

  const frameName = selectedValue("frame");
  const frame = frames[frameName];

  if (frameName === "checkered" || frameName === "gingham" || frameName === "stars") {
    drawPattern(context, width, height, frameName);
  } else {
    context.fillStyle = frame.color;
    context.fillRect(0, 0, width, height);
  }

  photoFrames.forEach((photo, index) => {
    context.drawImage(photo, padding, padding + index * (photoHeight + gap), photoWidth, photoHeight);
  });

  const footerY = padding + photoFrames.length * photoHeight + (photoFrames.length - 1) * gap + 38;
  context.textBaseline = "middle";
  context.textAlign = "left";
  context.fillStyle = frame.ink;
  context.font = "700 15px Arial, sans-serif";
  context.fillText("✳ LARAWAN", padding, footerY);
  const caption = captionInput.value.trim() || localDate();
  const captionMaxWidth = width - padding * 2 - 142;
  const fittedCaption = fitCaption(context, caption, captionMaxWidth);
  context.fillStyle = frame.ink;
  context.textAlign = "right";
  context.fillText(fittedCaption, width - padding, footerY);
  context.fillStyle = frame.accent;
  context.fillRect(padding, height - 19, width - padding * 2, 2);
  drawStickers(context, width, height);
}

function renderStrip() {
  const context = stripCanvas.getContext("2d");
  if (!context) throw new Error("Your browser couldn’t prepare the photo strip.");
  drawStripLayout(context, 800, photos);
  undoStickerButton.disabled = stickers.length === 0;
}

function renderLiveStripFrame(frameIndex, canvas = liveStripCanvas) {
  const frameCount = Math.max(1, ...liveClips.map((clip) => clip.length));
  const photoFrames = liveClips.map((clip, index) => {
    if (!clip.length) return photos[index];
    const clipFrame = Math.round((frameIndex % frameCount) / Math.max(1, frameCount - 1) * (clip.length - 1));
    return clip[Math.min(clipFrame, clip.length - 1)];
  });
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser couldn’t prepare the Live Photo preview.");
  drawStripLayout(context, 800, photoFrames);
}

function stopLiveStripAnimation() {
  if (liveStripTimer !== null) {
    window.clearInterval(liveStripTimer);
    liveStripTimer = null;
  }
}

function showResultTab(tab) {
  const showLive = tab === "live";
  staticPanel.hidden = showLive;
  livePanel.hidden = !showLive;
  staticTab.classList.toggle("is-active", !showLive);
  liveTab.classList.toggle("is-active", showLive);
  staticTab.setAttribute("aria-selected", String(!showLive));
  liveTab.setAttribute("aria-selected", String(showLive));
  stopLiveStripAnimation();
  if (showLive) {
    let frameIndex = 0;
    renderLiveStripFrame(frameIndex);
    liveStripTimer = window.setInterval(() => {
      frameIndex = (frameIndex + 1) % Math.max(1, ...liveClips.map((clip) => clip.length));
      renderLiveStripFrame(frameIndex);
    }, liveFrameInterval);
  }
}

staticTab.addEventListener("click", () => showResultTab("static"));
liveTab.addEventListener("click", () => showResultTab("live"));

document.querySelectorAll('input[name="frame"]').forEach((input) => {
  input.addEventListener("change", () => {
    if (photos.length) renderStrip();
  });
});

captionInput.addEventListener("input", () => {
  if (photos.length) renderStrip();
});
fontSelect.addEventListener("change", () => {
  if (photos.length) renderStrip();
});

document.querySelectorAll(".sticker-choice").forEach((button) => {
  button.addEventListener("click", () => {
    activeSticker = button.dataset.sticker;
    stripCanvas.classList.add("sticker-ready");
    document.querySelectorAll(".sticker-choice").forEach((choice) => {
      choice.classList.toggle("is-selected", choice === button);
      choice.setAttribute("aria-pressed", String(choice === button));
    });
  });
});

stripCanvas.addEventListener("click", (event) => {
  if (!activeSticker || !stripCanvas.width || !stripCanvas.height) return;
  const bounds = stripCanvas.getBoundingClientRect();
  stickers.push({
    symbol: activeSticker,
    x: (event.clientX - bounds.left) / bounds.width,
    y: (event.clientY - bounds.top) / bounds.height,
    size: 0.085,
  });
  renderStrip();
});

undoStickerButton.addEventListener("click", () => {
  stickers.pop();
  renderStrip();
});

downloadButton.addEventListener("click", () => {
  downloadMessage.textContent = "";
  stripCanvas.toBlob((blob) => {
    if (!blob) {
      downloadMessage.textContent = "We couldn’t create the PNG. Please try again.";
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `larawan-photo-strip-${new Date().toISOString().slice(0, 10)}.png`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
});

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function makeHTMLLivePhoto() {
  const frameCount = Math.max(1, ...liveClips.map((clip) => clip.length));
  const frameCanvas = document.createElement("canvas");
  frameCanvas.width = 400;
  const images = [];

  for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
    const photoFrames = liveClips.map((clip, index) => {
      if (!clip.length) return photos[index];
      const clipFrame = Math.floor(frameIndex / frameCount * clip.length);
      return clip[Math.min(clipFrame, clip.length - 1)];
    });
    const context = frameCanvas.getContext("2d");
    if (!context) throw new Error("Your browser couldn’t prepare the Live Photo export.");
    drawStripLayout(context, frameCanvas.width, photoFrames);
    images.push(frameCanvas.toDataURL("image/jpeg", 0.76));
  }

  const sources = JSON.stringify(images);
  const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Larawan Live Photo</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#e9e3da}canvas{display:block;width:min(92vw,420px);height:auto;box-shadow:0 12px 36px #0003}</style>
<canvas aria-label="Looping Larawan Live Photo"></canvas>
<script>
const sources=${sources};
const canvas=document.querySelector("canvas");
const context=canvas.getContext("2d");
const frames=sources.map((source)=>{const image=new Image();image.src=source;return image;});
canvas.width=frames[0].naturalWidth||400;
frames[0].addEventListener("load",()=>{canvas.height=frames[0].naturalHeight;});
let index=0;
function animate(){const frame=frames[index];if(frame.complete&&frame.naturalWidth){canvas.height=frame.naturalHeight;context.drawImage(frame,0,0,canvas.width,canvas.height);}index=(index+1)%frames.length;window.setTimeout(animate,110);}
frames[0].addEventListener("load",animate,{once:true});
</script></html>`;
  return new Blob([html], { type: "text/html;charset=utf-8" });
}

async function makeRecordedLivePhoto() {
  if (!HTMLCanvasElement.prototype.captureStream || typeof MediaRecorder === "undefined") return null;

  const recordCanvas = document.createElement("canvas");
  renderLiveStripFrame(0, recordCanvas);
  const canvasStream = recordCanvas.captureStream(15);
  const mimeTypes = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
    "video/mp4;codecs=avc1.42E01E",
    "video/mp4",
  ];
  const mimeType = typeof MediaRecorder.isTypeSupported === "function"
    ? mimeTypes.find((type) => MediaRecorder.isTypeSupported(type))
    : "";

  let recorder;
  try {
    recorder = mimeType ? new MediaRecorder(canvasStream, { mimeType }) : new MediaRecorder(canvasStream);
  } catch {
    canvasStream.getTracks().forEach((track) => track.stop());
    return null;
  }

  const chunks = [];
  const recording = new Promise((resolve, reject) => {
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size) chunks.push(event.data);
    });
    recorder.addEventListener("error", (event) => reject(event.error || new Error("The browser couldn’t encode this Live Photo.")), { once: true });
    recorder.addEventListener("stop", () => {
      resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || "video/webm" }));
    }, { once: true });
  });

  try {
    recorder.start(250);
  } catch {
    canvasStream.getTracks().forEach((track) => track.stop());
    return null;
  }

  try {
    const frameCount = Math.max(1, ...liveClips.map((clip) => clip.length));
    for (let loop = 0; loop < 2; loop += 1) {
      for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
        renderLiveStripFrame(frameIndex, recordCanvas);
        await wait(liveFrameInterval);
      }
    }
    renderLiveStripFrame(0, recordCanvas);
    await wait(liveFrameInterval);
    recorder.stop();
    const blob = await recording;
    return blob.size ? blob : null;
  } catch {
    if (recorder.state !== "inactive") recorder.stop();
    await recording.catch(() => {});
    return null;
  } finally {
    canvasStream.getTracks().forEach((track) => track.stop());
  }
}

downloadLiveButton.addEventListener("click", async () => {
  downloadMessage.textContent = "Preparing your looping Live Photo…";
  downloadLiveButton.disabled = true;
  try {
    const blob = await makeRecordedLivePhoto();
    if (blob) {
      const isMP4 = blob.type.includes("mp4");
      const extension = isMP4 ? "mp4" : "webm";
      saveBlob(blob, `larawan-live-photo-${new Date().toISOString().slice(0, 10)}.${extension}`);
      downloadMessage.textContent = `Your Live Photo is ready as ${extension.toUpperCase()} video.`;
    } else {
      saveBlob(makeHTMLLivePhoto(), `larawan-live-photo-${new Date().toISOString().slice(0, 10)}.html`);
      downloadMessage.textContent = "Video recording isn’t available in this browser. Downloaded a self-contained looping HTML preview instead.";
    }
  } catch (error) {
    downloadMessage.textContent = error.message || "We couldn’t create the Live Photo. Please try again.";
  } finally {
    downloadLiveButton.disabled = false;
  }
});

retakeButton.addEventListener("click", () => {
  photos = [];
  liveClips = [];
  rollingFrames = [];
  stickers = [];
  resultSection.hidden = true;
  stopLiveStripAnimation();
  downloadMessage.textContent = "";
  captureButton.focus();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

window.addEventListener("pagehide", () => {
  if (previewTimer) window.clearInterval(previewTimer);
  if (liveCaptureTimer) window.clearInterval(liveCaptureTimer);
  stopLiveStripAnimation();
  stream?.getTracks().forEach((track) => track.stop());
  audioContext?.close();
});
