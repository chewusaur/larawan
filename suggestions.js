/* Suggestion form endpoint. Paste the deployed Apps Script Web App URL here. */
const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzVdsutxAk4farha5dPBT9j6rJYz1VWJXlrGVvHv04bK3N3kfBNX0IalZYhXkS9C3DG/exec";

const suggestionsDialog = document.querySelector("#suggestions-dialog");
const suggestionsForm = document.querySelector("#suggestions-form");
const suggestionsStatus = document.querySelector("#suggestion-status");
const suggestionsSubmit = document.querySelector("#suggestions-submit");
const openSuggestionsButton = document.querySelector("#open-suggestions");
const closeSuggestionsButton = document.querySelector("#close-suggestions");
const suggestionsHoneypot = document.querySelector("#suggestion-website");
const COOLDOWN_MS = 30_000;
const LAST_SUBMISSION_KEY = "larawan-suggestions-last-submission";

openSuggestionsButton.addEventListener("click", () => {
  suggestionsStatus.textContent = "";
  suggestionsDialog.showModal();
  document.querySelector("#suggestion-category").focus();
});

closeSuggestionsButton.addEventListener("click", () => suggestionsDialog.close());
suggestionsDialog.addEventListener("click", (event) => {
  if (event.target === suggestionsDialog) suggestionsDialog.close();
});

suggestionsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!suggestionsForm.reportValidity()) return;

  // Silently discard likely bot submissions. The field is hidden from real users.
  if (suggestionsHoneypot.value.trim()) {
    suggestionsForm.reset();
    suggestionsStatus.textContent = "Thank you! Your suggestion has been saved.";
    return;
  }

  const lastSubmission = Number(sessionStorage.getItem(LAST_SUBMISSION_KEY) || 0);
  const remainingMs = COOLDOWN_MS - (Date.now() - lastSubmission);
  if (remainingMs > 0) {
    suggestionsStatus.textContent = `Please wait ${Math.ceil(remainingMs / 1000)} seconds before sending another suggestion.`;
    return;
  }

  if (!GOOGLE_SCRIPT_URL.startsWith("https://script.google.com/macros/s/")) {
    suggestionsStatus.textContent = "Suggestions aren’t connected yet. Please try again later.";
    return;
  }

  const payload = {
    category: document.querySelector("#suggestion-category").value,
    message: document.querySelector("#suggestion-message").value.trim(),
    contact: document.querySelector("#suggestion-contact").value.trim(),
    website: "",
  };

  suggestionsSubmit.disabled = true;
  suggestionsSubmit.textContent = "Sending…";
  suggestionsForm.setAttribute("aria-busy", "true");
  suggestionsStatus.textContent = "Sending your suggestion…";

  try {
    // Apps Script's ContentService response is cross-origin opaque in browsers.
    // text/plain avoids a CORS preflight; the script appends the row on POST.
    await fetch(GOOGLE_SCRIPT_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    });
    sessionStorage.setItem(LAST_SUBMISSION_KEY, String(Date.now()));
    suggestionsForm.reset();
    suggestionsStatus.textContent = "Thank you! Your suggestion has been saved.";
  } catch (error) {
    suggestionsStatus.textContent = "We couldn’t send that just now. Please check your connection and try again.";
  } finally {
    suggestionsSubmit.disabled = false;
    suggestionsSubmit.textContent = "Send suggestion";
    suggestionsForm.removeAttribute("aria-busy");
  }
});
