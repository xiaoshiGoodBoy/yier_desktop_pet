import { Events } from "@wailsio/runtime";
import { AppService } from "../bindings/desktop_pet";

type StoredEvent = { id: string; title: string; date: string; time: string; note?: string };
type NativeReminder = { id: string; title: string; body: string; at: number; repeatSeconds?: number; firedAt?: number; soundEnabled?: boolean; soundType?: string };
type ReminderHistory = { id: string; reminderId: string; title: string; body: string; kind: string; firedAt: number; readAt?: number };
type UnreadReminder = NativeReminder & { firedAt: number; historyId?: string };
type AICapabilities = { responses: boolean; searchTool?: string; citations: boolean; message: string; checkedAt: number };
type AIConfig = { displayName: string; baseUrl: string; apiKey: string; protocol: string; searchProvider: "tavily" | "model" | "off"; searchMode: "auto" | "always" | "off"; tavilyApiKey?: string; tavilyBaseUrl?: string; tavilyDepth?: string; tavilyMaxResults?: number; model: string; models: string[]; capabilities?: AICapabilities };
type ChatSource = { title: string; url: string };
type LocalChatMessage = { role: "user" | "assistant"; content: string; time: number; searched?: boolean; sources?: ChatSource[] };

function currentUserId(): string {
  return JSON.parse(localStorage.getItem("bubu-session-user") || "null")?.id || "guest";
}

function aiConfigKey(): string { return `bubu-ai-config-v1:${currentUserId()}`; }
function aiHistoryKey(): string { return `bubu-ai-chat-v1:${currentUserId()}`; }
function readAIConfig(): AIConfig | null {
  try {
    const config = JSON.parse(localStorage.getItem(aiConfigKey()) || "null");
    if (config && !config.searchMode) config.searchMode = config.webSearch === false ? "off" : "always";
    if (config && !config.searchProvider) config.searchProvider = "tavily";
    if (config && config.protocol === "responses" && !config.capabilities?.searchTool) {
      config.searchMode = config.searchMode || "always";
    }
    return config;
  } catch { return null; }
}
function aiConfigured(config = readAIConfig()): config is AIConfig {
  return Boolean(config?.baseUrl?.trim() && config?.apiKey?.trim() && config?.model?.trim());
}

const aiSettingsRequestKey = "bubu-open-ai-settings-request";

