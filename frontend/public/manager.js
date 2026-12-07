const managerUser = JSON.parse(localStorage.getItem("bubu-session-user") || "null");
const managerSuffix = managerUser ? `:${managerUser.id}` : ":guest";
const stateKey = `mochi-pet-state-v1${managerSuffix}`;
const tasksKey = `bubu-work-tasks-v1${managerSuffix}`;
const eventsKey = `bubu-events-v1${managerSuffix}`;
const historyKey = `bubu-reminder-history-v1${managerSuffix}`;
const runEnabledKey = `bubu-pet-run-enabled-v1${managerSuffix}`;
const runIntervalKey = `bubu-pet-run-interval-v1${managerSuffix}`;
const soundEnabledKey = `bubu-reminder-sound-enabled-v1${managerSuffix}`;
const soundTypeKey = `bubu-reminder-sound-type-v1${managerSuffix}`;
const getState = () => JSON.parse(localStorage.getItem(stateKey) || '{"logs":[]}');
const getTasks = () => JSON.parse(localStorage.getItem(tasksKey) || "[]");
const getEvents = () => JSON.parse(localStorage.getItem(eventsKey) || "[]");
const getHistory = () => JSON.parse(localStorage.getItem(historyKey) || "[]");
const todayISO = () => new Date().toISOString().slice(0, 10);
const escapeHTML = (value) => String(value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
const formatDate = (value) => new Date(`${value}T00:00:00`).toLocaleDateString("zh-CN", { month: "short", day: "numeric" });
const saveTasks = (items) => localStorage.setItem(tasksKey, JSON.stringify(items));
const saveEvents = (items) => localStorage.setItem(eventsKey, JSON.stringify(items));

function closeAndResetDialog(dialog) {
  dialog.querySelector("form")?.reset();
  dialog.close();
}

document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.querySelectorAll("[data-dialog-close]").forEach((button) => {
    button.addEventListener("click", () => closeAndResetDialog(dialog));
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeAndResetDialog(dialog);
  });
});

function renderWork() {
  const tasks = getTasks().sort((a, b) => Number(a.done) - Number(b.done) || a.date.localeCompare(b.date));
  const today = todayISO();
  const todayTasks = tasks.filter((task) => task.date === today);
  const done = todayTasks.filter((task) => task.done).length;
  $("#taskProgress").textContent = `${done}/${todayTasks.length}`;
  $("#taskList").innerHTML = tasks.map((task) => `<div class="task-row ${task.done ? "done" : ""}">
    <input class="task-check" type="checkbox" data-task-id="${task.id}" ${task.done ? "checked" : ""} aria-label="完成任务">
    <div class="task-main"><strong>${escapeHTML(task.title)}</strong><div class="task-meta"><span class="priority ${task.priority}">${task.priority === "high" ? "重要" : task.priority === "low" ? "不紧急" : "普通"}</span><span>${task.date === today ? "今天" : formatDate(task.date)}</span></div></div>
    <button class="row-delete" data-delete-task="${task.id}" title="删除任务">×</button></div>`).join("");
  $("#taskEmpty").classList.toggle("visible", tasks.length === 0);

  const events = getEvents().filter((item) => item.date >= today).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  $("#eventList").innerHTML = events.map((item) => `<div class="event-row"><time class="event-time">${escapeHTML(item.time)}</time><div class="event-main"><strong>${escapeHTML(item.title)}</strong><div class="event-meta"><span>${item.date === today ? "今天" : formatDate(item.date)}</span>${item.note ? `<span>${escapeHTML(item.note)}</span>` : ""}</div></div><button class="row-delete" data-delete-event="${item.id}" title="删除提醒">×</button></div>`).join("");
  $("#eventEmpty").classList.toggle("visible", events.length === 0);
}

function historyKind(item) {
  if (item.kind) return item.kind;
  if (item.reminderId?.startsWith("report-")) return "report";
  if (item.reminderId?.startsWith("break-")) return "break";
  if (item.reminderId?.startsWith("test-")) return "test";
  return "event";
}

function historyKindLabel(kind) {
  return ({ event: "事件", report: "日报", break: "久坐", test: "测试" })[kind] || "提醒";
}

function renderHistory() {
  const start = $("#historyStart").value;
  const end = $("#historyEnd").value;
  const type = $("#historyType").value;
  const startAt = start ? new Date(`${start}T00:00:00`).getTime() : -Infinity;
  const endAt = end ? new Date(`${end}T23:59:59.999`).getTime() : Infinity;
  const history = getHistory().filter((item) => {
    const kind = historyKind(item);
    return item.firedAt >= startAt && item.firedAt <= endAt && (type === "all" || kind === type);
  }).sort((a, b) => b.firedAt - a.firedAt);
  $("#historyList").innerHTML = history.map((item) => `<div class="history-row ${item.readAt ? "read" : ""}"><i class="history-dot"></i><div class="history-main"><strong>${escapeHTML(item.title)}</strong><p>${escapeHTML(item.body || "")}</p></div><time class="history-meta">${historyKindLabel(historyKind(item))} · ${new Date(item.firedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time></div>`).join("");
  $("#historyEmpty").classList.toggle("visible", history.length === 0);
}

