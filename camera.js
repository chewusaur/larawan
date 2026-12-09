const cameraButton = document.querySelector("#camera-button");
const cameraStatus = document.querySelector("#camera-message");
const cameraVideo = document.querySelector("#camera-preview");
const cameraPlaceholder = document.querySelector("#camera-placeholder");
const cameraPreviewFrame = document.querySelector(".preview-frame");
const photoCaptureButton = document.querySelector("#capture-button");

function showCameraStatus(message, isError = false) {
  cameraStatus.textContent = message;
  cameraStatus.classList.toggle("is-error", isError);
}

function explainCameraFailure(error) {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return "Camera access requires a secure page. Open this site using its https:// address, then reload.";
  }
  if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError" || error?.name === "SecurityError") {
    return "Camera access is blocked. Allow camera access for this site in your browser’s site settings, then reload and try again.";
  }
  if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") {
    return "No camera was found. Connect or enable a camera, then try again.";
  }
  if (error?.name === "NotReadableError" || error?.name === "TrackStartError") {
    return "The camera is already being used by another app. Close that app and try again.";
  }
  return `Could not start the camera (${error?.name || "unknown error"}). Check browser permissions and camera settings, then try again.`;
}

async function requestCameraFromUserGesture(event) {
  // Use capture phase and stop the old handler so there is exactly one camera
  // request per tap. getUserMedia is called immediately in the user gesture.
  event.preventDefault();
  event.stopImmediatePropagation();

  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    showCameraStatus(explainCameraFailure(), true);
    return;
  }

  cameraButton.disabled = true;
  cameraButton.textContent = "Connecting…";
  showCameraStatus("Your browser should ask for camera permission now. If it does not, check this site’s camera permission in browser settings.");

  let cameraStream;
  try {
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user" } });
    } catch (error) {
      // Some cameras/browsers do not support the facingMode constraint.
      if (error?.name !== "OverconstrainedError" && error?.name !== "ConstraintNotSatisfiedError") throw error;
      cameraStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    }

    stream = cameraStream;
    cameraVideo.srcObject = cameraStream;
    await cameraVideo.play();
    cameraPlaceholder.hidden = true;
    cameraPreviewFrame.classList.add("has-camera");
    cameraButton.hidden = true;
    photoCaptureButton.disabled = false;
    showCameraStatus("You’re all set. Your photos stay right here on your device.");
    renderLivePreview();
    previewTimer = window.setInterval(renderLivePreview, 67);
    liveCaptureTimer = window.setInterval(bufferLiveFrame, liveFrameInterval);
  } catch (error) {
    cameraStream?.getTracks().forEach((track) => track.stop());
    stream = null;
    cameraVideo.srcObject = null;
    cameraButton.disabled = false;
    cameraButton.textContent = "Try camera again";
    showCameraStatus(explainCameraFailure(error), true);
  }
}

cameraButton.addEventListener("click", requestCameraFromUserGesture, true);
