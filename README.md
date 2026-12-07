# ig-cover

A [Claude Code](https://claude.com/claude-code) skill that designs **Instagram Reel covers and YouTube thumbnails
from scratch**, instead of grabbing a frame from the video, and checks them against the places they are seen.

![The five starting layouts](examples/layouts.jpg)

- A 3-5 word title and one subject drawn in SVG, in your brand's colours and fonts
- Rendered with headless Chrome: any language and script your fonts cover (Hindi in the sample above)
- Checked automatically:
  - the profile grid 3:4 crop, the feed 4:5 crop and YouTube's timestamp
  - title word count and size
  - contrast measured on the real pixels behind the letters
  - text that is clipped, hidden behind a shape, colliding with other text or wrapping unexpectedly
- Previewed on a mock profile grid (or YouTube cards) so you see it at the size people do

No npm packages, no API keys, no AI images. Needs **Node 22+** and **Google Chrome, Chromium or Microsoft Edge**.

## Install

```bash
git clone https://github.com/theajthakur/ig-cover.git ~/.claude/skills/ig-cover
```

On Windows (PowerShell):

```powershell
git clone https://github.com/theajthakur/ig-cover.git "$HOME\.claude\skills\ig-cover"
```

Claude Code picks the skill up in new sessions. Ask for "a Reel cover for this video", "a thumbnail", or
run `/ig-cover`.

## Use it without Claude

```bash
node scripts/cover.mjs list                                  # layouts
node scripts/cover.mjs new big-title my-video/cover.html     # start from one
node scripts/cover.mjs render my-video/cover.html --brand mybrand --guides
node scripts/cover.mjs check my-video/cover.html             # checks only, exit code 2 on FAIL
```

| Option | Meaning |
|---|---|
| `--format reel\|feed\|square\|yt` | 1080x1920, 1080x1350, 1080x1080 or 1280x720 (default: the file's `<meta name="ig-cover:format">`, else reel) |
| `--brand <name\|file.json>` | colours, fonts and images; a name means `~/.claude/ig-cover/brands/<name>.json` |
| `--out <file.png\|file.jpg>` | where to write the image |
| `--guides` | also write `<name>.guides.png` with the crops and safe zone drawn |
| `--no-preview` | skip `<name>.preview.png` |
| `--neighbors <dir>` | your real covers around the new one in the grid preview |

## A cover file

A cover is a plain HTML file. The renderer sizes the page and adds the base styles and your brand.

```html
<meta name="ig-cover:format" content="reel">
<meta name="ig-cover:brand" content="mybrand">
<h1 class="display upper stroke" data-role="title">The 3 AM <span class="pill">habit</span></h1>
<svg data-role="subject" viewBox="0 0 750 750">…</svg>
```

- `data-role="title"`, `"subject"` and `"badge"` mark what gets checked.
- Helper classes come from [`scripts/base.css`](scripts/base.css): `.display`, `.stroke`, `.pill`, `.hl`, `.shadow`.
- Brand colours are CSS variables: `--bg`, `--ink`, `--accent`, `--accent-2`, `--muted`, plus the fonts
  `--font-display` and `--font-body`.

See [`reference/design.md`](reference/design.md) for the crops and the design rules, and
[`brands/example.json`](brands/example.json) for the brand file.

## License

MIT
