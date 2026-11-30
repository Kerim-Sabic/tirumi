# tirumi venue agent

A small Node program that runs on a venue's own PC and does what the cloud cannot:
talk to a fiscal device on the venue's network. It dials OUT to tirumi over a
WebSocket (`wss://<project>/functions/v1/connector-agent`), so nothing at the
venue is reachable from the internet and no router or firewall setting changes.

This is the phase-1 skeleton (docs/architecture/phase1.md, 3F item 7):

- the WebSocket protocol (`supabase/functions/connector-agent/protocol.ts`)
- the Republika Srpska adapter `ba-srp-ofs` (OFS P5 local API), against OFS's test environment
- the Federation of BiH adapter `ba-fbih-tring`, locked, emulator tests only (it refuses to build without a
  legal opinion on file, its flag on and `emulator: true`; nothing in tirumi issues FBiH fiscal receipts)
- a local durable journal and queue

`hr-cis` on the agent arrives in phase 2 (the agent answers such a job with a refusal).

## The rule that matters

A fiscal call whose outcome is unknown is **never repeated**. The agent writes a `started` record to disk
before it calls a device's `issue()` and a `result` record after. On the next start, a document that has
`started` but no `result` is turned into a `status()` check, never a second `issue()`. A job in mode `issue`
that arrives for a document the journal has already started is answered with `status()` too, and a document
that already has a final result is answered from the journal without asking the device. If `status()` cannot
prove what happened, the result stays `unknown` and staff compare with the device's own journal.

## Run it (development)

Needs Node 22 (22.18 or newer runs TypeScript directly; on an older 22.x add the flag below). No `npm install`
is needed for the agent itself: it uses only Node's built-ins and the repo's own TypeScript modules.

1. Create the files next to each other (all of them are git-ignored; see `agent/.gitignore`):

   `agent.config.json`

   ```json
   {
     "hub_url": "wss://YOUR-PROJECT.supabase.co/functions/v1/connector-agent",
     "token_file": "./agent.token",
     "journal_dir": "./journal",
     "ofs_api_key_file": "./ofs.apikey",
     "fiscal_timeout_ms": 15000
   }
   ```

   `agent.token` holds the agent token from Admin, Connections (shown once). `ofs.apikey` holds the OFS API key
   (needed only for `ba-srp-ofs`). `tring_operator_password_file` is optional and only for the Tring emulator.
   Each secret file contains the bare secret on one line. Relative paths are resolved against the config file.
   `hub_url` must be `wss://` (`ws://` is accepted for `localhost` only, for a developer's own hub).

2. Start it:

   ```
   node --experimental-strip-types agent/src/main.ts agent/agent.config.json
   ```

   The path argument is optional (default `./agent.config.json`, or the `TIRUMI_AGENT_CONFIG` environment
   variable). `tsx` is not a dependency of this repo; if you have it installed globally,
   `tsx agent/src/main.ts` works the same.

3. Type-check the agent on its own (it is not part of the app's `tsconfig`): `npx tsc -p agent/tsconfig.json`.

## What is where

| File | What it does |
|---|---|
| `src/main.ts` | reads the config and the secret files, opens the journal, recovers unfinished documents, starts the client |
| `src/client.ts` | the WebSocket: `hello` first, `welcome`, deliveries (journaled, then acked), fiscal jobs, heartbeat every 30 s with `queue_depth`, reconnect with backoff, flush queued frames on reconnect |
| `src/runner.ts` | pure decision logic: issue or status for a job, using the journal; records the result; returns the `fiscal_result` frame |
| `src/journal.ts` | append-only JSONL files in `journal_dir` (`fiscal.jsonl`, `inbox.jsonl`), flushed to disk on every write |
| `src/adapters.ts` | builds the adapter a job names (`ba-srp-ofs`, `ba-fbih-tring`; `hr-cis` is refused) |

The adapters themselves are shared with the cloud: `supabase/functions/_shared/fiscal/`.

## Secrets

The agent token, the OFS API key and the Tring operator password are read from files named in the config. They
are never read from the repo, never put in a URL, never written to the journal and never logged. The connector
`config` the hub sends holds no secrets (the database refuses secret-looking keys).

## What phase 2 adds

- an installer for Windows (service, start with the PC) and a single binary
- auto-update, with a signed manifest
- `hr-cis` on the agent (the venue keeps its own certificate on its machine)
- journal pruning with a retention longer than any device's own journal, and log shipping
- delivery of `order.post` and other events to a local till, once the open POS API is in use