function reportCopy() {
  const state = getState();
  const today = todayISO();
  const logs = (state.logs || []).filter((item) => new Date(item.time).toISOString().slice(0, 10) === today);
  const tasks = getTasks().filter((item) => item.date === today);
  const events = getEvents().filter((item) => item.date === today);
  const finished = tasks.filter((item) => item.done).length;
  return `今天完成 ${finished}/${tasks.length} 项工作任务，安排了 ${events.length} 个事件，和一二互动 ${logs.length} 次。${finished === tasks.length && tasks.length > 0 ? "今天的节奏很棒，布布也为你开心。" : "先完成最重要的一件事，布布会陪着你。"}`;
}

$("#makeReport").onclick = () => { $("#dailyCopy").textContent = reportCopy(); $("#reportDate").textContent = `刚刚生成 · ${new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`; };
$("#reportReminder").checked = localStorage.getItem("bubu-reminder-report") !== "false";
$("#breakReminder").checked = localStorage.getItem("bubu-reminder-break") === "true";
$("#runReminder").checked = localStorage.getItem(runEnabledKey) === "true";
$("#runInterval").value = localStorage.getItem(runIntervalKey) || "30";
$("#soundReminder").checked = localStorage.getItem(soundEnabledKey) !== "false";
$("#soundType").value = localStorage.getItem(soundTypeKey) || "clear";
$("#soundType").disabled = !$("#soundReminder").checked;
$("#reportReminder").onchange = (event) => { localStorage.setItem("bubu-reminder-report", event.target.checked); document.dispatchEvent(new CustomEvent("bubu:reminders-changed")); };
$("#breakReminder").onchange = (event) => { localStorage.setItem("bubu-reminder-break", event.target.checked); document.dispatchEvent(new CustomEvent("bubu:reminders-changed")); };
$("#runReminder").onchange = (event) => { localStorage.setItem(runEnabledKey, event.target.checked ? "true" : "false"); document.dispatchEvent(new CustomEvent("bubu:pet-run-settings-changed")); };
$("#runInterval").onchange = (event) => { localStorage.setItem(runIntervalKey, event.target.value); document.dispatchEvent(new CustomEvent("bubu:pet-run-settings-changed")); };
$("#soundReminder").onchange = (event) => { localStorage.setItem(soundEnabledKey, event.target.checked ? "true" : "false"); $("#soundType").disabled = !event.target.checked; document.dispatchEvent(new CustomEvent("bubu:reminders-changed")); };
$("#soundType").onchange = (event) => { localStorage.setItem(soundTypeKey, event.target.value); document.dispatchEvent(new CustomEvent("bubu:reminders-changed")); };

$("#taskDate").value = todayISO();
$("#eventDate").value = todayISO();
$("#eventTime").value = "09:00";
$("#openTask").onclick = () => { $("#taskForm").reset(); $("#taskDate").value = todayISO(); $("#taskDialog").showModal(); };
$("#openEvent").onclick = () => { $("#eventForm").reset(); $("#eventDate").value = todayISO(); $("#eventTime").value = "09:00"; $("#eventDialog").showModal(); };
$("#taskForm").addEventListener("submit", (event) => { event.preventDefault(); const tasks = getTasks(); tasks.push({ id: Date.now().toString(), title: $("#taskTitle").value.trim(), date: $("#taskDate").value, priority: $("#taskPriority").value, done: false }); saveTasks(tasks); renderWork(); $("#taskDialog").close(); });
$("#eventForm").addEventListener("submit", (event) => { event.preventDefault(); const events = getEvents(); events.push({ id: Date.now().toString(), title: $("#eventTitle").value.trim(), date: $("#eventDate").value, time: $("#eventTime").value, note: $("#eventNote").value.trim() }); saveEvents(events); renderWork(); $("#eventDialog").close(); document.dispatchEvent(new CustomEvent("bubu:reminders-changed")); });
$("#taskList").addEventListener("change", (event) => { if (!event.target.matches("[data-task-id]")) return; const tasks = getTasks(); const task = tasks.find((item) => item.id === event.target.dataset.taskId); if (task) task.done = event.target.checked; saveTasks(tasks); renderWork(); });
document.addEventListener("click", (event) => { const taskID = event.target.dataset.deleteTask; const eventID = event.target.dataset.deleteEvent; if (taskID) saveTasks(getTasks().filter((item) => item.id !== taskID)); if (eventID) { saveEvents(getEvents().filter((item) => item.id !== eventID)); document.dispatchEvent(new CustomEvent("bubu:reminders-changed")); } if (taskID || eventID) renderWork(); });
$("#historyFilter").addEventListener("submit", (event) => { event.preventDefault(); renderHistory(); });
$("#resetHistoryFilter").addEventListener("click", () => { $("#historyFilter").reset(); renderHistory(); });
document.addEventListener("bubu:reminder-history-changed", renderHistory);
window.addEventListener("storage", (event) => {
  if (event.key === eventsKey || event.key === "bubu-events-v1:guest") renderWork();
});
// Wails uses separate webviews on some platforms, where storage events are not
// forwarded between windows. A light refresh keeps pet-created reminders visible.
setInterval(renderWork, 2000);
renderHistory();
renderWork();
