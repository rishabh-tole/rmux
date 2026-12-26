// threads.py sends the list with `cmux threads set`: newest first,
// {key, title, project, folder, live, busy}. project and folder are null for a thread with no project.
// An add-on cannot resume a thread or start a chat as a tab, so clicks go to threads.py too:
// it waits in `cmux threads next` for the next one and runs it.
const PAGE = 5, RECENT = 15
const [threads, setThreads] = signal([])
const [unread, setUnread] = signal({}) // thread key -> it finished while you were not looking at it
const order = [] // project folders keep their place while cmux runs, so rows do not move under the pointer
let onScreen = () => false

const receive = async ({ threads: json }) => {
  const next = JSON.parse(json), was = new Map(threads().map((t) => [t.key, t]))
  const done = next.filter((t) => was.get(t.key)?.busy && !t.busy && !onScreen(t))
  if (done.length) setUnread((u) => ({ ...u, ...Object.fromEntries(done.map((t) => [t.key, true])) }))
  setThreads(next)
  // Shown at the next start until threads.py sends again. 100, because cmux keeps at most 64 KB a value.
  await cmux.storage.set("threads", next.slice(0, 100))
  return { count: next.length }
}

const queue = []
let waiting = null // answers the `cmux threads next` that waits now
let heard = 0 // when threads.py last took a request: it is away for a moment while it runs one
const running = () => waiting || Date.now() - heard < 10000
const take = () => {
  heard = Date.now()
  waiting?.({}) // an older wait whose threads.py is gone
  if (queue.length) return queue.shift()
  return new Promise((answer) => {
    const mine = (r) => { if (waiting === mine) waiting = null; heard = Date.now(); answer(r) }
    waiting = mine
    cmux.timer.after(20000, () => mine({}))
  })
}
const failed = (e) => cmux.toast({ title: "That didn't work", message: e.message, tone: "danger" })
const ask = (request) => { if (waiting) waiting(request); else queue.push(request) }

