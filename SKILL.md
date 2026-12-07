---
name: ig-cover
description: >
  Design an Instagram Reel cover (and the matching YouTube thumbnail) from scratch: a 3-5 word title and one
  subject drawn in SVG, in the creator's brand, rendered to 1080x1920 and checked against the crops Instagram and
  YouTube apply (profile grid 3:4, feed 4:5, YouTube timestamp), title size, contrast behind the letters, hidden
  or colliding text. Shows the cover on a mock profile grid. Use when the user wants a Reel cover, a thumbnail,
  a cover image, "make the cover", "design a thumbnail", "what should my cover say", or a better grid, and
  instead of a frame grabbed from the video.
---

# ig-cover

A cover is a decision screen, seen small and for about a second. This skill designs one from scratch and proves
it survives the places it is shown. `SKILL` below means the folder this file is in.

```bash
node SKILL/scripts/cover.mjs list                                 # starting layouts
node SKILL/scripts/cover.mjs new big-title <project>/cover/cover.html
node SKILL/scripts/cover.mjs render <project>/cover/cover.html --brand <name> --guides
```

Needs Node 22+ and Google Chrome, Chromium or Microsoft Edge (`CHROME=/path` to choose). No npm install.

## Before you design

1. **Read `SKILL/reference/design.md`** once per session: the crops, the ten rules, how to draw the subject.
2. **Find the brand.** Look for `~/.claude/ig-cover/brands/<handle or channel>.json`. If there is none, build it:
   look at the user's existing posts, logo or art sheet if they point you to them, then ask once, in one
   message, only for what you could not find: colours, a title font they like, the language of their titles,
   their handle, any mascot or logo files. Copy `SKILL/brands/example.json` to that path and fill it in.
   Show the user the brand file before the first cover.
3. **Read the video**, not just its title: the script or captions, the hook line, the payoff. The cover sells
   the payoff; the hook is heard after the tap.

## Make it

1. **Write three title options**, 3-5 words each, from different angles (the number, the question, the
   surprise, the before/after). Pick one and say why in one line. Never invent a number or a claim that is not
   in the video.
2. **Pick a layout** from `cover.mjs list`. `big-title` fits most topics; `big-number` when a real number is the
   hook; `versus` for comparisons; `question` for why/how explainers; `yt-split` is the 16:9 YouTube one.
   For a series, reuse the layout of the previous episode so the grid stays consistent.
3. **Start the file** with `cover.mjs new <layout> <project>/cover/cover.html` (it never overwrites). Put the
   brand in the file once with `<meta name="ig-cover:brand" content="<name>">` so later renders need no flag.
4. **Draw the subject from scratch** in the SVG: one big silhouette that says the topic at thumbnail size,
   thick dark outline, brand colours through `style="fill:var(--accent)"`. Replace the sample drawing entirely.
   The user's own mascot, logo or photo may be used through the brand file. Do not use a frame from the video
   unless the user asks for it, AI-generated images, or anyone else's artwork, logo or character.
5. **Mark what is checked**: `data-role="title"` on title text (one or more elements), `data-role="subject"` on
   the main drawing, `data-role="badge"` on small labels. Anything else is decoration and is not checked.

## Check it

```bash
node SKILL/scripts/cover.mjs render <project>/cover/cover.html --guides
```

It writes `cover.png`, `cover.guides.png` and `cover.preview.png`, then prints the checks:

- **FAIL** (fix before you show anything): title or subject outside the safe zone, under YouTube's timestamp,
  more than 6 title words, title smaller than 90 px (100 px on YouTube), contrast under 3:1 behind the letters,
  text clipped, text hidden behind another shape, two texts colliding, a font or image that failed to load.
- **WARN** (decide out loud): 6 title words, an unplanned line wrap, title over the subject, full-width title.

Fix and re-render until it says READY. Then **look** at all three images yourself: spelling, anything cut,
and the squint test on the grid preview (in one second you should read the title and recognise the subject).
Never hand over a cover you have not looked at.

## The YouTube thumbnail

For a Short that also goes to YouTube, make `cover.yt.html` from `yt-split` (or adapt the reel layout to
1280x720), reuse the same subject drawing and title, render it, and check it the same way. YouTube's preview
shows it at home-feed, search and sidebar sizes.

## Hand over

Print the receipt, then the paths:

```
COVER READY
title:    "THE 3 AM HABIT"  (4 words, 176 px, contrast 14.7:1)
layout:   big-title · Instagram Reel 1080x1920 · brand <name>
checks:   0 fail · 0 warn
files:    cover/cover.png · cover/cover.preview.png · cover/cover.yt.png
```

How the user puts it on:

- **Instagram app:** when posting the Reel, tap **Edit cover → Add from camera roll**, pick `cover.png`, then
  check the **profile grid** crop. Send the PNG to the phone first.
- **Instagram API:** a custom cover needs `cover_url` (a public image URL) when the Reel container is created;
  it cannot be changed through the API after publishing.
- **YouTube:** custom thumbnails need a verified channel (phone verification). Shorts often show their own
  frame in the Shorts feed; the custom thumbnail shows in search, the channel page and suggestions.

Nothing is uploaded or posted by this skill.
