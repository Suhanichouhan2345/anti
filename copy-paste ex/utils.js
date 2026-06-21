/* Utility helpers used across popup and background scripts. */
const STORAGE_KEY = 'session_sentinel_settings';
const LOG_STORAGE_KEY = 'session_sentinel_logs';
const DEFAULT_SESSION_LOG_LIMIT = 120;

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

function normalizeDomain(value) {
  if (!value) {
    return '';
  }

  try {
    const url = new URL(value, 'https://example.com');
    return url.hostname.replace(/^www\./i, '').toLowerCase();
  } catch (error) {
    return String(value).trim().toLowerCase();
  }
}

function isDomainInList(domain, list) {
  if (!domain || !Array.isArray(list)) {
    return false;
  }

  const normalized = normalizeDomain(domain);
  return list.some((entry) => normalizeDomain(entry) === normalized);
}

function createDownload(filename, content) {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function safeJsonParse(value, fallback = null) {
  try {
    return JSON.parse(value);
  } catch (error) {
    return fallback;
  }
}

function mergeDefaults(defaultValues, storedValues) {
  const merged = { ...defaultValues };

  Object.keys(defaultValues).forEach((key) => {
    if (storedValues && storedValues[key] !== undefined) {
      if (typeof defaultValues[key] === 'object' && defaultValues[key] !== null && !Array.isArray(defaultValues[key])) {
        merged[key] = mergeDefaults(defaultValues[key], storedValues[key]);
      } else {
        merged[key] = storedValues[key];
      }
    }
  });

  return merged;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function createLogEntry(type, message, domain) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    type,
    message,
    domain: normalizeDomain(domain)
  };
}

async function appendSessionLog(entry) {
  const storage = await storageGet({ [LOG_STORAGE_KEY]: [] });
  const logs = Array.isArray(storage[LOG_STORAGE_KEY]) ? storage[LOG_STORAGE_KEY] : [];
  logs.unshift(entry);
  if (logs.length > DEFAULT_SESSION_LOG_LIMIT) {
    logs.length = DEFAULT_SESSION_LOG_LIMIT;
  }
  await storageSet({ [LOG_STORAGE_KEY]: logs });
}

async function getSessionLogs() {
  const storage = await storageGet({ [LOG_STORAGE_KEY]: [] });
  return Array.isArray(storage[LOG_STORAGE_KEY]) ? storage[LOG_STORAGE_KEY] : [];
}
