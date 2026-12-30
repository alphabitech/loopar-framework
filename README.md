# Loopar

**Design your app in the browser, ship the full stack.** Loopar is a multi-tenant, drag-and-drop web framework: you model entities, pages and forms visually and it scaffolds the database model, the controller and the rendered views for you.

`v8.0.0` · MIT · Bun 1.5+ · React (SSR + hydration), Vite 8 (Rolldown), single-core multi-tenant, built-in HTTPS.

> 📖 **Full documentation:** the `loopar-webpage` app and **[loopar.build/Doc](https://loopar.build/Doc)**.

---

## Prerequisites

- macOS or Linux (on Windows, inside WSL), with **git** and **curl**.

[Bun](https://bun.sh) is all that Loopar runs on: it installs, runs and tests it, brings its SQLite, and serves HTTP/HTTPS. The installer brings it. Node, Yarn, npm, PM2 and a reverse proxy (Caddy, nginx) are not used.

## Install

```shell
curl -fsSL https://loopar.build/install | sh -s project-name
```

It puts the `loopar` command in `~/.loopar`, brings Loopar into that folder with the Bun it needs, and starts it. Then, `loopar` shows it, with the others of the machine, and `Enter` opens its own terminal.

### The `loopar` command

One for all the Loopars of a machine, so it is a [project of its own](https://github.com/alphabitech/loopar-studio). Each runs with the version of Bun it is made for (`packageManager` in its `package.json`): bringing one up to date never changes another.

| | |
| --- | --- |
| `loopar` | All of them, in a screen: how they are, their log, and what can be done |
| `loopar install [folder]` | Another one on this machine (`--port`, `--no-start`) |
| `loopar start`, `stop`, `restart`, `logs`, `open [name]` | Its server and its site, by its name or from its folder |
| `loopar repair [name]` | Why it doesn't work, and putting it right |
| `loopar update [name]` | A backup, the new code and its Bun, and the server on them. If something fails, all goes back |
| `loopar boot [name]` | It starts with the machine |
| `loopar backup`, `build`, `tenant`… | Inside a Loopar, its own commands (`loopar help`): the same as `bun loopar …`, with its Bun, that is `loopar bun …` |
| `loopar studio` | Loopar Studio, a window to make and change apps with an AI assistant. **Experimental**, and not needed: it is only installed if you ask for it |

### By hand

With Bun 1.5+ of your own:

```shell
git clone https://github.com/alphabitech/loopar-framework.git project-name
cd project-name
bun install
bun run start
```

`bun run start` opens the **TUI** (interactive tenant manager). A fresh install comes with one tenant, `dev`, already turned on; press `o` (or click the URL) to open it at `http://dev.localhost` (through the core's edge on :80) or `http://dev.localhost:3000` (straight to the core). The core finds the tenant by its host name, so plain `http://localhost:3000` answers "Tenant not identified".

## First run

The browser shows a setup wizard: pick your **database** and connection, then your **project** data. When it finishes you land in the Desk, where you design your app visually — everything else is in the [docs](https://loopar.build/Doc).

---

# How it runs

- **One process, the core.** A single tenant-less Bun process serves every tenant in-process; tenants are turned on/off (their `status` in `sites/<name>/config.json`), not started as separate processes.
- **Loopar's own supervisor** keeps the core running — one per project, state in `.loopar/` (socket, pid, logs). `bun loopar supervisor install` hands it over to systemd / launchd, which keep it alive.
- **The edge** is the core's front door: it listens on **:80** and, with HTTPS on, **:443**, and serves every tenant and website domain. In production it gets a **Let's Encrypt certificate for every public domain** by itself, renews it, and redirects http → https. No Caddy or nginx in front.
- **dev/prod** is a **global** core switch (`config/core.json` → `nodeEnv`), toggled from the TUI (`[m]`) or with `bun loopar prod`.

## Domains & HTTPS

Point a domain's DNS to the server and set it as a tenant's **Domain** (or as one of its **Websites**) in the Tenant Manager. The edge picks it up within a minute: it checks the domain reaches this server, asks Let's Encrypt for a certificate (http-01 challenge on :80) and serves it on :443. Each domain succeeds or fails on its own, and a certificate is only replaced by a newer valid one — a failed renewal keeps serving the old one and retries with backoff.

```shell
bun loopar certs                                  # every public domain: days left, last error
bun loopar certs email you@example.com            # contact for Let's Encrypt's notices
bun loopar certs email you@example.com --staging  # Let's Encrypt's test CA (untrusted certs, no rate limits)
bun loopar certs renew shop.example.com           # renew on the core's next pass (≤ 1 min)
```

Certificates live in `certs/` at the project root (out of git): `live/<domain>/` and the ACME account under `accounts/`.

**The machine is prepared automatically** each time the core starts or restarts: on Linux, Bun is allowed to bind ports below 1024 (`setcap cap_net_bind_service`, re-applied after a Bun upgrade), and a Caddy left running from an older setup is stopped and disabled. Steps that need root use `sudo -n`; if sudo asks for a password, the exact command to run is printed instead.

**Behind Cloudflare's proxy** (orange cloud): turn off "Always Use HTTPS" for the domain, or the http-01 check can't reach the edge. `bun loopar certs` shows it as that domain's error.

**In development there is no HTTPS.** Local domains (`dev.localhost`, `couple.localhost`…) are served over plain http on :80; nothing listens on :443, so an `https://` URL fails with *"refused to connect"*. Use `http://`. Browsers treat `http://*.localhost` as a secure context, so features that need one (crypto, service workers, clipboard…) still work. If the browser keeps switching to https by itself (a domain once served with HTTPS, e.g. by Caddy, leaves an HSTS rule behind), delete that domain under *Delete domain security policies* in `chrome://net-internals/#hsts`, and in Chrome's settings turn off *Always use secure connections* for it.

## Configuration — `config/core.json`

Server-wide settings (nothing per-tenant). Every key is optional; restart the core to apply.

| Key | Default | Meaning |
| --- | --- | --- |
| `port` | `3000` | Core port (the CLI, the TUI and the supervisor reach the core on it) |
| `host` | `127.0.0.1` | Bind address of the core port — the public ports are the edge's |
| `nodeEnv` | `development` | `production` serves the prebuilt `dist/`; `development` runs Vite |
| `edge.enabled` | `true` | `false`: no :80/:443, tenants on the core port only (a second install on the machine, or another proxy in front) |
| `edge.https` | on in production | Get certificates and serve :443 (off in development: no public domains there) |
| `edge.email` | — | Contact for Let's Encrypt (`bun loopar certs email …`) |
| `edge.staging` | `false` | Let's Encrypt's staging CA |
| `edge.httpPort` / `edge.httpsPort` | `80` / `443` | Edge ports |
| `edge.redirectHttp` | `true` | http → https for domains that have a certificate |
| `redis` | — | Shared cache (`host`, `port`, `password`) |
| `sourceLock` | on in production | Entities and builders are read-only in the Desk |
| `instances` | `1` | Cores serving the port (`"max"`: one per CPU). Production on Linux only — experimental, see below |

Only one program can listen on :80 at a time: with two Loopar installs on one machine, keep `edge.enabled: false` on one of them.

### Several cores (`instances`) — experimental

With `instances` above 1 (production, Linux), the supervisor still runs one `loopar-core`: it is the primary and starts the other cores itself. They all bind the core port and the edge ports (the kernel spreads connections), and they stop and reload together. Only the primary issues certificates and runs the scheduler and the queues. Changes kept in memory reach every core: page cache, permissions, a tenant's refs after an app install or update, tenant on/off, restores, translations, workflows, background jobs (their progress can be read from any core) and realtime events (WebSocket only: long-polling is refused). Naming series take their numbers with a compare-and-swap, safe across processes.

Still per core: the Debugger (each shows its own requests), rate limits and sign-in attempt counters (each core counts its own), and the email settings cache. Leave `instances` at 1 unless the CPU is the bottleneck.

---

# Commands

What any project has stays in `package.json`; everything about a Loopar server is one command, `bun loopar`:

| Command | Description |
| --- | --- |
| `bun start` | Open the TUI: the server, its tenants, its code and its tests |
| `bun loopar` | Everything else: alone, it lists its commands |
| `bun run build` | A new release (client + server), made live |
| `bun run test` | The tests — see `test/README.md` |
| `bun run check` | Is the code right? TypeScript, lint and layers (`check types`, `check lint`, `check guard` for one of them) |

`build` and `test` need the `run`: `bun build` and `bun test` are Bun's own commands.

## Lifecycle

| Command | Description |
| --- | --- |
| `bun loopar serve` | Headless boot of the core in the mode `config/core.json` says (servers, scripts). Already running: graceful reload |
| `bun loopar prod` | Set the core to **production** (guards that a build exists) and boot it |
| `bun loopar tenant <on\|off\|list> [name]` | Turn a tenant on/off or list them (same as the TUI / Desk) |
| `bun loopar stop [proc]` | Stop the core (or a named process, e.g. `build-watch`) |
| `bun loopar restart` | Restart the core, re-reading `config/core.json`. In production on Linux the new core takes over before the old one drains — no downtime |
| `bun loopar delete [proc]` | Remove the core (or a named process) from the supervisor |
| `bun loopar stop --all` | Stop every process AND the supervisor (clean slate); it stays down until the next start or reboot |
| `bun loopar supervisor` | Is the supervisor running, and does systemd / launchd keep it alive? |
| `bun loopar supervisor install` | Once per server: systemd / launchd start it with the machine, and again if it dies. The sites are down for a few seconds while it moves |
| `bun loopar supervisor uninstall` | Remove that service; the server keeps running, on its own |

The CLI, the TUI and the Tenant Manager in the Desk share the same tenant layer (`tenant-builder` + `tenant-ops`) and manage the same tenants interchangeably.

## Operations

| Command | Description |
| --- | --- |
| `bun loopar certs [renew <domain> \| email <address> [--staging\|--production]]` | The edge's HTTPS certificates |
| `bun loopar backup [create\|list\|restore\|delete]` | Tenant backups (`bun loopar backup` for details) |
| `bun loopar integrity <tenant> [--fix-empty] [--sync] [--json]` | Data integrity report; fix empty links; sync foreign keys |
| `bun loopar user reset-password <tenant> [email]` | Create the Administrator or give it a new temporary password |
| `bun loopar user reset-2fa <tenant> <user>` | Turn 2FA off for a user who lost the phone and the recovery codes |
| `bun loopar verify` | Does every installed app load with the code on disk? Builds and restarts in production ask it first (`--force` skips it) |
| `bun loopar build status` | Does the code need a build, or is `bun loopar restart` enough? |
| `bun loopar build watch` | Keep `build/staging` fresh in the background (stop: `bun loopar stop build-watch`) |
| `bun loopar build activate` | Make `build/staging` the live release |
| `bun loopar build report` | What the first load of a page downloads, by source |
| `bun loopar generate i18n <app> <lang>` | Add an app's new texts to its dictionary |
| `bun loopar generate globals` | Types of the elements, after adding one |

## Interactive TUI

```shell
bun start
```

A full tenant manager in your terminal, with mouse support (click rows and buttons, scroll with the wheel) and keyboard shortcuts. It shows every tenant in `sites/` with the live status of the core and offers per-tenant actions:

- **Start / Stop / Restart** — stop and restart ask for confirmation; a tenant with a `DOMAIN` is served by the core's edge (with an automatic HTTPS certificate in production), exactly like from the Desk.
- **Open** — launch the selected tenant's URL in your browser (key `o`, click the URL cell, or double-click the row). Tenant names are OSC 8 hyperlinks (Cmd/Ctrl+click) in terminals that support them. When the core's edge answers on :80, the URL drops the port (`http://dev.localhost`); otherwise a local domain targets the core port directly (`http://dev.localhost:3000`).
- **Backups** — key `B` (or the BACKUPS tab): the selected tenant's backups (local and remote), back up now, restore in place or as a new tenant, delete.
- **Tests** — key `T` (or the TESTS tab) runs the test suite in a child process with live results: per-file status, pass/fail counts, each failure with its assertion diff and the output. `a` all · `u` unit · `i` integration · space picks files, Enter runs them · `f` re-runs the failed files · `x` stops.
- **Logs** — key `l` / Tab switches to a full-screen realtime log stream of the selected tenant: recent history from the supervisor's log files, then live lines with timestamps, stderr in red. Arrows/wheel scroll (pauses following), `f` resumes.
- **Supervisor** — key `i` in the SERVER section installs the supervisor in systemd / launchd (or removes it): what starts it with the machine, and again if it dies. In production, SERVER warns while it isn't.
- **Prod/dev** — key `m` in the CODE section switches the **core's** mode (`config/core.json` → `nodeEnv`, with confirmation) and restarts the core, so prebuilt-dist vs Vite serving applies. It's a global switch, not per-tenant.
- **New** — guided wizard: name and domain (default `<name>.localhost`), with optional immediate start.
- **Unregister** — remove from the registry (files stay on disk).
- **Destroy** — full teardown (registry + `sites/<name>/`; the edge stops serving its domain); requires typing the tenant name to confirm.

First-boot fast path: when there is exactly one tenant and it's stopped (the state right after a fresh install), the TUI starts it automatically on open — `bun install && bun run start` lands on a running site with zero decisions. With several tenants it never starts anything on its own.

The TUI runs in "bare mode" — no tenant, Entity or database needed — which makes it the rescue tool of choice when a tenant won't boot. Use `bun start --list` for a JSON dump in scripts.

## Inspection

| Command | Description |
| --- | --- |
| `bun loopar logs [proc]` | Tail logs — all processes, or one |
| `bun loopar certs` | Certificates of every public domain: days left, last error |
| `bun run test` | Unit + integration tests (`bun test`, `node:test` API); `bun run test --unit` for the fast ones; one file per CPU at a time (`--jobs=1`: one by one) — see `test/README.md` |
| `bun run check` | TypeScript, lint (rules in `.oxlintrc.json`) and layers; `bun run check lint` also shows its warnings |

---

# Production server

1. Install Bun with the user that will run Loopar (never as root): `curl -fsSL https://bun.sh/install | bash`.
2. Clone, `bun install`, set your certificate contact (`bun loopar certs email you@example.com`) and build: `bun run build`.
3. `bun loopar prod` — the core starts in production; the edge takes :80/:443 and requests the certificates.
4. `bun loopar supervisor install`, once: systemd starts Loopar after every reboot, and again if its supervisor dies. Step 3 puts the *code* in production; this one, the *server*.
5. Check: `bun loopar certs` and `bun loopar logs`.

To deploy a new version: `git pull && bun install && bun run build`. The build ends by reloading the core.

Keep the core port (3000 by default) closed to the outside; only :80 and :443 need to be public.
