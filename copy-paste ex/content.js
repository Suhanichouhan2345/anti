/*
  Content script responsible for runtime control, page injection, overlay rendering,
  and communication between the popup / background service worker and the loaded page.
*/

const CONTENT_STATE = {
  injected: false,
  overlayActive: false,
  panelVisible: false,
  currentDomain: '',
  settings: {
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
  }
};

const UI_IDS = {
  overlay: 'session-sentinel-overlay',
  panel: 'session-sentinel-panel',
  panelToggle: 'session-sentinel-panel-toggle',
  panelContent: 'session-sentinel-panel-content',
  style: 'session-sentinel-style'
};

let overlayObserver = null;
const DEFAULT_SETTINGS = CONTENT_STATE.settings;
const CURRENT_SCRIPT_URL = chrome.runtime.getURL('injected.js');

function normalizeDomain(value) {
  try {
    return new URL(value, 'https://example.com').hostname.replace(/^www\./i, '').toLowerCase();
  } catch (error) {
    return String(value || '').trim().toLowerCase();
  }
}

function isDomainInList(domain, list) {
  if (!domain || !Array.isArray(list)) {
    return false;
  }

  const normalized = normalizeDomain(domain);
  return list.some((entry) => normalizeDomain(entry) === normalized);
}

function storageGet(defaults = {}) {
  return new Promise((resolve) => {
    chrome.storage.sync.get(defaults, (result) => {
      resolve(result);
    });
  });
}

function storageSet(data) {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.set(data, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve();
    });
  });
}

function buildStateFromSettings(settings) {
  return {
    enabled: settings.enabled === true,
    features: {
      antiFocus: settings.features?.antiFocus !== false,
      copyPaste: settings.features?.copyPaste !== false,
      overlay: settings.features?.overlay === true
    },
    overlayOpacity: typeof settings.overlayOpacity === 'number' ? settings.overlayOpacity : 0.35,
    theme: settings.theme === 'light' ? 'light' : 'dark',
    whitelist: Array.isArray(settings.whitelist) ? settings.whitelist : [],
    blacklist: Array.isArray(settings.blacklist) ? settings.blacklist : [],
    autoEnableDomains: Array.isArray(settings.autoEnableDomains) ? settings.autoEnableDomains : []
  };
}

function computeActiveState(domain, settings) {
  const normalized = normalizeDomain(domain);
  if (!normalized) {
    return settings.enabled;
  }

  if (isDomainInList(normalized, settings.blacklist)) {
    return false;
  }

  if (isDomainInList(normalized, settings.whitelist)) {
    return true;
  }

  if (isDomainInList(normalized, settings.autoEnableDomains)) {
    return true;
  }

  return settings.enabled;
}

async function initializeContent() {
  CONTENT_STATE.currentDomain = normalizeDomain(window.location.hostname);
  const storage = await storageGet({ session_sentinel_settings: DEFAULT_SETTINGS });
  const userSettings = buildStateFromSettings(storage.session_sentinel_settings || DEFAULT_SETTINGS);
  CONTENT_STATE.settings = userSettings;

  const enabled = computeActiveState(CONTENT_STATE.currentDomain, userSettings);
  if (enabled) {
    activateProtection();
  }

  chrome.runtime.onMessage.addListener(handleRuntimeMessage);
}

function handleRuntimeMessage(message, sender, sendResponse) {
  if (!message || typeof message.action !== 'string') {
    return false;
  }

  switch (message.action) {
    case 'applySettings':
      if (message.settings) {
        const built = buildStateFromSettings(message.settings);
        CONTENT_STATE.settings = built;
        const enabled = computeActiveState(CONTENT_STATE.currentDomain, built);
        if (enabled) {
          activateProtection();
        } else {
          deactivateProtection();
        }
        sendResponse({ success: true, active: enabled });
      }
      return true;

    case 'toggleProtection':
      CONTENT_STATE.settings.enabled = !CONTENT_STATE.settings.enabled;
      const isActive = computeActiveState(CONTENT_STATE.currentDomain, CONTENT_STATE.settings);
      if (isActive) {
        activateProtection();
      } else {
        deactivateProtection();
      }
      sendResponse({ success: true, active: isActive });
      return true;

    case 'toggleOverlay':
      CONTENT_STATE.settings.features.overlay = !CONTENT_STATE.settings.features.overlay;
      if (CONTENT_STATE.settings.features.overlay) {
        installOverlay();
      } else {
        removeOverlay();
      }
      sendResponse({ success: true, overlay: CONTENT_STATE.settings.features.overlay });
      return true;

    default:
      return false;
  }
}

