# StreamEngagement Bot

Browser-side StreamElements chat automation for three engagement modes:

- **StreamAsk** detects stream-related questions, asks a follow-up, and tracks the next reply from that viewer.
- **ChatMonitor** watches messages delivered by an approved browser-extension bridge for configured keywords such as `#ask` and `@me`.
- **ViewPusher** accepts an opt-in `viewer.started` event from that bridge and posts a recommendation link in chat.

This is intentionally a browser adapter, not a hidden server. It does not scrape chat, collect private viewer data, force redirects, or claim that StreamElements itself exposes a browser-extension viewer API. The bridge must provide `chat.message` and, if available, `viewer.started` events.

## Important limitations

1. A StreamElements JWT is a secret. Do not commit it to GitHub, paste it into a public issue, or deploy it in a public webpage. Browser-only use exposes the token to the browser profile and extensions with access to it.
2. StreamElements' official API supports sending bot chat messages with a Bearer JWT. It does not itself provide a general-purpose browser-extension viewer detector.
3. No browser script can force a viewer into another stream. ViewPusher posts an optional recommendation link only. Respect platform automation and anti-spam rules.
4. `dryRun` is `true` by default. Set it to `false` only after testing in a private/test channel.

## Configuration and use

Load `index.js` in the browser environment used by your approved extension bridge, then run:

```js
const bot = StreamEngagementBot.create({
  channel: "your-channel-name",
  jwt: "PASTE_SECRET_ONLY_IN_LOCAL_BROWSER_STORAGE",
  secondaryUrl: "https://example.com/secondary-playlist",
  popularUrl: "https://example.com/another-stream",
  dryRun: true,
  keywords: ["#ask", "@me"]
});

bot.attach(window.StreamEngagementBotExtension);
```

Expected bridge events:

```js
{ type: "chat.message", text: "#ask what is next?", username: "viewer" }
{ type: "viewer.started", viewerId: "stable-opt-in-id", username: "viewer", startedAt: 1710000000000 }
```

Test without an extension:

```js
await bot.handleChatMessage({ text: "Who am I?", username: "test-viewer" });
await bot.handleChatMessage({ text: "#ask", username: "test-viewer" });
```

## Get the StreamElements JWT

StreamElements calls this a JWT, not an API key:

1. Sign in at [StreamElements](https://streamelements.com/).
2. Open the account/channel page.
3. Under the channel row, enable **Show Secrets**.
4. Copy the JWT and keep it local. Never commit it.

There is no repository command that can safely generate or print this secret. It is issued in the authenticated StreamElements dashboard.

## GitHub setup on macOS

From this directory:

```bash
npm run check
git init -b main
git add index.js package.json .gitignore README.md
git commit -m "Initial StreamEngagement bot"
gh repo create StreamEngagement-Bot --public --source=. --remote=origin --push
```

If `gh` is not installed, install GitHub CLI from [cli.github.com](https://cli.github.com/), run `gh auth login`, then repeat the commands. This does not generate a StreamElements token; retrieve the JWT through the dashboard steps above.

## Streamlabs on a Mac

There is no supported product named “Streamlabs Studio browser extension” that turns this repository into a live-stream host. On macOS, install [Streamlabs Desktop](https://streamlabs.com/desktop) as a normal desktop app, sign in, grant camera/microphone permissions, connect the streaming platform, configure the scene, and start the broadcast there.

The Streamlabs OBS plugin and StreamElements SE.Live plugin have platform-specific support that can change. Verify current macOS support before installing an OBS plugin; this repository does not depend on either plugin.

## Validation

```bash
npm run check
```

Keep `dryRun: true` until chat behavior and rate limits are verified. Then use a private/test channel and change only local configuration, never the committed source.
