# Demo film source

The 97-second film (`../field-day-demo.mp4`) is drawn by `film.html`: every frame is a pure function of time, so a render is repeatable.

1. `capture.py` records real footage of the planner (`/app`) through the Chrome DevTools screencast. The stream is slowed only on the network, so the agent hand-offs are watchable; the app itself is unchanged.
2. `render.py hook tension reveal ch1 ch2 ch3 ch4 payoff end` renders each scene to its own MP4 (1920×1080, 30 fps).
3. Join with the ffmpeg concat demuxer, then `mix.py` adds the music bed and sound effects.

Serve this folder with `python3 -m http.server 8800` while rendering. Fonts, the hills image and audio go in `assets/`; captured frames go in `raw/` (both are left out of the repo).

To re-cut with model-backed agents instead of the offline ones, run the app with `GROQ_API_KEY` set and capture again: the chapter timings come from the marks `capture.py` records.