function activateProtection() {
  if (!CONTENT_STATE.injected) {
    injectPageScript();
    CONTENT_STATE.injected = true;
  }

  if (CONTENT_STATE.settings.features.copyPaste) {
    attachCopyPasteResilience();
  }

  if (CONTENT_STATE.settings.features.overlay) {
    installOverlay();
  }
}

function deactivateProtection() {
  removeOverlay();
}

function injectPageScript() {
  try {
    if (window.__SESSION_SENTINEL_INJECTED__) {
      return;
    }

    const script = document.createElement('script');
    script.src = CURRENT_SCRIPT_URL;
    script.async = false;
    script.onload = () => {
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };
    script.onerror = () => {
      console.warn('Session Sentinel failed to inject page script.');
    };
    window.__SESSION_SENTINEL_INJECTED__ = true;
    (document.documentElement || document.head || document.body || document).appendChild(script);
  } catch (error) {
    console.error('Session Sentinel injection failed', error);
  }
}

function attachCopyPasteResilience() {
  const eventTypes = ['copy', 'paste', 'cut', 'contextmenu'];

  eventTypes.forEach((eventName) => {
    document.addEventListener(
      eventName,
      (event) => {
        if (!CONTENT_STATE.settings.features.copyPaste) {
          return;
        }

        try {
          event.stopImmediatePropagation();
        } catch (error) {
          // Continue gracefully if event cannot be manipulated.
        }
      },
      { capture: true, passive: false }
    );
  });

  window.addEventListener(
    'keydown',
    (event) => {
      if (!CONTENT_STATE.settings.features.copyPaste) {
        return;
      }

      const commandKey = event.ctrlKey || event.metaKey;
      const key = event.key?.toLowerCase?.();
      const allowed = new Set(['c', 'v', 'x', 'a', 'z', 'y']);

      if (commandKey && allowed.has(key)) {
        try {
          event.stopImmediatePropagation();
        } catch (error) {
          // no-op
        }
      }

      if (event.key === 'ContextMenu' || event.key === 'Apps') {
        try {
          event.stopImmediatePropagation();
        } catch (error) {
          // no-op
        }
      }
    },
    { capture: true, passive: false }
  );
}

function installOverlay() {
  if (CONTENT_STATE.overlayActive) {
    updateOverlayStyle();
    return;
  }

  CONTENT_STATE.overlayActive = true;
  insertOverlayStyles();
  renderOverlayElement();
  observeDomForOverlayRecovery();
}

function removeOverlay() {
  CONTENT_STATE.overlayActive = false;
  const overlay = document.getElementById(UI_IDS.overlay);
  const panel = document.getElementById(UI_IDS.panel);
  const styleNode = document.getElementById(UI_IDS.style);

  if (overlay && overlay.parentNode) {
    overlay.parentNode.removeChild(overlay);
  }

  if (panel && panel.parentNode) {
    panel.parentNode.removeChild(panel);
  }

  if (styleNode && styleNode.parentNode) {
    styleNode.parentNode.removeChild(styleNode);
  }

  if (overlayObserver) {
    overlayObserver.disconnect();
    overlayObserver = null;
  }
}

function insertOverlayStyles() {
  let styleNode = document.getElementById(UI_IDS.style);
  if (styleNode) {
    styleNode.textContent = generateOverlayCss();
    return;
  }

  styleNode = document.createElement('style');
  styleNode.id = UI_IDS.style;
  styleNode.textContent = generateOverlayCss();
  document.documentElement.prepend(styleNode);
}

