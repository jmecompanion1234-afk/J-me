# J-me

**A private, on-device "pull that up" for any conversation.**

J-me listens to the video, call or room, and keeps a short queue of the web searches and
AI prompts the conversation is about to need. Items fade as the talk moves on. Anything
still in the queue is one tap away, links already fetched. Like Jamie on the Joe Rogan
show: nobody asks him to prepare, but when someone says "pull that up," it is up.

- **Local.** Speech recognition and the model that anticipates what you'll want run on
  your own machine, inside the browser. Audio and transcript never leave it. The only
  thing that goes out is the lookup for items that earn one.
- **A switch, not a workflow.** Click the icon on a tab, the queue opens beside the page
  in the browser's side panel, as wide as you drag it. Click again to stop. Nothing to install but the extension. For a call in another app
  or the room, the side panel has a microphone switch.
- **The calculator.** A sentence whose own numbers contradict each other ("25% x, 50% y
  and 50% z") becomes a red card with the arithmetic, instantly and without a model; any
  spoken figure gets priority as a search, so the claim is checkable as it is made.
- **Links, pictures, videos and questions.** Each card carries its web links, the
  pictures that go with it, and the videos, which run as two strips across the top of
  the panel as the talk moves. A video plays inside the panel when clicked.
  Questions the talk raises become cards with one button that opens them in your own
  AI (ChatGPT, Claude or Perplexity) in a window beside the video, with the moment baked
  in; add your own API key in settings and the answer lands inside the card instead.
- **Songs, films and shows.** When someone names a song, an album, a film or a series, its
  card shows the cover or poster, who made it and when, the cast of a show, a 30-second sample
  of a song, and where to hear or watch it. (In the desktop app and the developer install; the
  catalogues are open ones and only the title is sent.)
- **Any brain you like.** The extension finds the best one it can: Ollama if you run it,
  the browser's built-in model if it has one, else a small model in the browser itself.
  Every card also hands off to ChatGPT, Claude or Perplexity in your own account.
- **For the people watching too.** Run it over a finished episode and publish a
  companion page viewers open next to the video, synced to the player.
- **Say it out loud.** "Let's ask Perplexity whether…" turns the question into a card handed
  to Perplexity (or ChatGPT, or Claude, whichever was named). "Pull up a picture of the Saros
  dial" queues a strip of pictures of it; "pull up a video of Clickspring cutting the gears"
  queues videos; "pull up the 2006 Nature paper" looks it up. Nothing is typed, and the host
  never has to ask a guest to text them a link.
- **Your own documents.** Point it at a folder (notes, minutes, contracts, specs) and
  every card searches your files before the web, on this machine; the brain knows which
  documents are on hand and proposes lookups in their terms. Two pills in the J-me bar,
  **📄 docs** and **🌐 web**, switch each source on and off while it runs: documents only
  for a private meeting, web only for a podcast, both for a lecture. `samples/docs/` is a
  small folder to try with the demo transcript.
- **For your agents.** Switch on "share with a local agent" and `node engine/src/mcp.ts`
  is an MCP server (Claude Code, Codex, Cursor, Cortext): the live cards, the transcript,
  ask, pin, pause, wait for the next card. Nothing leaves the machine. See
  [docs/AGENTS.md](docs/AGENTS.md).

Status: early, working, rough edges. See [docs/HOW_TO_USE.md](docs/HOW_TO_USE.md). A host can send listeners an [invitation page](https://jmecompanion1234-afk.github.io/J-me/invite/).

## Install: the desktop app (Windows)

1. Download the installer from the **[latest release](https://github.com/jmecompanion1234-afk/J-me/releases/latest)**
   (`J-me-Setup-….exe`, about 190 MB) and run it. It is not code-signed yet, so Windows
   SmartScreen warns the first time: **More info**, then **Run anyway**.
2. J-me opens on a welcome screen. The speech models (about 250 MB) download by themselves;
   the brain is one button, sized for the machine (4.7 GB with a graphics card of 6 GB or more,
   1.9 GB with a smaller card, 1 GB on a laptop with none; settings can change the size), or
   nothing at all if [Ollama](https://ollama.com) is already running on the machine.
3. Press **▶ Play the demo** to see it work, then flip the switch on anything this computer
   is playing: a podcast, a video, a call, a live room.

Nothing else is needed: no browser, no account. What the app does is described under
"The desktop app" below and in [docs/HOW_TO_USE.md](docs/HOW_TO_USE.md).

## Install: the extension (Chrome or Edge, nothing else)

1. Download **[J-me-extension.zip](https://github.com/jmecompanion1234-afk/J-me/releases/latest/download/J-me-extension.zip)**
   (that link always gives the latest release) and unzip it. Or clone this repository;
   the folder is `extension/`.
2. Open `chrome://extensions` (Edge: `edge://extensions`), turn on **Developer mode**,
   press **Load unpacked**, pick the `extension` folder, and pin the J-me icon.
3. Click the icon on any tab with a video or call. The first time, J-me downloads its
   models in the background, once (about 100 MB for speech, about 1 GB for the brain
   unless the browser has a built-in model or Ollama is running). Then cards appear.
4. For Zoom, Teams or the room: right-click the icon, open the J-me panel, flip
   **Microphone**. Settings (which AI, which brain, the microphone permission) are
   behind ⚙ in that panel.

The brain, in order of preference: **Ollama** on this machine (the 7B model J-me was
tuned on; see below), the **browser's built-in model** (Chrome 138+, where available),
or **Qwen 2.5 3B inside the browser** through WebLLM on WebGPU, which works anywhere with
a GPU but is slow on integrated graphics (cards 30 to 45 seconds behind the talk). The
panel's status line says which one is running.

## The bigger brain: the developer install

Gives the extension the 7B brain and full web search, and adds the page switch (any
source, including the room, with a window that floats over anything), the phone as a
second screen, and the recorded-episode tools. You need [Node.js](https://nodejs.org) 24
or newer and [Ollama](https://ollama.com).

```
git clone https://github.com/jmecompanion1234-afk/J-me.git
cd J-me
npm install
npm run setup            # downloads the speech models (~250 MB), looks at the GPU,
                         # and pulls the brain that fits (7B with 6 GB+ of GPU memory, else 3B)
```

Then:

- **The desktop app (no browser, no extension):** double-click `J-me-app.cmd`, or `npm run app`.
  J-me opens in its own small window that stays on top of whatever you are watching, with a
  tray icon. Flip the switch and it listens to **this computer's sound** (any app: a video
  player, Zoom, Teams, a game) with no share dialog, to the **microphone**, or to **both** for
  a call. `Ctrl+Shift+J` shows or hides it from anywhere, `Ctrl+Shift+L` starts or stops
  listening. A card's link opens inside J-me, beside the cards, in a small built-in reader (or
  in your own browser, if you prefer). Settings (⚙) hold the brain, your documents folder (PDF
  and Word files too), the hand-off AI and the optional API key. 📋 is the plan: a playlist, topics, questions and links got ready
  ahead, kept in the documents folder so each project has its own, and put up as cards when picked or when the talk comes to them. For a live room (a Space on X, a stream with a chat),
  🌐 opens the page beside the cards and 💬 turns the song requests in its comments into
  cards. **▶ Play the demo** runs a
  recorded conversation through J-me and explains each kind of card as it appears. Capturing the computer's sound works on Windows and on a Mac
  (macOS 14.2 or later, built there: see [docs/MAC.md](docs/MAC.md)); the microphone works everywhere.
- **Windows, in a browser tab:** double-click `J-me.cmd` (`J-me-shared.cmd` also lets a phone on the same Wi-Fi open the page).
- **macOS / Linux:** `./jme.sh` (`./jme.sh --shared` for the phone).

The queue page opens. Pick a source, flip the switch. With Ollama running, the extension
uses it too, automatically.

### Building the Windows installer

```
npm run dist        # dist/J-me-Setup-<version>.exe (about 190 MB)
npm run dist:dir    # only the unpacked app, dist/win-unpacked/J-me.exe, quicker to test
```

The installer needs no Node and no clone: it installs the desktop app for the current user,
and the app downloads its speech models (about 250 MB) into `%APPDATA%\J-me\models` the
first time it runs, with the progress on the status line. The brain is Ollama when it is
running on the machine; when it is not, settings (⚙) offer the **built-in brain**: the same
Qwen 2.5 model run inside J-me by llama.cpp (node-llama-cpp, on the GPU through Vulkan), a
one-time download of 4.7 GB (7B, with 6 GB or more of memory on a graphics card of its own),
1.9 GB (3B, with 3 GB or more) or 1 GB (1.5B, for a machine with only the graphics built into
its processor, or none); the size can be changed in settings, and a size already fetched is kept. So the
installed app needs nothing else, and its first run opens on a welcome screen that shows both
downloads and offers the brain with one button. The installer is not code-signed, so Windows SmartScreen warns on first run
("More info", then "Run anyway"). `node tools/desktop_test.mjs FILE.wav --exe
dist/win-unpacked/J-me.exe` tests the built app from an empty data folder.

## What it looks like

A card appears a few seconds behind the talk, with the sentence that earned it. Open it
for the links. Star it to keep it. It fades when the conversation moves on and comes back
if the conversation does. Type a question of your own and it jumps the queue.

Run it over a recording instead (developer install):

```
node engine/src/main.ts --backtest samples/demo.txt                       # a 3-minute sample, dry run
python tools/yt_captions.py "https://www.youtube.com/watch?v=VIDEO_ID"   # needs youtube-transcript-api
node engine/src/main.ts --backtest samples/VIDEO_ID.json --fetch
node engine/src/main.ts --companion sessions/backtests/VIDEO_ID.map.json --youtube VIDEO_ID --title "Episode"
```

That writes a map of the whole episode's buffer and a companion page that follows the
video, which a host can review and publish for the audience.

## How it works

```
audio -> VAD -> on-device speech to text -> rolling transcript
      -> a small local model proposes what someone would want pulled up right now
      -> a queue that scores, dedupes, fetches for the confident ones, and decays
      -> the switch: browser overlay, page, phone as a second screen, companion page
```

In the extension, every stage runs in the browser: Silero VAD and Moonshine through
onnxruntime-web and transformers.js (WebGPU, or wasm on the CPU), the same engine core as
the Node version, and a brain from the list above. Lookups use Wikipedia and DuckDuckGo's
Instant Answer API; pictures come from Wikimedia Commons; videos from YouTube's own
results page, read the way a browser reads it. The Node engine adds Ollama, DuckDuckGo web search, and `--docs DIR`
to search a folder of your own notes for every item. Design notes in
[docs/SPEC.md](docs/SPEC.md).

## Layout

```
extension/         Chrome/Edge: toolbar switch, side panel (microphone), settings, on-page overlay
extension/src/     the in-browser engine (ear, brains, offscreen page), bundled by npm run build:ext
engine/src/        the core loop (Node + TypeScript, no build step), shared with the extension
desktop/           the desktop app: Electron shell (main.mjs), the engine process (host.ts), its page (ui/)
ui/                the queue page (developer install)
scripts/           setup (models + Ollama) and the extension build
tools/             caption fetcher, extension test harness (Playwright)
samples/           a short transcript to try the backtest on
site/              the invitation page a host sends to listeners (static; the invitation is in the link)
docs/              how to use, the design spec, the launch notes, AGENTS.md (the bridge + MCP)
```

Developing the extension: `npm install`, edit under `extension/src/` or `engine/src/`,
`npm run build:ext`, reload the extension. `node tools/ext_test.mjs FILE.wav --brain ollama`
plays a speech file through the whole pipeline in a Chromium with the extension loaded.

## Privacy

Nothing is sent anywhere except the lookups for staged items and the one-time model
downloads (Hugging Face for speech and the WebLLM brain; Chrome's own download for its
built-in model). There is no account, no telemetry, no server. Session logs from the
developer install stay in `sessions/` on your machine. The shared launchers open the page
to your local network only; do not use them on public Wi-Fi.

## License

MIT.
