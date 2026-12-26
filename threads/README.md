# Threads

The Codex app's sidebar in cmux: every Claude and Codex thread on this Mac, by project, then Recents.

- `view.js` draws it. `threads.py` feeds it from cmux's own thread index
  and carries out its clicks (open a thread or start a chat as a tab), because an add-on can't.
- `python3 threads.py` keeps it current, `--once` sends once, `--test` checks the logic. `node test.js` checks the menus.
- On: `cmux settings set sidebar.workspaceListApp local/threads`. Off: `cmux settings reset sidebar.workspaceListApp`.
- Names, pins and archives set in the sidebar stay in the sidebar: the Claude and Codex apps don't see them.
- The `/` commands and the prompt buttons over the message box are text in `cmux-app.json`.
- After editing `view.js` or a manifest: `cmux ext dev . --once`.
- It starts at login from `~/Library/LaunchAgents/local.rmux.threads.plist` and logs to `~/Library/Logs/rmux-threads.log`.
  Stop it for good: `launchctl bootout gui/$(id -u)/local.rmux.threads`, then delete that plist.