function generateOverlayCss() {
  const opacity = CONTENT_STATE.settings.overlayOpacity;
  return `
    #${UI_IDS.overlay} {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: rgba(18, 25, 40, ${opacity});
      pointer-events: none;
      z-index: 2147483647;
      mix-blend-mode: normal;
      transition: background 200ms ease;
    }

    #${UI_IDS.panel} {
      position: fixed;
      right: 18px;
      bottom: 18px;
      width: 300px;
      max-width: calc(100vw - 32px);
      background: rgba(15, 20, 34, 0.92);
      color: #f4f7ff;
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 18px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.36);
      backdrop-filter: blur(18px);
      z-index: 2147483648;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      overflow: hidden;
      cursor: move;
      user-select: none;
    }

    #${UI_IDS.panel} .panel-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 14px 16px 10px;
      gap: 10px;
    }

    #${UI_IDS.panel} .panel-header h4 {
      margin: 0;
      font-size: 0.95rem;
      letter-spacing: 0.02em;
    }

    #${UI_IDS.panel} .panel-header button {
      border: none;
      background: rgba(255, 255, 255, 0.08);
      color: #ffffff;
      padding: 6px 10px;
      border-radius: 12px;
      cursor: pointer;
      font-size: 0.85rem;
      transition: background 160ms ease;
    }

    #${UI_IDS.panel} .panel-header button:hover {
      background: rgba(255, 255, 255, 0.14);
    }

    #${UI_IDS.panel} .panel-body {
      padding: 10px 16px 14px;
      font-size: 0.85rem;
      line-height: 1.45;
    }

    #${UI_IDS.panel} .panel-body .status {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
    }

    #${UI_IDS.panel} .panel-body .status span {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
    }

    #${UI_IDS.panel} .panel-body .status span::before {
      content: '';
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #6df7a8;
    }

    #${UI_IDS.panel} .panel-body .note {
      margin: 0;
      color: #c7d0ff;
      font-size: 0.78rem;
    }
  `;
}

function renderOverlayElement() {
  if (!CONTENT_STATE.overlayActive) {
    return;
  }

  if (!document.body) {
    return;
  }

  if (!document.getElementById(UI_IDS.overlay)) {
    const overlay = document.createElement('div');
    overlay.id = UI_IDS.overlay;
    document.body.appendChild(overlay);
  }

  if (!document.getElementById(UI_IDS.panel)) {
    const panel = document.createElement('div');
    panel.id = UI_IDS.panel;
    panel.innerHTML = `
      <div class="panel-header">
        <h4>Session Sentinel</h4>
        <button type="button" id="${UI_IDS.panelToggle}">Close</button>
      </div>
      <div class="panel-body">
        <div class="status"><span>Overlay active</span></div>
        <p class="note">Drag to move. Overlay is non-invasive and does not block page interaction.</p>
      </div>
    `;
    document.body.appendChild(panel);
    setupPanelDrag(panel);
    document.getElementById(UI_IDS.panelToggle)?.addEventListener('click', () => {
      removeOverlay();
    });
  }
}

function updateOverlayStyle() {
  const styleNode = document.getElementById(UI_IDS.style);
  if (styleNode) {
    styleNode.textContent = generateOverlayCss();
  }
}

function setupPanelDrag(panel) {
  let isDragging = false;
  let startX = 0;
  let startY = 0;
  let initialRight = 18;
  let initialBottom = 18;

  const onPointerMove = (event) => {
    if (!isDragging) {
      return;
    }

    const deltaX = startX - event.clientX;
    const deltaY = startY - event.clientY;
    panel.style.right = `${Math.max(12, initialRight + deltaX)}px`;
    panel.style.bottom = `${Math.max(12, initialBottom + deltaY)}px`;
  };

  const onPointerUp = () => {
    if (!isDragging) {
      return;
    }

    isDragging = false;
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerup', onPointerUp);
  };

  panel.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) {
      return;
    }

    isDragging = true;
    startX = event.clientX;
    startY = event.clientY;
    initialRight = parseInt(panel.style.right || '18', 10);
    initialBottom = parseInt(panel.style.bottom || '18', 10);
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
  });
}

function observeDomForOverlayRecovery() {
  if (overlayObserver) {
    return;
  }

  overlayObserver = new MutationObserver(() => {
    if (CONTENT_STATE.overlayActive && !document.getElementById(UI_IDS.overlay)) {
      renderOverlayElement();
    }
  });

  overlayObserver.observe(document.documentElement || document, {
    childList: true,
    subtree: true
  });
}

initializeContent().catch((error) => {
  console.error('Session Sentinel content script failed', error);
});
