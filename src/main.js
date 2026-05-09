import { layoutWithLines, prepareWithSegments } from "@chenglou/pretext";
import "./styles.css";

const timeNode = document.querySelector("#time");
const digitNodes = Array.from(document.querySelectorAll('[data-role="digit"]'));
const dateNode = document.querySelector("#date");
const zoneNode = document.querySelector("#timezone");
const prevGhost = document.querySelector("#ghost-prev");
const nextGhost = document.querySelector("#ghost-next");
const canvas = document.querySelector("#pretext-canvas");
const ctx = canvas.getContext("2d");
const settingsOpen = document.querySelector("#settings-open");
const settingsClose = document.querySelector("#settings-close");
const settingsPanel = document.querySelector("#settings-panel");
const maximsInput = document.querySelector("#maxims-input");
const maximsSave = document.querySelector("#maxims-save");
const maximsReset = document.querySelector("#maxims-reset");
const fullscreenToggle = document.querySelector("#fullscreen-toggle");
const cloudNodes = Array.from({ length: 6 }, (_, index) => document.querySelector(`#cloud-${index}`));

const STORAGE_KEY = "pretext-time-typography:maxims";

const timeFormatter = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "long",
});

const defaultMaxims = [
  "日拱一卒 功不唐捐",
  "念念不忘 必有回响",
  "心有猛虎 细嗅蔷薇",
  "静水流深 光而不耀",
  "行稳致远 进而有为",
  "但行好事 莫问前程",
  "知不足而奋进 望远山而前行",
  "把时间铺成路 把热爱走成光",
];

let maxims = loadMaxims();
let preparedType = prepareMaxims(maxims);
let cachedLines = [];
let cachedLineHeight = 30;
let cachedSize = { width: 0, height: 0, dpr: 1, layoutWidth: 0 };
let displayedTime = Date.now();
let lastRenderedTime = "";
let isRewinding = false;
let rewindAnchorTime = 0;
let lastFrameTime = 0;

function loadMaxims() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return defaultMaxims;
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return defaultMaxims;
    const cleaned = parsed.map((line) => String(line).trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned : defaultMaxims;
  } catch {
    return defaultMaxims;
  }
}

function saveMaxims(nextMaxims) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextMaxims));
}

function prepareMaxims(lines) {
  const phrase = lines.join(" / ");
  return prepareWithSegments(phrase.repeat(10), "900 18px Inter", {
    whiteSpace: "normal",
  });
}

function formatTime(date) {
  return timeFormatter.format(date).replaceAll("/", ".");
}

function getTimeParts(date) {
  return formatTime(date).replaceAll(":", "").split("");
}

function updateCloudText() {
  cloudNodes.forEach((node, index) => {
    node.textContent = maxims[index % maxims.length];
  });
}

function updatePretextLayout() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  const lineHeight = Math.max(25, Math.min(38, width * 0.025));
  const layoutWidth = Math.max(280, width * 0.86);
  const sizeChanged =
    cachedSize.width !== width ||
    cachedSize.height !== height ||
    cachedSize.dpr !== dpr ||
    cachedSize.layoutWidth !== layoutWidth;

  if (sizeChanged) {
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    cachedSize = { width, height, dpr, layoutWidth };
  }

  cachedLineHeight = lineHeight;
  cachedLines = layoutWithLines(preparedType, layoutWidth, lineHeight).lines.slice(0, 18);
}

function paintPretextField(frameTime = 0) {
  const { width, height, dpr } = cachedSize;
  if (!width || !height) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.font = "900 18px Inter";
  ctx.textBaseline = "middle";

  const phase = frameTime * 0.001;
  const centerY = height / 2;
  const startY = centerY - cachedLineHeight * cachedLines.length * 0.5;

  cachedLines.forEach((line, index) => {
    const y = startY + index * cachedLineHeight;
    const wave = Math.sin(index * 0.72 + phase) * 42;
    const avoidTime = Math.max(0, 1 - Math.abs(y - centerY) / 150);
    const x = (width - line.width) / 2 + wave + avoidTime * (index % 2 ? 180 : -180);
    const hue = index % 3 === 0 ? "67, 244, 255" : index % 3 === 1 ? "215, 255, 63" : "255, 79, 139";

    ctx.fillStyle = `rgba(${hue}, ${0.1 + avoidTime * 0.08})`;
    ctx.fillText(line.text, x, y);
  });
}

function flipDigit(node, nextValue, delay = 0) {
  if (node.textContent === nextValue) return;
  node.classList.remove("unit-flip");
  node.textContent = nextValue;
  node.setAttribute("data-value", nextValue);
  node.style.setProperty("--flip-delay", `${delay}ms`);
  window.requestAnimationFrame(() => node.classList.add("unit-flip"));
}

