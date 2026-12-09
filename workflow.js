(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const cameraPage = $("#camera-page");
  const cameraIntro = $("#camera-intro");
  const editorPage = $("#editor-page");
  const localVideo = $("#camera-preview");
  const remoteVideo = $("#friend-preview");
  const captureButton = $("#capture-button");
  const captureLabel = $("#capture-label");
  const countdown = $("#countdown");
  const canvas = $("#photo-strip");
  const editorSync = $("#editor-sync");
  const status = $("#camera-message");
  const roomCodeInput = $("#dual-code");
  const photoState = { photos: [], filter: "classic", layout: "instax", role: "solo", headline: "A MOMENT TO KEEP", caption: "", font: "serif", color: "#25231f", date: true, flash: false };
  const filters = {
    classic: "none",
    warm: "sepia(.32) saturate(.88) contrast(1.04)",
    bw: "grayscale(1) contrast(1.2)",
    newspaper: "grayscale(1) contrast(1.65) brightness(1.08)",
  };
  const peerConfig = { config: { iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
  ] } };
  let stream = null;
  let peer = null;
  let mediaCall = null;
  let dataConnection = null;
  let isHost = false;
  let isDual = false;
  let sessionRunning = false;
  let ejectionTimer = null;
  let transfer = null;
  let previousRoute = "";

  function setStatus(message, bad = false) {
    status.textContent = message;
    status.classList.toggle("is-error", bad);
  }
  function localDate() {
    return new Intl.DateTimeFormat(undefined, { year: "numeric", month: "long", day: "numeric" }).format(new Date());
  }
  function selected(name) {
    return document.querySelector(`input[name="${name}"]:checked`)?.value;
  }
  function updateCameraFilter() {
    const css = filters[selected("filter")] || "none";
    localVideo.style.filter = css;
    remoteVideo.style.filter = css;
    photoState.filter = selected("filter") || "classic";
    photoState.layout = selected("layout") || "instax";
  }
  function updateCaptureControl() {
    const guestWaiting = isDual && !isHost;
    captureButton.disabled = !stream?.active || sessionRunning || guestWaiting;
    if (guestWaiting) captureLabel.textContent = "Waiting for Host to start…";
    else captureLabel.textContent = isDual ? "Start Booth / Take Photos" : "Take my photos";
    $("#role-badge").hidden = !isDual;
    if (isDual) {
      $("#role-badge").textContent = isHost ? "HOST · You control the shutter" : "GUEST · Waiting for Host to start";
      $("#role-badge").classList.toggle("guest", !isHost);
    }
  }
  async function enableCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("Camera access needs HTTPS or localhost in a supported browser.", true);
      return;
    }
    const button = $("#camera-button");
    button.disabled = true;
    button.textContent = "Connecting…";
    setStatus("Connecting to your camera…");
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } } });
      localVideo.srcObject = stream;
      await localVideo.play();
      $("#camera-placeholder").hidden = true;
      $("#preview-frame").classList.add("has-camera");
      button.hidden = true;
      setStatus("Camera ready. Your photos stay right here on your device.");
      updateCameraFilter();
      updateCaptureControl();
      const inviteRoom = new URLSearchParams(location.search).get("room") || new URLSearchParams(location.hash.split("?")[1] || "").get("room");
      if (inviteRoom) roomCodeInput.value = inviteRoom.toUpperCase();
    } catch (error) {
      button.disabled = false;
      button.textContent = "Try camera again";
      setStatus(error.name === "NotAllowedError" ? "Camera permission was denied. Allow access in your browser settings." : `Could not start camera: ${error.message || error.name}`, true);
    }
  }

  function setRole(host, code = "") {
    isDual = true;
    isHost = host;
    photoState.role = host ? "host" : "guest";
    $("#remote-preview").hidden = false;
    $("#invite-row").hidden = !host;
    $("#dual-create").disabled = true;
    $("#dual-create").textContent = host ? `Host room · ${code}` : "Joined friend’s room";
    updateCaptureControl();
  }
  function setRemoteReady(message) {
    $("#remote-preview").hidden = false;
    $("#remote-status").textContent = message;
    $("#remote-status").classList.toggle("connected", message.startsWith("Connected"));
  }
  function roomLink(code) {
    const url = new URL(location.href);
    url.search = "";
    url.hash = `/camera?room=${encodeURIComponent(code)}`;
    return url.toString();
  }
  function handlePeerData(connection) {
    dataConnection = connection;
    connection.on("open", () => {
      if (!isHost) setRemoteReady("Connected — Waiting for Host to start…");
      else setRemoteReady("Connected — both cameras are live");
      updateCaptureControl();
    });
    connection.on("data", (message) => {
      if (typeof message === "string") {
        try { message = JSON.parse(message); } catch { return; }
      }
      if (!message || typeof message !== "object") return;
      if (message.type === "capture-start" && !isHost && !sessionRunning) {
        setRemoteReady("Connected — synchronized capture starting…");
        runSession(message.plan, false).catch((error) => setStatus(error.message || "Capture failed.", true));
      } else if (message.type === "photo-begin" && !isHost) {
        transfer = { total: message.total, photos: Array.from({ length: message.total }, () => "") };
      } else if (message.type === "photo-chunk" && !isHost && transfer && Number.isInteger(message.photo) && message.photo >= 0 && message.photo < transfer.total) {
        transfer.photos[message.photo] += message.chunk;
      } else if (message.type === "photo-end" && !isHost && transfer) {
        photoState.photos = transfer.photos.map((data) => dataUrlToImage(data));
        sessionStorage.setItem("larawan-session", JSON.stringify({ photos: transfer.photos, filter: message.filter, layout: message.layout, role: "guest", date: message.date }));
        transfer = null;
        photoState.filter = message.filter;
        photoState.layout = message.layout;
        setTimeout(() => navigate("editor"), 650);
      } else if (message.type === "room-status" && !isHost) {
        setRemoteReady(message.message || "Connected — Waiting for Host to start…");
      }
    });
    connection.on("close", () => setRemoteReady("Friend disconnected. Wait for them to reconnect or leave."));
    connection.on("error", () => setStatus("The room data connection failed. Check the invite code and try again.", true));
  }
  function waitForRemoteMedia(call) {
    call.on("stream", (remoteStream) => {
      remoteVideo.srcObject = remoteStream;
      remoteVideo.play().catch(() => {});
      $("#remote-preview").hidden = false;
      setRemoteReady(dataConnection?.open ? "Connected — both cameras are live" : "Friend camera connected — opening room channel…");
      if (dataConnection?.open) updateCaptureControl();
    });
    call.on("close", () => {
      remoteVideo.srcObject = null;
      setRemoteReady("Friend video disconnected.");
      if (isHost) updateCaptureControl();
    });
  }
  function createRoom() {
    if (!stream?.active) { setStatus("Enable your camera before creating a room.", true); return; }
    if (!window.Peer) { setStatus("PeerJS could not load. Check your connection and refresh.", true); return; }
    closeRoom(false);
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const code = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
    setRole(true, code);
    $("#invite-link").value = roomLink(code);
    setRemoteReady("Room ready — invite a friend to connect");
    try {
      peer = new Peer(code, peerConfig);
      peer.on("open", () => setStatus(`Host room ${code} is ready. Share the invite link or room code.`));
      peer.on("call", (call) => {
        mediaCall = call;
        call.answer(stream);
        waitForRemoteMedia(call);
      });
      peer.on("connection", handlePeerData);
      peer.on("error", (error) => setStatus(error.type === "unavailable-id" ? "Room code already in use. Create a new room." : `Room connection error: ${error.type || "unknown"}.`, true));
    } catch (error) { setStatus(error.message || "Could not create a room.", true); }
  }
  function joinRoom(code) {
    const normalized = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(normalized)) { setStatus("Enter a valid six-character room code.", true); return; }
    if (!stream?.active) { setStatus("Enable your camera before joining a room.", true); return; }
    if (!window.Peer) { setStatus("PeerJS could not load. Check your connection and refresh.", true); return; }
    closeRoom(false);
    setRole(false, normalized);
    setRemoteReady("Joining room… keep this page open");
    try {
      peer = new Peer(undefined, peerConfig);
      peer.on("open", () => {
        mediaCall = peer.call(normalized, stream);
        if (mediaCall) waitForRemoteMedia(mediaCall);
        handlePeerData(peer.connect(normalized, { reliable: true }));
        setStatus("Joining your friend’s room…");
      });
      peer.on("error", (error) => setStatus(error.type === "peer-unavailable" ? "That room is not online. Ask the host for a fresh invite." : `Room connection error: ${error.type || "unknown"}.`, true));
    } catch (error) { setStatus(error.message || "Could not join this room.", true); }
  }
  function closeRoom(clear = true) {
    try { mediaCall?.close(); dataConnection?.close(); peer?.destroy(); } catch { /* already closed */ }
    mediaCall = null; dataConnection = null; peer = null;
    remoteVideo.srcObject = null;
    isDual = false; isHost = false;
    $("#remote-preview").hidden = true;
    $("#invite-row").hidden = true;
    $("#dual-create").disabled = false;
    $("#dual-create").textContent = "Dual Mode (With a Friend)";
    $("#role-badge").hidden = true;
    updateCaptureControl();
    if (clear) setStatus("Room closed. Your camera is still ready.");
  }

  function dataUrlToImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = src;
    });
  }
  function cover(ctx, source, x, y, width, height, filter) {
    const sw = source.videoWidth || source.naturalWidth || source.width;
    const sh = source.videoHeight || source.naturalHeight || source.height;
    if (!sw || !sh) return;
    const scale = Math.max(width / sw, height / sh);
    const cropW = width / scale, cropH = height / scale;
    ctx.save();
    ctx.filter = filters[filter] || "none";
    ctx.translate(x + width, y);
    ctx.scale(-1, 1);
    ctx.drawImage(source, (sw - cropW) / 2, (sh - cropH) / 2, cropW, cropH, 0, 0, width, height);
    ctx.restore();
  }
  function captureComposite(filter) {
    if (!localVideo.videoWidth) throw new Error("Camera preview is not ready yet.");
    const shot = document.createElement("canvas");
    shot.width = 1200;
    shot.height = 900;
    const ctx = shot.getContext("2d");
    if (!ctx) throw new Error("Your browser could not capture this frame.");
    const connected = isDual && remoteVideo.srcObject && remoteVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
    if (connected) {
      const left = Math.floor(shot.width / 2);
      cover(ctx, localVideo, 0, 0, left, shot.height, filter);
      cover(ctx, remoteVideo, left, 0, shot.width - left, shot.height, filter);
      ctx.fillStyle = "#fff";
      ctx.fillRect(left - 2, 0, 4, shot.height);
    } else cover(ctx, localVideo, 0, 0, shot.width, shot.height, filter);
    if (filter === "newspaper") halftone(ctx, shot.width, shot.height);
    return shot;
  }
  function halftone(ctx, width, height) {
    ctx.save();
    ctx.globalAlpha = .17;
    ctx.fillStyle = "#090909";
    for (let y = 5; y < height; y += 9) for (let x = 5; x < width; x += 9) {
      ctx.beginPath(); ctx.arc(x, y, 1.35, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function waitUntil(time) {
    while (Date.now() < time) await delay(Math.min(100, time - Date.now()));
  }
  async function runSession(plan, hostInitiated) {
    if (sessionRunning || !stream?.active) return;
    sessionRunning = true;
    updateCaptureControl();
    const shotCount = Math.max(1, Math.min(4, Number(plan.count) || 3));
    const timerSeconds = Math.max(1, Math.min(10, Number(plan.duration) || 3));
    const spacing = timerSeconds * 1000 + 1000;
    photoState.filter = plan.filter || selected("filter") || "classic";
    photoState.layout = plan.layout || selected("layout") || "instax";
    photoState.photos = [];
    try {
      for (let index = 0; index < shotCount; index += 1) {
        const shotAt = plan.startAt + index * spacing + timerSeconds * 1000;
        captureLabel.textContent = `Get ready… ${index + 1} of ${shotCount}`;
        while (Date.now() < shotAt) {
          const remaining = Math.ceil((shotAt - Date.now()) / 1000);
          countdown.textContent = String(Math.max(1, remaining));
          countdown.hidden = false;
          await delay(Math.min(100, shotAt - Date.now()));
        }
        countdown.hidden = true;
        const flash = $("#shutter-flash");
        flash.classList.remove("flash-active");
        void flash.offsetWidth;
        flash.classList.add("flash-active");
        photoState.photos.push(captureComposite(photoState.filter));
        await delay(150);
      }
      countdown.hidden = true;
      if (hostInitiated && isDual && dataConnection?.open) {
        setRemoteReady("Photos captured — sharing the combined strip with your friend…");
        await sendCanonicalPhotos();
      } else {
        const encoded = photoState.photos.map((photo) => photo.toDataURL("image/jpeg", .9));
        sessionStorage.setItem("larawan-session", JSON.stringify({ photos: encoded, filter: photoState.filter, layout: photoState.layout, role: isDual ? "guest" : "solo", date: localDate() }));
        await playEjection();
        navigate("editor");
      }
    } catch (error) {
      setStatus(error.message || "We couldn’t capture the photos. Please try again.", true);
    } finally {
      sessionRunning = false;
      countdown.hidden = true;
      updateCaptureControl();
    }
  }
  async function sendCanonicalPhotos() {
    const encoded = photoState.photos.map((photo) => photo.toDataURL("image/jpeg", .9));
    dataConnection.send(JSON.stringify({ type: "photo-begin", total: encoded.length }));
    for (let index = 0; index < encoded.length; index += 1) {
      const image = encoded[index];
      for (let start = 0; start < image.length; start += 10000) {
        dataConnection.send(JSON.stringify({ type: "photo-chunk", photo: index, chunk: image.slice(start, start + 10000) }));
        while (dataConnection.dataChannel?.bufferedAmount > 512000) await delay(25);
      }
    }
    dataConnection.send(JSON.stringify({ type: "photo-end", filter: photoState.filter, layout: photoState.layout, date: localDate() }));
    await playEjection();
    navigate("editor");
  }
  async function playEjection() {
    const card = $("#ejection-card");
    card.classList.remove("ejecting");
    void card.offsetWidth;
    card.classList.add("ejecting");
    await delay(850);
  }

  function roundedRect(ctx, x, y, width, height, radius) {
    ctx.beginPath(); ctx.roundRect(x, y, width, height, radius); ctx.fill();
  }
  function drawPhoto(ctx, photo, x, y, width, height, filter) {
    ctx.save();
    ctx.filter = filters[filter] || "none";
    ctx.drawImage(photo, x, y, width, height);
    ctx.restore();
    if (filter === "newspaper") halftone(ctx, width, height);
  }
  function renderStrip() {
    const photos = photoState.photos;
    if (!photos.length) return;
    const newspaper = photoState.layout === "newspaper" || photoState.filter === "newspaper";
    const width = newspaper ? 1400 : 1000;
    const padding = newspaper ? 66 : 48;
    const photoW = width - padding * 2;
    const photoH = Math.round(photoW * 3 / 4);
    const gap = newspaper ? 24 : 22;
    const headerH = newspaper ? 370 : 70;
    const footerH = newspaper ? 220 : 130;
    canvas.width = width;
    canvas.height = padding + headerH + photos.length * photoH + (photos.length - 1) * gap + footerH + padding;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = newspaper ? "#f6f2e8" : "#fffdf9";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = photoState.color;
    ctx.textAlign = "center";
    if (newspaper) {
      ctx.fillStyle = "#191817";
      ctx.fillRect(0, 0, width, 15);
      ctx.font = "900 26px Arial, sans-serif";
      ctx.fillText("THE DAILY SNAP   ·   LOCAL EDITION   ·   NO. 01", width / 2, 58);
      ctx.fillRect(padding, 82, photoW, 3);
      ctx.font = "900 77px Georgia, serif";
      ctx.fillText((photoState.headline || "A MOMENT TO KEEP").toUpperCase().slice(0, 34), width / 2, 174, photoW);
      ctx.font = "italic 29px Georgia, serif";
      ctx.fillText(photoState.caption || "The everyday magic of making memories together.", width / 2, 226, photoW);
      ctx.fillRect(padding, 255, photoW, 2);
      ctx.textAlign = "left";
      ctx.font = "700 21px Georgia,serif";
      ctx.fillText("A LITTLE MAGIC, NO STUDIO REQUIRED", padding, 292);
      ctx.font = "18px Georgia,serif";
      ctx.fillText("A browser-based booth keeps your camera moments on your own device.", padding, 325, photoW);
      ctx.fillText("Together Apart: two cameras meet directly over a private peer connection.", padding, 352, photoW);
    } else {
      ctx.font = "800 23px Arial,sans-serif";
      ctx.fillStyle = "#68645d";
      ctx.textAlign = "left";
      ctx.fillText("✳ LARAWAN INSTANT", padding, 47);
      ctx.textAlign = "right";
      ctx.fillText(photoState.date ? localDate() : "", width - padding, 47);
    }
    photos.forEach((photo, index) => {
      const y = padding + headerH + index * (photoH + gap);
      drawPhoto(ctx, photo, padding, y, photoW, photoH, photoState.filter);
      if (newspaper) {
        ctx.strokeStyle = "#171615"; ctx.lineWidth = 3; ctx.strokeRect(padding, y, photoW, photoH);
      }
    });
    const bottomY = padding + headerH + photos.length * photoH + (photos.length - 1) * gap;
    if (newspaper) {
      ctx.fillStyle = "#171615"; ctx.fillRect(padding, bottomY + 27, photoW, 2);
      ctx.textAlign = "left";
      ctx.font = "bold 22px Georgia,serif";
      ctx.fillText("FROM THE EDITORS", padding, bottomY + 67);
      ctx.font = "17px Georgia,serif";
      ctx.fillText("No uploads. No studio. Just a camera, a friend, and a moment worth keeping.", padding, bottomY + 103, photoW);
      ctx.fillText(`Printed locally in your browser · ${photoState.date ? localDate() : "Larawan"}`, padding, bottomY + 139, photoW);
      ctx.fillStyle = "#171615"; ctx.fillRect(padding, canvas.height - 38, photoW, 3);
    } else {
      ctx.textAlign = "center";
      ctx.fillStyle = photoState.color;
      ctx.font = `${photoState.font === "mono" ? "20px monospace" : photoState.font === "sans" ? "700 23px Arial,sans-serif" : "700 27px Georgia,serif"}`;
      ctx.fillText(photoState.headline || "A MOMENT TO KEEP", width / 2, bottomY + 54, photoW);
      ctx.font = "18px Georgia,serif";
      ctx.fillStyle = "#655f57";
      ctx.fillText(photoState.caption || "", width / 2, bottomY + 88, photoW);
      if (photoState.date) { ctx.font = "15px Arial,sans-serif"; ctx.fillText(localDate(), width / 2, bottomY + 115, photoW); }
      ctx.fillStyle = "#d58d69"; ctx.fillRect(padding, canvas.height - 28, photoW, 3);
    }
    canvas.classList.add("developing");
    $("#developing-note").hidden = false;
    setTimeout(() => { canvas.classList.remove("developing"); $("#developing-note").hidden = true; }, 2500);
  }
  function updateEditorState() {
    photoState.headline = $("#editor-headline").value.trim();
    photoState.caption = $("#editor-caption").value.trim();
    photoState.font = $("#editor-font").value;
    photoState.color = $("#editor-color").value;
    photoState.date = $("#editor-date").checked;
    renderStrip();
  }
  function loadSession() {
    if (photoState.photos.length) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem("larawan-session") || "null");
      if (!saved?.photos?.length) return;
      photoState.filter = saved.filter || "classic";
      photoState.layout = saved.layout || "instax";
      photoState.role = saved.role || "solo";
      photoState.photos = saved.photos.map((src) => {
        const image = new Image(); image.src = src; return image;
      });
      photoState.photos.forEach((image) => image.decode?.().then(renderStrip).catch(() => {}));
    } catch (error) { console.warn("Could not restore the local photo session", error); }
  }
  function navigate(view) {
    const route = view === "editor" ? "#/editor" : "#/camera";
    if (location.hash !== route) location.hash = route;
    else renderRoute();
  }
  function renderRoute() {
    const view = location.hash.startsWith("#/editor") ? "editor" : "camera";
    const editor = view === "editor";
    cameraPage.hidden = editor;
    cameraIntro.hidden = editor;
    editorPage.hidden = !editor;
    $("#nav-camera").classList.toggle("active", !editor);
    $("#nav-editor").classList.toggle("active", editor);
    if (editor) {
      loadSession();
      $("#editor-sync").textContent = photoState.role === "guest" ? "Host’s combined camera strip received · saved only on this device." : isDual ? "Your combined strip is ready on both devices." : "Your photo strip is saved locally in this browser.";
      if (photoState.photos.length) renderStrip();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else window.scrollTo({ top: 0, behavior: "smooth" });
  }

  $("#camera-button").addEventListener("click", enableCamera);
  captureButton.addEventListener("click", (event) => {
    // Own the shutter flow so host and guest run the exact same scheduled capture.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (sessionRunning || !stream?.active || (isDual && !isHost)) return;
    const plan = {
      startAt: Date.now() + 5000,
      count: Number(selected("shot-count")) || 3,
      duration: Number($("#timer-duration").value) || 3,
      filter: selected("filter") || "classic",
      layout: selected("layout") || "instax",
    };
    if (isDual) {
      if (!remoteVideo.srcObject || !dataConnection?.open) { setStatus("Wait for your friend’s camera and room connection before starting.", true); return; }
      dataConnection.send(JSON.stringify({ type: "capture-start", plan }));
    }
    runSession(plan, true).catch((error) => setStatus(error.message || "Capture failed.", true));
  }, true);
  $("#dual-create").addEventListener("click", createRoom);
  $("#dual-join").addEventListener("click", () => joinRoom(roomCodeInput.value));
  roomCodeInput.addEventListener("input", () => { roomCodeInput.value = roomCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6); });
  roomCodeInput.addEventListener("keydown", (event) => { if (event.key === "Enter") joinRoom(roomCodeInput.value); });
  $("#copy-link").addEventListener("click", async () => {
    const input = $("#invite-link");
    try { await navigator.clipboard.writeText(input.value); $("#copy-link").textContent = "Copied!"; }
    catch { input.select(); document.execCommand("copy"); $("#copy-link").textContent = "Copied!"; }
  });
  $("#flash-button").addEventListener("click", (event) => {
    photoState.flash = !photoState.flash;
    event.currentTarget.textContent = photoState.flash ? "⚡ Flash on" : "⚡ Flash off";
    event.currentTarget.setAttribute("aria-pressed", String(photoState.flash));
    $("#flash-indicator").textContent = photoState.flash ? "FLASH ON" : "FLASH READY";
  });
  $("#timer-duration").addEventListener("change", (event) => { $("#countdown-note").textContent = `A ${event.target.value}-second countdown before every shot`; });
  document.querySelectorAll('input[name="filter"],input[name="layout"]').forEach((input) => input.addEventListener("change", updateCameraFilter));
  ["#editor-headline", "#editor-caption", "#editor-font", "#editor-color", "#editor-date"].forEach((selector) => $(selector).addEventListener("input", updateEditorState));
  $("#editor-date").addEventListener("change", updateEditorState);
  $("#download-button").addEventListener("click", () => {
    canvas.toBlob((blob) => {
      if (!blob) { editorSync.textContent = "Could not create the PNG. Please try again."; return; }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = `larawan-photo-strip-${new Date().toISOString().slice(0, 10)}.png`;
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  });
  window.addEventListener("hashchange", renderRoute);
  window.addEventListener("pagehide", () => {
    if (ejectionTimer) clearTimeout(ejectionTimer);
    stream?.getTracks().forEach((track) => track.stop());
    closeRoom(false);
  }, { once: true });
  updateCameraFilter();
  updateCaptureControl();
  renderRoute();
})();
