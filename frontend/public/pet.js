const getActiveUser = () => {
  try { return JSON.parse(localStorage.getItem("bubu-session-user") || "null"); }
  catch { return null; }
};
const getUserSuffix = () => {
  const user = getActiveUser();
  return user ? `:${user.id}` : ":guest";
};
const stateKey = () => `mochi-pet-state-v1${getUserSuffix()}`;
const eventsKey = () => `bubu-events-v1${getUserSuffix()}`;

// Pet and manager windows can be opened at different times. Preserve reminders
// created before login by copying guest entries into the logged-in account.
function migrateGuestEvents() {
  const user = getActiveUser();
  if (!user) return;
  try {
    const guestEvents = JSON.parse(localStorage.getItem("bubu-events-v1:guest") || "[]");
    if (!guestEvents.length) return;
    const accountKey = `bubu-events-v1:${user.id}`;
    const accountEvents = JSON.parse(localStorage.getItem(accountKey) || "[]");
    const knownIDs = new Set(accountEvents.map((item) => item.id));
    const merged = [...accountEvents, ...guestEvents.filter((item) => !knownIDs.has(item.id))];
    if (merged.length !== accountEvents.length) localStorage.setItem(accountKey, JSON.stringify(merged));
  } catch {
    // Ignore malformed local data and keep the pet usable.
  }
}

let lastSessionID = getActiveUser()?.id || "";
migrateGuestEvents();
setInterval(() => {
  const sessionID = getActiveUser()?.id || "";
  if (sessionID !== lastSessionID) {
    lastSessionID = sessionID;
    migrateGuestEvents();
  }
}, 1000);
const actions = {
  play: ["和你玩最开心了！", "再来一次嘛！"],
  feed: ["好吃！谢谢你～", "能量补充完毕！"],
  pet: ["呼噜呼噜……", "今天也很喜欢你。"],
  rest: ["那我先眯一会儿。", "晚点见，记得叫我哦。"],
};
const delta = {
  play: { joy: 6, energy: -4, bond: 2 },
  feed: { energy: 8, joy: 2, bond: 1 },
  pet: { joy: 3, bond: 5 },
  rest: { energy: 12, joy: -1 },
};
const $ = (selector) => document.querySelector(selector);
const read = () => {
  try { return JSON.parse(localStorage.getItem(stateKey())) || { energy: 72, joy: 86, bond: 41, logs: [] }; }
  catch { return { energy: 72, joy: 86, bond: 41, logs: [] }; }
};
const write = (state) => localStorage.setItem(stateKey(), JSON.stringify(state));
const quickDialog = $("#quickReminderDialog");
const bearMotion = $("#bearMotion");
const petStage = $("#petStage");
const bearPerspective = $("#bearPerspective");
const petEffects = $("#petEffects");
const bearCanvas = $("#bearCanvas");
const bearContext = bearCanvas.getContext("2d");
bearContext.imageSmoothingEnabled = true;
bearContext.imageSmoothingQuality = "high";
const actionAnimations = {
  play: { duration: 1620, mood: "玩耍中" },
  feed: { duration: 2650, mood: "吃东西中" },
  pet: { duration: 875, mood: "被摸摸中" },
};
let motionTimer;
let effectsTimer;
let isSitting = false;
let animationManifest;
let animationRequest;
let animationToken = 0;
let runMotionRequest;
let runMotionToken = 0;
let hoverPetCooldownUntil = 0;
let pointerOverBear = false;
const animationImages = new Map();

async function loadBearAnimations() {
  animationManifest = await fetch("/assets/bear_animation_v2/animation.json").then((response) => response.json());
  const runSequence = await fetch("/assets/bear_run_v1/run.json").then((response) => response.json());
  animationManifest.sequences.run = runSequence;
  const petSequence = await fetch("/assets/bear_pet_v1/animation.json").then((response) => response.json());
  animationManifest.sequences.pet = petSequence;
  const playSequenceManifest = await fetch("/assets/bear_play_v2/animation.json").then((response) => response.json());
  animationManifest.sequences.play = playSequenceManifest;
  await Promise.all(Object.entries(animationManifest.sequences).map(([name, sequence]) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => { animationImages.set(name, image); resolve(); };
    image.onerror = reject;
    image.src = sequence.file;
  })));
  playSequence("idle");
}

