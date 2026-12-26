# rmux

My setup of [cmux](https://github.com/manaflow-ai/cmux): Claude and both ChatGPT (Codex) accounts in one app, with a sidebar that works like the Codex app's.

It is not a fork. It is the stock cmux nightly, a few settings, and one add-on I own (`threads/`), so cmux can keep updating itself.

## What's here

| File | What it is |
|---|---|
| [`threads/`](threads/README.md) | The sidebar add-on, the script that feeds it, and its login item |
| [`cmux-next.json`](cmux-next.json) | A copy of my cmux settings. The live file is `~/.config/cmux-next/cmux-next.json` |

## How it works

```
Claude and Codex threads on this Mac
        │  cmux indexes them
        ▼
threads.py  (starts at login, checks every 5 s)
        │  sends the list          ▲  picks up clicks
        ▼                          │
Threads sidebar in cmux ───────────┘
```

A cmux add-on can only see chats already open in cmux, and can't open a thread as a tab. `threads.py` does both for it.

## Using it

**Sidebar**
- Click a thread: opens as a tab. Click it again: goes to that tab.
- Click a folder: collapses or expands it. **+** starts a chat there, with whichever of Claude or Codex the folder used last.
- Right-click a folder: new Claude or Codex chat, terminal, Show in Finder, collapse, archive all.
- Right-click a thread: open in a tab or its own space, pin, rename, mark read or unread, new chat in its folder, archive.
- Spinner: working. Dot: finished while I wasn't looking.
- "Archived" at the bottom brings threads back.

**Message box**
- Buttons over it: Plan before coding, Find and fix a bug, Review my changes, Catch me up.
- Type `/` for: `plan`, `fix`, `explain`, `review-changes`, `tests`, `cleanup`, `catch-up`, `commit-message`.
- Both fill in text. Neither sends it.

## Settings I changed

| Setting | Value | Why |
|---|---|---|
| `sidebar.workspaceListApp` | `local/threads` | Use my sidebar instead of the built-in one |
| `sidebar.look` | `claude` | Sidebar styled like the Claude app |
| `sidebar.groupBy` | `folder` | Only matters if I go back to the built-in sidebar |
| `agentPane.display.transcriptLook` | `claude` | Chats styled like the Claude app |
| `agentPane.emptyChatComposerPosition` | `center` | Message box in the middle of a new chat |
| `appearance.background` | `martin-pandemonium` | The painting behind everything |
| `agents.trust.autoTrust` | `true` | Agents start in my project folders without asking first |
| `computerUse.mode` | `askEveryTime` | Agents ask before using other apps on the Mac |

The rest are cmux's defaults. After changing a setting, refresh the copy here:

```bash
cp ~/.config/cmux-next/cmux-next.json ~/projects/rmux/cmux-next.json
```

## Good to know

- The sidebar shows threads from every app, not just cmux. If one is running in the ChatGPT or Claude app, don't message it from cmux too: both could edit the same files.
- Pins, names and archives live only in this sidebar. The Claude and Codex apps don't see them, and removing the add-on may delete them.
- The second ChatGPT account lives in `~/.cmux/accounts/codex-2` and shares its threads with the first. I haven't checked which account an old thread continues on.
- Sign-ins are never in this repo. Keep it that way: don't commit anything from `~/.cmux`, `~/.codex` or `~/.claude`.

## Set up on a new Mac

Not tested from scratch. Needs Homebrew Python and the cmux NEXT nightly in `/Applications/cmux NIGHTLY.app`.

1. Open cmux and sign in to each account.
2. Clone this repo to `~/projects/rmux`.
3. Make `cmux` work in a terminal (it isn't on the path by default). Add this to `~/.zshrc`, then open a new terminal:
   ```bash
   alias cmux='"/Applications/cmux NIGHTLY.app/Contents/Resources/bin/cmux"'
   ```
4. Copy the settings. This replaces any already there:
   ```bash
   cp ~/projects/rmux/cmux-next.json ~/.config/cmux-next/cmux-next.json
   ```
5. Install the sidebar, and click **Install** when cmux asks:
   ```bash
   cd ~/projects/rmux/threads && cmux ext dev . --once && cmux apps install local/threads
   ```
6. Turn on the login item: see [threads/README.md](threads/README.md#login-item).

## If something breaks

| Problem | Try |
|---|---|
| Sidebar is empty or out of date, or clicks do nothing | Read `~/Library/Logs/rmux-threads.log`, then restart the script: `launchctl kickstart -k gui/$(id -u)/local.rmux.threads` |
| Sidebar broke after a cmux update | `cd ~/projects/rmux/threads && cmux ext dev . --once` prints the error |
| The open thread isn't highlighted | A permission is missing. [Reinstall the add-on](threads/README.md#changing-it) |
| I want the built-in sidebar back | `cmux settings reset sidebar.workspaceListApp` |
| The whole window freezes | Leave it open and look in `~/Library/Logs/com.cmuxterm.app.nightly/hangs/`. The four on record (Dec 25–26, 2026) lasted 2–4 s, came as cmux started, and hit while the Mac was short on memory |
