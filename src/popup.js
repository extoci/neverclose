const enabledInput = document.querySelector("#enabledInput");
const thresholdInput = document.querySelector("#thresholdInput");
const minusButton = document.querySelector("#minusButton");
const plusButton = document.querySelector("#plusButton");
const stateLabel = document.querySelector("#stateLabel");
const ageLabel = document.querySelector("#ageLabel");
const remainingLabel = document.querySelector("#remainingLabel");
const meterFill = document.querySelector("#meterFill");

let activeTabId = null;
let state = null;
let saveTimer = null;

function minutes(ms) {
  return Math.max(0, Math.floor(ms / 60000));
}

function labelDuration(ms) {
  const mins = minutes(ms);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

async function send(message) {
  return chrome.runtime.sendMessage(message);
}

async function loadState() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id ?? null;

  if (typeof activeTabId !== "number") return;

  const response = await send({ type: "NEVERCLOSE_GET_STATE", tabId: activeTabId });
  if (response?.ok) {
    state = response.state;
    render();
  }
}

function render() {
  if (!state) return;

  enabledInput.checked = state.enabled;
  thresholdInput.value = state.thresholdMinutes;

  const thresholdMs = state.thresholdMinutes * 60 * 1000;
  const progress = Math.min(100, Math.round((state.ageMs / thresholdMs) * 100));
  meterFill.style.width = `${progress}%`;
  meterFill.classList.toggle("isArmed", state.armed);

  ageLabel.textContent = `${labelDuration(state.ageMs)} open`;

  if (!state.enabled) {
    stateLabel.textContent = "paused";
    remainingLabel.textContent = `${state.thresholdMinutes}m threshold`;
  } else if (state.armed) {
    stateLabel.textContent = "confirmation armed";
    remainingLabel.textContent = "will ask on close";
  } else {
    stateLabel.textContent = "quiet for now";
    remainingLabel.textContent = `${labelDuration(state.remainingMs)} left`;
  }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 160);
}

async function save() {
  const thresholdMinutes = Number(thresholdInput.value);
  const response = await send({
    type: "NEVERCLOSE_SET_SETTINGS",
    enabled: enabledInput.checked,
    thresholdMinutes
  });

  if (response?.ok) {
    await loadState();
  }
}

function nudge(delta) {
  const current = Number(thresholdInput.value || 30);
  thresholdInput.value = Math.max(1, Math.min(1440, current + delta));
  scheduleSave();
}

enabledInput.addEventListener("change", save);
thresholdInput.addEventListener("input", scheduleSave);
minusButton.addEventListener("click", () => nudge(-1));
plusButton.addEventListener("click", () => nudge(1));

loadState();
setInterval(loadState, 1000);