function drawBearFrame(name, frame) {
  const sequence = animationManifest?.sequences[name];
  const image = animationImages.get(name);
  if (!sequence || !image) return;
  const width = animationManifest.frameWidth;
  const height = animationManifest.frameHeight;
  bearContext.clearRect(0, 0, bearCanvas.width, bearCanvas.height);
  bearContext.drawImage(image, frame * width, 0, width, height, 0, 0, bearCanvas.width, bearCanvas.height);
}

function playSequence(name, onComplete) {
  const sequence = animationManifest?.sequences[name];
  if (!sequence) return;
  cancelAnimationFrame(animationRequest);
  const token = ++animationToken;
  const frameDuration = 1000 / sequence.fps;
  let startedAt;
  const animate = (timestamp) => {
    if (token !== animationToken) return;
    startedAt ??= timestamp;
    const elapsedFrames = Math.floor((timestamp - startedAt) / frameDuration);
    if (!sequence.loop && elapsedFrames >= sequence.frames) {
      drawBearFrame(name, sequence.frames - 1);
      onComplete?.();
      return;
    }
    drawBearFrame(name, elapsedFrames % sequence.frames);
    animationRequest = requestAnimationFrame(animate);
  };
  animationRequest = requestAnimationFrame(animate);
}

loadBearAnimations().catch((error) => console.error("加载小熊动画失败", error));

function applyPose() {
  $("#petMood").textContent = isSitting ? "坐着陪你" : "站立中";
}

function restoreIdleBear() {
  petStage.classList.remove("action-play", "action-feed");
  bearMotion.classList.remove("playing", "feeding", "being-petted");
  applyPose();
  playSequence(isSitting ? "sitting" : "idle");
}

function addEffect(className, content, delay = 0) {
  const effect = document.createElement("span");
  effect.className = `pet-effect ${className}`;
  effect.textContent = content;
  effect.style.animationDelay = `${delay}ms`;
  petEffects.appendChild(effect);
  effect.addEventListener("animationend", () => effect.remove(), { once: true });
}

function playDepthEffects(type) {
  clearTimeout(effectsTimer);
  petEffects.replaceChildren();
  petStage.classList.remove("action-play", "action-feed");
  void petStage.offsetWidth;
  petStage.classList.add(`action-${type}`);
  if (type === "play") {
    [["♪", "note-one", 0], ["♫", "note-two", 170], ["✦", "spark-one", 320], ["·", "spark-two", 480]]
      .forEach(([text, className, delay]) => addEffect(className, text, delay));
  }
  if (type === "feed") {
    addEffect("food-bite", "●");
    addEffect("food-heart", "♥", 630);
  }
  effectsTimer = setTimeout(() => petStage.classList.remove(`action-${type}`), (actionAnimations[type]?.duration || 1500) + 300);
}

function playRigAnimation(type) {
  const animation = actionAnimations[type];
  if (!animation) return false;
  clearTimeout(motionTimer);
  bearMotion.classList.remove("happy", "resting", "playing", "feeding", "being-petted");
  void bearMotion.offsetWidth;
  bearMotion.classList.add(type === "play" ? "playing" : type === "feed" ? "feeding" : "being-petted");
  playDepthEffects(type);
  $("#petMood").textContent = animation.mood;
  playSequence(type, restoreIdleBear);
  return true;
}

