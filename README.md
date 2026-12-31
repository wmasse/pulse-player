# Pulse Player

A custom player face for Spotify on Windows. Spotify keeps playing the music; Pulse Player shows the song and draws visuals that move with the sound coming out of your PC.

## Designs

- **Plasma core**: a burning star drawn on the graphics card. It swells on bass and its flares follow the sound.
- **DJ booth**: two decks, a mixer and a scrolling sound wave with a mark on every beat.

## Modes

| Mode | What it does | Key |
|---|---|---|
| Standard | Normal resizable window at 60 frames per second | `1` |
| Full immersion | Fullscreen at top detail with extra effects | `2` or `F` |
| Gaming | Small always-on-top tile at low detail and 30 frames per second | `3` |

`Ctrl+Alt+1/2/3` switch modes from inside a game. `Ctrl+Alt+V` switches design.

Other keys: `V` design, `C` ember colors or album-cover colors, `Space` play or pause, arrow keys skip, `Esc` back to standard.

## DJ booth

A two-deck mixer. Hover over any control and the TIP bar at the bottom says what it does and what to do next.

- **Your music**: add a folder of your own song files (MP3, WAV, FLAC, M4A) and load them onto deck A or B. The app finds each song's BPM.
- **Per deck**: play, cue, sync, speed, key lock, brake, 4 hot cues, beat loops, beat jump, echo, reverb and flanger, a draggable platter, a scrolling wave with beat marks and a clickable overview of the song.
- **Mixer**: high, mid, low and filter per deck, volume faders, crossfader, master, auto mix and recording.
- **Sampler**: air horn, siren, laser, clap, kick and riser pads.
- **Spotify through the mixer**: with the free VB-CABLE virtual audio cable installed, the app moves Spotify's sound into the mixer when it opens (so EQ, filter and effects work on it) and back to the normal output when it closes.
- **Spotify** plays live on deck A. Play, jump, hot cues, volume and the crossfader work on it. Spotify only lets rekordbox, Serato and djay load its songs onto decks, so speed, loops, EQ, filter and effects need a song from Your music, unless Spotify's sound is routed through a virtual audio cable ("Mix Spotify for real").
- In gaming mode the booth shows as a small visual only.

## Run it

```
npm install
npm start
```

## Build the Windows installer

```
npm run dist
```

The installer lands in `dist/`. Build from a short folder path (for example `C:\dev\pulse-player`); very long paths break the installer step.

## How it works

- `main.js`: the window, the three modes and the global shortcuts.
- `media.ps1`: asks Windows what Spotify is playing (title, artist, cover, position) and passes on play, pause and skip.
- `renderer/`: the sound analysis and the two designs.

## Good to know

- Needs Windows 10 or 11 with the Spotify desktop app.
- It listens to everything the PC plays, so game sound moves the visuals too.
- Gaming mode shows over a game only when the game runs in borderless windowed mode.
- Deck B shows the last song played. Windows does not say what is queued next.
