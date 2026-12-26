# Threads

The sidebar: every Claude and Codex thread on this Mac, by project, then Recents. For how to use it, see the [main README](../README.md).

The commands here use the `cmux` alias that [`setup.sh`](../setup.sh) adds.

## Files

| File | What it does |
|---|---|
| `view.js` | Draws the sidebar and its menus. Runs inside cmux |
| `threads.py` | Sends the thread list to the sidebar and carries out its clicks. Runs in the background |
| `cmux-app.json` | The add-on's permissions, the `/` commands and the prompt buttons |
| `catalog.json` | The two commands `threads.py` uses to talk to the sidebar |
| `local.rmux.threads.plist` | The login item that keeps `threads.py` running |
| `test.js` | Checks the menus |

## How the two halves talk

- **List:** every 5 seconds `threads.py` reads cmux's index and, when something changed, runs `cmux threads set`.
- **Clicks:** `threads.py` waits in `cmux threads next`. A click answers it, `threads.py` does the work, then waits again. An unanswered wait ends after 20 seconds and starts over.
- **If `threads.py` isn't running:** a click opens the thread in its own space instead of a tab, and starting a chat shows an error.

`python3 threads.py` runs it by hand, and `--once` sends the list once.

## Changing it

| To change | Edit | Then |
|---|---|---|
| Prompts or `/` commands | `cmux-app.json` | `cmux ext dev . --once` |
| How the sidebar looks or its menus | `view.js` | `node test.js && cmux ext dev . --once` |
| What gets listed, or what a click does | `threads.py` | `python3 threads.py --test`, then restart it (below) |
| Permissions (`scopes`) | `cmux-app.json` | Remove and reinstall (below) |

Installing over the top doesn't grant new permissions; the add-on has to be removed first. cmux asks to confirm each step, and pins, names and archives may be lost:

```bash
cmux apps remove --app local/threads
cmux apps install local/threads
```

Two traps in `view.js`:
- Text in cmux is selectable, so it swallows clicks. Each row has an invisible button on top of its text.
- cmux's tab list doesn't follow the tab you click. The highlight reads each window's own record instead, which is what `window_record:read` is for.

## Login item

`setup.sh` turns it on and fills in the right home folder. By hand (the file has mine written in it):

```bash
cp ~/projects/rmux/threads/local.rmux.threads.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.rmux.threads.plist
```

Restart it after editing `threads.py`:

```bash
launchctl kickstart -k gui/$(id -u)/local.rmux.threads
```

Turn it off for good:

```bash
launchctl bootout gui/$(id -u)/local.rmux.threads
rm ~/Library/LaunchAgents/local.rmux.threads.plist
```

It logs problems to `~/Library/Logs/rmux-threads.log`. Lines like `apps.host: signal 9` came up when the sidebar was reloaded, and it recovered by itself.

## Known limits

- A thread running in another app shows as working only while its file changed in the last 30 seconds, so a long silent step loses its spinner.
- If starting a chat or terminal fails, nothing shows on screen. The error is in the log.
- A space other than Home gets its own row only if it's pinned or has no thread open in it.
