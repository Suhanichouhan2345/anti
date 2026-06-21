/*
  Injected script executes inside the page context. It patches browser visibility properties,
  intercepts page-level event subscriptions, and preserves copy/paste and focus state.
*/
(function () {
  if (window.__SESSION_SENTINEL_PAGE__ === true) {
    return;
  }

  Object.defineProperty(window, '__SESSION_SENTINEL_PAGE__', {
    value: true,
    writable: false,
    configurable: false,
    enumerable: false
  });

  const SUPPRESSED_EVENTS = new Set(['visibilitychange', 'blur', 'focus', 'pagehide', 'beforeunload']);
  const COPY_PASTE_EVENTS = new Set(['copy', 'paste', 'cut', 'contextmenu']);
  const KEYBOARD_SHORTCUTS = new Set(['c', 'v', 'x', 'a', 'z', 'y']);

  const original = {
    addEventListener: EventTarget.prototype.addEventListener,
    removeEventListener: EventTarget.prototype.removeEventListener
  };

  const listenerRegistry = new WeakMap();

  function normalizeOptions(options) {
    if (typeof options === 'object' && options !== null) {
      return {
        capture: Boolean(options.capture),
        once: Boolean(options.once),
        passive: Boolean(options.passive)
      };
    }

    return { capture: Boolean(options) };
  }

  function getListenerRecords(listener) {
    if (!listenerRegistry.has(listener)) {
      listenerRegistry.set(listener, []);
    }
    return listenerRegistry.get(listener);
  }

  function matchOptions(a, b) {
    return a.capture === b.capture && a.once === b.once && a.passive === b.passive;
  }

  function shouldNeutralizeKeyboard(event) {
    const key = String(event.key || '').toLowerCase();
    if (!KEYBOARD_SHORTCUTS.has(key)) {
      return false;
    }
    return event.ctrlKey || event.metaKey;
  }

  function shouldSuppressEvent(type) {
    return SUPPRESSED_EVENTS.has(type) || COPY_PASTE_EVENTS.has(type);
  }

  function wrapListener(type, listener) {
    if (type === 'keydown') {
      return function (event) {
        if (shouldNeutralizeKeyboard(event)) {
          return;
        }
        return listener.apply(this, arguments);
      };
    }

    if (SUPPRESSED_EVENTS.has(type)) {
      return function () {
        return;
      };
    }

    if (COPY_PASTE_EVENTS.has(type)) {
      return function () {
        return;
      };
    }

    return listener;
  }

  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (!listener || typeof listener !== 'function') {
      return original.addEventListener.call(this, type, listener, options);
    }

    const normalizedOptions = normalizeOptions(options);
    const wrapped = wrapListener(type, listener);
    if (wrapped !== listener) {
      const records = getListenerRecords(listener);
      records.push({ type, options: normalizedOptions, wrapped });
      return original.addEventListener.call(this, type, wrapped, options);
    }

    return original.addEventListener.call(this, type, listener, options);
  };

  EventTarget.prototype.removeEventListener = function (type, listener, options) {
    if (!listener || typeof listener !== 'function') {
      return original.removeEventListener.call(this, type, listener, options);
    }

    const normalizedOptions = normalizeOptions(options);
    const records = getListenerRecords(listener);
    for (let i = 0; i < records.length; i += 1) {
      const record = records[i];
      if (record.type === type && matchOptions(record.options, normalizedOptions)) {
        original.removeEventListener.call(this, type, record.wrapped, options);
        records.splice(i, 1);
        return;
      }
    }

    return original.removeEventListener.call(this, type, listener, options);
  };

  function defineNoOpHandler(target, prop) {
    const eventType = prop.replace(/^on/, '');
    let assigned = null;

    Object.defineProperty(target, prop, {
      configurable: true,
      enumerable: true,
      get() {
        return assigned;
      },
      set(value) {
        if (typeof value !== 'function') {
          assigned = value;
          return;
        }

        assigned = function (event) {
          if (SUPPRESSED_EVENTS.has(eventType) || COPY_PASTE_EVENTS.has(eventType)) {
            return;
          }

          if (eventType === 'keydown' && shouldNeutralizeKeyboard(event)) {
            return;
          }

          return value.apply(this, arguments);
        };
      }
    });
  }

  ['onvisibilitychange', 'onblur', 'onfocus', 'onpagehide', 'onbeforeunload', 'oncopy', 'onpaste', 'oncut', 'oncontextmenu', 'onkeydown'].forEach((prop) => {
    try {
      defineNoOpHandler(window, prop);
      defineNoOpHandler(document, prop);
    } catch (error) {
      // Continue even if the property cannot be redefined.
    }
  });

  function interceptEvent(event) {
    if (SUPPRESSED_EVENTS.has(event.type)) {
      try {
        event.stopImmediatePropagation();
      } catch (error) {
        // no-op
      }
      return;
    }

    if (COPY_PASTE_EVENTS.has(event.type)) {
      try {
        event.stopImmediatePropagation();
      } catch (error) {
        // no-op
      }
      return;
    }

    if (event.type === 'keydown' && shouldNeutralizeKeyboard(event)) {
      try {
        event.stopImmediatePropagation();
      } catch (error) {
        // no-op
      }
    }
  }

  ['visibilitychange', 'blur', 'focus', 'pagehide', 'beforeunload', 'copy', 'paste', 'cut', 'contextmenu', 'keydown'].forEach((eventName) => {
    window.addEventListener(eventName, interceptEvent, true);
  });

  try {
    Object.defineProperty(Document.prototype, 'hidden', {
      configurable: true,
      enumerable: true,
      get() {
        return false;
      }
    });

    Object.defineProperty(Document.prototype, 'visibilityState', {
      configurable: true,
      enumerable: true,
      get() {
        return 'visible';
      }
    });
  } catch (error) {
    console.warn('Session Sentinel document visibility patch failed', error);
  }
})();
