const API_BASE = "https://api.streamelements.com/kappa/v2";
const WS_URL = "wss://astro.streamelements.com/";
const TOPICS = ["channel.chat", "channel.activities"];
const DEFAULTS = {
  channel: "",
  jwt: "",
  secondaryUrl: "",
  keywords: "#ask, @me",
  dryRun: true,
  streamAsk: true,
  chatMonitor: true,
  viewPusher: true,
  pushActivities: "follow,raid,host,subscription,tip,cheer",
  minReplyGapMs: 8000,
  autoConnect: false
};

let settings = { ...DEFAULTS };
let socket = null;
let reconnectTimer = null;
let reconnectDelay = 1000;
let channelId = "";
let lastReplyAt = 0;
const pendingAnswers = new Map();
const handledActivities = new Set();

async function loadSettings() {
  const saved = await chrome.storage.local.get(DEFAULTS);
  settings = { ...DEFAULTS, ...saved };
  return settings;
}

async function saveSettings(next) {
  settings = { ...DEFAULTS, ...settings, ...next };
  await chrome.storage.local.set(settings);
  return settings;
}

function broadcast(message) {
  chrome.runtime.sendMessage(message).catch(() => {});
}

async function log(message, level = "info") {
  const entry = { message, level, at: new Date().toISOString() };
  const data = await chrome.storage.local.get({ logs: [] });
  const logs = [entry, ...data.logs].slice(0, 80);
  await chrome.storage.local.set({ logs });
  broadcast({ type: "log", entry });
}

function status() {
  return {
    connected: Boolean(socket && socket.readyState === WebSocket.OPEN),
    connecting: Boolean(socket && socket.readyState === WebSocket.CONNECTING),
    channelId,
    channel: settings.channel,
    dryRun: settings.dryRun,
    lastReplyAt
  };
}

function extractChannelId(payload) {
  const candidates = [];
  const visit = (value) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) return value.forEach(visit);
    for (const key of ["channelId", "channel_id", "_id"]) {
      if (typeof value[key] === "string") candidates.push(value[key]);
    }
    if (value.channel && typeof value.channel === "object") visit(value.channel);
    for (const key of ["channels", "data", "items"]) if (value[key]) visit(value[key]);
  };
  visit(payload);
  return candidates.find((value) => /^[a-f0-9]{24}$/i.test(value)) || candidates[0] || "";
}

async function getChannelId() {
  const response = await fetch(`${API_BASE}/channels/me`, {
    headers: { Authorization: `Bearer ${settings.jwt}` }
  });
  if (!response.ok) throw new Error(`Channel lookup failed: HTTP ${response.status}`);
  const payload = await response.json();
  const id = extractChannelId(payload);
  if (!id) throw new Error("StreamElements returned no channel ID for this token");
  return id;
}

function uniqueNonce() {
  return `slb-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function subscribe(topic) {
  socket.send(JSON.stringify({
    type: "subscribe",
    nonce: uniqueNonce(),
    data: { topic, room: channelId, token: settings.jwt, token_type: "jwt" }
  }));
}

async function connect() {
  await loadSettings();
  if (!settings.channel || !settings.jwt) throw new Error("Enter the channel name and StreamElements JWT first");
  disconnect(false);
  channelId = await getChannelId();
  socket = new WebSocket(WS_URL);
  socket.onopen = () => {
    reconnectDelay = 1000;
    TOPICS.forEach(subscribe);
    log(`Connected to StreamElements for ${settings.channel}`);
    broadcast({ type: "status", status: status() });
  };
  socket.onmessage = (event) => handleSocketMessage(event.data);
  socket.onerror = () => log("StreamElements WebSocket error", "error");
  socket.onclose = () => {
    broadcast({ type: "status", status: status() });
    if (settings.autoConnect) scheduleReconnect();
  };
  return status();
}

function scheduleReconnect() {
  if (reconnectTimer || !settings.autoConnect) return;
  const delay = reconnectDelay;
  reconnectDelay = Math.min(reconnectDelay * 2, 30000);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect().catch((error) => log(error.message, "error"));
  }, delay);
}

function disconnect(clearReconnect = true) {
  if (clearReconnect && reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
  if (socket) {
    socket.onclose = null;
    socket.close();
  }
  socket = null;
  channelId = "";
  broadcast({ type: "status", status: status() });
}

function normalizeChat(data) {
  if (data?.event === "message" && data.author) {
    return { text: data.text || "", username: data.author.login || data.author.name || "viewer" };
  }
  const username = data?.sender?.username || data?.authorDetails?.displayName || data?.chatter_user_login || "viewer";
  const text = data?.content || data?.message?.text || data?.snippet?.displayMessage || data?.message || "";
  return { text: String(text), username: String(username) };
}

function configuredKeywords() {
  return String(settings.keywords).split(/[\n,]+/).map((item) => item.trim().toLowerCase()).filter(Boolean);
}

async function say(message, reason) {
  const text = String(message).trim().slice(0, 450);
  if (!text) return { skipped: true, reason: "empty" };
  if (Date.now() - lastReplyAt < Number(settings.minReplyGapMs)) return { skipped: true, reason: "cooldown" };
  lastReplyAt = Date.now();
  if (settings.dryRun) {
    await log(`[dry-run:${reason}] ${text}`);
    return { dryRun: true, text };
  }
  const response = await fetch(`${API_BASE}/bot/${encodeURIComponent(settings.channel)}/say`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.jwt}` },
    body: JSON.stringify({ message: text })
  });
  if (!response.ok) throw new Error(`StreamElements chat send failed: HTTP ${response.status}`);
  await log(`Sent chat reply: ${text}`);
  return { sent: true, text };
}

