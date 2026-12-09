(() => {
  const localVideo = document.querySelector("#camera-preview");
  const previewFrame = document.querySelector(".preview-frame");
  const captureButton = document.querySelector("#capture-button");
  if (!localVideo || !previewFrame || !captureButton) return;

  const ui = document.createElement("section");
  ui.className = "dual-room";
  ui.setAttribute("aria-labelledby", "dual-title");
  ui.innerHTML = `
    <div class="dual-heading"><span class="dual-icon" aria-hidden="true">◉</span><div><h2 id="dual-title">Together, from anywhere</h2><p>Share a live camera link and make one photo strip together.</p></div></div>
    <div class="dual-actions">
      <button class="button button-dark" id="dual-create" type="button">Dual Mode (With a Friend)</button>
      <label class="dual-code-label" for="dual-code">Have a room code?</label>
      <div class="dual-join-row"><input id="dual-code" maxlength="6" autocomplete="off" autocapitalize="characters" aria-label="Six-character room code" placeholder="ROOM CODE"><button class="button button-light" id="dual-join" type="button">Join room</button></div>
    </div>
    <div class="dual-session" id="dual-session" hidden>
      <div class="dual-status"><span class="connection-dot"></span><span id="dual-status-text" role="status">Starting room…</span></div>
      <div class="dual-invite" id="dual-invite" hidden><span>Invite link</span><input id="dual-link" readonly aria-label="Shareable invite link"><button class="button button-light" id="dual-copy" type="button">Copy link</button></div>
      <div class="dual-video-wrap" id="dual-video-wrap" hidden><video id="friend-preview" autoplay playsinline muted aria-label="Friend’s live camera"></video><span class="friend-label">FRIEND</span></div>
      <div class="dual-session-actions"><button class="button button-light" id="dual-audio" type="button" aria-pressed="false">Remote audio off</button><button class="button button-light" id="dual-leave" type="button">Leave room</button></div>
      <p class="dual-privacy">Video streams directly between devices. The app does not record or upload video. The invite uses PeerJS’s public signaling service.</p>
    </div>`;
  document.querySelector(".studio-panel").insertAdjacentElement("afterend", ui);

  const codeInput = ui.querySelector("#dual-code");
  const sessionPanel = ui.querySelector("#dual-session");
  const invitePanel = ui.querySelector("#dual-invite");
  const inviteLink = ui.querySelector("#dual-link");
  const friendPreview = ui.querySelector("#friend-preview");
  const friendWrap = ui.querySelector("#dual-video-wrap");
  const statusText = ui.querySelector("#dual-status-text");
  const countdown = document.querySelector("#countdown");
  const roomAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const peerConfig = { config: { iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
  ] } };
  let peer = null;
  let mediaCall = null;
  let dataConnection = null;
  let isHost = false;
  let remoteReady = false;
  let localCaptureActive = false;
  let countdownTimer = null;
  let muted = true;

  function setStatus(message, bad = false) {
    statusText.textContent = message;
    statusText.classList.toggle("is-error", bad);
  }
  function localStream() { return localVideo.srcObject || null; }
  function setFriendStream(stream) {
    friendPreview.srcObject = stream;
    friendPreview.muted = muted;
    friendWrap.hidden = false;
    remoteReady = true;
    previewFrame.classList.add("has-friend-camera");
    captureButton.classList.add("is-dual-ready");
    setStatus("Friend Connected · both cameras are live");
  }
  function randomCode() {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => roomAlphabet[byte % roomAlphabet.length]).join("");
  }
  function showSession() { sessionPanel.hidden = false; }
  function shareUrl(room) {
    const url = new URL(location.href);
    url.searchParams.set("room", room);
    return url.toString();
  }
  function updateInvite(room) {
    inviteLink.value = shareUrl(room);
    invitePanel.hidden = false;
    codeInput.value = room;
  }
  function showFriendCountdown(endsAt, duration) {
    window.clearInterval(countdownTimer);
    countdown.hidden = false;
    const tick = () => {
      const remaining = Math.ceil((endsAt - Date.now()) / 1000);
      if (remaining <= 0) {
        countdown.hidden = true;
        window.clearInterval(countdownTimer);
        return;
      }
      countdown.textContent = String(Math.min(Number(duration) || remaining, remaining));
    };
    tick();
    countdownTimer = window.setInterval(tick, 100);
  }
  function hideFriendCountdown() {
    window.clearInterval(countdownTimer);
    countdown.hidden = true;
  }
  function send(message) {
    if (dataConnection?.open) dataConnection.send(message);
  }
  function handleData(connection) {
    dataConnection = connection;
    connection.on("open", () => setStatus(isHost ? "Room is ready — share the invite link or code" : "Connected — waiting for the host to start the booth"));
    connection.on("data", (message) => {
      if (!message || typeof message !== "object") return;
      if (message.type === "capture-session" && !isHost && !localCaptureActive) {
        // The guest runs the same local booth flow. It captures its own camera
        // and the received peer stream, then renders/downloads its own Live Photo.
        localCaptureActive = true;
        hideFriendCountdown();
        setStatus("Your friend started the booth — capturing your shared strip…");
        if (typeof window.takePhotos !== "function") {
          localCaptureActive = false;
          setStatus("Could not start the guest capture. Refresh and rejoin the room.", true);
          return;
        }
        Promise.resolve(window.takePhotos()).finally(() => { localCaptureActive = false; });
      } else if (message.type === "countdown" && !isHost && !localCaptureActive) {
        showFriendCountdown(message.endsAt, message.duration);
      } else if (message.type === "cancel-countdown" && !isHost) {
        hideFriendCountdown();
      }
    });
    connection.on("close", () => setStatus("Friend disconnected. Wait for them to reconnect or leave.", true));
    connection.on("error", () => setStatus("The room data connection failed. Check the invite code and try again.", true));
  }
  function attachPeerEvents(activePeer, room) {
    activePeer.on("error", (error) => {
      const messages = {
        "peer-unavailable": "That room is not online. Ask the host to create a fresh invite.",
        "unavailable-id": "That room code is already in use. Create a new room.",
        "network": "Could not reach the signaling service. Check your connection and try again.",
      };
      setStatus(messages[error.type] || `Room connection error: ${error.type || "unknown"}.`, true);
    });
    activePeer.on("call", (call) => {
      const stream = localStream();
      if (!stream) { setStatus("Enable your camera before joining a room.", true); call.close(); return; }
      mediaCall = call;
      call.answer(stream);
      call.on("stream", setFriendStream);
      call.on("close", () => { remoteReady = false; friendWrap.hidden = true; setStatus("Friend video disconnected.", true); });
    });
    activePeer.on("connection", handleData);
    activePeer.on("disconnected", () => setStatus("Reconnecting to the room service…", true));
    activePeer.on("open", () => {
      showSession();
      if (isHost) {
        updateInvite(room);
        setStatus("Room is ready — share the link or six-character code");
      } else {
        updateInvite(room);
        mediaCall = activePeer.call(room, localStream());
        mediaCall.on("stream", setFriendStream);
        mediaCall.on("close", () => { remoteReady = false; friendWrap.hidden = true; setStatus("Host camera disconnected.", true); });
        handleData(activePeer.connect(room, { reliable: true }));
        setStatus("Connecting cameras… keep this page open");
      }
    });
  }
  function requireCamera() {
    if (!localStream()?.getVideoTracks?.().some((track) => track.readyState === "live")) {
      setStatus("Enable your camera first, then create or join the room.", true);
      return false;
    }
    if (!window.Peer) {
      setStatus("The room connection library could not load. Check your network and refresh.", true);
      return false;
    }
    return true;
  }
  function createRoom() {
    if (!requireCamera()) { showSession(); return; }
    closeRoom(false);
    isHost = true;
    const room = randomCode();
    showSession();
    setStatus("Creating a private room…");
    try { peer = new Peer(room, peerConfig); attachPeerEvents(peer, room); }
    catch (error) { setStatus(error.message || "Could not create a room.", true); }
  }
  function joinRoom(room) {
    const normalized = String(room || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(normalized)) { showSession(); setStatus("Enter a valid six-character room code.", true); return; }
    if (!requireCamera()) { showSession(); return; }
    closeRoom(false);
    isHost = false;
    showSession();
    updateInvite(normalized);
    setStatus("Joining your friend’s room…");
    try { peer = new Peer(undefined, peerConfig); attachPeerEvents(peer, normalized); }
    catch (error) { setStatus(error.message || "Could not join this room.", true); }
  }
  function closeRoom(clearStatus = true) {
    window.clearInterval(countdownTimer);
    hideFriendCountdown();
    remoteReady = false;
    localCaptureActive = false;
    previewFrame.classList.remove("has-friend-camera");
    captureButton.classList.remove("is-dual-ready");
    friendWrap.hidden = true;
    friendPreview.srcObject = null;
    try { mediaCall?.close(); dataConnection?.close(); peer?.destroy(); } catch { /* already closed */ }
    mediaCall = null; dataConnection = null; peer = null;
    invitePanel.hidden = true;
    if (clearStatus) { sessionPanel.hidden = true; setStatus("Room closed"); }
  }

  ui.querySelector("#dual-create").addEventListener("click", createRoom);
  ui.querySelector("#dual-join").addEventListener("click", () => joinRoom(codeInput.value));
  codeInput.addEventListener("input", () => { codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6); });
  codeInput.addEventListener("keydown", (event) => { if (event.key === "Enter") joinRoom(codeInput.value); });
  ui.querySelector("#dual-copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(inviteLink.value); ui.querySelector("#dual-copy").textContent = "Copied!"; }
    catch { inviteLink.select(); document.execCommand("copy"); ui.querySelector("#dual-copy").textContent = "Copied!"; }
  });
  ui.querySelector("#dual-leave").addEventListener("click", () => closeRoom(true));
  ui.querySelector("#dual-audio").addEventListener("click", (event) => {
    muted = !muted;
    friendPreview.muted = muted;
    event.currentTarget.textContent = muted ? "Remote audio off" : "Remote audio on";
    event.currentTarget.setAttribute("aria-pressed", String(!muted));
  });

  // Host capture click broadcasts once; both browsers then run their own local
  // takePhotos() pipeline, so both results and downloads belong to each user.
  captureButton.addEventListener("click", () => {
    if (isHost && remoteReady) send({ type: "capture-session", startedAt: Date.now() });
  });

  const drawCover = window.drawCover;
  function drawCoverFit(ctx, source, x, y, width, height, mirror = false) {
    const sw = source.videoWidth || source.width;
    const sh = source.videoHeight || source.height;
    if (!sw || !sh) return;
    const scale = Math.max(width / sw, height / sh);
    const cropW = width / scale, cropH = height / scale;
    const sx = (sw - cropW) / 2, sy = (sh - cropH) / 2;
    ctx.save();
    if (mirror) {
      ctx.translate(x + width, y); ctx.scale(-1, 1);
      ctx.drawImage(source, sx, sy, cropW, cropH, 0, 0, width, height);
    } else ctx.drawImage(source, sx, sy, cropW, cropH, x, y, width, height);
    ctx.restore();
  }
  if (typeof drawCover === "function") {
    window.drawCover = function drawCoverWithFriend(ctx, source, width, height, mirror = true) {
      drawCover(ctx, source, width, height, mirror);
      if (source !== localVideo || !remoteReady || width < 700 || friendPreview.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      const localSnapshot = document.createElement("canvas");
      localSnapshot.width = width; localSnapshot.height = height;
      localSnapshot.getContext("2d").drawImage(ctx.canvas, 0, 0);
      const half = Math.floor(width / 2);
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(localSnapshot, 0, 0, width, height, 0, 0, half, height);
      drawCoverFit(ctx, friendPreview, half, 0, width - half, height, true);
      ctx.fillStyle = "rgba(18,18,18,.48)";
      ctx.fillRect(12, 12, 58, 24);
      ctx.fillRect(half + 12, 12, 82, 24);
      ctx.font = "700 13px Arial, sans-serif";
      ctx.fillStyle = "#fff";
      ctx.textBaseline = "middle";
      ctx.fillText("YOU", 22, 24);
      ctx.fillText("FRIEND", half + 22, 24);
      ctx.fillStyle = "rgba(255,255,255,.9)";
      ctx.fillRect(half - 1, 0, 2, height);
    };
  }

  window.LarawanDualMode = {
    get connected() { return remoteReady; },
    get isHost() { return isHost; },
  };

  const expectedRoom = new URLSearchParams(location.search).get("room");
  if (expectedRoom) {
    codeInput.value = expectedRoom.toUpperCase();
    showSession();
    setStatus("Invite link detected — enable your camera, then join the room.");
    ui.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  window.addEventListener("pagehide", () => closeRoom(false), { once: true });
})();