const aiSettingsDialog = document.getElementById("aiSettingsDialog") as HTMLDialogElement | null;
const aiSettingsForm = document.getElementById("aiSettingsForm") as HTMLFormElement | null;
if (aiSettingsDialog && aiSettingsForm) {
  const displayName = document.getElementById("aiDisplayName") as HTMLInputElement;
  const baseURL = document.getElementById("aiBaseURL") as HTMLInputElement;
  const apiKey = document.getElementById("aiAPIKey") as HTMLInputElement;
  const protocol = document.getElementById("aiProtocol") as HTMLSelectElement;
  const searchMode = document.getElementById("aiSearchMode") as HTMLSelectElement;
  const searchProvider = document.getElementById("aiSearchProvider") as HTMLSelectElement;
  const tavilyAPIKey = document.getElementById("tavilyAPIKey") as HTMLInputElement;
  const tavilyBaseURL = document.getElementById("tavilyBaseURL") as HTMLInputElement;
  const tavilyDepth = document.getElementById("tavilyDepth") as HTMLSelectElement;
  const tavilyMaxResults = document.getElementById("tavilyMaxResults") as HTMLSelectElement;
  const model = document.getElementById("aiModel") as HTMLSelectElement;
  const manualModel = document.getElementById("aiManualModel") as HTMLInputElement;
  const status = document.getElementById("aiSettingsStatus") as HTMLElement;
  const renderConfig = () => {
    const config = readAIConfig();
    displayName.value = config?.displayName || "我的 AI";
    baseURL.value = config?.baseUrl || "https://api.openai.com/v1";
    apiKey.value = config?.apiKey || "";
    protocol.value = config?.protocol || "responses";
    searchMode.value = config?.searchMode || "auto";
    searchProvider.value = config?.searchProvider || "tavily";
    tavilyAPIKey.value = config?.tavilyApiKey || "";
    tavilyBaseURL.value = config?.tavilyBaseUrl || "https://api.tavily.com";
    tavilyDepth.value = config?.tavilyDepth || "basic";
    tavilyMaxResults.value = String(config?.tavilyMaxResults || 5);
    const updateProviderUI = () => { (document.getElementById("tavilySettings") as HTMLElement).hidden = searchProvider.value !== "tavily"; (document.getElementById("modelSearchCapability") as HTMLElement).hidden = searchProvider.value !== "model"; };
    updateProviderUI();
    model.innerHTML = '<option value="">请先获取模型列表</option>';
    (config?.models || []).forEach((name) => model.add(new Option(name, name, false, name === config?.model)));
    manualModel.value = config?.models?.includes(config.model) ? "" : (config?.model || "");
    status.textContent = aiConfigured(config) ? `已配置：${config.displayName || config.model} / ${config.model}` : "尚未完成配置";
    const capability = document.getElementById("aiCapabilityStatus") as HTMLElement;
    capability.textContent = config?.capabilities?.message || "尚未检测";
    status.className = "ai-settings-status";
  };
  document.getElementById("openAISettings")?.addEventListener("click", () => { renderConfig(); aiSettingsDialog.showModal(); });
  const openRequestedSettings = () => {
    const requested = Number(localStorage.getItem(aiSettingsRequestKey) || "0");
    if (!requested || Date.now() - requested > 10000 || aiSettingsDialog.open) return;
    localStorage.removeItem(aiSettingsRequestKey);
    renderConfig(); aiSettingsDialog.showModal();
  };
  window.addEventListener("storage", (event) => { if (event.key === aiSettingsRequestKey) openRequestedSettings(); });
  window.setInterval(openRequestedSettings, 500);
  document.getElementById("fetchAIModels")?.addEventListener("click", async () => {
    status.textContent = "正在获取模型列表…"; status.className = "ai-settings-status";
    try {
      const result = await AppService.ListModels({ baseUrl: baseURL.value.trim(), apiKey: apiKey.value.trim() });
      model.innerHTML = '<option value="">请选择模型</option>';
      result.models.sort().forEach((name) => model.add(new Option(name, name)));
      status.textContent = `已获取 ${result.models.length} 个模型`;
    } catch (error) {
      status.textContent = String(error instanceof Error ? error.message : error); status.className = "ai-settings-status error";
    }
  });
  aiSettingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const selectedModel = manualModel.value.trim() || model.value;
    if (!baseURL.value.trim() || !apiKey.value.trim() || !selectedModel) {
      status.textContent = "请填写 API 地址、API Key，并选择或填写模型"; status.className = "ai-settings-status error"; return;
    }
    const models = Array.from(model.options).map((option) => option.value).filter(Boolean);
    const previous = readAIConfig();
    const keepCapabilities = previous?.baseUrl === baseURL.value.trim() && previous?.model === selectedModel ? previous.capabilities : undefined;
    const config: AIConfig = { displayName: displayName.value.trim() || selectedModel, baseUrl: baseURL.value.trim(), apiKey: apiKey.value.trim(), protocol: protocol.value, searchProvider: searchProvider.value as AIConfig["searchProvider"], searchMode: searchMode.value as AIConfig["searchMode"], tavilyApiKey: tavilyAPIKey.value.trim(), tavilyBaseUrl: tavilyBaseURL.value.trim(), tavilyDepth: tavilyDepth.value, tavilyMaxResults: Number(tavilyMaxResults.value), model: selectedModel, models, capabilities: keepCapabilities };
    localStorage.setItem(aiConfigKey(), JSON.stringify(config));
    status.textContent = `保存成功：${config.model}`; status.className = "ai-settings-status";
    window.setTimeout(() => aiSettingsDialog.close(), 450);
  });
  document.getElementById("clearAISettings")?.addEventListener("click", () => { localStorage.removeItem(aiConfigKey()); renderConfig(); });
  searchProvider.addEventListener("change", () => { (document.getElementById("tavilySettings") as HTMLElement).hidden = searchProvider.value !== "tavily"; (document.getElementById("modelSearchCapability") as HTMLElement).hidden = searchProvider.value !== "model"; });
  document.getElementById("testTavily")?.addEventListener("click", async () => {
    const node = document.getElementById("tavilyStatus") as HTMLElement; node.textContent = "测试中…";
    try { const result = await AppService.TestTavily({ apiKey: tavilyAPIKey.value.trim(), baseUrl: tavilyBaseURL.value.trim(), depth: tavilyDepth.value, maxResults: Number(tavilyMaxResults.value) }); node.textContent = `✓ ${result.message}`; }
    catch (error) { node.textContent = String(error instanceof Error ? error.message : error); }
  });
  document.getElementById("detectAISearch")?.addEventListener("click", async () => {
    const selectedModel = manualModel.value.trim() || model.value;
    const capability = document.getElementById("aiCapabilityStatus") as HTMLElement;
    if (!baseURL.value.trim() || !apiKey.value.trim() || !selectedModel) { capability.textContent = "请先填写接口、Key 和模型"; return; }
    capability.textContent = "检测中…";
    try {
      const result = await AppService.DetectSearchCapability({ baseUrl: baseURL.value.trim(), apiKey: apiKey.value.trim(), model: selectedModel });
      const existing = readAIConfig();
      const capabilities: AICapabilities = { ...result, checkedAt: Date.now() };
      const config: AIConfig = { displayName: displayName.value.trim() || selectedModel, baseUrl: baseURL.value.trim(), apiKey: apiKey.value.trim(), protocol: protocol.value, searchProvider: searchProvider.value as AIConfig["searchProvider"], searchMode: searchMode.value as AIConfig["searchMode"], tavilyApiKey: tavilyAPIKey.value.trim(), tavilyBaseUrl: tavilyBaseURL.value.trim(), tavilyDepth: tavilyDepth.value, tavilyMaxResults: Number(tavilyMaxResults.value), model: selectedModel, models: Array.from(model.options).map((item) => item.value).filter(Boolean), capabilities };
      localStorage.setItem(aiConfigKey(), JSON.stringify({ ...existing, ...config }));
      capability.textContent = result.searchTool ? `✓ ${result.searchTool}${result.citations ? " · 支持引用" : ""}` : `⚠ ${result.message}`;
    } catch (error) { capability.textContent = String(error instanceof Error ? error.message : error); }
  });
}

