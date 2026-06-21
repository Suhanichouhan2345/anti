const DEFAULT_POPUP_SETTINGS = {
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

const ui = {
  currentDomain: document.getElementById('currentDomain'),
  statusBadge: document.getElementById('statusBadge'),
  enableSwitch: document.getElementById('enableSwitch'),
  antiFocusSwitch: document.getElementById('antiFocusSwitch'),
  copyPasteSwitch: document.getElementById('copyPasteSwitch'),
  overlaySwitch: document.getElementById('overlaySwitch'),
  overlayOpacity: document.getElementById('overlayOpacity'),
  opacityValue: document.getElementById('opacityValue'),
  whitelistContainer: document.getElementById('whitelistContainer'),
  blacklistContainer: document.getElementById('blacklistContainer'),
  whitelistButton: document.getElementById('whitelistButton'),
  blacklistButton: document.getElementById('blacklistButton'),
  autoEnableButton: document.getElementById('autoEnableButton'),
  exportButton: document.getElementById('exportButton'),
  importButton: document.getElementById('importButton'),
  importFile: document.getElementById('importFile'),
  refreshLogsButton: document.getElementById('refreshLogsButton'),
  logContainer: document.getElementById('logContainer'),
  themeToggle: document.getElementById('themeToggle'),
  body: document.body
};

let popupState = {
  settings: DEFAULT_POPUP_SETTINGS,
  currentDomain: ''
};

async function initPopup() {
  bindEvents();
  const tab = await getActiveTab();
  popupState.currentDomain = tab?.url ? normalizeDomain(tab.url) : '';
  ui.currentDomain.textContent = popupState.currentDomain || 'Unavailable';

  const storage = await storageGet({ session_sentinel_settings: DEFAULT_POPUP_SETTINGS });
  popupState.settings = mergeDefaults(DEFAULT_POPUP_SETTINGS, storage.session_sentinel_settings || {});
  updateTheme(popupState.settings.theme);
  refreshUI();
  refreshLogs();
  if (isTabEligible(tab)) {
    sendSettingsToTab(tab.id, popupState.settings);
  }
}

function bindEvents() {
  ui.enableSwitch.addEventListener('change', handleToggle);
  ui.antiFocusSwitch.addEventListener('change', handleToggle);
  ui.copyPasteSwitch.addEventListener('change', handleToggle);
  ui.overlaySwitch.addEventListener('change', handleToggle);
  ui.overlayOpacity.addEventListener('input', handleOpacityChange);
  ui.whitelistButton.addEventListener('click', () => handleAddDomain('whitelist'));
  ui.blacklistButton.addEventListener('click', () => handleAddDomain('blacklist'));
  ui.autoEnableButton.addEventListener('click', () => handleAddDomain('autoEnableDomains'));
  ui.exportButton.addEventListener('click', handleExport);
  ui.importButton.addEventListener('click', () => ui.importFile.click());
  ui.importFile.addEventListener('change', handleImportFile);
  ui.refreshLogsButton.addEventListener('click', refreshLogs);
  ui.themeToggle.addEventListener('click', toggleTheme);
}

function handleToggle(event) {
  const target = event.target;
  if (target === ui.enableSwitch) {
    popupState.settings.enabled = target.checked;
  }
  if (target === ui.antiFocusSwitch) {
    popupState.settings.features.antiFocus = target.checked;
  }
  if (target === ui.copyPasteSwitch) {
    popupState.settings.features.copyPaste = target.checked;
  }
  if (target === ui.overlaySwitch) {
    popupState.settings.features.overlay = target.checked;
  }
  persistSettings();
}

function handleOpacityChange(event) {
  popupState.settings.overlayOpacity = parseFloat(event.target.value);
  ui.opacityValue.textContent = `${Math.round(popupState.settings.overlayOpacity * 100)}%`;
  persistSettings();
}

async function handleAddDomain(listKey) {
  if (!popupState.currentDomain) {
    return;
  }

  const list = popupState.settings[listKey] || [];
  if (!list.includes(popupState.currentDomain)) {
    list.push(popupState.currentDomain);
    popupState.settings[listKey] = list;
    if (listKey === 'blacklist') {
      popupState.settings.whitelist = popupState.settings.whitelist.filter((domain) => domain !== popupState.currentDomain);
    }
    persistSettings();
  }
}

async function handleExport() {
  createDownload('session-sentinel-settings.json', JSON.stringify(popupState.settings, null, 2));
}

function handleImportFile(event) {
  const file = event.target.files?.[0];
  if (!file) {
    return;
  }

  const reader = new FileReader();
  reader.onload = async (loadEvent) => {
    try {
      const imported = JSON.parse(loadEvent.target.result);
      popupState.settings = mergeDefaults(DEFAULT_POPUP_SETTINGS, imported);
      await persistSettings();
      refreshLogs();
      showTemporaryMessage('Configuration imported successfully.');
    } catch (error) {
      showTemporaryMessage('Import failed: invalid file format.');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

async function persistSettings() {
  await storageSet({ session_sentinel_settings: popupState.settings });
  refreshUI();
  const tab = await getActiveTab();
  if (isTabEligible(tab)) {
    sendSettingsToTab(tab.id, popupState.settings);
  }
}

function refreshUI() {
  ui.enableSwitch.checked = popupState.settings.enabled;
  ui.antiFocusSwitch.checked = popupState.settings.features.antiFocus;
  ui.copyPasteSwitch.checked = popupState.settings.features.copyPaste;
  ui.overlaySwitch.checked = popupState.settings.features.overlay;
  ui.overlayOpacity.value = popupState.settings.overlayOpacity;
  ui.opacityValue.textContent = `${Math.round(popupState.settings.overlayOpacity * 100)}%`;
  ui.statusBadge.textContent = computeActiveState(popupState.currentDomain, popupState.settings) ? 'Enabled' : 'Disabled';
  ui.statusBadge.classList.toggle('pill-enabled', computeActiveState(popupState.currentDomain, popupState.settings));
  ui.statusBadge.classList.toggle('pill-disabled', !computeActiveState(popupState.currentDomain, popupState.settings));
  renderDomainLists();
}

function renderDomainLists() {
  renderList(ui.whitelistContainer, popupState.settings.whitelist, 'whitelist');
  renderList(ui.blacklistContainer, popupState.settings.blacklist, 'blacklist');
}

function renderList(container, list, type) {
  container.innerHTML = '';
  if (!list.length) {
    container.textContent = 'None';
    return;
  }

  list.forEach((domain, index) => {
    const item = document.createElement('div');
    item.className = 'domain-item';
    item.innerHTML = `
      <span>${domain}</span>
      <button type="button" data-domain="${domain}" data-type="${type}">Remove</button>
    `;
    item.querySelector('button').addEventListener('click', handleRemoveDomain);
    container.appendChild(item);
  });
}

function handleRemoveDomain(event) {
  const domain = event.target.dataset.domain;
  const type = event.target.dataset.type;
  if (!domain || !type) {
    return;
  }

  popupState.settings[type] = (popupState.settings[type] || []).filter((entry) => entry !== domain);
  persistSettings();
}

function computeActiveState(domain, settings) {
  const normalized = normalizeDomain(domain);
  if (!normalized) {
    return settings.enabled;
  }
  if (isDomainInList(normalized, settings.blacklist)) {
    return false;
  }
  if (isDomainInList(normalized, settings.whitelist) || isDomainInList(normalized, settings.autoEnableDomains)) {
    return true;
  }
  return settings.enabled;
}

function showTemporaryMessage(text) {
  const hint = document.createElement('div');
  hint.className = 'toast-message';
  hint.textContent = text;
  document.body.appendChild(hint);
  setTimeout(() => {
    hint.classList.add('visible');
  }, 10);
  setTimeout(() => {
    hint.classList.remove('visible');
    setTimeout(() => hint.remove(), 300);
  }, 2600);
}

async function refreshLogs() {
  const storage = await storageGet({ session_sentinel_logs: [] });
  const logs = Array.isArray(storage.session_sentinel_logs) ? storage.session_sentinel_logs.slice(0, 12) : [];
  ui.logContainer.innerHTML = '';

  if (!logs.length) {
    ui.logContainer.textContent = 'No logs available.';
    return;
  }

  logs.forEach((record) => {
    const item = document.createElement('div');
    item.className = 'log-record';
    item.innerHTML = `
      <div class="log-meta"><span>${record.type}</span><span>${record.domain || 'global'}</span><span>${new Date(record.timestamp).toLocaleTimeString()}</span></div>
      <div class="log-text">${record.message}</div>
    `;
    ui.logContainer.appendChild(item);
  });
}

function isTabEligible(tab) {
  return tab && tab.id && typeof tab.url === 'string' && /^https?:\/\//.test(tab.url);
}

async function sendSettingsToTab(tabId, settings) {
  if (!tabId) {
    return;
  }

  chrome.tabs.sendMessage(tabId, { action: 'applySettings', settings }, (response) => {
    if (chrome.runtime.lastError) {
      const message = chrome.runtime.lastError.message || '';
      if (attempts > 1 && /Could not establish connection|Receiving end does not exist/.test(message)) {
        // Retry a couple times in case the content script hasn't initialized yet
        setTimeout(() => sendSettingsToTab(tabId, settings, attempts - 1), 200);
        return;
      }
      console.warn('Session Sentinel popup could not contact content script', message);
      showTemporaryMessage('Could not apply settings: content script not available on this page. Try reloading the tab.');
      return;
    }
    if (response?.success) {
      showTemporaryMessage('Settings applied to current page.');
    }
  });
  persistSettings();
}

function updateTheme(theme) {
  ui.body.classList.toggle('light', theme === 'light');
  ui.themeToggle.textContent = theme === 'light' ? '☀️' : '🌙';
}

initPopup().catch((error) => {
  console.error('Session Sentinel popup failed to initialize', error);
});
