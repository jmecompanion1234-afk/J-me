# How to use J-me

J-me listens to whatever is playing or being said, and keeps a short queue of the
searches and questions the conversation is about to need. Items fade as the talk moves
on. Anything still in the queue is one tap away, with the links already fetched.

There are three ways to switch it on. The first needs nothing installed but the extension.

Every card carries the web links, an **Ask ChatGPT** (or Claude, or Perplexity) button
that opens the question in your own AI with the moment baked in, the pictures that feed
the picture strip across the top of the panel, and the videos that feed the video strip
under it. In the side panel, a video plays right there when you click it; on a page it
opens YouTube. Purple-edged cards are
questions the talk raised, for your AI rather than a search. Red-edged cards come from
the calculator: a sentence whose own numbers contradict each other (parts of a whole
adding past 100%, a "doubled" that did not, a stated percentage change that does not match
its before and after), with the arithmetic shown. Blue-edged cards are a song, an album, a
film or a series that was named (desktop app and developer install): the cover or poster, who
made it and when, a show's cast, a 30-second sample of a song to play in the card, and links
to hear or watch it (Apple Music, Spotify, YouTube; where to watch, IMDb, the trailer). The
facts come from open catalogues (the iTunes search service, TVMaze, Wikipedia); a title they
do not know gets an ordinary card. Any spoken figure also gets priority as
a search, so the claim is checkable while it is still being made.

## 1. The browser switch (the one to use)

Works in Chrome and Edge, on any tab: YouTube, a podcast site, a web call. Everything
runs inside the browser: the ear, the brain and the queue. There is no program to start.

**Loading the extension, once.** Unzip the release (or clone the repository). In Chrome
open `chrome://extensions` (Edge: `edge://extensions`), turn on **Developer mode** (top
right), press **Load unpacked**, and choose the `extension` folder. Pin the J-me icon to
the toolbar. Right after install J-me downloads its models in the background, once:
about 100 MB for speech and, unless the browser has a built-in model or Ollama is running,
about 1 GB for the brain. Give it a few minutes on first install.

Then, every time:

1. On the tab with the video or call, click the yellow **J-me** icon in the toolbar.
   The badge reads **ON** and J-me opens in the browser's side panel, beside the page.
   Drag the panel's edge to make it as wide as you like, half the screen if you want.
   The panel's status line names the ear and the brain in use. (Settings can add a small
   panel on the page itself, which follows the video into fullscreen.)
2. Watch. Cards appear a few seconds to half a minute behind the talk, depending on the
   brain, and fade as it moves on.
   - Tap a card to open its links. A link opens in a reader window on the right half
     of the screen, with the video window moved to the left half, so you read without
     stopping the video. Every later link loads into that same window. (Settings can
     send links to a background tab instead.)
   - Star a card to keep it from fading. Star it again to release it back into the
     stream; it fades from that moment on.
   - Type in the Ask bar to jump the queue with your own question.
   - Press ⏸ to hold the cards still while you dig into one. The transcript keeps
     going. Press ▶ and the brain catches up on everything said while you were reading,
     and the cards start fading again from that moment.
   - The on-page panel, when enabled: drag it by its title bar, the dash collapses it,
     the × hides it, and it follows the player into fullscreen.
3. Click the icon again to stop.

The tab keeps playing out loud the whole time. J-me also reads the page's title, author
and description when you switch it on, so the brain knows who is talking and what the
video is about (and spells the names right). The status line shows the title.

