# HYPER BOÎTE — Post & Reel Generator (Concept 01)

A browser tool for making on-brand HYPER BOÎTE event posts in the Concept 01 system:
a grey canvas, the HYPER BOÎTE wordmark band at the top and bottom, three info blocks
(line-up, date, venue) and a mirrored geometric symbol built from circles, squares or triangles.

It replaces the earlier Figma Make "shape generator" (kept as `Create shape generator.zip` for reference).

## Listening to music that's playing

In the reel's Sound section, **Listen · microphone** or **Listen · tab sound** records whatever is playing for the length of the reel. The motion then follows that beat; the sound is never put in the video unless you upload an audio file and tick "sound in the video".

- Microphone: plays through the room. Turn the music up and don't use headphones.
- Tab sound (Chrome or Edge): pick the tab playing the music (e.g. Spotify in the browser) and switch on "Share tab audio". On Windows, sharing the entire screen can also share the computer's sound.

## Library

A shared **Library** of the versions the team chose for each edition, in both places the tool runs:
- **Save:** in the Export panel, type the edition name (it defaults to line-up + date) and click **Save to library**. The tool renders the files (PNG, both carousel slides, or the MP4) and stores them with the design.
- **Use:** **Library** (top right) lists every saved version, newest first, with who saved it and when. From there anyone can **Download** the files, or **Open in editor** to reload the version.

**On the website (GitHub Pages):**
- Versions are committed to the `library` branch of this repo, which is separate from `main`, so saving never rebuilds the site.
- The branch holds `index.json` (the list) and one folder per version under `files/`.
- The **team password** is a GitHub fine-grained token. Each browser asks for it once and keeps it. To make one:
  1. Go to GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token.
  2. Under Repository access, choose **Only select repositories → hyperboite**.
  3. Under Permissions, set **Contents: Read and write**.
  4. Pick an expiry, then share the token with the team as the password.
- **Things to know:**
  - The repo is public, so anyone browsing it on GitHub can see the saved files.
  - The token can also change `main`. To protect it, add a branch ruleset on `main` that only you can bypass.
  - Reels are 10–20 MB each. GitHub works best below about 1 GB in total.

**In the Claude artifact:**
- Versions use the artifact's own shared storage.
- Anyone the artifact is shared with as **Contributor** or above can save. Viewers can see and download.

## Text style

- Letter case is kept exactly as typed in the text boxes (default line-up: "Johannex" / "POL NOT PAUL").
- No space follows a comma or a full stop (monospace). For example, "Fri, 17/04/26" becomes "Fri,17/04/26".
- The marker before each block follows the symbol: a dot, a square, or a triangle pointing at the text.

## Website

The tool is live at **https://nathaliacuryde-88.github.io/hyperboite/**.
- Every push to `main` rebuilds and publishes it (`.github/workflows/pages.yml`).
- One-time setup: in the repo, go to Settings → Pages → Build and deployment and set Source to **GitHub Actions**.

## Formats

| Tab | Size | Output |
|---|---|---|
| Post 4:5 | 1080 × 1350 | PNG (feed post, matches `Hyper_2nd_1` in Figma) |
| Carousel 2 | 1080 × 1350 | 2 PNGs: slide 1 + slide 2 (photo). The symbol continues across both slides |
| Story | 1080 × 1920 | PNG |
| Reel / Story ▶ | 1080 × 1920 | Animated **MP4** (H.264, 30 fps, 6 / 10 / 15 s), with or without sound |

## What you can edit

- **Content:** line-up, date/time and venue (multi-line).
- **Symbol:** pick circle, square or triangle, then Generate variations or click cells in the quarter editor.
  - The symbol is one shape family on a 6×6 grid. You design the 3×3 quarter next to the centre, and it is mirrored on both axes.
  - Every piece fills its cell and faces away from the centre.
  - Its position is fixed: the mirror line sits at the right edge of the post, so the mirrored half bleeds off and continues on carousel slide 2.
  - The circle starting symbol is the Figma post `Hyper_logo3_post1`.
- **Colour:** yellow `#E8FF3C` only.
- **Carousel photo:** upload, B&W toggle, zoom and pan.
- **Reel:** length, plus an audio track (MP3 / WAV / M4A) with a start point. Sound fades out at the end so the loop is clean.
- **Motion:** the static symbol stays simple. The reel moves it through richer states of the same shape family, then always returns to the designed symbol before the outro:
  - **Morph:** each piece flows gradually into the next shape of its family, for example quarter circle → disc → inverted quarter.
  - **Interlace:** a checkerboard of cells morphs the opposite way, so the pattern weaves.
  - **Negative:** a square grows in each cell and turns the piece into a hole.
  - **More / less:** empty cells bloom with the main piece, then the symbol thins out.
- **Beat sync:** with sound on, the tool finds the beat in the chosen part of the track and moves the symbol to it.
  - Pieces pulse on every beat, harder on strong hits and in loud parts.
  - Each beat pushes the morph one step: every beat in loud parts, every 2nd beat in quieter ones.
  - Every 4 beats the reel moves to the next state (morph → interlace → negative → more → less). A drop cuts straight to the negative.
  - The panel shows the beat count and tempo.
  - With sound off, or with no clear beat, the reel keeps its fixed rhythm.

## Run it

```bash
npm install
npm run dev
```

To build a static version for any web host (Netlify, Vercel, GitHub Pages…):

```bash
npm run build
```

The output goes to `dist/`.

The team version is published as a Claude artifact. Inside Claude, files are saved through the page's `downloads` capability (each save asks the viewer to confirm). Outside Claude, a normal browser download is used.

## Notes

- **MP4 export** uses the browser's own video encoder (WebCodecs). It works in current Chrome, Edge and Safari.
  - On Chrome for Mac or Windows, and on Safari, sound is AAC, the safest choice for Instagram.
  - Some Linux builds of Chromium have no AAC encoder. There the tool falls back to Opus sound and shows a warning.
- **Fonts and wordmark:**
  - Text uses **Fragment Mono** (SIL Open Font License), served from `public/fonts`.
  - The wordmark and monogram are outlined vectors exported from the Hyper Figma file, so no licensed font is needed.
- **Code layout:** the preview, the PNG export and every video frame use the same renderer (`src/render/renderFrame.ts`), so what you see is what you export.
  - Layout measurements: `src/render/layouts.ts`
  - Animation timeline: `src/motion/timeline.ts`