async function handleChat(data) {
  const { text, username } = normalizeChat(data);
  if (!text) return;
  for (const [user, expires] of pendingAnswers) if (expires < Date.now()) pendingAnswers.delete(user);
  if (settings.streamAsk && /\b(who am i|what(?:'s| is) next|what are you streaming|what(?:'s| is) on|can i ask)\b/i.test(text)) {
    pendingAnswers.set(username.toLowerCase(), Date.now() + 600000);
    const link = settings.secondaryUrl ? ` ${settings.secondaryUrl}` : "";
    await say(`@${username} good question. What should we explore next in the current show? Reply here and I’ll follow up.${link}`, "stream-ask");
    return;
  }
  if (settings.streamAsk && pendingAnswers.has(username.toLowerCase())) {
    pendingAnswers.delete(username.toLowerCase());
    await say(`@${username} noted. I’ll use that for the next part of the show.`, "stream-ask-answer");
    return;
  }
  if (settings.chatMonitor) {
    const keyword = configuredKeywords().find((item) => text.toLowerCase().includes(item));
    if (keyword) await say(`@${username} I saw ${keyword}. Ask your question and I’ll bring it into the conversation.`, "chat-monitor");
  }
}

function activityName(data) {
  return String(data?.type || data?.event || "").toLowerCase();
}

function activityUser(data) {
  return data?.user?.name || data?.user?.login || data?.username || data?.sender?.username || "viewer";
}

async function handleActivity(data, messageId) {
  if (!settings.viewPusher) return;
  const type = activityName(data);
  const allowed = String(settings.pushActivities).split(/[\n,]+/).map((item) => item.trim().toLowerCase()).filter(Boolean);
  if (!allowed.includes(type)) return;
  if (messageId && handledActivities.has(messageId)) return;
  if (messageId) {
    handledActivities.add(messageId);
    if (handledActivities.size > 500) handledActivities.delete(handledActivities.values().next().value);
  }
  const link = settings.secondaryUrl ? ` ${settings.secondaryUrl}` : "";
  await say(`Welcome, @${activityUser(data)}. Thanks for the ${type}. If you want another show after this one, try this link.${link}`, `view-pusher:${type}`);
}

function handleSocketMessage(raw) {
  let message;
  try { message = JSON.parse(raw); } catch { return; }
  if (message.type === "reconnect" && message.data?.reconnect_token) {
    disconnect(false);
    socket = new WebSocket(`${WS_URL}?reconnect_token=${encodeURIComponent(message.data.reconnect_token)}`);
    socket.onopen = () => { TOPICS.forEach(subscribe); log("Reconnected to StreamElements"); };
    socket.onmessage = (event) => handleSocketMessage(event.data);
    socket.onclose = () => { if (settings.autoConnect) scheduleReconnect(); };
    return;
  }
  if (message.type === "response" && message.error) {
    log(`StreamElements subscription error: ${message.error}`, "error");
    return;
  }
  if (message.type !== "message") return;
  if (message.topic === "channel.chat") handleChat(message.data).catch((error) => log(error.message, "error"));
  if (message.topic === "channel.activities") handleActivity(message.data, message.id).catch((error) => log(error.message, "error"));
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      if (message.action === "getSettings") sendResponse({ settings: await loadSettings(), status: status() });
      else if (message.action === "saveSettings") sendResponse({ settings: await saveSettings(message.settings) });
      else if (message.action === "connect") sendResponse({ status: await connect() });
      else if (message.action === "disconnect") { disconnect(); sendResponse({ status: status() }); }
      else if (message.action === "test") sendResponse(await say("Streamlabs Live Engagement Bot test message.", "manual-test"));
      else if (message.action === "getLogs") sendResponse((await chrome.storage.local.get({ logs: [] })).logs);
      else sendResponse({ error: "Unknown action" });
    } catch (error) {
      await log(error.message, "error");
      sendResponse({ error: error.message });
    }
  })();
  return true;
});

chrome.runtime.onStartup.addListener(async () => {
  await loadSettings();
  if (settings.autoConnect && settings.jwt && settings.channel) connect().catch((error) => log(error.message, "error"));
});
