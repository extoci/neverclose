const DEFAULT_THRESHOLD_MINUTES = 30;
const DEFAULT_SETTINGS = {
  thresholdMinutes: DEFAULT_THRESHOLD_MINUTES,
  enabled: true
};

const TAB_TIMES_KEY = "tabTimes";
const SETTINGS_KEY = "settings";
const ALARM_NAME = "neverclose:arm-tabs";

const now = () => Date.now();

async function getSettings() {
  const data = await chrome.storage.sync.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(data[SETTINGS_KEY] ?? {}) };
}

async function setSettings(settings) {
  await chrome.storage.sync.set({
    [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, ...settings }
  });
}

async function getTabTimes() {
  const data = await chrome.storage.session.get(TAB_TIMES_KEY);
  return data[TAB_TIMES_KEY] ?? {};
}

async function setTabTimes(tabTimes) {
  await chrome.storage.session.set({ [TAB_TIMES_KEY]: tabTimes });
}

async function rememberTab(tabId, openedAt = now()) {
  const tabTimes = await getTabTimes();
  tabTimes[String(tabId)] = openedAt;
  await setTabTimes(tabTimes);
}

async function forgetTab(tabId) {
  const tabTimes = await getTabTimes();
  delete tabTimes[String(tabId)];
  await setTabTimes(tabTimes);
}

async function ensureKnownTabs() {
  const tabTimes = await getTabTimes();
  const openedAt = now();
  const tabs = await chrome.tabs.query({});

  for (const tab of tabs) {
    if (typeof tab.id === "number" && !tabTimes[String(tab.id)]) {
      tabTimes[String(tab.id)] = openedAt;
    }
  }

  await setTabTimes(tabTimes);
}

function canInject(tab) {
  return Boolean(
    tab.id &&
      tab.url &&
      /^(https?|file):\/\//.test(tab.url)
  );
}

function installPageGuard(nextState) {
  const key = "__nevercloseState";

  globalThis[key] = {
    armed: Boolean(nextState.armed),
    thresholdMinutes: nextState.thresholdMinutes
  };

  if (globalThis.__nevercloseBeforeUnloadInstalled) return;
  globalThis.__nevercloseBeforeUnloadInstalled = true;

  globalThis.addEventListener("beforeunload", (event) => {
    const state = globalThis[key];
    if (!state?.armed) return;

    event.preventDefault();
    event.returnValue = "";
    return "";
  });
}

async function syncTabGuard(tab, settings, openedAt) {
  if (!canInject(tab)) return;

  const thresholdMs = settings.thresholdMinutes * 60 * 1000;
  const ageMs = now() - openedAt;
  const armed = settings.enabled && ageMs >= thresholdMs;

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      world: "MAIN",
      func: installPageGuard,
      args: [
        {
          armed,
          thresholdMinutes: settings.thresholdMinutes
        }
      ]
    });
  } catch {
    // Some pages cannot be scripted: chrome://, web store, PDFs, restricted frames.
  }
}

async function syncAllTabs() {
  const [settings, tabTimes, tabs] = await Promise.all([
    getSettings(),
    getTabTimes(),
    chrome.tabs.query({})
  ]);

  await Promise.all(
    tabs.map(async (tab) => {
      if (typeof tab.id !== "number") return;
      const openedAt = tabTimes[String(tab.id)] ?? now();
      await syncTabGuard(tab, settings, openedAt);
    })
  );
}

async function getTabState(tabId) {
  const [settings, tabTimes] = await Promise.all([getSettings(), getTabTimes()]);
  const openedAt = tabTimes[String(tabId)] ?? now();
  const ageMs = now() - openedAt;
  const thresholdMs = settings.thresholdMinutes * 60 * 1000;

  return {
    ...settings,
    openedAt,
    ageMs,
    armed: settings.enabled && ageMs >= thresholdMs,
    remainingMs: Math.max(0, thresholdMs - ageMs)
  };
}

chrome.runtime.onInstalled.addListener(async () => {
  await setSettings(await getSettings());
  await ensureKnownTabs();
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
  await syncAllTabs();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureKnownTabs();
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
  await syncAllTabs();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    syncAllTabs();
  }
});

chrome.tabs.onCreated.addListener((tab) => {
  if (typeof tab.id === "number") {
    rememberTab(tab.id);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  forgetTab(tabId);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete") {
    const tabTimes = await getTabTimes();
    const openedAt = tabTimes[String(tabId)] ?? now();
    await rememberTab(tabId, openedAt);
    await syncTabGuard(tab, await getSettings(), openedAt);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (message?.type === "NEVERCLOSE_GET_STATE") {
      const tabId = message.tabId ?? sender.tab?.id;
      if (typeof tabId !== "number") {
        sendResponse({ ok: false, error: "missing tab id" });
        return;
      }

      sendResponse({ ok: true, state: await getTabState(tabId) });
      return;
    }

    if (message?.type === "NEVERCLOSE_SET_SETTINGS") {
      const thresholdMinutes = Math.max(
        1,
        Math.min(1440, Math.round(Number(message.thresholdMinutes) || DEFAULT_THRESHOLD_MINUTES))
      );
      const enabled = Boolean(message.enabled);

      await setSettings({ thresholdMinutes, enabled });
      await syncAllTabs();
      sendResponse({ ok: true, settings: await getSettings() });
      return;
    }

    sendResponse({ ok: false, error: "unknown message" });
  })();

  return true;
});
