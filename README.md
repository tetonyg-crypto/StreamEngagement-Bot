# Streamlabs Live Engagement Bot

This repository is now a real Manifest V3 Chrome extension. It runs in Chrome on the Mac Mini alongside Streamlabs Desktop and connects directly to StreamElements.

It subscribes to StreamElements’ authenticated `channel.chat` and `channel.activities` WebSocket topics, monitors configured keywords, sends replies through the StreamElements bot API, and can post a secondary-stream link when configured activity events occur.

## What it does

- **StreamAsk:** Replies to messages matching stream-question patterns and waits for the viewer’s next message.
- **ChatMonitor:** Replies when a chat message contains configured keywords such as `#ask` or `@me`.
- **Activity push:** Posts a recommendation after selected StreamElements activities such as follows, raids, hosts, subscriptions, tips, or cheers.
- **Dry run:** Logs responses without sending them to chat.
- **No server:** The extension connects directly from Chrome.

StreamElements does not expose a passive “every viewer currently watching” event. Activity push is therefore based on real activity events, not silent lurkers or a complete viewer list.

## Install on the Mac Mini

1. Open Chrome on the Mac Mini.
2. Visit `chrome://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked**.
5. Select this repository folder.
6. Pin **Streamlabs Live Engagement Bot** to the Chrome toolbar.

This extension runs in Chrome; Streamlabs Desktop remains the broadcast encoder. Keep both applications open on the Mac Mini.

## Configure StreamElements

1. Open https://streamelements.com/dashboard.
2. Sign in with the platform account that owns the stream.
3. Switch to the correct channel if more than one channel is connected.
4. Open the account/channel page.
5. Turn on **Show Secrets**.
6. Copy the channel’s JWT.
7. In StreamElements Chatbot settings, activate the bot and grant it moderator permission where the platform requires it.

The JWT is stored only in Chrome extension storage. Never commit it to GitHub or paste it into a public webpage.

## Configure the extension

1. Click the pinned extension icon.
2. Enter the StreamElements channel name.
3. Paste the JWT.
4. Enter the secondary stream or playlist URL.
5. Leave the keyword list as `#ask, @me`, or replace it with comma-separated keywords.
6. Leave the activity list as `follow, raid, host, subscription, tip, cheer`, or adjust it.
7. Keep **Dry run** enabled.
8. Click **Save**.
9. Click **Connect**.
10. Confirm the status changes to **Connected** and the activity log shows successful subscriptions.

## Test before live use

1. Click **Send test**.
2. Confirm the activity log shows a dry-run message.
3. Send a test chat message containing `#ask` or `@me` from a second account.
4. Confirm the message appears in the extension log.
5. Confirm the matching reply is logged without appearing in public chat.
6. When ready, disable **Dry run**, click **Save**, and reconnect.
7. Send one controlled test message and confirm the StreamElements bot replies.

## Start streaming

1. Open Streamlabs Desktop on the Mac Mini.
2. Confirm the correct scenes, microphone, camera, and stream account.
3. Confirm Chrome is open and the extension status is connected.
4. Select **Go Live** in Streamlabs Desktop.
5. Confirm the stream is public and live.
6. Test the configured keyword in chat.
7. Confirm the bot’s reply appears.

## Validate the extension package

Run `npm run check` to syntax-check the extension. Run `npm run package` to create a distributable ZIP for backup or handoff. Chrome’s **Load unpacked** workflow is the intended local installation method until the extension is published in the Chrome Web Store.

## Official references

- StreamElements WebSockets: https://docs.streamelements.com/websockets
- StreamElements Chat topic: https://docs.streamelements.com/websockets/topics/channel-chat
- StreamElements Activities topic: https://docs.streamelements.com/websockets/topics/channel-activities
- StreamElements JWT location: https://docs.streamelements.com/getting-started/account-settings
- Streamlabs Desktop: https://streamlabs.com/desktop
