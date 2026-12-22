# sageControl

One place to run a fleet of coding agents (Claude Code, Codex, Gemini, Kimi) from your desktop and your phone. The agents run on your own machine; every screen shows the same live state, end-to-end encrypted.

sageControl is a fork of [Happy](https://github.com/slopus/happy) (MIT). It keeps Happy's relay, encryption and CLI, and adds:

- **Fleet and stage:** every agent in one list with a clear status (working, needs you, finished, idle). Open several side by side in tabs and split panes.
- **Sync across devices:** chats, tabs, pane layout and decisions follow you between desktop, web and phone.
- **Persistent agents:** each agent keeps a charter, a digest and optionally a wiki, so it can sleep, wake when you message it, or come back after a restart.
- **agent-lb panel:** quota, resets and account health for a local [agent-lb](https://github.com/Eliebibs/agent-lb-share) pool, plus sign-in from the chat.
- **Shared browser:** one Chromium that you and your agents both see and control, as a pane.
- **Loops:** recurring prompts with a schedule, a hard cap and pause/resume.
- **Workspaces:** a folder in a repo with a charter, a board and a wiki that several agents share.
- **Skill pills:** one-tap instructions attached to your next message.
- **Voice and dictation**, both optional.

## Try it

You need:

- Node 20 or newer and [pnpm](https://pnpm.io) 10
- [Claude Code](https://claude.com/claude-code) or Codex installed
- **[agent-lb](https://github.com/Eliebibs/agent-lb-share) running on the same machine, for Claude agents.** sageControl only sends Claude traffic through agent-lb's subscription route, so it can never fall back to paid API billing. Without agent-lb, Claude agents refuse to start. Codex agents use your normal Codex sign-in.

```bash
git clone https://github.com/Eliebibs/sagecontrol-open.git
cd sagecontrol-open
pnpm install
pnpm env:up:authenticated
```

That starts a local relay (with an embedded database, so no Postgres, Redis or Docker), the web app and a daemon, already signed in to a throwaway account. Open the `Open:` URL it prints. `pnpm env:down` stops everything.

New Claude agents start in bypass-permissions mode by default. Pick another mode in the new-agent screen, or change the default in Settings.

## Parts

| Path | What it is |
|---|---|
| `packages/happy-app` | The app: web, iOS, Android (Expo) and macOS desktop (Tauri, in `src-tauri`) |
| `packages/happy-cli` | The CLI and the daemon that runs agents on your machine |
| `packages/happy-server` | The relay that syncs encrypted state between devices |
| `packages/happy-wire` | Types shared by all three |
| `packages/feedback-server` | Optional: stores feedback sent from the app |

## Run your own relay

With no relay configured, builds talk to Happy's public one. To host your own, deploy `Dockerfile.server` anywhere that runs containers and set:

- `DATABASE_URL`: a Postgres database
- `HANDY_MASTER_SECRET`: a long random secret
- `PORT`: the port to listen on

Then point the clients at it: `EXPO_PUBLIC_HAPPY_SERVER_URL` when building the app, `HAPPY_SERVER_URL` for the CLI and daemon.

## Build the desktop app (macOS)

Needs Rust and Xcode command line tools.

```bash
cd packages/happy-app
SAGECONTROL_RELAY_URL=https://your-relay.example pnpm tauri:build:production
```

Before you ship builds, change the app identifier (`dev.sagecontrol.app`) in `app.config.js` and `src-tauri/*.conf.json` to your own. For iOS and Android, set `EAS_PROJECT_ID` and `EAS_OWNER` to your Expo project.

## Use agent-lb

The daemon and the panel use agent-lb at `http://127.0.0.1:2455` on the machine running your agents. Connect a Claude subscription in agent-lb, or type `/login` in a Claude chat.

## Add your own skills

Skill pills live in `packages/happy-app/sources/components/skillPills.ts`. Each has a key, a label and an instruction that is sent with the next message. Point an instruction at any skill installed on your machine.

## Optional settings

| Variable | Where | What it does |
|---|---|---|
| `OPENAI_API_KEY` | relay | Live voice |
| `ANTHROPIC_API_KEY` | relay | The voice assistant's "think" step |
| `EXPO_PUBLIC_VOICE_PROJECTS` | app | Projects voice can start agents in, as `web=/path,api=/path` |
| `MOONSHOT_API_KEY` | daemon | Kimi agents |
| `GEMINI_OAUTH_CLIENT_ID`, `GEMINI_OAUTH_CLIENT_SECRET` | CLI | `happy connect gemini` |

Dictation runs locally with `whisper-cli` and `ffmpeg` from Homebrew, with models in `~/.sagecontrol/whisper-models`.

## License

MIT. See [LICENSE](LICENSE).
