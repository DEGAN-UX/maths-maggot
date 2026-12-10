# Maths Maggots 🐛

An arithmetic game for young children, built as an offline-capable Progressive Web App for tablets (landscape).

A sum (+ − × ÷) appears at the top of the screen. Wriggling maggots crawl around the play area, each with a number on its back – squash the one with the right answer!

**Play:** https://degan-ux.github.io/maths-maggot/

## Features

- **Two game modes** – *Timed* (30 s – 5 min, score as many points as possible) or *Stopwatch* (squash 10 / 15 / 20 as fast as possible).
- **A swarming background** – a crowd of ~150 small maggots wriggles deeper in the soil (it thins itself out automatically on slow devices).
- **Hall of Fame** – a top-ten list for every mode/length, with name entry (in capitals).
- **Configurable difficulty** – Easy / Medium / Hard presets or custom ranges per operation (times tables, largest numbers).
- **Gamification** – combo multipliers, speed bonuses, golden maggots (3× points), badges, unlockable maggot skins, day streaks, personal bests.
- **Learning support** – sums can be read aloud; missed sums come back more often; parents see a list of tricky sums.
- **Parent area** behind a simple maths gate (settings, progress stats, resets).
- **English & German**, dark theme, works offline once installed.
- All scores and progress are stored locally on the device (IndexedDB).

## Install on the tablet

1. Open the link above in **Chrome** on the tablet.
2. Menu (⋮) → **Install app** / **Add to Home screen**.
3. Launch it from the home screen – it runs full-screen and works offline.

## Development

No build step – plain HTML, CSS and ES modules. Serve the folder with any static server:

```sh
python3 -m http.server 8765
```

Then open http://localhost:8765/. `sound-test.html` lets you listen to every sound effect and the music.

When changing files, bump `VERSION` in `sw.js` so installed copies refresh their offline cache.

## Credits

- Squish sound effects: [“Squish Sounds Effects” by EZduzziteh](https://opengameart.org/content/squish-sounds-effects) – CC0.
- Font: [Fredoka](https://fonts.google.com/specimen/Fredoka) – SIL Open Font License.
- Music and all other sound effects are synthesised live with the Web Audio API.

## License

GPL-3.0 – see [LICENSE](LICENSE).
