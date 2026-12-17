/* Browser-side StreamElements engagement adapter. */
(function (global) {
  "use strict";
  const DEFAULTS = {
    apiBase: "https://api.streamelements.com/kappa/v2",
    channel: "", jwt: "", secondaryUrl: "", popularUrl: "", dryRun: true,
    minReplyGapMs: 8000, pendingAnswerTtlMs: 600000,
    keywords: ["#ask", "@me"],
    enabled: { streamAsk: true, viewPusher: true, chatMonitor: true }
  };
  const QUESTION_PATTERNS = [/\bwho\s+am\s+i\b/i, /\bwhat(?:'s| is)\s+next\b/i, /\bwhat\s+are\s+you\s+streaming\b/i, /\bwhat(?:'s| is)\s+on\b/i, /\bcan\s+i\s+ask\b/i];

  function mergeConfig(config) {
    const input = config || {};
    return { ...DEFAULTS, ...input, enabled: { ...DEFAULTS.enabled, ...(input.enabled || {}) }, keywords: Array.isArray(input.keywords) ? input.keywords : DEFAULTS.keywords };
  }
  function normalizeMessage(message) {
    if (!message) return { text: "", username: "viewer" };
    if (typeof message === "string") return { text: message, username: "viewer" };
    return { text: String(message.text || message.message || ""), username: String(message.username || message.user || message.sender || "viewer") };
  }
  function createBot(config) {
    const settings = mergeConfig(config), pendingAnswers = new Map(), lastReplyAt = new Map(), seenViewerEvents = new Set();
    let stopped = false;
    function assertConfigured() {
      if (!settings.channel) throw new Error("Missing config.channel");
      if (!settings.jwt && !settings.dryRun) throw new Error("Missing config.jwt");
    }
    async function say(message, reason) {
      assertConfigured();
      const text = String(message).trim().slice(0, 450), now = Date.now(), previous = lastReplyAt.get(settings.channel) || 0;
      if (!text) return { skipped: true, reason: "empty-message" };
      if (now - previous < settings.minReplyGapMs) return { skipped: true, reason: "rate-limit" };
      lastReplyAt.set(settings.channel, now);
      if (settings.dryRun) { console.info(`[dry-run:${reason || "chat"}] ${text}`); return { dryRun: true, message: text }; }
      const response = await fetch(`${settings.apiBase}/bot/${encodeURIComponent(settings.channel)}/say`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.jwt}` }, body: JSON.stringify({ message: text }) });
      if (!response.ok) throw new Error(`StreamElements chat request failed: HTTP ${response.status}`);
      return response.json().catch(() => ({ ok: true }));
    }
    function isQuestion(text) { return QUESTION_PATTERNS.some((pattern) => pattern.test(text)); }
    function containsKeyword(text) { const lower = text.toLowerCase(); return settings.keywords.find((keyword) => lower.includes(keyword.toLowerCase())); }
    async function handleStreamAsk(message) {
      if (!settings.enabled.streamAsk) return false;
      const { text, username } = normalizeMessage(message);
      if (pendingAnswers.has(username)) { pendingAnswers.delete(username); await say(`@${username} noted. What part of the current show should we explore next?`, "stream-ask-answer"); return true; }
      if (!isQuestion(text)) return false;
      pendingAnswers.set(username, Date.now() + settings.pendingAnswerTtlMs);
      const destination = settings.secondaryUrl || settings.popularUrl, link = destination ? ` ${destination}` : "";
      await say(`@${username} good question. What would you like to see next in this show? Reply here and I’ll follow up.${link}`, "stream-ask-question");
      return true;
    }
    async function handleChatMonitor(message) {
      if (!settings.enabled.chatMonitor) return false;
      const { text, username } = normalizeMessage(message), keyword = containsKeyword(text);
      if (!keyword) return false;
      await say(`@${username} I saw ${keyword}. Ask your question and I’ll bring it into the conversation.`, "chat-monitor");
      return true;
    }
    async function handleChatMessage(message) {
      if (stopped) return { stopped: true };
      const normalized = normalizeMessage(message);
      for (const [username, expiresAt] of pendingAnswers) if (expiresAt <= Date.now()) pendingAnswers.delete(username);
      if (await handleStreamAsk(normalized)) return { handled: "stream-ask" };
      if (await handleChatMonitor(normalized)) return { handled: "chat-monitor" };
      return { handled: false };
    }
    async function handleViewerEvent(event) {
      if (!settings.enabled.viewPusher) return { handled: false, reason: "disabled" };
      if (!event || !event.viewerId) return { handled: false, reason: "viewer-id-required" };
      const eventKey = `${event.viewerId}:${event.startedAt || "unknown"}`;
      if (seenViewerEvents.has(eventKey)) return { handled: false, reason: "duplicate" };
      seenViewerEvents.add(eventKey);
      const destination = settings.secondaryUrl || settings.popularUrl;
      if (!destination) return { handled: false, reason: "destination-required" };
      await say(`Welcome, @${event.username || event.viewerId}. If you want another show after this one, try ${destination}`, "view-pusher");
      return { handled: true, destination };
    }
    function attach(extensionBridge) {
      if (!extensionBridge || typeof extensionBridge.on !== "function") throw new Error("An extension bridge with on(event, handler) is required");
      extensionBridge.on("chat.message", handleChatMessage); extensionBridge.on("viewer.started", handleViewerEvent);
      return () => { extensionBridge.off?.("chat.message", handleChatMessage); extensionBridge.off?.("viewer.started", handleViewerEvent); };
    }
    function stop() { stopped = true; pendingAnswers.clear(); }
    return { settings, say, handleChatMessage, handleViewerEvent, attach, stop };
  }
  global.StreamEngagementBot = { create: createBot, version: "1.0.0" };
})(typeof window !== "undefined" ? window : globalThis);
