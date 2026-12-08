# tg-agent-router

**Work in progress; not usable. Do not switch the existing bridge to this repository.**

This repository currently contains routing, durable-state, inbox-acknowledgement and Telegram-request primitives only. There is no daemon, polling loop, client CLI, pairing flow, topic approval, media upload, authentication or TLS implementation. There are no service installers or agent skill yet. The test server only exercises the retry path; it is not a complete fake Telegram API.

Node.js 22 or later is needed to run the current offline unit tests:

```sh
npm test
```

Tests use a fake local HTTP endpoint and do not access a real Telegram bot. State and credentials must never be placed in this repository. The initial inbox design persists pending deliveries and acknowledges them explicitly; it does not yet provide the end-to-end wait contract or enforce waiter exclusivity.
