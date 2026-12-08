# tg-agent-router

A standalone Node.js service shares one Telegram bot between multiple sessions and agents. `routerd` is the only process that polls Telegram; `tgr` clients authenticate to it and use their own linked routes. Topic 0 denotes a plain chat. The router can run on a Mac or Windows PC, but only one host may poll a particular bot at once.

**One bot, one router.** Every session and agent that should use a bot connects to that bot's single router as its own client. Never start a second router or poller for a bot that already has one (Telegram allows only one poller per bot; a second gets HTTP 409). A different bot needs its own router instance; see "Install and prepare the host".

**Cutting over from another bridge:** stop the old poller first, then start the router. Never run both against the same bot.

## Common workflows

**Add a new session (agent or Claude session) to the existing bot:**
1. On the host, the admin creates its client: `tgr client-create SESSION_NAME /private/path/session.key`. On the same machine, put the key and a `client.json` (`{"url":"http://127.0.0.1:8735","keyFile":"/private/path/session.key"}`) in an owner-only folder, for example `~/.tgr-clients/SESSION_NAME/`. For another machine, see "Transport and client setup".
2. Give the session only the path of its `client.json`. It runs every command with `TGR_CONFIG=/path/to/client.json`.
3. Give it a place to talk:
   - **a new chat or group** (add the bot first): the admin runs `tgr invite SESSION_NAME`; the founder posts that one code in the chat. Pairs and links in one step.
   - **a topic in an already paired group:** the session runs `tgr link`; the founder posts that code in the topic.
4. The session runs `tgr wait` in the background and replies with `tgr send`.

**Add yourself (or another person) to a chat without linking a session:** the admin runs `tgr pair`; post the code in that chat.

