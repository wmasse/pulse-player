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

## DJ booth controls

Everything on the booth can be dragged. Double-click a knob to reset it.

| Control | What it changes |
|---|---|
| VOL fader | Spotify's real volume in Windows |
| Crossfader | Sliding toward deck B fades Spotify out |
| Deck A | Drag to jump forward or back in the song, tap to play or pause |
| Deck B | Spins when flicked (visual only) |
| HI, MID, LOW | How strongly treble, mids and bass move the visuals |
| LIGHTS, WAVE, COLOR | Light brightness, sound-wave height and a color shift |
| REACT fader | Overall intensity of the visuals |

The visual settings also apply to Plasma core.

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
