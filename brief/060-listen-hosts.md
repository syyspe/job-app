---
slug: 060-listen-hosts
date: 2026-12-16
---

# Listen on chosen addresses only

## Problem

The API listens with no host, so it binds every interface — the Docker
bridges included — when it only needs localhost and the computer's LAN
address (192.168.100.9, which the Hyper-V firewall rule already covers).

## What done looks like

1. A new `.env` variable, `LISTEN_HOSTS`, takes a comma-separated list of
   addresses (e.g. `127.0.0.1,192.168.100.9`); the server listens on each,
   on the one `PORT`.
2. With `LISTEN_HOSTS` unset, the server listens on all interfaces as today,
   so e2e, tests and other setups don't change.
3. If any listed address can't be bound, the server refuses to start: one
   stderr line, exit 2.
4. The `api listening` log line names the address.
5. Works the same with TLS on or off.

## Approach

One server per listed address, all serving the same Express `app` — Node's
`listen` takes one host per call.

## Out of scope

- The Vite dev server (5173) — already localhost-only.
- Detecting the LAN address automatically — it's set by hand in `.env`;
  a DHCP reservation keeps it stable.
- Firewall rules — the Hyper-V rule already exists.
- A different port per address.
- `npm run mcp` and the agent commands — they only call the API.

## Open questions

- How a bind failure on one address reaches the "one stderr line, exit 2"
  path when another address has already bound.

---

**Next stage:** run `/sdlc`.
