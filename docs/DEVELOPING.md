# Developing J-me

Running J-me from source, building the installers, and finding your way around the code.
For using J-me, see [HOW_TO_USE.md](HOW_TO_USE.md). For the rules of contributing, see
[CONTRIBUTING.md](../CONTRIBUTING.md).

## Run it from source

You need [Node.js](https://nodejs.org) 24 or newer. [Ollama](https://ollama.com) is optional:
with it J-me uses the 7B brain it was tuned on; without it the desktop app offers its built-in
brain.

```
git clone https://github.com/jmecompanion1234-afk/J-me.git
cd J-me
npm install
npm run setup     # downloads the speech models (~250 MB) and, with Ollama, pulls a brain that fits
```

Then start it one of three ways:

| | Windows | macOS, Linux |
|---|---|---|
| **The desktop app** | `J-me-app.cmd` or `npm run app` | `npm run app` |
| **The page in a browser tab** | `J-me.cmd` | `./jme.sh` |
| **The page, open to a phone on the same Wi-Fi** | `J-me-shared.cmd` | `./jme.sh --shared` |

The page opens at http://localhost:8787. With Ollama running, the browser extension uses its
brain too, automatically.

On a Mac, read [MAC.md](MAC.md) first: `npm install` needs one extra step there.

## Build the installers

An installer is built on the kind of computer it is for.

```
npm run dist        # the installer, in dist/
npm run dist:dir    # only the unpacked app, quicker to test
```

- **Windows:** `dist/J-me-Setup-<version>.exe` (about 190 MB); unpacked,
  `dist/win-unpacked/J-me.exe`. Not code-signed, so SmartScreen warns on first run.
- **Mac:** `dist/J-me-<version>-mac-arm64.dmg`; unpacked, `dist/mac-arm64/J-me.app`. Signed
  "ad hoc" unless a certificate from Apple is configured. Details in [MAC.md](MAC.md).

The installed app needs no Node and no clone. On first run it downloads the speech models into
the user's data folder (`%APPDATA%\J-me` on Windows, `~/Library/Application Support/J-me` on a
Mac) and offers the built-in brain: a Qwen 2.5 model run inside J-me by llama.cpp
(node-llama-cpp; on the graphics card through Vulkan on Windows, Metal on a Mac). The size is picked for the
machine and can be changed in settings:

| Size | Download | Picked when |
|---|---|---|
| 7B | 4.7 GB | 6 GB or more of memory on a graphics card of its own |
| 3B | 1.9 GB | 3 GB or more |
| 1.5B | 1 GB | only the graphics built into the processor, or none |

On a Mac with Apple's own chip, the memory the chip shares with its graphics is what counts.

## Release it

The installed Windows app updates itself from the GitHub release (electron-updater), so a
release needs three files from `dist/`, not one: `J-me-Setup-<version>.exe`, its `.blockmap`,
and `latest.yml`. Without `latest.yml` no installed app sees the release. The tag is
`v<version>`. On a Mac, and anywhere else, the app only compares its version with the latest
release's tag and shows a line that opens the download page.

`node tools/update_test.mjs --exe INSTALLED/J-me.exe --feed dist` checks the whole path on
Windows: it serves `dist/` locally, starts an installed, older J-me pointed at it
(`JME_UPDATE_URL`), and watches it fetch the newer version, put it in and open again.

## Test it

```
npm run check                                              # TypeScript, engine and extension
node tools/desktop_test.mjs FILE.wav --seconds 60 --system # the desktop app, end to end
node tools/desktop_test.mjs FILE.wav --exe dist/win-unpacked/J-me.exe   # the built app, from an empty data folder
node tools/desktop_test.mjs --demo                         # plays the demo muted and checks its captions
node tools/ext_test.mjs FILE.wav --brain ollama            # the extension, in Playwright's Chromium
```

`FILE.wav` is any 16 kHz mono speech file standing in for the microphone. There is none in the
repository: `tools/tts_sample.ps1` (Windows) speaks `samples/cues.txt` into one, and
[MAC.md](MAC.md) has the Mac equivalent. The options of each harness are listed at the top of
its file.

## Run it over a recording

For a finished episode: build the whole episode's cards from its captions, and a companion
page that follows the video, which a host can review and publish for the audience.

```
node engine/src/main.ts --backtest samples/demo.txt                       # a 3-minute sample, dry run
python tools/yt_captions.py "https://www.youtube.com/watch?v=VIDEO_ID"   # needs youtube-transcript-api
node engine/src/main.ts --backtest samples/VIDEO_ID.json --fetch
node engine/src/main.ts --companion sessions/backtests/VIDEO_ID.map.json --youtube VIDEO_ID --title "Episode"
```

## How it works

```
audio -> voice detection -> on-device speech to text -> rolling transcript
      -> a small local model proposes what someone would want pulled up right now
      -> a queue that scores, dedupes, fetches for the confident ones, and decays
      -> the cards: desktop window, browser side panel, page, phone, companion page
```

- **The ear:** Silero VAD and Moonshine. In the app and the Node engine through sherpa-onnx;
  in the extension through onnxruntime-web and transformers.js (WebGPU, or wasm on the CPU).
- **The brain:** Ollama when it is running; else the built-in model (the app), the browser's
  built-in model, or a small model in the browser through WebLLM (the extension).
- **Lookups:** Wikipedia and DuckDuckGo; pictures from Wikimedia Commons; videos from
  YouTube's results page; songs, films and shows from open catalogues (iTunes search, TVMaze).
  The Node engine and the app also search a folder of your own documents.

The design and its history are in [SPEC.md](SPEC.md); what is planned, in [NEXT.md](NEXT.md).

## Layout

```
desktop/           the desktop app: Electron shell (main.mjs), the engine process (host.ts), its page (ui/)
engine/src/        the core loop (Node + TypeScript, no build step), shared with the extension
extension/         Chrome/Edge: toolbar switch, side panel, settings, on-page overlay
extension/src/     the in-browser engine (ear, brains, offscreen page), bundled by npm run build:ext
ui/                the queue page served to a browser tab or a phone
scripts/           setup (models + Ollama), the extension build, the desktop build
tools/             test harnesses (Playwright), caption fetcher, probes
samples/           transcripts and a small documents folder to try things on
site/              the invitation page a host sends to listeners (static; the invitation is in the link)
docs/              how to use, the Mac notes, this page, the design spec, AGENTS.md (the bridge + MCP)
```

Working on the extension: edit under `extension/src/` or `engine/src/`, `npm run build:ext`,
reload the extension at `chrome://extensions`.
