// Patch host/guest synchronization so the joining device produces its own
// Live Photo without relying on the host to render or download it.
(() => {
  const dual = document.querySelector(".dual-room");
  const captureButton = document.querySelector("#capture-button");
  if (!dual || !captureButton) return;

  const originalTakePhotos = window.takePhotos;

  // The guest receives this message from the host and calls the local
  // takePhotos flow, not the host's canvas. Each device therefore keeps a
  // private copy of its own strip and Live Photo.
  document.addEventListener("larawan:dual-start", (event) => {
    if (window.LarawanDualMode?.isHost) return;
    if (typeof originalTakePhotos === "function") {
      originalTakePhotos();
    } else if (typeof captureButton.click === "function") {
      captureButton.click();
    }
  });

  captureButton.addEventListener("click", () => {
    if (window.LarawanDualMode?.isHost && window.LarawanDualMode?.connected) {
      // Existing dual-mode.js listens for capture-session and starts the guest.
      document.dispatchEvent(new CustomEvent("larawan:dual-host-start", {
        detail: { startedAt: Date.now() },
      }));
    }
  });
})();