document.addEventListener("bubu:pet-run-start", (event) => {
  if (!animationManifest) return;
  bearMotion.classList.remove("happy", "resting", "playing", "feeding");
  bearMotion.classList.add("running");
  cancelAnimationFrame(runMotionRequest);
  const token = ++runMotionToken;
  const initialDirection = event.detail?.direction === "left" ? -1 : 1;
  const duration = Number(event.detail?.duration) || 3000;
  const persistent = event.detail?.persistent === true;
  let startedAt;
  const moveInsideWindow = (timestamp) => {
    if (token !== runMotionToken) return;
    startedAt ??= timestamp;
    const elapsed = timestamp - startedAt;
    const progress = persistent ? (elapsed % duration) / duration : Math.min(1, elapsed / duration);
    const travel = Math.sin(progress * Math.PI * 2) * 34 * initialDirection;
    const velocity = Math.cos(progress * Math.PI * 2) * initialDirection;
    bearPerspective.style.setProperty("--run-x", `${travel.toFixed(2)}px`);
    bearMotion.classList.toggle("run-left", velocity < 0);
    if (persistent || progress < 1) runMotionRequest = requestAnimationFrame(moveInsideWindow);
  };
  runMotionRequest = requestAnimationFrame(moveInsideWindow);
  $("#petMood").textContent = "奔跑中";
  $("#petBubble").textContent = event.detail?.reminder ? "有新的提醒，记得看一下哦！" : "我去跑一小圈！";
  playSequence("run");
});
document.addEventListener("bubu:pet-run-stop", () => {
  runMotionToken++;
  cancelAnimationFrame(runMotionRequest);
  bearPerspective.style.removeProperty("--run-x");
  bearMotion.classList.remove("running", "run-left");
  applyPose();
  playSequence(isSitting ? "sitting" : "idle");
  // Pointer events do not re-fire when the bear moves underneath a stationary
  // cursor. Re-check once after a run so hover feedback remains available.
  if (pointerOverBear) {
    window.setTimeout(() => triggerHoverPet(), 80);
  }
});

function toggleBearPose() {
  if (bearMotion.classList.contains("playing") || bearMotion.classList.contains("feeding")) return;
  document.dispatchEvent(new CustomEvent("bubu:pet-interaction"));
  bearMotion.classList.remove("resting");
  isSitting = !isSitting;
  applyPose();
  $("#petBubble").textContent = isSitting ? "我坐下来陪你一会儿。" : "站好啦，我们继续加油！";
  playSequence(isSitting ? "sit" : "stand", () => playSequence(isSitting ? "sitting" : "idle"));
}
bearMotion.addEventListener("click", toggleBearPose);
bearMotion.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggleBearPose(); }
});

petStage.addEventListener("pointermove", (event) => {
  if (petStage.classList.contains("action-play") || petStage.classList.contains("action-feed")) return;
  const bounds = petStage.getBoundingClientRect();
  const x = Math.max(-1, Math.min(1, ((event.clientX - bounds.left) / bounds.width - .5) * 2));
  const y = Math.max(-1, Math.min(1, ((event.clientY - bounds.top) / bounds.height - .5) * 2));
  bearPerspective.style.setProperty("--look-x", `${(x * 3.2).toFixed(2)}deg`);
  bearPerspective.style.setProperty("--look-y", `${(-y * 2.2).toFixed(2)}deg`);
  bearPerspective.style.setProperty("--shift-x", `${(x * 3).toFixed(1)}px`);
});
petStage.addEventListener("pointerleave", () => {
  bearPerspective.style.removeProperty("--look-x");
  bearPerspective.style.removeProperty("--look-y");
  bearPerspective.style.removeProperty("--shift-x");
});

function setPetMotion(name, duration, mood) {
  clearTimeout(motionTimer);
  bearMotion.classList.remove("happy", "resting", "playing", "feeding");
  void bearMotion.offsetWidth;
  if (name) bearMotion.classList.add(name);
  if (name === "resting") {
    isSitting = true;
    playSequence("sit", () => playSequence("sitting"));
  }
  $("#petMood").textContent = mood || "陪伴中";
  if (!duration) return;
  motionTimer = setTimeout(() => {
    bearMotion.classList.remove(name);
    if (name !== "resting") {
      applyPose();
      playSequence(isSitting ? "sitting" : "idle");
    }
  }, duration);
}

function localDateValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function localTimeValue(date) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function setQuickReminderTime(minutes = 30) {
  const target = new Date(Date.now() + minutes * 60000);
  target.setSeconds(0, 0);
  $("#quickReminderDate").value = localDateValue(target);
  $("#quickReminderTime").value = localTimeValue(target);
  document.querySelectorAll("[data-reminder-minutes]").forEach((button) => button.classList.toggle("active", Number(button.dataset.reminderMinutes) === minutes));
}

function closeQuickReminder() {
  $("#quickReminderForm").reset();
  setQuickReminderTime(30);
  quickDialog.close();
}