**A call in another app, or the room: the microphone.** Right-click the J-me icon and
choose **Open the J-me panel**. The side panel has a **Microphone** switch; flip it and
J-me listens to the mic instead of a tab, with the cards in the panel. For Zoom or Teams
on the desktop this hears you directly and the others through your speakers, so you can
check yourself as you go. Chrome asks for the microphone once, on the settings page (⚙
in the panel, or the extension's Options). The panel also shows the cards while a tab is
being listened to, if you prefer it to the overlay.

**Say it out loud.** The cues J-me listens for, in anyone's voice in the conversation:

- "Let's ask Perplexity …", "ask ChatGPT …", "can you ask Claude …": the rest of the
  sentence (or the next sentence) becomes a prompt card, pinned at the top, with the Ask
  button pointing at the AI that was named, whatever the default in settings. With a key
  under "Answer inside J-me" the answer can appear in the card too.
- "Pull up a picture of …", "show me a photo of …", "what does … look like": a card with
  a full strip of pictures of it and no videos.
- "Pull up a video of …", "let's watch the clip of …": a card with videos and no pictures.
- "Pull up the …", "look up the …" at the start of a sentence: a lookup card. "Pull up the
  song …", "look up the movie …", "pull up the show …": that title's card.

The cue needs the verb and the object, so "pull up a chair" and "look up at the sky" stay
quiet. A card made this way is pinned; press ☆ to release it. `samples/cues.txt` is a
scripted episode with every cue in it, and `tools/tts_sample.ps1` speaks it into a wav for
the harness.

**Your own documents.** On the settings page, choose a folder of your files (notes,
minutes, contracts, specs: text, markdown, HTML, JSON, CSV). J-me reads them once, keeps
the text on this machine, and from then on every card searches your documents before the
web; a hit shows as a green block with the paragraph. The brain is told which documents
are on hand, so in a meeting it proposes "the indemnity clause" from the contract rather
than a web search. Choose the folder again after the files change.

**The two search switches.** The bar has two pills, **📄 docs** and **🌐 web**. Each
switches one source on or off while J-me runs, and the same two switches are on the
settings page. Documents only, for a meeting that must not leave the room; web only, for
a podcast; both, for a lecture with your notes beside it. With both off the cards still
come from the calculator and the brain. To try it, choose `samples/docs` from the J-me
folder and play the demo transcript (two friends on the Antikythera mechanism).

**Settings** (⚙ in the panel): which AI the cards hand off to, the microphone
permission, which brain to use, and, optionally, your own API key so the answer appears
inside the card (**Answer here**) while the video keeps playing. Without a key, "Ask
ChatGPT" opens the AI in a small window beside the video, not in place of it. "Custom"
points at any OpenAI-compatible server, Ollama included, with no key.

**Which brain.** J-me picks the best brain it can find, in this order:

1. **Ollama on this machine**, when it is running with a model pulled (the developer
   install below gives you this: the 7B brain, the one J-me was tuned on).
2. **The browser's built-in model** (Chrome 138 or newer on a machine Chrome judges
   able to run it; Chrome downloads it once).
3. **A small model inside the browser** (Qwen 2.5 1.5B through WebLLM, on the GPU
   through WebGPU). The fallback that works anywhere with WebGPU. Slower and simpler
   than the others: expect cards 15 to 40 seconds behind the talk.

To force one, pick it on the settings page.

**Web lookups in the browser** use Wikipedia and DuckDuckGo's Instant Answer API, both
open; **pictures** come from Wikimedia Commons and the Wikipedia article's own image.
The developer install also runs full web searches.

## 2. The page switch (any source, including the room; needs the developer install)

1. Double-click `J-me.cmd`. The queue page opens at http://localhost:8787.
2. Pick a source:
   - **Media**: one tab, window or screen. The browser asks which; tick "share audio".
   - **The room**: the laptop microphone.
   - **Speakers and mic**: everything coming out of the speakers plus the room. Pick
     "Entire screen" and tick "Share system audio". Good for a call in Zoom or Teams.
3. Flip the switch on. The status next to the name reads "listening".
4. Press **Float** to pop J-me out into a small window that stays on top of everything.
   Drag it over the video. Closing it puts J-me back on the page.
5. Flip the switch off when done. Flipping on again starts a fresh queue.

## 2b. The desktop app (no browser at all; needs the developer install)

Double-click `J-me-app.cmd` (or `npm run app`). J-me opens in its own window, with the same
cards, strips, 📄 docs and 🌐 web pills as the extension's panel.

1. Pick what to listen to: **This computer's sound** (whatever any app is playing: a video
   player, Zoom, Teams; no share dialog), **The microphone**, or **Both** for a call where
   you want your side heard too.
2. Flip the switch. The small green bar beside the picker moves with what the ear hears, so
   you can see it is listening to the right thing.
3. The window stays on top of other windows, a fullscreen video included; 📌 releases it.
   `Ctrl+Shift+J` shows or hides J-me from anywhere and `Ctrl+Shift+L` starts or stops
   listening; the tray icon has the same switches. Closing the window quits J-me.
4. A card's link opens **inside J-me**: the window widens and the page appears beside the
   cards, with back, forward, reload, ↗ (open it in your own browser) and × (close; the window
   goes back to the size and place it had). The page runs apart from J-me, with its own
   cookies and no access to the microphone. **Ask ChatGPT** (or Claude, or Perplexity) always
   opens in your own browser, where you are signed in. Settings can send every link to your
   own browser instead.
