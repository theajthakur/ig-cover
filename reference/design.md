# What makes a cover work

A cover is not a poster. It is seen for about a second, small, next to other covers, by someone deciding
whether to tap. Design for that moment and nothing else.

## Where it is seen, and what gets cut

| Place | Shows | Size on a phone |
|---|---|---|
| Profile grid | centre **3:4** of a Reel cover (1080x1440 of 1080x1920) | about 1/3 of the screen width |
| Home feed (a Reel shared to feed) | centre **4:5** (1080x1350) | full width, but only for a moment |
| Profile Reels tab, Explore, Reels shelf | almost the full 9:16 | small tiles |
| YouTube home / search / sidebar | full 16:9, timestamp over the bottom-right corner | from about 620 px wide down to 168 px |

So on a 1080x1920 Reel cover, everything that matters (title and subject) stays inside **x 60-1020, y 300-1620**.
The renderer checks exactly this: render with `--guides` to see the boxes.

Instagram changed the profile grid from square to 3:4 tiles in January 2025. Older advice about a centred
square (1080x1080) is out of date; the renderer uses the current crops.

## The rules

1. **One idea.** The cover sells the one thing the video delivers. If you need two ideas, you have two videos.
2. **3-5 words.** Six at most; the renderer fails seven or more. Count every word in every title element.
3. **Huge type.** A Reel title at least 90 px tall on the 1080-wide cover (it shows at about 30 px on the grid).
   YouTube: at least 100 px on 1280x720.
4. **One subject, drawn big.** A single clear silhouette that reads at 120 px wide: an object, a character, a
   symbol. Thick dark outlines (10-16 px) and flat fills survive shrinking; fine detail and thin lines do not.
5. **Contrast 3:1 or more** between the letters and what is directly behind them. Add an outline (`.stroke`),
   a pill (`.pill`), or move the text to a calm area. The renderer measures the real pixels behind the letters.
6. **Three or four colours.** Background, ink, one accent, maybe a second accent. The accent goes on the one
   word that carries the hook.
7. **Complement the hook, do not repeat it.** The video's first line is heard; the cover is read before that.
   A cover that names the payoff ("93% miss this") plus a video that opens with the question is stronger than
   both saying the same sentence.
8. **Honest curiosity.** The cover can tease but must not promise what the video does not deliver. No fake
   numbers, no invented quotes, no faces of real people who are not in the video.
9. **The audience's language.** Write the title the way the audience speaks (Hinglish, Hindi, Spanish...).
   Set `<html lang>` to that language so the right font is used.
10. **Series look the same.** Keep the same layout, colours and title position for every video in a series, so
    the grid reads as a set and a returning viewer spots the next episode.

## Drawing the subject from scratch

- Draw in inline SVG. Use the brand variables for colour: `style="fill:var(--accent)"` (SVG presentation
  attributes cannot use `var()`, the `style` attribute can).
- Build from big primitives: circles, rounded rects, simple paths. A recognisable silhouette beats detail.
- Give the subject a dark outline and put a soft glow or a colour field behind it to separate it from the
  background (`radial-gradient` on `body` works well).
- The user's own assets are fine: a mascot, a logo, their own photo, set in the brand file and placed with
  `<img data-brand-src="mascot">`.
- Not fine: a frame grabbed from the video (unless the user asks for that), AI-generated images, other
  people's artwork, logos or characters.

## Checking by eye

After the renderer passes, look at three images:

- `cover.png` full size: anything broken, misspelt, or cut?
- `cover.guides.png`: title and subject inside the green box?
- `cover.preview.png`: the cover on a profile grid (or YouTube cards). Squint: what reads in one second?
  If it is not the title and the subject, make them bigger and remove something else.