function interact(type) {
  document.dispatchEvent(new CustomEvent("bubu:pet-interaction"));
  const state = read();
  Object.entries(delta[type]).forEach(([name, value]) => {
    state[name] = Math.max(0, Math.min(100, (state[name] || 0) + value));
  });
  state.logs ||= [];
  const labels = { play: "玩了一会儿", feed: "吃了点心", pet: "亲近了一下", rest: "休息了一会儿" };
  const icons = { play: "◌", feed: "◒", pet: "♡", rest: "☾" };
  state.logs.unshift({ type: "interaction", icon: icons[type], title: `和一二${labels[type]}`, body: "来自桌面宠物窗口的互动。", time: Date.now() });
  write(state);
  $("#petBubble").textContent = actions[type][Math.floor(Math.random() * actions[type].length)];
  if (playRigAnimation(type)) return;
  if (type === "rest") setPetMotion("resting", 7000, "休息中");
  else setPetMotion("happy", 2100, "开心");
}

document.querySelectorAll("[data-action]").forEach((button) => button.addEventListener("click", () => interact(button.dataset.action)));

function triggerHoverPet() {
  if (Date.now() < hoverPetCooldownUntil) return;
  if (bearMotion.classList.contains("running") || bearMotion.classList.contains("playing") || bearMotion.classList.contains("feeding") || bearMotion.classList.contains("being-petted")) return;
  hoverPetCooldownUntil = Date.now() + 1200;
  playRigAnimation("pet");
}

// Hovering over the bear plays one complete “摸摸” animation. It does not
// create a log entry or change stats, and a short cooldown prevents repeated
// triggers while the pointer remains over the character. `pointerOverBear`
// handles the case where the bear moves under a stationary cursor.
bearMotion.addEventListener("pointerenter", () => {
  pointerOverBear = true;
  triggerHoverPet();
});
bearMotion.addEventListener("pointerleave", () => { pointerOverBear = false; });
$("#openQuickReminder").addEventListener("click", () => {
  $("#quickReminderForm").reset();
  setQuickReminderTime(30);
  quickDialog.showModal();
  setTimeout(() => $("#quickReminderTitle").focus(), 0);
});
document.querySelectorAll("[data-reminder-minutes]").forEach((button) => button.addEventListener("click", () => setQuickReminderTime(Number(button.dataset.reminderMinutes))));
[$("#quickReminderDate"), $("#quickReminderTime")].forEach((input) => input.addEventListener("change", () => {
  $("#quickReminderTime").setCustomValidity("");
  document.querySelectorAll("[data-reminder-minutes]").forEach((button) => button.classList.remove("active"));
}));
$("#closeQuickReminder").addEventListener("click", closeQuickReminder);
$("#cancelQuickReminder").addEventListener("click", closeQuickReminder);
quickDialog.addEventListener("cancel", (event) => { event.preventDefault(); closeQuickReminder(); });
$("#quickReminderForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const scheduledAt = new Date(`${$("#quickReminderDate").value}T${$("#quickReminderTime").value}:00`).getTime();
  if (!Number.isFinite(scheduledAt) || scheduledAt <= Date.now()) {
    $("#quickReminderTime").setCustomValidity("请选择未来的提醒时间");
    $("#quickReminderTime").reportValidity();
    return;
  }
  $("#quickReminderTime").setCustomValidity("");
  migrateGuestEvents();
  const eventStorageKey = eventsKey();
  const events = JSON.parse(localStorage.getItem(eventStorageKey) || "[]");
  events.push({ id: Date.now().toString(), title: $("#quickReminderTitle").value.trim(), date: $("#quickReminderDate").value, time: $("#quickReminderTime").value, note: $("#quickReminderNote").value.trim() });
  localStorage.setItem(eventStorageKey, JSON.stringify(events));
  document.dispatchEvent(new CustomEvent("bubu:reminders-changed"));
  $("#petBubble").textContent = "记住啦，到时间我叫你。";
  setPetMotion("happy", 2100, "开心");
  closeQuickReminder();
});
setInterval(() => {
  if ($("#reminder").classList.contains("unread")) return;
  const state = read();
  const today = new Date().toDateString();
  const hasNote = (state.logs || []).some((item) => item.type === "note" && new Date(item.time).toDateString() === today);
  $("#reminderText").textContent = hasNote ? "今日陪伴已记录，做得很好" : "今天还没有写日报";
}, 1000);
