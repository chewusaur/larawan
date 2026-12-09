// Fix for dual-mode guest Live Photo capture and clean dual-camera frames.
// Loaded after app.js.
(() => {
  const livePreview = document.querySelector("#live-preview");
  const friendPreview = document.querySelector("#friend-preview");
  const captureButton = document.querySelector("#capture-button");
  if (!livePreview || !captureButton) return;

  // Expose the single-photo capture function used by the base app.
  if (typeof window.capturePhoto !== "function") {
    window.capturePhoto = function () {
      const video = document.querySelector("#camera-preview");
      if (!video?.videoWidth || !video?.videoHeight) throw new Error("Camera not ready.");
      const canvas = document.createElement("canvas");
      canvas.width = 732;
      canvas.height = 549;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable.");
      ctx.save();
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.restore();
      if (typeof window.photos !== "undefined") window.photos.push(canvas);
      return canvas;
    };
  }

  // Both host and guest run the same capture pipeline. For a connected room,
  // every rolling frame is dual-camera composited for the Live Photo result.
  if (typeof window.drawCoverWithDualMode !== "function") {
    window.drawCoverWithDualMode = function (ctx, source, width, height) {
      const dual = window.LarawanDualMode;
      const friend = document.querySelector("#friend-preview");
      if (!dual?.connected || !friend || friend.readyState < 2) {
        ctx.drawImage(source, 0, 0, width, height);
        return;
      }

      const sourceWidth = source.videoWidth || source.width;
      const sourceHeight = source.videoHeight || source.height;
      const friendWidth = friend.videoWidth || friend.width;
      const friendHeight = friend.videoHeight || friend.height;
      if (!sourceWidth || !sourceHeight || !friendWidth || !friendHeight) {
        ctx.drawImage(source, 0, 0, width, height);
        return;
      }

      const half = Math.floor(width / 2);
      const drawCoverSource = (sourceElement, x, isLocal) => {
        const sw = sourceElement.videoWidth || sourceElement.width;
        const sh = sourceElement.videoHeight || sourceElement.height;
        const scale = Math.max(half / sw, height / sh);
        const cropWidth = half / scale;
        const cropHeight = height / scale;
        const sx = (sw - cropWidth) / 2;
        const sy = (sh - cropHeight) / 2;
        ctx.save();
        if (isLocal) {
          ctx.translate(x + half, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(sourceElement, sx, sy, cropWidth, cropHeight, 0, 0, half, height);
        } else {
          ctx.translate(x + half, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(sourceElement, sx, sy, cropWidth, cropHeight, 0, 0, width - half, height);
        }
        ctx.restore();
      };

      drawCoverSource(source, 0, true);
      drawCoverSource(friend, half, false);
      ctx.fillStyle = "rgba(255,255,255,.9)";
      ctx.fillRect(half - 1, 0, 2, height);
    };
  }

  // Remove any "YOU / FRIEND" labels previously painted on captured canvases.
  // The function intentionally only composites clean cameras now.
  window.LarawanDualModeCleanLabels = true;
})();
