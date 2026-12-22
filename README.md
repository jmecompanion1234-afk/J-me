# J-me

**J-me listens along to a podcast, a call, a meeting or a live room and puts what was just
mentioned on screen: links, pictures, videos, songs, answers.**

Like Jamie on the Joe Rogan show: nobody asks him to prepare, but when someone says "pull
that up," it is up. J-me hears the talk, works out what someone would want to look at next,
and has it ready as a card. Cards fade as the conversation moves on.

It is free and open source, and it runs on your own computer. The sound and the transcript
never leave it.

## Get it

| | What you need | How |
|---|---|---|
| **Windows app** | Windows 10 or 11, 64-bit | [Download the installer](https://github.com/jmecompanion1234-afk/J-me/releases/latest) and run it |
| **Mac app** | Apple silicon, macOS 14.2 or later | [Download the .dmg](https://github.com/jmecompanion1234-afk/J-me/releases/latest), then one step to open it (below) |
| **Browser extension** | Chrome or Edge | [Download the zip](https://github.com/jmecompanion1234-afk/J-me/releases/latest/download/J-me-extension.zip) and load it (steps below) |

### The Windows app

1. Download `J-me-Setup-….exe` (about 190 MB) from the
   **[latest release](https://github.com/jmecompanion1234-afk/J-me/releases/latest)** and run it.
   It is not code-signed yet, so Windows SmartScreen warns the first time: **More info**, then
   **Run anyway**.
2. J-me opens on a welcome screen. The speech models (about 250 MB) download by themselves.
   The brain is one button: J-me picks a size that fits the computer (1 GB, 1.9 GB or 4.7 GB).
   If [Ollama](https://ollama.com) is already running, J-me uses that and downloads nothing.
3. Press **▶ Play the demo** to see it work. Then pick what to listen to, flip the switch, and
   play anything: a podcast, a video, a call, a live room.

No browser and no account are needed. From version 0.12.0 the app keeps itself up to date: a
newer version is fetched in the background and goes in when you close J-me. (An older version
does not: download the newest installer once and run it over the old one. Settings and models
are kept.)

### The Mac app

1. Download `J-me-…-mac-arm64.dmg` from the
   **[latest release](https://github.com/jmecompanion1234-afk/J-me/releases/latest)**, open it,
   and drag J-me into Applications.
2. Open J-me. It is not signed by Apple yet, so the first time macOS says *Apple could not
   verify "J-me" is free of malware that may harm your Mac or compromise your privacy.* Close
   that, open **System Settings, Privacy & Security**, scroll to the line about J-me, and press
   **Open Anyway**. This is needed once.
3. From there it is the same as on Windows: the welcome screen, the demo, the switch. macOS
   asks for the microphone the first time you use it.

The Mac app is new and has been tried on one Mac. It tells you when a newer version is out
but does not install it by itself. More in [docs/MAC.md](docs/MAC.md).

### The browser extension

1. Download **[J-me-extension.zip](https://github.com/jmecompanion1234-afk/J-me/releases/latest/download/J-me-extension.zip)**
   and unzip it.
2. Open `chrome://extensions` (Edge: `edge://extensions`), turn on **Developer mode**, press
   **Load unpacked**, pick the `extension` folder, and pin the J-me icon.
3. Click the icon on any tab with a video or a call. The first time, J-me downloads its models
   in the background (about 100 MB for speech, about 1 GB for the brain). Then cards appear in
   the side panel.

For a call in another app, or the room you are in, open the J-me panel and flip **Microphone**.

## Using it

- **Flip the switch.** Choose **This computer's sound**, **The microphone**, or **Both** (a
  call: them and you), and switch on. Cards appear a few seconds behind the talk.
- **Open a card** for its links, pictures and videos. **Star** it to keep it. **Type a
  question** to put your own card at the front.
- **Say it out loud.** "Pull up a picture of the Saros dial." "Let's ask Perplexity whether…"
  "Pull up the song…" The card is made from what was said; nothing is typed.
- **In the app:** the window stays on top of what you are watching, a fullscreen video
  included. `Ctrl+Shift+J` shows or hides it and `Ctrl+Shift+L` starts or stops listening
  (`Cmd` on a Mac).

The full guide, with every button, is **[docs/HOW_TO_USE.md](docs/HOW_TO_USE.md)**.

## What it does

- **Links, pictures and videos.** Each card carries its web links, and the pictures and
  videos that go with it run as two strips across the top. A video plays inside J-me.
- **Questions for your AI.** A question the talk raises becomes a card with one button that
  opens it in ChatGPT, Claude or Perplexity, in your own account. Add your own API key and the
  answer appears inside the card.
- **Songs, films and shows.** Name one and its card shows the cover or poster, who made it
  and when, a 30-second sample of a song, and where to hear or watch it.
- **The calculator.** A sentence whose own numbers contradict each other ("25% x, 50% y and
  50% z") becomes a red card with the arithmetic.
- **Your own documents.** Point J-me at a folder (notes, minutes, contracts, PDFs, Word
  files) and every card searches your files before the web. Two switches, **📄 docs** and
  **🌐 web**, turn each source on or off.
- **Hosting a live room.** Open the room's page beside the cards (a Space on X, a stream with
  a chat). J-me turns the song requests in its comments into cards, keeps your plan for the
  show on hand, and can save the transcript with who said what.
- **For your agents.** A local MCP server gives Claude Code, Codex, Cursor and others the live
  cards and transcript. See [docs/AGENTS.md](docs/AGENTS.md).

## Privacy

Speech recognition and the brain run on your computer. Nothing is sent anywhere except:

- the lookups for cards that earn one (Wikipedia, DuckDuckGo, Wikimedia Commons, YouTube, and
  open catalogues for songs and shows; only the search words go out),
- the one-time model downloads,
- the app asking GitHub whether there is a newer version (settings can switch this off),
- and whatever you choose to hand to your own AI.

There is no account, no telemetry and no server.

## Status

Early, working, rough edges. Windows is the app that has been used most. The Mac app (Apple
silicon) is new and has been tried on one machine. Linux can run it from source with the
microphone only.

## For developers

Run it from source, build the installers, or work on the code:
**[docs/DEVELOPING.md](docs/DEVELOPING.md)**. Contribution rules are in
[CONTRIBUTING.md](CONTRIBUTING.md), the design in [docs/SPEC.md](docs/SPEC.md).

## License

MIT.
