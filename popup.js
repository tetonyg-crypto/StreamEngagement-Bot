const $ = (id) => document.getElementById(id);

function formSettings() {
  return {
    channel: $("channel").value.trim(),
    jwt: $("jwt").value.trim(),
    secondaryUrl: $("url").value.trim(),
    keywords: $("keywords").value,
    pushActivities: $("activities").value,
    dryRun: $("dryRun").checked,
    streamAsk: $("streamAsk").checked,
    chatMonitor: $("chatMonitor").checked,
    viewPusher: $("viewPusher").checked,
    autoConnect: $("autoConnect").checked
  };
}

function fill(settings) {
  $("channel").value = settings.channel || "";
  $("jwt").value = settings.jwt || "";
  $("url").value = settings.secondaryUrl || "";
  $("keywords").value = settings.keywords || "#ask, @me";
  $("activities").value = settings.pushActivities || "follow, raid, host, subscription, tip, cheer";
  $("dryRun").checked = settings.dryRun !== false;
  $("streamAsk").checked = settings.streamAsk !== false;
  $("chatMonitor").checked = settings.chatMonitor !== false;
  $("viewPusher").checked = settings.viewPusher !== false;
  $("autoConnect").checked = settings.autoConnect === true;
}

function statusText(status) {
  if (!status) return "Disconnected";
  if (status.connected) return `Connected · ${status.channel || "channel"}${status.dryRun ? " · DRY RUN" : ""}`;
  if (status.connecting) return "Connecting…";
  return "Disconnected";
}

async function send(action, payload = {}) {
  return chrome.runtime.sendMessage({ action, ...payload });
}

async function refresh() {
  const response = await send("getSettings");
  fill(response.settings);
  $("status").textContent = statusText(response.status);
  const logs = await send("getLogs");
  $("logs").textContent = (logs || []).map((item) => `${item.at.slice(11, 19)} ${item.level.toUpperCase()} ${item.message}`).join("\n");
}

$("save").addEventListener("click", async () => {
  const response = await send("saveSettings", { settings: formSettings() });
  $("status").textContent = response.error || "Saved locally";
});

$("connect").addEventListener("click", async () => {
  await send("saveSettings", { settings: formSettings() });
  const response = await send("connect");
  $("status").textContent = response.error || statusText(response.status);
  await refresh();
});

$("disconnect").addEventListener("click", async () => {
  const response = await send("disconnect");
  $("status").textContent = response.error || statusText(response.status);
});

$("test").addEventListener("click", async () => {
  const response = await send("test");
  $("status").textContent = response.error || (response.dryRun ? "Dry-run message logged" : "Test message sent");
  await refresh();
});

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "status") $("status").textContent = statusText(message.status);
  if (message.type === "log") refresh();
});

refresh();
