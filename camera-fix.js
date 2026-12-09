(() => {
  const button = document.querySelector("#camera-button");
  const video = document.querySelector("#camera-preview");
  const livePreview = document.querySelector("#live-preview");
  const previewFrame = document.querySelector(".preview-frame");
  const placeholder = document.querySelector("#camera-placeholder");
  const captureButton = document.querySelector("#capture-button");
  const message = document.querySelector("#camera-message");
  let fallbackStream = null;

  // app.js handles this normally and disables the button synchronously. This
  // recovery path runs only if that handler failed to initialize.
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
      button.hidden = true;
      message.textContent = "Camera connected. If photo capture is unavailable, refresh the page and try again.";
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
    fallbackStream?.getTracks().forEach((track) => track.stop());
  });
})();