const petChatDialog = document.getElementById("petChatDialog") as HTMLDialogElement | null;
const petChatMessages = document.getElementById("petChatMessages");
function readChatHistory(): LocalChatMessage[] {
  try { return JSON.parse(localStorage.getItem(aiHistoryKey()) || "[]"); } catch { return []; }
}
function writeChatHistory(items: LocalChatMessage[]): void { localStorage.setItem(aiHistoryKey(), JSON.stringify(items.slice(-20))); }
function appendSources(container: HTMLElement, sources?: ChatSource[]): void {
  if (!sources?.length) return;
  const box = document.createElement("div"); box.className = "pet-chat-sources";
  const heading = document.createElement("strong"); heading.textContent = `参考来源（${sources.length}）`; box.appendChild(heading);
  sources.slice(0, 6).forEach((source) => { const link = document.createElement("a"); link.href = source.url; link.target = "_blank"; link.rel = "noreferrer"; link.textContent = source.title || source.url; link.title = source.url; box.appendChild(link); });
  container.appendChild(box);
}
function renderChatHistory(): void {
  if (!petChatMessages) return;
  petChatMessages.replaceChildren();
  const history = readChatHistory();
  if (!history.length) history.push({ role: "assistant", content: "嗨，我是一二。今天想聊些什么？", time: Date.now() });
  history.forEach((item) => { const wrapper = document.createElement("div"); const node = document.createElement("div"); node.className = `pet-chat-message ${item.role}`; node.textContent = item.content; wrapper.appendChild(node); appendSources(wrapper, item.sources); petChatMessages.appendChild(wrapper); });
  petChatMessages.scrollTop = petChatMessages.scrollHeight;
}
document.getElementById("openPetChat")?.addEventListener("click", () => {
  const config = readAIConfig();
  if (!aiConfigured(config)) {
    const bubble = document.getElementById("petBubble");
    if (bubble) bubble.textContent = "请先在管理页配置 AI 模型哦。";
    localStorage.setItem(aiSettingsRequestKey, String(Date.now()));
    void AppService.ShowManager();
    return;
  }
  if (!petChatDialog) return;
  const label = document.getElementById("petChatModel"); if (label) label.textContent = `${config.displayName || "AI"} · ${config.model}`;
  renderChatHistory(); petChatDialog.showModal(); window.setTimeout(() => (document.getElementById("petChatInput") as HTMLInputElement)?.focus(), 0);
});
document.getElementById("closePetChat")?.addEventListener("click", () => petChatDialog?.close());
petChatDialog?.addEventListener("cancel", (event) => { event.preventDefault(); petChatDialog.close(); });
document.getElementById("clearPetChat")?.addEventListener("click", () => { localStorage.removeItem(aiHistoryKey()); renderChatHistory(); });
document.getElementById("stopPetChat")?.addEventListener("click", () => void AppService.StopChat());
let activeChatRequestId = "";
let activeAssistantText = "";
let activeAssistantNode: HTMLElement | null = null;
let activeChatExpectedSearch = false;
let activeChatSources: ChatSource[] = [];
Events.On("chat:status", (event) => {
  const data = event.data as any; if (data?.requestId !== activeChatRequestId) return;
  const node = document.getElementById("petChatStatus"); if (node) node.textContent = data.status || "";
});
Events.On("chat:delta", (event) => {
  const data = event.data as any; if (data?.requestId !== activeChatRequestId || !activeAssistantNode) return;
  activeAssistantText += data.delta || ""; activeAssistantNode.textContent = activeAssistantText;
  if (petChatMessages) petChatMessages.scrollTop = petChatMessages.scrollHeight;
});
Events.On("chat:done", (event) => {
  const data = event.data as any; if (data?.requestId !== activeChatRequestId) return;
  if (activeChatExpectedSearch && data.searched !== true) {
    const node = document.getElementById("petChatError");
    if (node) node.textContent = "本次接口未报告联网搜索，回答可能不包含实时数据。";
  }
});
Events.On("chat:sources", (event) => {
  const data = event.data as any; if (data?.requestId !== activeChatRequestId) return;
  activeChatSources = Array.isArray(data.sources) ? data.sources.map((item: any) => ({ title: item.title || item.url, url: item.url })).filter((item: ChatSource) => item.url) : [];
});

