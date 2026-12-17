# Quote-won celebration video

`WonCelebration` (src/components/WonCelebration.tsx) plays this full-screen
whenever a quote is marked sold, and clears itself the moment the clip ends.

| File      | What it is                                            |
| --------- | ----------------------------------------------------- |
| `won.mp4` | The ~10 second "Job Won" clip: the crew, balloons and confetti. |

To swap it, drop a replacement in here under the same name. Keep it:

- **MP4, H.264 video + AAC audio**, so every browser plays it without a plugin.
- **About 10 seconds.** The overlay holds exactly as long as the clip, so a
  longer file keeps people waiting on a sale; a click or key skips it anyway.
- **Landscape, no wider than ~1400px**, and a modest bitrate: the file is
  fetched the moment someone marks a quote sold, so a huge one shows up late.
  Something like `ffmpeg -i in.mp4 -c:v libx264 -crf 23 -pix_fmt yuv420p
  -movflags +faststart -c:a aac -b:a 128k won.mp4` is plenty.

It plays with sound when the browser allows it (it always does right after a
click), and falls back to muted otherwise. If the file is missing or won't
play, the overlay shows a plain "SOLD!" card for a couple of seconds instead,
so a gap here never breaks the flow.
