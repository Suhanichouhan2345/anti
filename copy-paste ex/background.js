importScripts('utils.js');

const DEFAULT_SETTINGS = {
  enabled: true,
  features: {
    antiFocus: true,
    copyPaste: true,
    overlay: false
  },
  overlayOpacity: 0.35,
  theme: 'dark',
  whitelist: [],
  blacklist: [],
  autoEnableDomains: []
};

async function initializeSettings() {
  const storage = await storageGet({ [STORAGE_KEY]: DEFAULT_SETTINGS });
  if (!storage[STORAGE_KEY]) {
    await storageSet({ [STORAGE_KEY]: DEFAULT_SETTINGS });
    return DEFAULT_SETTINGS;
  }
  const merged = mergeDefaults(DEFAULT_SETTINGS, storage[STORAGE_KEY]);
  await storageSet({ [STORAGE_KEY]: merged });
  return merged;
}

chrome.runtime.onInstalled.addListener(() => {
  initializeSettings().catch((error) => console.error('Session Sentinel init failed', error));
});

chrome.runtime.onStartup.addListener(() => {
  initializeSettings().catch((error) => console.error('Session Sentinel startup failed', error));
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.action !== 'string') {
    return false;
  }

  switch (message.action) {
    case 'getSettings':
      storageGet({ [STORAGE_KEY]: DEFAULT_SETTINGS }).then((stored) => {
        const merged = mergeDefaults(DEFAULT_SETTINGS, stored[STORAGE_KEY] || {});
        sendResponse({ success: true, settings: merged });
      });
      return true;

    case 'saveSettings':
      if (message.settings && typeof message.settings === 'object') {
        const merged = mergeDefaults(DEFAULT_SETTINGS, message.settings);
        storageSet({ [STORAGE_KEY]: merged })
          .then(() => sendResponse({ success: true, settings: merged }))
          .catch((error) => sendResponse({ success: false, error: error.message }));
      } else {
        sendResponse({ success: false, error: 'Invalid settings payload' });
      }
      return true;

    case 'logSession':
      if (message.entry && typeof message.entry === 'object') {
        appendSessionLog(message.entry)
          .then(() => sendResponse({ success: true }))
          .catch((error) => sendResponse({ success: false, error: error.message }));
      } else {
        sendResponse({ success: false, error: 'Invalid log entry' });
      }
      return true;

    case 'getSessionLogs':
      getSessionLogs().then((logs) => sendResponse({ success: true, logs })).catch((error) => sendResponse({ success: false, error: error.message }));
      return true;

    case 'notify':
      if (message.title && message.message) {
        chrome.notifications.create(`session-sentinel-${Date.now()}`, {
          type: 'basic',
          iconUrl: 'icons/icon48.svg',
          title: message.title,
          message: message.message
        });
        sendResponse({ success: true });
      } else {
        sendResponse({ success: false, error: 'Invalid notification payload' });
      }
      return true;

    default:
      return false;
  }
});

function isTabEligible(tab) {
  return tab && tab.id && typeof tab.url === 'string' && /^https?:\/\//.test(tab.url);
}

chrome.commands.onCommand.addListener(async (command) => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!isTabEligible(tab)) {
      return;
    }

    switch (command) {
      case 'toggle-protection':
        chrome.tabs.sendMessage(tab.id, { action: 'toggleProtection' }, () => {
          if (chrome.runtime.lastError) {
            console.warn('Session Sentinel command failed', chrome.runtime.lastError.message);
          }
        });
        break;

      case 'toggle-overlay':
        chrome.tabs.sendMessage(tab.id, { action: 'toggleOverlay' }, () => {
          if (chrome.runtime.lastError) {
            console.warn('Session Sentinel command failed', chrome.runtime.lastError.message);
          }
        });
        break;

      default:
        break;
    }
  } catch (error) {
    console.error('Session Sentinel command dispatch error', error);
  }
});
