# J-me on a Mac

What a Mac needs that Windows does not, from the first run on a Mac mini (Apple M4 Pro, macOS 26.3,
December 2026). Apple silicon only so far; an Intel Mac has not been tried. The download is the
`.dmg` on the [latest release](https://github.com/jmecompanion1234-afk/J-me/releases/latest).

## Using the download

The app is signed by its builder, not by Apple, so macOS refuses the first opening of a copy that
was downloaded: *Apple could not verify "J-me" is free of malware that may harm your Mac or
compromise your privacy.* Open it anyway, once (seen on macOS 26.3):

1. Drag J-me from the disk image into Applications and open it. Close the refusal.
2. System Settings, Privacy & Security, scroll down to the line about J-me, press **Open Anyway**,
   and confirm (the Mac may ask for your password or Touch ID).

A newer version does not install itself on a Mac: a line at the top of J-me says when one is
out and opens the download page. Download it and drag it over the old one.

After that it opens like any app. The first run downloads the speech models, about 250 MB, once.

Two permissions, both kept once given:

- **The microphone.** macOS asks the first time you switch the microphone on. Allow.
- **This computer's sound.** Needs macOS 14.2 or later. The first time, macOS either asks once
  or allows it quietly; on the Mac this was written from, it allowed it quietly and listed J-me
  under "System Audio Recording Only" by itself. If instead J-me's switch turns itself off with a
  note about Settings, open System Settings, Privacy & Security, **Screen & System Audio
  Recording**, switch J-me on under "System Audio Recording Only" (J-me never needs the screen),
  then quit and open J-me again.

The hotkeys are Cmd+Shift+J (show or hide) and Cmd+Shift+L (listen). On a PC keyboard plugged
into a Mac, Cmd is the Windows key, not Ctrl.

Open J-me from Applications (or Spotlight), not from a terminal: permissions belong to the
application that asked, and a terminal would be the one asking.

## Building it

- Node 24 or later. A Mac ships none: install from nodejs.org, or `brew install node`.
- `npm install`. **npm 11.21 and later skips install scripts it has not been told to allow** and prints
  "N packages have install scripts not yet covered by allowScripts". One of those is Electron's, which
  downloads the Electron binary; without it the app cannot start (no `node_modules/electron/dist`).
  Run it by hand once:
  ```
  node node_modules/electron/install.js
  ```
  (esbuild and node-llama-cpp need nothing: their binaries arrive as packages.)
- `npm run check`, then `npm run dist`. On a Mac that builds a `.dmg` for this Mac's chip in `dist/`,
  signed "ad hoc" unless `CSC_LINK` or `CSC_NAME` names a certificate from Apple. `npm run dist:dir`
  makes only `dist/mac-arm64/J-me.app`, in about a minute and a half, for trying things.
- Try the built app the way a person would: `open -a dist/mac-arm64/J-me.app`. Running the binary
  inside it from a terminal works too, but then macOS ties the microphone and sound permissions to the
  terminal, and what you see is not what a person sees.
- The harness drives the built app: `node tools/desktop_test.mjs FILE.wav --seconds 60 --system --exe
  dist/mac-arm64/J-me.app/Contents/MacOS/J-me`. There is no wav in the repository; the Mac can make one
  from the sample script:
  ```
  sed -E 's/^\[[0-9:]+\] //' samples/cues.txt > /tmp/cues.txt
  say -v Samantha -r 175 -o /tmp/cues.aiff -f /tmp/cues.txt
  ffmpeg -i /tmp/cues.aiff -ac 1 -ar 16000 -sample_fmt s16 sessions/cues.wav
  ```

## What is different inside

- Signing: ad hoc with the hardened runtime, and the entitlements in
  `desktop/resources/entitlements.mac.plist` (JIT, unsigned executable memory, no library validation
  because the speech library and the brain are native libraries others built, and the microphone).
  The native libraries under `app.asar.unpacked` are signed with the app; sherpa-onnx's dylibs find
  each other through `@loader_path`, so nothing else is set.
- "This computer's sound": the page asks for a picture as well as sound (a browser insists), and on a
  Mac the picture given is the page's own frame, which needs no permission and is dropped at once; the
  sound is the system's loopback (Electron's `audio: 'loopback'`, which its typings still call
  Windows-only; it works on macOS 26 with Electron 45).
- The built-in brain runs on Metal, and its size is picked from the memory the chip shares with its
  graphics (on the Mac mini: Qwen 2.5 7B, first cards about five seconds after the first words were
  transcribed).
- The menu-bar icon is a template image (`desktop/resources/trayTemplate.png` and `@2x`), tinted by
  the system.
- The window is a panel (`type: 'panel'`, the kind Spotlight is): the only kind a Mac draws over
  another app's fullscreen video while the app keeps its Dock icon. Staying on top also sets it
  visible on every space. A real click makes it the key window (`win.isFocused()` true, `focus` and
  `blur` fire), so the hotkeys, going back on top after a link is handed to the browser, typing,
  copy and paste, and the save and folder dialogs behave as on Windows (all tried by hand). A
  test tool's synthetic clicks do not make it key, so a harness reads `isFocused()` false.
- The grant J-me holds for the computer's sound is "System Audio Recording Only"; it never has, or
  needs, the Screen Recording one.
- The harness turns off Chromium's audio-service sandbox on a Mac when it feeds a file as the
  microphone; the sandbox cannot read the file otherwise.
