#!/usr/bin/env python3
"""Feeds every Claude and Codex thread on this Mac to the Threads sidebar in cmux.

cmux add-ons can only see chats already opened in cmux, so this reads cmux's
own index (`cmux chats list`) and sends the list to the add-on when it changes.
It also carries out the clicks an add-on cannot: resume a thread or start a chat as a tab.
Titles stay on this Mac. `threads.py --once` sends once, `--test` checks the logic.
"""
import json, os, re, subprocess, sys, threading, time
from pathlib import Path

CMUX = "/Applications/cmux NIGHTLY.app/Contents/Resources/bin/cmux"
HOME = str(Path.home())
EVERY = 5
# shortcut: a thread running in another app counts as working while its file changed in the
# last 30 s, so a long silent step loses its spinner; upgrade when cmux's index reports state.
BUSY_MS = 30_000


def folder_of(cwd):
    """The project folder, or None for a chat that belongs to no project."""
    cwd = re.sub(r"/\.claude/worktrees/.*", "", cwd or "")
    return None if cwd in ("", HOME) or cwd.startswith(HOME + "/Documents/Codex/") else cwd


def build(chats, sessions, now_ms):
    live = {s["agentSessionId"]: s["sessionId"] for s in sessions if s.get("agentSessionId")}
    # Minute steps, so two running threads do not swap places on every read.
    chats = sorted(chats, key=lambda c: (-(c["updatedMs"] // 60_000), c["key"]))
    rows = []
    for c in chats:
        if c.get("archived") or c.get("parent"):
            continue
        folder = folder_of(c.get("cwd"))
        title = " ".join((c.get("displayName") or c.get("title") or "New thread").split())
        rows.append({"key": c["key"], "title": title[:120], "folder": folder,
                     "project": folder and os.path.basename(folder),
                     "live": live.get(c["sessionId"]), "busy": now_ms - c["updatedMs"] < BUSY_MS})
    return rows


def cmux(*args):
    out = subprocess.run([CMUX, *args], capture_output=True, text=True, timeout=30)
    if out.returncode:
        raise RuntimeError((out.stderr or out.stdout).strip()[-300:])
    return json.loads(out.stdout)


def app_open():
    """Whether the cmux app runs: its commands could otherwise start its background service."""
    return subprocess.run(["pgrep", "-qf", "cmux NIGHTLY.app/Contents/MacOS/"]).returncode == 0


def read():
    page = cmux("chats", "list", "--json", "-n", "1000")
    if not page.get("ready"):
        raise RuntimeError("cmux is still reading its threads")
    sessions = cmux("--json", "agents", "list")
    if isinstance(sessions, dict):
        sessions = next((v for v in sessions.values() if isinstance(v, list)), [])
    return build(page["chats"], sessions, time.time() * 1000)


def publish(rows):
    cmux("--json", "threads", "set", "--threads", json.dumps(rows))


def carry_out(request):
    """One click in the sidebar. Tabs go to the pane you are in."""
    do, folder = request.get("do"), request.get("folder")
    if do == "open":
        try:
            cmux("--json", "agent", "open-tab", cmux("--json", "chats", "open", request["key"])["sessionId"], "--focus")
        except (RuntimeError, KeyError):  # such as a thread whose folder is gone: cmux's own view says why
            cmux("--json", "agent", "view", "--key", request["key"])
    elif do == "new":
        chat = cmux("--json", "agents", "chat", "new", "--pane", "focused", "--harness", request["harness"], "--cwd", folder)
        cmux("--json", "agent", "open-tab", chat["result"]["chat"], "--focus")
    elif do == "terminal":
        cmux("--json", "tab", "new", "--cwd", folder)
    elif do == "finder":
        subprocess.run(["open", "-R", folder], check=True)


def serve():
    problem = None
    while True:
        try:
            if app_open():
                carry_out(cmux("--json", "threads", "next").get("value") or {})
                problem = None
                continue
        except (RuntimeError, ValueError, KeyError, OSError, subprocess.SubprocessError) as e:
            if str(e) != problem:
                problem = str(e)
                print("click:", problem, file=sys.stderr, flush=True)
        time.sleep(1)


def test():
    def chat(key, ms, cwd, **more):
        return {"key": key, "sessionId": key, "updatedMs": ms, "cwd": cwd, "title": key, **more}
    now = 10_000_000
    rows = build([chat("old", 0, "/p/a"), chat("new", now, "/p/a/.claude/worktrees/x"), chat("home", 60_000, HOME),
                  chat("sub", now, "/p/a", parent="new"), chat("gone", now, "/p/a", archived=True)],
                 [{"agentSessionId": "new", "sessionId": "s1"}], now)
    assert [r["key"] for r in rows] == ["new", "home", "old"]
    assert rows[0] == {"key": "new", "title": "new", "folder": "/p/a", "project": "a", "live": "s1", "busy": True}
    assert rows[1]["folder"] is None and not rows[2]["busy"]
    print("ok")


def main():
    if "--test" in sys.argv:
        return test()
    if "--once" in sys.argv:
        return publish(read())
    threading.Thread(target=serve, daemon=True).start()
    last, sent, problem = None, 0, None
    while True:
        if not app_open():
            last = None
            time.sleep(EVERY)
            continue
        try:
            rows = read()
            # Again each minute too: cmux drops the add-on's list when it restarts.
            if rows != last or time.monotonic() - sent > 60:
                publish(rows)
                last, sent = rows, time.monotonic()
            problem = None
        except (RuntimeError, ValueError, OSError, subprocess.TimeoutExpired) as e:  # cmux closed or restarting
            if str(e) != problem:  # once, not every read
                problem = str(e)
                print(problem, file=sys.stderr, flush=True)
        time.sleep(EVERY)


if __name__ == "__main__":
    main()