5. ⚙ opens settings: the brain, your documents folder (a normal folder dialog; PDF, Word
   .docx, text, markdown, HTML and CSV files are read where they are, a PDF hit names its
   page, and "Read this folder again" picks up changes; a scanned PDF has no text to read),
   the AI a card hands off to, the optional API key for **Answer here**, and where links open.

**Hosting a live room (a Space on X, a stream with a chat).** 🌐 opens a web page beside the
cards: X to begin with, then whatever was open last; the line at the top of it takes an
address or words to search for. Sign in there once and it stays signed in. With the room's
post open, 💬 reads the comments on that page: a song a listener asks for ("play Clocks by
Coldplay", "Dreams Fleetwood Mac") becomes a request card that stays up, with who asked, and
the same song asked for again adds the name; a question becomes a question card; the rest is
chat and is left alone. Only comments that arrive after 💬 is switched on count, only what is
on your own screen is read, and nothing is posted. It reads the page as X lays it out today,
so it can stop working when X changes its pages. Requests made out loud work as before. A
song card's **Copy Spotify link** puts the link on the clipboard, to send to a co-host.

**Getting ready (the plan).** 📋 opens a page for what you want on hand before a Space, a
meeting or a recording. A few lines on what it is, which the brain reads as it listens, and
then your plan, one thing on a line: a link to a public Spotify playlist, album or track
(every song on it, each with its own Spotify link to copy), a song ("Clocks by Coldplay"), a
question (it goes to the AI), a link, or anything else, which is looked up. They wait in
"Your plan" above the cards, with a box to find one. Pick one and its card goes up, pinned;
when the talk comes to one (the song's title is said, the topic comes up) its card goes up by
itself. With a documents folder chosen in settings, the plan is the file `J-me plan.md` in
that folder, so each project folder has its own plan, comes back when the folder is chosen
again, and can be written by hand; the folder's documents answer the cards as before. Only
the playlist link and the song titles go out, to Spotify and the song catalogue.

**The plan as a running list.** Every card has a ＋ beside its star: it adds the card to your
plan (a song that was just requested, a question to come back to), and shows ✓ once it is
there. Each thing in "Your plan" has a × that takes it off (it has been played). After a
change the plan's lines are written again from the list, one thing to a line, so the file in
the folder says what the list is now; a playlist link becomes its songs, one to a line.

**Pages beside the cards, in tabs.** The reader keeps up to three pages at once, each in a
tab: the room (🌐), a card's link or video, and your AI. Asking ChatGPT, Claude or Perplexity
opens in its own tab, so the video or the room stays where it was (a video goes on playing,
the room's comments go on being read). × closes the tab in front. Settings choose where the AI
opens: inside J-me (sign in there once; "Continue with Google" is refused inside any app, so
use an email and password or an emailed code), or your own browser, in which case J-me steps
out of the way so the page can be seen and is on top again when you come back to it.

**More room for the page, or for the cards.** The line between the cards and the page can be
dragged either way (or moved with the arrow keys when it has the focus); the cards go down to
240 across. The width is kept. A double-click on the line puts it back.

**Folding and sizing the parts.** Pictures, Videos and Transcript each have their name above
them: click it to fold that part away and give the cards the room, click again to bring it
back. The transcript holds every line of the listen and scrolls; drag its top edge to make it
taller or shorter (a double-click puts it back). It follows the newest line unless you have
scrolled up to read. What you chose is kept.

**Who said it.** With a Space open in the page beside the cards and its panel of people
showing, each line of the transcript begins with the handle of the person the page showed as
talking while it was said. It is read from the page, not worked out from voices, so a line has
no name when the page showed nobody, or two people equally. The saved transcript has the names
too.

**Saving the transcript.** 💾 saves what was said in this listen as a text file, each line with
its time, followed by the cards that came up and their first link. After you stop listening it
is still there to save, until the next listen has begun.

**Inviting listeners.** At the foot of the plan page, "Invite your listeners" takes what the
room is called, who hosts it, when, and the room's link, and copies a link to an invitation
page (`site/invite/`, served from the project's own site). The page shows those four lines
with a button to join the room, then says what J-me is and how to listen along with it. The
four lines travel in the link itself, after the `#`, so no server keeps them. The plan is
not part of the invitation.

**The demo.** "▶ Play the demo" (on the line under the switch the first time, on the welcome
screen, and under ⚙) plays a recorded conversation of about two and a half minutes out loud and through J-me exactly
as a video or a call would be heard. Nothing on J-me's side is staged: the cards are what it
makes of the recording, and a line at the top says what each kind of card is as it appears
(the ear, the brain, "let's ask Perplexity…", "pull up a picture of…", the calculator, a film
or a song that was named, "pull up a video of…"). The script is `samples/tour.txt`;
`node tools/desktop_test.mjs --demo` plays it muted and checks the captions.

The first time it runs with something missing, J-me opens on a **welcome screen**: the ear
(the speech models, which download by themselves), the brain (one button to get the built-in
one, with its size for this computer and a progress bar), and how to listen. It can be closed
at once; the downloads carry on.

Settings and session logs live in your user profile (`%APPDATA%\J-me` on Windows), not in
the J-me folder. The brain is Ollama when it is running on this machine. When it is not, open ⚙ and press
**Get the built-in brain**: J-me downloads a Qwen 2.5 model once (4.7 GB with 6 GB or more
of GPU memory, else 1.9 GB) and runs it itself, no other program needed. "Which brain" in
settings forces one or the other. Do not keep both loaded on a small GPU: two 7B models do
not fit in 8 GB, and the second one crawls. Until there is a brain the calculator and the
spoken cues still make cards, and the status line says the brain is missing. Capturing the
computer's sound works on Windows and on a Mac (macOS 14.2 or later, after one switch in the
Mac's settings: see [MAC.md](MAC.md)); on Linux use the microphone.

`node tools/desktop_test.mjs sessions/cues.wav --docs samples/docs --shots DIR` launches the
app with a speech file standing in for the microphone and checks that cards appear.

## 3. The phone or tablet as a second screen (developer install)

The laptop listens; the phone shows the same queue live.

1. On the laptop, start J-me by way 2 with `J-me-shared.cmd`.
2. On the phone, on the same Wi-Fi, open **http://<laptop address>:8787** in the
   browser (`ipconfig` on the laptop shows the "IPv4 Address" of the Wi-Fi adapter).
3. The queue follows the laptop. Tap to pull up, star to pin, type to ask.

The phone cannot listen on its own yet: browsers only allow the microphone on a secure
connection. Anyone on the same Wi-Fi can open that page while the engine is running.
Fine at home; do not run it on public Wi-Fi.

## 4. A recorded episode (for podcasters and lecturers; developer install)

Run J-me over a finished recording's captions and publish a companion page viewers open
next to the episode. This is still command-line, developer shape:

```
python tools/yt_captions.py "https://www.youtube.com/watch?v=VIDEO_ID"
node engine/src/main.ts --backtest samples/VIDEO_ID.json --fetch
node engine/src/main.ts --companion sessions/backtests/VIDEO_ID.map.json --youtube VIDEO_ID --title "Episode"
```

Open `sessions/backtests/VIDEO_ID.companion.html`, press play, and the queue follows the
video. Review mode on that page lets the host drop or keep items and export the result.

## What is running where

- **The extension** runs the ear (Silero voice detection and Moonshine speech
  recognition, on the GPU through WebGPU or on the CPU), the queue, and a brain, all in
  the browser. Audio and transcript never leave the machine.
- **The developer install** (`npm run setup`, `J-me.cmd`) adds the Node engine with the
  7B brain through Ollama, the page switch, the phone screen and the recorded-episode
  tools. When it is installed and Ollama is running, the extension uses that brain too.
- The only things that go out are the lookups for items that earn one (Wikipedia,
  DuckDuckGo), and the one-time model downloads.

## When something is off

- **The status line says "downloading" or "loading" for a long time.** First run. The
  models are 100 MB to 1 GB. Leave the tab; the panel updates as it goes.
- **"no brain".** The browser has no WebGPU and no built-in model, and Ollama is not
  running. Use Chrome or Edge on a machine with a GPU, or do the developer install.
- **Nothing appears for a long time.** The first cards take about 15 seconds of speech,
  plus the brain's thinking time (a second with Ollama on a GPU, up to 40 with the
  in-browser model). Check the status line in the panel.
- **The badge shows "!"** after a click: hover the icon, the tooltip says why.
- **"microphone not allowed".** Open the settings page (⚙ in the panel) and press
  *Allow the microphone*. Chrome remembers it.
- **No videos for a card.** YouTube's results page did not load, or the phrase found
  nothing. The extension reads youtube.com directly, which is why it asks for that
  permission at install.
- **No pictures for a card.** Wikimedia had nothing for that phrase. Named things and
  places get pictures; abstract questions mostly do not.
- **Odd cards** (a sung rhythm taken as a title, a name misheard): the model heard it
  that way. Star what matters, let the rest fade.