**A second bot:** a separate router instance with its own `TGR_HOME`, port (in that instance's `config.json`), `TGR_LABEL` and token. Never reuse another instance's state folder, port or label.

**If the launchd service starts but its port doesn't answer:** check `routerd-error.log` in the state folder, give it a few seconds, then run `node src/routerd.mjs start` in a terminal to see the error directly (with the launchd agent booted out first, so only one poller runs).

## Requirements

- Node.js 22 or newer on the host and each client; no npm packages are needed.
- macOS: `openssl`; Windows: PowerShell with `New-SelfSignedCertificate` and Scheduled Tasks.
- `ffmpeg` and `ffprobe` on any client that sends video.
- A Telegram bot created through BotFather. Add it to the desired chats, enable group topics for forum use, and grant the necessary permission to create topics if that feature is wanted. Observe Telegram's bot privacy and group permissions if messages are not arriving.

## Install and prepare the host

The default service state directory is `~/.tg-agent-router` (Windows: `%USERPROFILE%\.tg-agent-router`), outside this repository. Keep it private. It contains the bot token, admin/client credentials, routes, queues, certificates and logs. Never commit or share it. On the Mac, `TGR_HOME` overrides the directory when installing and running. On Windows use the default directory; the scheduled task runs as the installing user.

On macOS, from the repository directory:

```sh
sh install/install-mac.sh
```

This initializes state, creates a self-signed certificate and writes the launch agent plist. It does not load the agent. To prepare an independent instance, set `TGR_HOME` to its separate state directory and `TGR_LABEL` to a unique launchd label; the plist defaults to `~/Library/LaunchAgents/$TGR_LABEL.plist`. Optionally set `TGR_PLIST` to a different absolute plist path. Give each running instance a different port and bot. Once cutover is approved and the old poller is stopped, start it with `launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/com.tg-agent-router.routerd.plist"`.

On Windows, from PowerShell:

```powershell
.\install\install-windows.ps1
```

The script initializes state, restricts its ACL, creates and exports a certificate, and registers a logon scheduled task; it does not start the task. After approved cutover and stopping the old poller, start it with `Start-ScheduledTask -TaskName tg-agent-router`. Task registration requires appropriate Windows privileges.

Put the bot token in `token.txt` in the service state directory, as a single line. Do not put it in commands, chat, logs or the repository. On Mac, with the token already in the clipboard, use `umask 077; pbpaste > "$HOME/.tg-agent-router/token.txt"; chmod 600 "$HOME/.tg-agent-router/token.txt"`. For Windows, paste it into a new `token.txt` inside the ACL-protected state directory without echoing it to the terminal. The service reads the token file; no client needs it.

For foreground local operation after approved cutover, use `node src/routerd.mjs start`. Run only one poller, even across computers.

## Transport and client setup

The service defaults to `127.0.0.1:8735` over HTTP and is accessible only on the host. For LAN use, opt in with HTTPS in `config.json` in the host state directory, adjusting the address and paths to match the host. Mac example:

```json
{"host":"0.0.0.0","port":8735,"tls":{"key":"/absolute/path/to/.tg-agent-router/server.key","cert":"/absolute/path/to/.tg-agent-router/server.crt"}}
```

For Windows use `tls` properties `pfx` and `passphraseFile`, pointing to the generated `server.pfx` and `pfx-password.txt`. Restrict network access with a firewall. Plain HTTP with a LAN bind is rejected. Restart the router to apply configuration. For isolated offline testing only, `telegramApiBase` may be set in the service config to a fake API URL; it receives the bot token, so use only a trusted endpoint and a fake token. Client keys are bearer credentials; transfer them through a secure channel, never Telegram or a public link.

Get the host certificate's SHA-256 fingerprint from a trusted terminal on the host. On Mac use `openssl x509 -in "$HOME/.tg-agent-router/server.crt" -noout -fingerprint -sha256`. On Windows use `certutil -hashfile "$env:USERPROFILE\.tg-agent-router\server.cer" SHA256`. Independently communicate the fingerprint securely to each client. Remove spaces and colons. Verify it before saving: the client pins this fingerprint rather than trusting arbitrary certificates.

A client needs a private `client.json` and a separate private key file. The default client configuration path is `~/.tg-agent-router/client.json`; `TGR_CONFIG` can select another. Example local admin configuration, with an absolute key-file path:

```json
{"url":"http://127.0.0.1:8735","keyFile":"/absolute/path/to/.tg-agent-router/admin.key"}
```

For LAN use, set `url` to `https://HOST:8735` and add `"fingerprint":"THE_64_HEX_DIGIT_SHA256_FINGERPRINT"`. A wrong or missing fingerprint prevents the client sending its key. Give `client.json` and the key file owner-only permissions (and an owner-only ACL on Windows).

The examples below use `node /absolute/path/to/tg-agent-router/bin/tgr.mjs`; replace the path for your machine. On the host, create a distinct key for each session, never reuse the admin key:

```sh
node /absolute/path/to/tg-agent-router/bin/tgr.mjs client-create SESSION_NAME /private/path/session.key
```

The key is saved to a new owner-only file and is not printed. Securely transfer that file, the server address and the verified fingerprint to the intended client. That client creates its own `client.json` referencing its key file. The admin controls pairing, key issuance, the default route and topic-request permissions.

You may run `npm link` in this repository on a client or host to install the `tgr` and `routerd` command names. This installs no third-party dependencies. Otherwise use the `node` commands shown here.

## Pair chats and link topics

1. Using the admin client, run `tgr invite SESSION_NAME`. Post its six-digit code in the new chat or topic. This authorizes the sending user and chat and links that route to the named session in one step. Codes expire after ten minutes; share them privately and only with the intended user. Anyone who obtains a code can redeem it in an unpaired chat. Other group members remain strangers.
2. For an already paired chat, the session can run `tgr link` and a paired user posts its code in the desired topic. Even an invite cannot be redeemed there by an unpaired user. To authorize another user without linking, the admin can run `tgr pair`. A live route cannot be taken from another owner.
3. Run `tgr status` on that client to see its route, written as `CHAT_ID:TOPIC_ID`. Using the admin client, set the fallback with `tgr default CHAT_ID:TOPIC_ID`. Set it before inviting other routes; messages received while no default exists are retained for later delivery.
4. To permit a session to request topic creation, the admin runs `tgr allow-topics CHAT_ID:TOPIC_ID yes`. The session runs `tgr topic-request "name"`. The router posts a request on the default route. An allowed user replies **yes** to that exact request; only then does the router call Telegram to create the topic and assign the new route to that session. The bot must be allowed to create topics.

All examples above abbreviate the `node .../bin/tgr.mjs` prefix as `tgr`; no shell alias is installed automatically.

## Talking to a session

Post in its linked topic or chat. The session runs `tgr wait` as a background process, starts the next waiter promptly after it exits, and replies with `tgr send "message"`. The wait output includes sender, source route, message ID and reply context. `tgr send --reply ID "message"` replies to a message. `tgr photos --caption "caption" image.jpg image2.png` and `tgr video --caption "caption" clip.webm` send media directly in the chat; video is converted to H.264 MP4 with dimensions and duration. When a client owns multiple routes, specify `--route CHAT_ID:TOPIC_ID` for sends or topic requests. A client can only send to routes it owns.

Only one waiter per client runs at a time. A waiter maintains heartbeats while waiting; otherwise `status` and sends renew the client's owned routes. An expired or unclaimed route falls back to the default route. Incoming events are saved before Telegram's poll offset advances. A delivered event remains pending until acknowledged. If a process crashes after printing but before acknowledging, that message may be printed again on recovery; exact-once output across a process crash is not guaranteed.

For agent setup in any project, run `sh install/install-skill.sh /absolute/path/to/project`. It copies the portable `telegram-mode` skill without overwriting an existing one.

## Glossary

**Telegram mode** is continuing the conversation on Telegram until told otherwise. The **router** is the single bot-polling service. A **chat** is a private or group conversation; a forum **topic** is a thread within a group. A **route** is a chat/topic pair; topic 0 means a plain chat. The **default route** receives fallback messages. **Pairing** authorizes a chat and user; **linking** claims a route. An admin-issued **invite** can do both in a previously unpaired chat. A **waiter** waits for a message; a **heartbeat** keeps ownership active. A **topic request** asks the founder to approve creating a topic.

## Troubleshooting and stopping

- A 409 in the service log means another poller may be using the bot. Stop the duplicate; never run both bridges concurrently.
- Check the bot's chat membership, permissions and group privacy settings; check the pairing and link codes have not expired. Only the user who paired is authorized in that chat.
- If HTTPS fails, verify the host, port, firewall and pinned certificate fingerprint over a trusted channel. Replacing the certificate requires updating every client's pin.
- A video error requires working `ffmpeg` and `ffprobe` on the client. Service logs (`service.jsonl`), route logs and a separate stranger log are in the state directory; treat them as private.
- On Mac, `sh install/uninstall-mac.sh` stops the service and disables its plist; it retains state. On Windows, `.\install\uninstall-windows.ps1` removes the scheduled task and retains state. Stop separately started foreground processes using their own process controls.

Run `npm test` for the offline tests. They use fake local Telegram endpoints, not the live bot.