function needsFreshInformation(text: string): boolean {
  return /(今天|明天|现在|当前|实时|最新|新闻|天气|气温|下雨|价格|汇率|股票|比赛|比分|政策|版本|附近|上映|航班|路况|日期|几点)/.test(text);
}
document.getElementById("petChatForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const config = readAIConfig(); if (!aiConfigured(config)) { petChatDialog?.close(); void AppService.ShowManager(); return; }
  const input = document.getElementById("petChatInput") as HTMLInputElement;
  const send = document.getElementById("sendPetChat") as HTMLButtonElement;
  const stop = document.getElementById("stopPetChat") as HTMLButtonElement;
  const errorNode = document.getElementById("petChatError") as HTMLElement;
  const statusNode = document.getElementById("petChatStatus") as HTMLElement;
  const content = input.value.trim(); if (!content) return;
  const history = readChatHistory(); history.push({ role: "user", content, time: Date.now() }); writeChatHistory(history); input.value = ""; renderChatHistory();
  send.disabled = true; send.textContent = "生成中"; stop.hidden = false; errorNode.textContent = ""; statusNode.textContent = "正在连接模型…";
  const tasks = JSON.parse(localStorage.getItem(`bubu-work-tasks-v1:${currentUserId()}`) || "[]");
  const events = JSON.parse(localStorage.getItem(`bubu-events-v1:${currentUserId()}`) || "[]");
  const today = new Date().toISOString().slice(0, 10);
  const contextText = `今天任务：${tasks.filter((item: any) => item.date === today).map((item: any) => `${item.done ? "[已完成]" : "[未完成]"}${item.title}`).join("；") || "无"}\n未来提醒：${events.filter((item: any) => item.date >= today).slice(0, 8).map((item: any) => `${item.date} ${item.time} ${item.title}`).join("；") || "无"}`;
  activeChatRequestId = `chat-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const webSearch = config.searchMode === "always" || (config.searchMode === "auto" && needsFreshInformation(content));
  activeChatExpectedSearch = webSearch && config.searchProvider !== "off";
  activeChatSources = [];
  activeAssistantText = "";
  activeAssistantNode = document.createElement("div"); activeAssistantNode.className = "pet-chat-message assistant"; activeAssistantNode.textContent = "…"; petChatMessages?.appendChild(activeAssistantNode);
  try {
    await AppService.ChatStream({ requestId: activeChatRequestId, baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model, protocol: config.protocol, webSearch: webSearch && config.searchProvider !== "off", searchProvider: config.searchProvider, searchTool: config.capabilities?.searchTool || "", tavilyApiKey: config.tavilyApiKey || "", tavilyBaseUrl: config.tavilyBaseUrl || "https://api.tavily.com", tavilyDepth: config.tavilyDepth || "basic", tavilyMaxResults: config.tavilyMaxResults || 5, messages: history.slice(-10).map(({ role, content }) => ({ role, content })), context: contextText });
    if (activeAssistantText.trim()) { history.push({ role: "assistant", content: activeAssistantText.trim(), time: Date.now(), searched: activeChatExpectedSearch, sources: activeChatSources }); writeChatHistory(history); if (activeAssistantNode?.parentElement) appendSources(activeAssistantNode.parentElement, activeChatSources); }
  } catch (error) {
    const message = String(error instanceof Error ? error.message : error);
    if (!message.includes("已停止生成")) errorNode.textContent = message;
  } finally {
    if (!activeAssistantText.trim()) activeAssistantNode?.remove();
    activeAssistantNode = null; activeChatRequestId = ""; activeChatExpectedSearch = false; activeChatSources = []; send.disabled = false; send.textContent = "发送"; stop.hidden = true; statusNode.textContent = "";
  }
});

let petRunTimer: number | undefined;
let petRunToken = 0;
let petBusyUntil = 0;
let petRunning = false;
let reminderRunActive = false;

function petRunStorageKey(name: string): string {
  const user = JSON.parse(localStorage.getItem("bubu-session-user") || "null");
  return `bubu-pet-run-${name}-v1:${user?.id || "guest"}`;
}

function petRunEnabled(): boolean {
  return localStorage.getItem(petRunStorageKey("enabled")) === "true";
}

function petRunInterval(): number {
  const seconds = Number(localStorage.getItem(petRunStorageKey("interval")) || "30");
  return Math.max(10, Number.isFinite(seconds) ? seconds : 30);
}

function stopPetRun(): void {
  petRunToken++;
  petRunning = false;
  if (!reminderRunActive) document.dispatchEvent(new CustomEvent("bubu:pet-run-stop"));
}

function startReminderRun(): void {
  if (!document.getElementById("bearCanvas")) return;
  reminderRunActive = true;
  petRunToken++;
  petRunning = false;
  window.clearTimeout(petRunTimer);
  petRunTimer = undefined;
  document.dispatchEvent(new CustomEvent("bubu:pet-run-start", {
    detail: { direction: "right", duration: 2600, persistent: true, reminder: true },
  }));
}

function stopReminderRun(): void {
  reminderRunActive = false;
  document.dispatchEvent(new CustomEvent("bubu:pet-run-stop", { detail: { reminder: true } }));
  if (petRunEnabled()) schedulePetRun(petRunInterval() * 1000);
}

function schedulePetRun(delay = 8000 + Math.random() * 10000): void {
  if (!document.getElementById("bearCanvas")) return;
  if (reminderRunActive) return;
  if (!petRunEnabled()) {
    window.clearTimeout(petRunTimer);
    stopPetRun();
    return;
  }
  if (petRunTimer !== undefined) return;
  petRunTimer = window.setTimeout(() => {
    petRunTimer = undefined;
    void startPetRun();
  }, delay);
}

async function startPetRun(): Promise<void> {
  if (!document.getElementById("bearCanvas") || reminderRunActive || !petRunEnabled() || Date.now() < petBusyUntil || document.querySelector("dialog[open]")) {
    schedulePetRun(5000);
    return;
  }
  const token = ++petRunToken;
  try {
    const direction = Math.random() < .5 ? "left" : "right";
    const duration = 2600 + Math.random() * 900;
    petRunning = true;
    document.dispatchEvent(new CustomEvent("bubu:pet-run-start", { detail: { direction, duration } }));
    await new Promise((resolve) => window.setTimeout(resolve, duration));
  } catch (error) {
    console.error("宠物奔跑失败", error);
  } finally {
    if (token === petRunToken) {
      petRunning = false;
      document.dispatchEvent(new CustomEvent("bubu:pet-run-stop"));
      schedulePetRun(petRunInterval() * 1000);
    }
  }
}

if (document.getElementById("bearCanvas")) {
  if (readUnreadReminders().length > 0) startReminderRun();
  else schedulePetRun(petRunInterval() * 1000);
  document.addEventListener("bubu:pet-interaction", () => {
    petBusyUntil = Date.now() + 4500;
    stopPetRun();
    schedulePetRun(9000);
  });
  document.addEventListener("pointerdown", () => {
    petBusyUntil = Date.now() + 3000;
    stopPetRun();
    schedulePetRun(9000);
  }, { capture: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopPetRun();
    else schedulePetRun(5000);
  });
  window.setInterval(() => {
    if (reminderRunActive) return;
    if (!petRunEnabled()) {
      window.clearTimeout(petRunTimer);
      petRunTimer = undefined;
      stopPetRun();
    } else if (!petRunning && petRunTimer === undefined) {
      schedulePetRun(petRunInterval() * 1000);
    }
  }, 1000);
}

function reminderStatus(message: string, kind = ""): void {
  const status = document.getElementById("reminderStatus");
  if (!status) return;
  status.textContent = message;
  status.className = kind;
}

function unreadStorageKey(): string {
  const user = JSON.parse(localStorage.getItem("bubu-session-user") || "null");
  return `bubu-unread-reminders-v1:${user?.id || "guest"}`;
}

function readUnreadReminders(): UnreadReminder[] {
  try {
    return JSON.parse(localStorage.getItem(unreadStorageKey()) || "[]");
  } catch {
    return [];
  }
}

function writeUnreadReminders(reminders: UnreadReminder[]): void {
  localStorage.setItem(unreadStorageKey(), JSON.stringify(reminders.slice(0, 20)));
}

function historyStorageKey(): string {
  const user = JSON.parse(localStorage.getItem("bubu-session-user") || "null");
  return `bubu-reminder-history-v1:${user?.id || "guest"}`;
}

function reminderKind(reminderId: string): string {
  if (reminderId.startsWith("report-")) return "report";
  if (reminderId.startsWith("break-")) return "break";
  if (reminderId.startsWith("test-")) return "test";
  return "event";
}

function recordReminderHistory(reminder: NativeReminder): ReminderHistory {
  const history: ReminderHistory[] = JSON.parse(localStorage.getItem(historyStorageKey()) || "[]");
  const firedAt = reminder.firedAt || Date.now();
  const historyID = `${reminder.id}:${firedAt}`;
  const existing = history.find((item) => item.id === historyID);
  if (existing) return existing;
  const entry: ReminderHistory = { id: historyID, reminderId: reminder.id, title: reminder.title, body: reminder.body, kind: reminderKind(reminder.id), firedAt };
  history.unshift(entry);
  localStorage.setItem(historyStorageKey(), JSON.stringify(history.slice(0, 200)));
  document.dispatchEvent(new CustomEvent("bubu:reminder-history-changed"));
  return entry;
}

function markHistoryRead(historyID?: string): void {
  if (!historyID) return;
  const history: ReminderHistory[] = JSON.parse(localStorage.getItem(historyStorageKey()) || "[]");
  const entry = history.find((item) => item.id === historyID);
  if (entry && !entry.readAt) entry.readAt = Date.now();
  localStorage.setItem(historyStorageKey(), JSON.stringify(history));
  document.dispatchEvent(new CustomEvent("bubu:reminder-history-changed"));
}

function renderUnreadReminders(): void {
  const container = document.getElementById("reminder");
  const title = document.getElementById("reminderTitle");
  const body = document.getElementById("reminderText");
  const count = document.getElementById("unreadCount");
  const readButton = document.getElementById("markReminderRead");
  const journalLink = document.getElementById("reminderJournalLink");
  if (!container || !title || !body || !count || !readButton || !journalLink) return;

  const reminders = readUnreadReminders();
  const current = reminders[0];
  container.classList.toggle("unread", Boolean(current));
  readButton.hidden = !current;
  count.hidden = reminders.length < 2;
  journalLink.hidden = Boolean(current);

  if (current) {
    title.textContent = current.title;
    body.textContent = current.body;
    count.textContent = String(reminders.length);
  } else {
    title.textContent = "今日日报";
  }
}

async function updateNativeUnreadCount(): Promise<void> {
  await AppService.UpdateUnreadCount(readUnreadReminders().length);
}

function nextDailyTime(hour: number, minute: number): number {
  const next = new Date();
  next.setHours(hour, minute, 0, 0);
  if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
  return next.getTime();
}

function currentReminderSound(userId: string): { soundEnabled: boolean; soundType: string } {
  return {
    soundEnabled: localStorage.getItem(`bubu-reminder-sound-enabled-v1:${userId}`) !== "false",
    soundType: localStorage.getItem(`bubu-reminder-sound-type-v1:${userId}`) || "clear",
  };
}

function collectReminders(): NativeReminder[] {
  const user = JSON.parse(localStorage.getItem("bubu-session-user") || "null");
  if (!user) return [];

  const eventsKey = `bubu-events-v1:${user.id}`;
  const sound = currentReminderSound(user.id);
  const storedEvents: StoredEvent[] = JSON.parse(localStorage.getItem(eventsKey) || "[]");
  const reminders: NativeReminder[] = storedEvents.map((item) => ({
    id: `event-${user.id}-${item.id}`,
    title: `事件提醒：${item.title}`,
    body: item.note || "这是你安排的事件时间",
    at: new Date(`${item.date}T${item.time}:00`).getTime(),
    ...sound,
  })).filter((item) => item.at > Date.now());

  if (localStorage.getItem("bubu-reminder-report") !== "false") {
    reminders.push({ id: `report-${user.id}`, title: "一二提醒你写日报", body: "今天辛苦了，花一分钟记录一下今天吧。", at: nextDailyTime(21, 30), repeatSeconds: 86400, ...sound });
  }
  if (localStorage.getItem("bubu-reminder-break") === "true") {
    reminders.push({ id: `break-${user.id}`, title: "一二提醒你休息一下", body: "起来活动活动，喝口水再继续吧。", at: Date.now() + 3600000, repeatSeconds: 3600, ...sound });
  }
  return reminders;
}

async function syncNativeReminders(requestPermission = false): Promise<void> {
  const reminders = collectReminders();
  try {
    if (requestPermission && reminders.length > 0) {
      const allowed = await AppService.RequestNotificationPermission();
      if (!allowed) {
        reminderStatus("系统通知未授权，请到系统设置中开启", "error");
        return;
      }
    }
    await AppService.SyncReminders(reminders as any);
    reminderStatus(`已启用 ${reminders.length} 个本机提醒`, "ready");
  } catch (error) {
    console.error("同步提醒失败", error);
    reminderStatus("提醒同步失败，请重新打开应用", "error");
  }
}

const hasSession = Boolean(localStorage.getItem("bubu-session-user"));
if (!hasSession) {
  void AppService.ShowManager();
  void AppService.HidePet();
} else {
  void syncNativeReminders(false);
}

renderUnreadReminders();
void updateNativeUnreadCount();
window.addEventListener("storage", (event) => {
  if (event.key === unreadStorageKey()) {
    renderUnreadReminders();
    void updateNativeUnreadCount();
  }
  if (event.key?.startsWith("bubu-events-v1:")) void syncNativeReminders(false);
});

document.addEventListener("bubu:reminders-changed", () => void syncNativeReminders(true));
// Separate Wails webviews may not forward storage events; periodically rescan
// scheduled events so reminders created from the pet window reach the native scheduler.
window.setInterval(() => {
  if (localStorage.getItem("bubu-session-user")) void syncNativeReminders(false);
}, 5000);

document.getElementById("testReminder")?.addEventListener("click", async () => {
  try {
    const allowed = await AppService.RequestNotificationPermission();
    if (!allowed) {
      reminderStatus("系统通知未授权，请到系统设置中开启", "error");
      return;
    }
    reminderStatus("测试提醒将在 2 秒后出现", "ready");
    const user = JSON.parse(localStorage.getItem("bubu-session-user") || "null");
    const sound = currentReminderSound(user?.id || "guest");
    await AppService.TestReminder(sound.soundEnabled, sound.soundType);
  } catch (error) {
    console.error("测试提醒失败", error);
    reminderStatus("测试失败，请检查系统通知权限", "error");
  }
});

Events.On("reminder:fired", (event) => {
  const reminder = event.data as NativeReminder;
  const historyEntry = recordReminderHistory(reminder);
  const unread = readUnreadReminders();
  const existing = unread.findIndex((item) => item.id === reminder.id);
  const item: UnreadReminder = { ...reminder, firedAt: historyEntry.firedAt, historyId: historyEntry.id };
  if (existing >= 0) unread.splice(existing, 1);
  unread.unshift(item);
  writeUnreadReminders(unread);
  renderUnreadReminders();
  void updateNativeUnreadCount();
  startReminderRun();

  const bubble = document.getElementById("petBubble");
  if (bubble) bubble.textContent = reminder.body;
});

document.getElementById("markReminderRead")?.addEventListener("click", () => {
  const unread = readUnreadReminders();
  const current = unread.shift();
  markHistoryRead(current?.historyId);
  writeUnreadReminders(unread);
  renderUnreadReminders();
  void updateNativeUnreadCount();
  if (unread.length > 0) startReminderRun();
  else stopReminderRun();
  const bubble = document.getElementById("petBubble");
  if (bubble) bubble.textContent = unread.length > 0 ? `还有 ${unread.length} 条提醒哦。` : "知道啦，我会安静陪着你。";
});

const petLaunch = document.querySelector<HTMLAnchorElement>(".pet-launch");
petLaunch?.addEventListener("click", (event) => {
  event.preventDefault();
  void AppService.ShowPet();
});

const managerLinks = document.querySelectorAll<HTMLAnchorElement>('a[href="/"]');
managerLinks.forEach((link) => link.addEventListener("click", (event) => {
  event.preventDefault();
  void AppService.ShowManager();
}));

document.getElementById("hidePet")?.addEventListener("click", (event) => {
  event.stopImmediatePropagation();
  void AppService.HidePet();
});
