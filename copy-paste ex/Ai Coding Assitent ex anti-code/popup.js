/**
 * popup.js
 * Logic for extension popup, managing local configuration
 * and syncing keys with chrome.storage.local
 */

document.addEventListener("DOMContentLoaded", () => {
  const apiKeyInput = document.getElementById("api-key");
  const modelSelect = document.getElementById("ai-model");
  const toggleVisibilityBtn = document.getElementById("toggle-key-visibility");
  const saveBtn = document.getElementById("save-settings");
  const statusMsg = document.getElementById("status-message");

  // Load existing settings
  chrome.storage.local.get(["apiKey", "aiModel"], (data) => {
    if (data.apiKey) {
      apiKeyInput.value = data.apiKey;
    }
    
    let model = data.aiModel || "gemini-2.5-flash";
    
    // Migrate deprecated models from previous sessions automatically
    if (model === "gemini-1.5-flash") {
      model = "gemini-2.5-flash";
      chrome.storage.local.set({ aiModel: "gemini-2.5-flash" });
    } else if (model === "gemini-1.5-pro") {
      model = "gemini-2.5-pro";
      chrome.storage.local.set({ aiModel: "gemini-2.5-pro" });
    }
    
    modelSelect.value = model;
  });

  // Toggle API Key visibility
  toggleVisibilityBtn.addEventListener("click", () => {
    if (apiKeyInput.type === "password") {
      apiKeyInput.type = "text";
      toggleVisibilityBtn.innerText = "🔒";
    } else {
      apiKeyInput.type = "password";
      toggleVisibilityBtn.innerText = "👁️";
    }
  });

  // Save configurations
  saveBtn.addEventListener("click", () => {
    const apiKey = apiKeyInput.value.trim();
    const aiModel = modelSelect.value;

    chrome.storage.local.set({ apiKey, aiModel }, () => {
      showStatus("Configuration saved successfully!");
    });
  });

  function showStatus(message) {
    statusMsg.innerText = message;
    statusMsg.classList.remove("hidden");
    setTimeout(() => {
      statusMsg.classList.add("hidden");
    }, 2500);
  }
});