function renderTime(date) {
  const text = formatTime(date);
  if (text === lastRenderedTime) return;

  const previous = lastRenderedTime.replaceAll(":", "");
  const nextParts = getTimeParts(date);
  const changed = nextParts
    .map((value, index) => ({ value, index }))
    .filter(({ value, index }) => previous[index] !== value);

  changed
    .sort((a, b) => b.index - a.index)
    .forEach(({ value, index }, order) => {
      flipDigit(digitNodes[index], value, order * 70);
    });

  lastRenderedTime = text;
  timeNode.setAttribute("aria-label", `当前时间 ${text}`);
}

function updateClockFrame(frameTime) {
  const nowMs = Date.now();
  const delta = Math.min(64, Math.max(0, frameTime - lastFrameTime || 16));
  lastFrameTime = frameTime;

  if (isRewinding) {
    displayedTime = rewindAnchorTime;
  } else {
    const distance = nowMs - displayedTime;
    displayedTime += distance * Math.min(1, delta / 240);
    if (Math.abs(distance) < 24) displayedTime = nowMs;
  }

  const displayDate = new Date(displayedTime);
  const now = new Date();
  const prev = new Date(now.getTime() - 1000);
  const next = new Date(now.getTime() + 1000);

  renderTime(displayDate);
  prevGhost.textContent = formatTime(prev);
  nextGhost.textContent = formatTime(next);
  dateNode.textContent = dateFormatter.format(now);
  zoneNode.textContent = Intl.DateTimeFormat().resolvedOptions().timeZone || "Local Time";

  document.documentElement.style.setProperty("--seconds", now.getSeconds());
}

function animatePretext(frameTime) {
  updateClockFrame(frameTime);
  paintPretextField(frameTime);
  window.requestAnimationFrame(animatePretext);
}

function startRewind(event) {
  if (event.button !== undefined && event.button !== 0) return;
  isRewinding = true;
  rewindAnchorTime = Date.now() - 30000;
  timeNode.classList.add("is-rewinding");
  timeNode.setPointerCapture?.(event.pointerId);
}

function stopRewind(event) {
  if (!isRewinding) return;
  isRewinding = false;
  timeNode.classList.remove("is-rewinding");
  if (event.pointerId !== undefined) timeNode.releasePointerCapture?.(event.pointerId);
}

function openSettings() {
  maximsInput.value = maxims.join("\n");
  settingsPanel.classList.add("is-open");
  settingsPanel.setAttribute("aria-hidden", "false");
  maximsInput.focus();
}

function closeSettings() {
  settingsPanel.classList.remove("is-open");
  settingsPanel.setAttribute("aria-hidden", "true");
  settingsOpen.focus();
}

function applyMaxims(nextMaxims) {
  maxims = nextMaxims;
  saveMaxims(maxims);
  preparedType = prepareMaxims(maxims);
  updateCloudText();
  updatePretextLayout();
}

async function toggleFullscreen() {
  if (!document.fullscreenElement) {
    await document.documentElement.requestFullscreen?.();
  } else {
    await document.exitFullscreen?.();
  }
}

function syncFullscreenState() {
  const isFullscreen = Boolean(document.fullscreenElement);
  fullscreenToggle.classList.toggle("is-active", isFullscreen);
  fullscreenToggle.setAttribute("aria-label", isFullscreen ? "退出全屏" : "进入全屏");
}

settingsOpen.addEventListener("click", openSettings);
settingsClose.addEventListener("click", closeSettings);
fullscreenToggle.addEventListener("click", () => {
  toggleFullscreen().catch(() => {});
});
document.addEventListener("fullscreenchange", syncFullscreenState);
timeNode.addEventListener("pointerdown", startRewind);
timeNode.addEventListener("pointerup", stopRewind);
timeNode.addEventListener("pointercancel", stopRewind);
timeNode.addEventListener("lostpointercapture", stopRewind);
maximsSave.addEventListener("click", () => {
  const nextMaxims = maximsInput.value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  applyMaxims(nextMaxims.length > 0 ? nextMaxims : defaultMaxims);
  closeSettings();
});
maximsReset.addEventListener("click", () => {
  maximsInput.value = defaultMaxims.join("\n");
  applyMaxims(defaultMaxims);
});
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && settingsPanel.classList.contains("is-open")) closeSettings();
});

updateCloudText();
updatePretextLayout();
displayedTime = Date.now();
renderTime(new Date(displayedTime));
window.requestAnimationFrame(animatePretext);
window.addEventListener("resize", updatePretextLayout);