const renderThreads = () => {
  const spaces = cmux.watch("workspace.list")
  const tabs = cmux.live("tab.list", {}, { events: ["tab.changed"], select: (v) => (Array.isArray(v) ? v : v?.tabs ?? []) })
  // What each window shows. The tab and workspace lists carry only cmux's shared selection, which a click in a window does not move.
  const windows = cmux.live("window_record.list", {}, { events: ["window_record.changed"], select: (v) => (Array.isArray(v) ? v : []) })
  const chats = cmux.live("agent_chat.list", {}, { events: ["agent_chat.changed"], select: (v) => v?.chats ?? [] })
  const [shown, setShown] = cmux.state("shown", {}) // project -> how many threads it lists; 0 is collapsed
  const [marks, setMarks] = cmux.state("marks", {}) // thread key -> {name, pin, archived}, kept in this sidebar only
  const [renaming, setRenaming] = signal(null)
  const [clicked, setClicked] = signal(null) // highlighted at once, while cmux opens it
  cmux.timer.after(50, async () => {
    const saved = await cmux.storage.get("marks")
    if (saved) setMarks((now) => ({ ...saved, ...now }))
    const kept = await cmux.storage.get("threads")
    if (kept && !threads().length) setThreads(kept)
  })

  const mark = (t, change) => {
    setMarks((m) => ({ ...m, [t.key]: { ...m[t.key], ...change } }))
    cmux.storage.set("marks", marks()).catch(failed)
  }
  const is = (t, what) => marks()[t.key]?.[what]
  const name = (t) => is(t, "name") || t.title

  const list = () => spaces.value() ?? []
  const chatById = computed(() => new Map((chats() ?? []).map((c) => [c.id, c])))
  const front = computed(() => (windows() ?? []).map((w) => w.record).filter((r) => r?.open !== false)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))[0])
  const frontSession = computed(() => {
    const tab = front()?.selected_tabs?.[front().focused_pane]
    return tab && (tabs() ?? []).find((t) => t.id === tab)?.extra?.agent?.session
  })
  const visible = (t) => !!t.live && t.live === frontSession()
  onScreen = visible
  const working = (t) => t.busy || chatById().get(t.live)?.state === "working"
  const isUnread = (t) => !visible(t) && (unread()[t.key] ?? chatById().get(t.live)?.unread)
  const selected = computed(() => clicked() ?? threads().find(visible)?.key)
  // Home, pinned workspaces, and any that show no thread (a new chat, a terminal), so nothing open is out of reach.
  const others = computed(() => {
    const taken = new Set(threads().map((t) => chatById().get(t.live)?.workspace))
    return list().filter((w) => w.extra?.kind === "home" || w.pinned || w.extra?.pinned || !taken.has(w.id))
  })

  // workspace.focus moves only cmux's shared selection, not this window.
  const show = (id) => cmux.actions.run("goToWorkspace", { workspace: id }).catch(failed)
  const newSpace = (t) => cmux.actions.run("agentChat.view", { key: t.key }).catch(failed)

  const open = (t) => {
    if (clicked() === t.key) return // a double click opens it once
    setUnread((u) => ({ ...u, [t.key]: false }))
    if (!running()) return newSpace(t) // threads.py is not running
    setClicked(t.key)
    ask({ do: "open", key: t.key })
    cmux.timer.after(1500, () => setClicked((k) => (k === t.key ? null : k)))
  }
  const start = (folder, harness) => {
    if (!running()) return failed({ message: "threads.py isn't running, so the sidebar can't start chats." })
    ask({ do: "new", folder, harness })
  }

  const threadMenu = (t) => () => [
    Button("Open in Tab", () => open(t())),
    Button("Open in New Space", () => newSpace(t())),
    Divider(),
    Button(is(t(), "pin") ? "Unpin" : "Pin", () => mark(t(), { pin: !is(t(), "pin") })),
    Button("Rename…", () => setRenaming(t().key)),
    Button(isUnread(t()) ? "Mark as Read" : "Mark as Unread", () => { const on = !isUnread(t()); setUnread((u) => ({ ...u, [t().key]: on })) }),
    ...(t().folder ? [Divider(), Menu("New Chat in " + t().project, newChats(t().folder))] : []),
    Divider(),
    Button(is(t(), "archived") ? "Unarchive" : "Archive", () => mark(t(), { archived: !is(t(), "archived") })),
  ]
  const newChats = (folder) => [
    Button("Claude", () => start(folder, "claude")),
    Button("Codex", () => start(folder, "codex")),
  ]
  const folderMenu = (p, folder) => () => [
    Menu("New Chat", newChats(folder)),
    Button("New Terminal", () => ask({ do: "terminal", folder })),
    Divider(),
    Button("Show in Finder", () => ask({ do: "finder", folder })),
    Button(shown()[folder] === 0 ? "Expand" : "Collapse", () => fold(folder)),
    Divider(),
    Button("Archive All Threads", () => p().items.forEach((t) => mark(t, { archived: true }))),
  ]

  // The button lies over the text, not around it: cmux makes a Text selectable,
  // so it swallows a mouse click. The HStack with a Spacer makes the button fill the row.
  const line = (children, on, tap, menu) => {
    const cover = Button(HStack({ spacing: 0 }, [Spacer()]), tap).frame({ height: 32 }).cursor("pointer")
    return ZStack([
      HStack({ spacing: 6 }, children).paddingHorizontal(12).frame({ maxWidth: "infinity", height: 32 }).cornerRadius(8)
        .background(() => (on() ? cmux.theme.selected : null)),
      menu ? cover.contextMenu(menu) : cover,
    ]).paddingHorizontal(4)
  }

  const label = (text) => Text(text).font("body").lineLimit(1).fade(16).frame({ maxWidth: "infinity", alignment: "leading" })
  const heading = (text) => Text(text).font("body").secondary().padding({ leading: 16, top: 16, bottom: 4 })

  const thread = (t, indent) => VStack({ spacing: 0 }, [() => (renaming() === t().key
    ? TextField(name(t()), {
      autofocus: true, placeholder: t().title, onCancel: () => setRenaming(null),
      onSubmit: (text) => { mark(t(), { name: text.trim() }); setRenaming(null) },
    }).padding({ leading: indent + 16, trailing: 12, top: 7, bottom: 7 })
    : line([
      label(() => name(t())).padding({ leading: indent }),
      Spacer(),
      () => (working(t()) ? Circle().stroke("secondary").strokeWidth(1.5).trim({ from: 0, to: 0.75 }).frame({ width: 11, height: 11 }).loop({ effect: "spin", period: 1 })
        : isUnread(t()) ? Circle().fill("accent").frame({ width: 7, height: 7 }) : null),
    ], () => selected() === t().key, () => open(t()), threadMenu(t)))])

  // The first threads of one list, then Show more.
  const page = (id, all, size, indent) => {
    const count = () => shown()[id] ?? size
    return [
      ForEach({ items: () => all().slice(0, count()), key: (t) => t.key }, (t) => thread(t, indent)),
      () => count() === 0 || all().length <= size ? null : line(
        [label(() => (count() < all().length ? "Show more" : "Show less")).secondary().padding({ leading: indent }), Spacer()],
        () => false, () => setShown((s) => ({ ...s, [id]: count() < all().length ? count() + 10 : size }))),
    ]
  }
  const fold = (id, size = PAGE) => setShown((s) => ({ ...s, [id]: (s[id] ?? size) ? 0 : PAGE }))

  const current = computed(() => threads().filter((t) => !is(t, "archived")))
  const pinned = computed(() => current().filter((t) => is(t, "pin")))
  const archived = computed(() => threads().filter((t) => is(t, "archived")))
  const projects = computed(() => {
    const by = new Map()
    for (const t of current()) if (t.folder && !is(t, "pin")) by.set(t.folder, [...(by.get(t.folder) ?? []), t])
    // A project not placed yet goes just above the next older one.
    const recent = [...by.keys()]
    for (let i = recent.length - 1; i >= 0; i--) {
      if (order.includes(recent[i])) continue
      order.splice(i + 1 < recent.length ? order.indexOf(recent[i + 1]) : order.length, 0, recent[i])
    }
    return order.filter((f) => by.has(f)).map((folder) => ({ folder, items: by.get(folder) }))
  })

  return VStack({ spacing: 0 }, [
    ForEach({ items: others, key: (w) => w.id }, (w) => line([
      Icon(() => (w().extra?.kind === "home" ? "house" : w().pinned || w().extra?.pinned ? "pin" : "rectangle")).size(14).secondary(),
      label(() => w().name), Spacer(),
    ], () => (front() ? front().workspace_key === w().extra?.key : w().focused) && !selected(), () => show(w().id))),
    () => (pinned().length ? heading("Pinned") : null),
    ForEach({ items: pinned, key: (t) => t.key }, (t) => thread(t, 0)),
    ForEach({ items: projects, key: (p) => p.folder }, (p, folder) => VStack({ spacing: 0 }, [
      HStack({ spacing: 0 }, [
        line([Icon("folder").size(14).secondary(), label(() => p().items[0].project), Spacer()], () => false,
          () => fold(folder), folderMenu(p, folder)),
        // A new chat with the agent this project used last.
        Button(Icon("plus").size(14).secondary(), () => start(folder, p().items[0].key.startsWith("codex") ? "codex" : "claude"))
          .cursor("pointer").padding({ trailing: 4 }),
      ]),
      ...page(folder, () => p().items, PAGE, 20),
    ])),
    heading("Recents"),
    ...page("", current, RECENT, 0),
    () => (archived().length ? line([label(() => "Archived (" + archived().length + ")").secondary(), Spacer()], () => false, () => fold("archived", 0)) : null),
    ForEach({ items: () => ((shown().archived ?? 0) ? archived() : []), key: (t) => t.key }, (t) => thread(t, 0)),
  ])
}

globalThis.__cmuxAppExports = { renderThreads, setThreads: receive, nextRequest: take }
