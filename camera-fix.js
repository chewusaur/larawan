(() => {
  const button = document.querySelector("#camera-button");
  const video = document.querySelector("#camera-preview");
  const livePreview = document.querySelector("#live-preview");
  const previewFrame = document.querySelector(".preview-frame");
  const placeholder = document.querySelector("#camera-placeholder");
  const captureButton = document.querySelector("#capture-button");
  const captureLabel = document.querySelector("#capture-label");
  const message = document.querySelector("#camera-message");
  let fallbackStream = null;

  function syncCaptureButton() {
    if (!video.srcObject?.active || captureButton.disabled) return;
    // Reuse the camera control as the shutter once the live stream is ready.
    button.hidden = false;
    button.disabled = false;
    button.textContent = "Take photos";
    button.setAttribute("aria-label", "Take photos");
  }

  // app.js currently hides the enable button after connecting; reveal it as the
  // nearby shutter control as soon as the capture button becomes available.
  const stateObserver = new MutationObserver(syncCaptureButton);
  stateObserver.observe(button, { attributes: true, attributeFilter: ["hidden", "disabled"] });
  stateObserver.observe(captureButton, { attributes: true, attributeFilter: ["disabled"] });
  video.addEventListener("loadedmetadata", syncCaptureButton);
  video.addEventListener("playing", syncCaptureButton);

  // Capture before app.js's original click listener. In camera-ready state,
  // forward this click to the existing capture workflow instead of requesting
  // camera permission a second time.
  document.addEventListener("click", (event) => {
    if (!event.target.closest?.("#camera-button")) return;
    if (!video.srcObject?.active || captureButton.disabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    button.disabled = true;
    button.textContent = "Taking photos…";
    captureButton.click();
  }, true);

  captureButton.addEventListener("click", () => {
    button.disabled = true;
    button.textContent = "Taking photos…";
    const restore = () => {
      if (video.srcObject?.active) {
        button.hidden = false;
        button.disabled = false;
        button.textContent = "Take photos";
      }
    };
    // takePhotos runs its own countdown; restore the top button after it resets
    // the lower capture control. Poll briefly because its handler is async.
    const interval = window.setInterval(() => {
      if (!captureButton.disabled) {
        window.clearInterval(interval);
        restore();
      }
    }, 100);
  });

  // Recovery path only applies if app.js failed to initialize its own handler.
  button.addEventListener("click", async () => {
    if (button.disabled || video.srcObject) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      message.textContent = "Camera access is unavailable in this browser. Open this page over HTTPS and allow camera access.";
      message.classList.add("is-error");
      return;
    }

    button.disabled = true;
    button.textContent = "Connecting…";
    message.textContent = "Connecting to your camera…";
    try {
      fallbackStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user" } });
      video.srcObject = fallbackStream;
      video.style.visibility = "visible";
      video.style.display = "block";
      video.style.objectFit = "cover";
      livePreview.style.setProperty("display", "none", "important");
      await video.play();
      placeholder.hidden = true;
      previewFrame.classList.add("has-camera");
      captureButton.disabled = false;
      button.hidden = false;
      button.disabled = false;
      button.textContent = "Take photos";
      message.textContent = "Camera connected. You’re ready to take photos.";
    } catch (error) {
      fallbackStream?.getTracks().forEach((track) => track.stop());
      fallbackStream = null;
      button.disabled = false;
      button.textContent = "Try camera again";
      message.textContent = error.name === "NotAllowedError"
        ? "Camera permission was denied. Allow camera access in your browser settings, then try again."
        : `Could not start camera: ${error.message || error.name}`;
      message.classList.add("is-error");
    }
  });

  window.addEventListener("pagehide", () => {
    stateObserver.disconnect();
    fallbackStream?.getTracks().forEach((track) => track.stop());
  });
})();
