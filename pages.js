(() => {
  const pageFromHash = () => location.hash === "#photo-settings" ? "photo-settings" : "camera-settings";
  function showPage(id) {
    document.querySelectorAll(".settings-page").forEach((page) => { page.hidden = page.id !== id; });
    document.querySelectorAll(".settings-tab").forEach((tab) => tab.classList.toggle("is-active", tab.getAttribute("href") === `#${id}`));
  }
  window.addEventListener("hashchange", () => showPage(pageFromHash()));
  showPage(pageFromHash());

  const previewCanvas = document.querySelector("#photo-strip-preview");
  function syncPreview() {
    if (!previewCanvas) return;
    const source = document.querySelector("#photo-strip");
    if (!source || !source.width) return;
    previewCanvas.width = source.width;
    previewCanvas.height = source.height;
    previewCanvas.getContext("2d").drawImage(source, 0, 0);
  }
  window.addEventListener("hashchange", () => setTimeout(syncPreview, 50));
  setInterval(syncPreview, 500);
})();
