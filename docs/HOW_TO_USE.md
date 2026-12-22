# How to use J-me

J-me listens to whatever is playing or being said, and keeps a short queue of cards: the
searches, pictures, videos and questions the conversation is about to need. Cards fade as the
talk moves on. Anything still in the queue is one tap away, with the links already fetched.

There are two ways to use it, and they show the same cards:

- **[The desktop app](#the-desktop-app)**: its own window, for anything the computer plays or
  the microphone hears. Windows has an installer; a Mac has a download with one extra step
  the first time ([MAC.md](MAC.md)).
- **[The browser extension](#the-browser-extension)**: Chrome or Edge, for a tab or the
  microphone. Nothing else to install.

Running from source adds a few more ([for developers](#from-source-the-page-the-phone-a-recorded-episode)).

## The cards

Every card carries its web links, an **Ask ChatGPT** (or Claude, or Perplexity) button that
opens the question in your own AI with the moment baked in, the pictures that feed the picture
strip across the top, and the videos that feed the video strip under it.

| Card | What it is |
|---|---|
| Plain | Something worth looking up, with the sentence that earned it |
| **Purple edge** | A question the talk raised, for your AI rather than a search |
| **Red edge** | The calculator: a sentence whose own numbers contradict each other (parts of a whole adding past 100%, a "doubled" that did not, a percentage change that does not match its before and after), with the arithmetic shown |
| **Blue edge** | A song, album, film or series that was named: the cover or poster, who made it and when, a show's cast, a 30-second sample of a song, and links to hear or watch it (desktop app and source install) |
| **Green block** | A paragraph from your own documents |

Any spoken figure also gets priority as a search, so the claim is checkable while it is still
being made. The facts on a blue card come from open catalogues (the iTunes search service,
TVMaze, Wikipedia); a title they do not know gets an ordinary card.

What you can do with a card, anywhere:

- **Tap it** to open its links.
- **Star it** to keep it from fading. Star it again to release it; it fades from that moment.
- **Type in the Ask bar** to jump the queue with your own question.
- **Press ⏸** to hold the cards still while you dig into one. The transcript keeps going.
  Press ▶ and the brain catches up on everything said meanwhile.

## The desktop app

### The first run

J-me opens on a **welcome screen** showing what it still needs:

- **The ear.** The speech models (about 250 MB) download by themselves.
- **The brain.** If [Ollama](https://ollama.com) is running on this computer, J-me uses it and
  there is nothing to download. If not, press **Get the built-in brain**: J-me downloads a
  model once and runs it itself. The size is picked for the computer (4.7 GB with a graphics
  card of 6 GB or more, 1.9 GB with a smaller card, 1 GB with none) and can be changed under ⚙.
- **▶ Play the demo** plays a recorded conversation of about two and a half minutes out loud
  and through J-me, exactly as a video or a call would be heard. A line at the top says what
  each kind of card is as it appears. Nothing is staged: the cards are what J-me makes of the
  recording.

The screen can be closed at once; the downloads carry on. Until there is a brain, the
calculator and the spoken cues still make cards, and the status line says the brain is
missing.

### Listening

1. Pick what to listen to:
   - **This computer's sound**: whatever any app is playing (a video player, Zoom, Teams, a
     browser). No share dialog. Windows, and a Mac with macOS 14.2 or later
     ([MAC.md](MAC.md)).
   - **The microphone**: the room, or a call heard through the speakers.
   - **Both**: a call where your side should be heard too.
2. Flip the switch. The small green bar beside the picker moves with what the ear hears, so
   you can see it is listening to the right thing.
3. Cards appear a few seconds to half a minute behind the talk, depending on the brain.
4. Flip the switch off when done. Closing the window quits J-me.

### The window

- It **stays on top** of other windows, a fullscreen video included. 📌 releases it.
- `Ctrl+Shift+J` shows or hides J-me from anywhere; `Ctrl+Shift+L` starts or stops listening
  (`Cmd` in place of `Ctrl` on a Mac). The tray icon has the same switches.
- **Pictures, Videos and Transcript** each have their name above them: click it to fold that
  part away and give the cards the room, click again to bring it back. The transcript holds
  every line of the listen and scrolls; drag its top edge to make it taller or shorter (a
  double-click puts it back). It follows the newest line unless you have scrolled up to read.
- 💾 **saves the transcript** as a text file, each line with its time, followed by the cards
  that came up and their first link. After you stop listening it is still there to save,
  until the next listen has begun.

### Links and pages, beside the cards

A card's link opens **inside J-me**: the window widens and the page appears beside the cards,
with back, forward, reload, ↗ (open it in your own browser) and × (close). The page runs apart
from J-me, with its own cookies and no access to the microphone.

- **Three tabs.** The reader keeps up to three pages at once: the room (🌐), a card's link or
  video, and your AI. A video goes on playing while another tab is in front. × closes the tab
  in front.
- **Your AI.** Asking ChatGPT, Claude or Perplexity opens in its own tab. Sign in there once
  and it is kept. "Continue with Google" is refused inside any app, so use an email and
  password or an emailed code. Settings can send the AI to your own browser instead; J-me then
  steps out of the way so the page can be seen, and is on top again when you come back to it.
- **More room.** Drag the line between the cards and the page either way (or move it with the
  arrow keys when it has the focus). The width is kept; a double-click puts it back.
- Settings can send every link to your own browser instead.

### Settings (⚙)

- **The brain**: Ollama or the built-in one, and the built-in one's size. Do not keep both
  loaded on a small graphics card: two 7B models do not fit in 8 GB, and the second one crawls.
- **Your documents folder** (see [Your own documents](#your-own-documents)).
- **The AI a card hands off to**, and where it opens.
- **An optional API key**, so the answer appears inside the card (**Answer here**).
- **Where links open**: inside J-me or in your own browser.
- **A newer J-me**: whether J-me looks for a newer version when it starts, and which version
  this is.

Settings, models and session logs live in your user profile (`%APPDATA%\J-me` on Windows,
`~/Library/Application Support/J-me` on a Mac).

### Hosting a live room (a Space on X, a stream with a chat)

**The room's page.** 🌐 opens a web page beside the cards: X to begin with, then whatever was
open last. The line at the top of it takes an address or words to search for. Sign in there
once and it stays signed in.

**Requests from the comments.** With the room's post open, 💬 reads the comments on that page.
A song a listener asks for ("play Clocks by Coldplay", "Dreams Fleetwood Mac") becomes a
request card that stays up, with who asked; the same song asked for again adds the name. A
question becomes a question card. The rest is chat and is left alone. Only comments that
arrive after 💬 is switched on count, only what is on your own screen is read, and nothing is
posted. It reads the page as X lays it out today, so it can stop working when X changes its
pages. A song card's **Copy Spotify link** puts the link on the clipboard, to send to a
co-host.

**Who said it.** With a Space open and its panel of people showing, each line of the
transcript begins with the handle of the person the page showed as talking while it was said.
It is read from the page, not worked out from voices, so a line has no name when the page
showed nobody, or two people equally. The saved transcript has the names too. This is a first
try.

**The plan.** 📋 opens a page for what you want on hand before a Space, a meeting or a
recording:

- A few lines on what it is, which the brain reads as it listens.
- Your plan, one thing on a line: a link to a public Spotify playlist, album or track (every
  song on it, each with its own Spotify link to copy), a song ("Clocks by Coldplay"), a
  question (it goes to the AI), a link, or anything else, which is looked up.

They wait in "Your plan" above the cards, with a box to find one. Pick one and its card goes
up, pinned; when the talk comes to one (the song's title is said, the topic comes up) its card
goes up by itself. Every card has a ＋ beside its star that adds it to the plan, and each thing
in the plan has a × that takes it off.

With a documents folder chosen in settings, the plan is the file `J-me plan.md` in that folder,
so each project folder has its own plan and it can be written by hand. Only the playlist link
and the song titles go out, to Spotify and the song catalogue.

**Inviting listeners.** At the foot of the plan page, "Invite your listeners" takes what the
room is called, who hosts it, when, and the room's link, and copies a link to an
[invitation page](https://jmecompanion1234-afk.github.io/J-me/invite/). The page shows those
four lines with a button to join the room, then says what J-me is and how to listen along with
it. The four lines travel in the link itself, so no server keeps them. The plan is not part of
the invitation.

## The browser extension

Works in Chrome and Edge, on any tab: YouTube, a podcast site, a web call. Everything runs
inside the browser: the ear, the brain and the queue. There is no program to start.

### Loading it, once

Unzip the release. In Chrome open `chrome://extensions` (Edge: `edge://extensions`), turn on
**Developer mode** (top right), press **Load unpacked**, and choose the `extension` folder.
Pin the J-me icon to the toolbar. Right after install J-me downloads its models in the
background, once: about 100 MB for speech and, unless the browser has a built-in model or
Ollama is running, about 1 GB for the brain. Give it a few minutes.

### Every time

1. On the tab with the video or call, click the yellow **J-me** icon in the toolbar. The badge
   reads **ON** and J-me opens in the browser's side panel, beside the page. Drag the panel's
   edge to make it as wide as you like. The status line names the ear and the brain in use.
2. Watch. Cards appear a few seconds to half a minute behind the talk, and fade as it moves on.
   A link opens in a reader window on the right half of the screen, with the video window
   moved to the left half, so you read without stopping the video. (Settings can send links to
   a background tab instead.) A video plays right in the panel.
3. Click the icon again to stop.

The tab keeps playing out loud the whole time. J-me also reads the page's title, author and
description when you switch it on, so the brain knows who is talking and what the video is
about, and spells the names right.

**A call in another app, or the room.** Right-click the J-me icon and choose **Open the J-me
panel**. Flip the **Microphone** switch and J-me listens to the mic instead of a tab. For Zoom
or Teams on the desktop this hears you directly and the others through your speakers. Chrome
asks for the microphone once, on the settings page.

**A panel on the page itself.** Settings can add a small panel on the page, which follows the
video into fullscreen: drag it by its title bar, the dash collapses it, the × hides it.

**Settings** (⚙ in the panel): which AI the cards hand off to, the microphone permission,
which brain to use, your documents folder, and, optionally, your own API key so the answer
appears inside the card (**Answer here**) while the video keeps playing. Without a key, "Ask
ChatGPT" opens the AI in a small window beside the video. "Custom" points at any
OpenAI-compatible server, Ollama included, with no key.

**Which brain.** The extension picks the best it can find, in this order:

1. **Ollama on this machine**, when it is running with a model pulled.
2. **The browser's built-in model** (Chrome 138 or newer on a machine Chrome judges able to
   run it; Chrome downloads it once).
3. **A small model inside the browser** (through WebLLM, on the graphics card through WebGPU).
   It works anywhere with WebGPU but is slower and simpler: expect cards 15 to 40 seconds
   behind the talk.

To force one, pick it on the settings page.

## In both

### Say it out loud

The cues J-me listens for, in anyone's voice in the conversation:

| Say | Get |
|---|---|
| "Let's ask Perplexity …", "ask ChatGPT …", "can you ask Claude …" | The rest of the sentence becomes a question card, pinned, with the Ask button pointing at the AI that was named |
| "Pull up a picture of …", "show me a photo of …", "what does … look like" | A card with a full strip of pictures |
| "Pull up a video of …", "let's watch the clip of …" | A card with videos |
| "Pull up the …", "look up the …" | A lookup card |
| "Pull up the song …", "look up the movie …", "pull up the show …" | That title's card |

The cue needs the verb and the object, so "pull up a chair" and "look up at the sky" stay
quiet. A card made this way is pinned; press ☆ to release it.

### Your own documents

Choose a folder of your files in settings (notes, minutes, contracts, specs). J-me reads them
once, keeps the text on this computer, and from then on every card searches your documents
before the web; a hit shows as a green block with the paragraph. The brain is told which
documents are on hand, so in a meeting it proposes "the indemnity clause" from the contract
rather than a web search.

- **The app** reads PDF, Word (.docx), text, markdown, HTML and CSV files where they are; a
  PDF hit names its page; "Read this folder again" picks up changes. A scanned PDF has no text
  to read.
- **The extension** reads text, markdown, HTML, JSON and CSV. Choose the folder again after
  the files change.

**The two search switches.** The bar has two pills, **📄 docs** and **🌐 web**. Each switches
one source on or off while J-me runs: documents only, for a meeting that must not leave the
room; web only, for a podcast; both, for a lecture with your notes beside it. With both off
the cards still come from the calculator and the brain.

## From source: the page, the phone, a recorded episode

These need the source install ([DEVELOPING.md](DEVELOPING.md)).

**The page in a browser tab.** Start `J-me.cmd` (macOS, Linux: `./jme.sh`); the page opens at
http://localhost:8787. Pick a source (**Media**: a tab, window or screen, and tick "share
audio"; **The room**: the microphone; **Speakers and mic**: pick "Entire screen" and tick
"Share system audio"), flip the switch, and press **Float** to pop J-me out into a small
window that stays on top.

**The phone or tablet as a second screen.** Start J-me with `J-me-shared.cmd`
(`./jme.sh --shared`). On the phone, on the same Wi-Fi, open `http://<laptop address>:8787`.
The queue follows the laptop: tap to pull up, star to pin, type to ask. The phone cannot
listen on its own. Anyone on the same Wi-Fi can open that page while it runs: fine at home, do
not run it on public Wi-Fi.

**A recorded episode.** Run J-me over a finished recording's captions and publish a companion
page that viewers open next to the episode and that follows the player. The commands are in
[DEVELOPING.md](DEVELOPING.md#run-it-over-a-recording).

## What runs where

- **The app** runs the ear (Silero voice detection and Moonshine speech recognition), the
  queue and a brain (Ollama, or its built-in one) on this computer.
- **The extension** runs the same three inside the browser.
- **What goes out:** the lookups for cards that earn one (Wikipedia, DuckDuckGo, Wikimedia
  Commons, YouTube, the song and show catalogues), the one-time model downloads, the app's
  question to GitHub about a newer version, and what you hand to your own AI. The sound and the transcript never leave the computer.

## When something is off

**The app**

- **The status line says the brain is missing.** Ollama is not running and the
  built-in brain has not been downloaded. Open ⚙ and press **Get the built-in brain**.
- **The green bar does not move.** J-me is listening to the wrong thing. Stop, pick the other
  source, and start again. On a Mac, if "This computer's sound" gives nothing, see the
  permission described in [MAC.md](MAC.md).
- **The app is an old version.** From 0.12.0 on Windows it updates itself: a line at the top
  says "J-me … is ready", and it goes in when you close J-me (or press **Restart now**). On a
  Mac the line says a newer one is out and opens the download page. A version older than
  0.12.0 does not look: download the newest installer once and run it over the old one.

**The extension**

- **The status line says "downloading" or "loading" for a long time.** First run. The models
  are 100 MB to 1 GB. Leave the tab; the panel updates as it goes.
- **"no brain".** The browser has no WebGPU and no built-in model, and Ollama is not running.
  Use Chrome or Edge on a machine with a graphics card, or use the desktop app.
- **The badge shows "!"** after a click: hover the icon, the tooltip says why.
- **"microphone not allowed".** Open the settings page (⚙ in the panel) and press *Allow the
  microphone*. Chrome remembers it.

**Either**

- **Nothing appears for a long time.** The first cards take about 15 seconds of speech, plus
  the brain's thinking time (a few seconds with a graphics card, up to 40 with the in-browser
  model). Check the status line.
- **No videos for a card.** YouTube's results page did not load, or the phrase found nothing.
- **No pictures for a card.** Wikimedia had nothing for that phrase. Named things and places
  get pictures; abstract questions mostly do not.
- **Odd cards** (a sung rhythm taken as a title, a name misheard): the model heard it that
  way. Star what matters, let the rest fade.
