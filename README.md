# PocketCal

A browser-based replacement for `do_mods.bat` + `buildcal.pl` + LaTeX: drop photos in,
place and crop them against the live calendar grid, add special dates, and get the
same 6-page, saddle-stitch-imposed letter PDF as before, ready to print double-sided,
cut, laminate and staple.

## Start / stop

Requires Docker Desktop.

* Double-click **`start-pocketcal.bat`**: it builds the image the first time (a few minutes), starts it and opens <http://localhost:8080>.
* **`stop-pocketcal.bat`** stops it. Or use `docker compose up -d --build` / `docker compose down` in this folder.

Everything you make is stored in **`./data`** (original photos untouched, your crops and
settings, generated PDFs). Back up or move that folder to keep your calendars. The
container only listens on `localhost`; change the `ports:` line in `docker-compose.yml`
to `"8080:8080"` to reach it from other devices on your network.

## Making a calendar

1. **New…** creates a calendar for a year (it can copy last year's special dates, settings and cover text).
2. **Add photos**: drag files or whole folders from Explorer onto the photo panel (or straight onto a
   page), use **Add…/Folder…**, paste with Ctrl+V, or drag an image from another browser tab.
   JPEG, PNG, WebP, HEIC (iPhone), TIFF… Phone orientation is handled automatically.
   Files still named the old way (`04-JanL.jpg`) land on their page by themselves, so an old
   `photos` folder can be dropped in as-is.
3. **Assign**: drag photos onto pages; drag one page onto another to swap them. **Auto-fill** puts
   unused photos on empty pages in order. Orange dots mark photos not used yet.
4. **Crop**: click a spread. Drag the photo to move it, scroll to zoom (the rest of the photo shows
   faintly while you adjust), ⟲/⟳ rotate, **Fit** resets. Arrow keys nudge (Shift = bigger steps),
   Tab switches page, `[` `]` change spread, G toggles the grid, Ctrl+Z / Ctrl+Y undo/redo.
   Nothing is cut until you make the PDF, so you can keep adjusting to keep grid lines off faces.
   A resolution readout warns if a photo is enlarged so much it would print soft.
   **One photo across both pages** spreads a single photo over the left and right page.
5. **Text on a page**: e.g. the year on the front cover (Add text → `{year}`), with font, size, fill,
   outline and shadow; drag it into place.
6. **Special dates** (see below), then **Make PDF** → Open/Download. Print at 100 % ("actual size"),
   double-sided, flip on long edge.

The ☾/☀ button in the top bar switches between light and dark themes (it follows your Windows
setting until you pick one). Page previews always show the paper as it will print.

## Special dates

One per line, `date, icon, label` (commas, tabs, `;` or `|`). See `examples/special-dates.txt`.

```
1966-03-14, birthday, Mom          <- past year: repeats yearly, key shows "Mom (60)"
06-21, anniversary, Mom & Dad
2nd Sun May, 💐, Mother's Day      <- nth weekday rules, "last Mon May", "Easter"
2027-07-04, trip, Maine             <- this year only
```

The icon (a keyword like `birthday`, `anniversary`, `holiday`, `trip`, `memorial`… or any pasted
emoji) is drawn in the top-right of the day's square; the day and label are listed in a key in that
month's right-hand margin column (text shrinks automatically if a month is busy). The dialog shows a
live preview with any problems flagged per line. Icon size, key size/position and the "(60)" ages
are in **Settings**.

## How it compares to the old scripts

| | Old | PocketCal |
|---|---|---|
| Fade | `composite -blend 50 white.jpg` | identical maths: `out = v·(1−f) + 255·f` on sRGB values, f = 50 % by default (adjustable, per page too) |
| Crop | manual 4:3, then `-resize x757 -shave 39x0` | same centred crop by default (zoom 1); interactive, non-destructive |
| Unfaded pages | 01, 02, 35, 36 | same by default; any page can be switched |
| Resolution | 931×757 px (240 dpi) | 300 dpi default; 240 available |
| Grid, imposition, fonts | buildcal.pl + LaTeX (Computer Modern) | same geometry and page order, Latin Modern (the OpenType version of Computer Modern) |
| Alignment | left/right margins in the .tex | strips centred exactly; separate x/y nudges for front and back pages in Settings |

Deliberate differences:

* LaTeX's paragraph indent plus a stray space placed each strip about 0.005″ off centre and each
  month title ≈0.08″ right of centre (the space before `\makebox` took the width of the huge italic
  font). PocketCal centres both horizontally.
* buildcal.pl put every title on a fixed baseline (2.75″ / 0.4″ up), so bottom-row titles rode high
  and names without descenders looked lifted. PocketCal centres each name's actual ink in its row,
  so "March" or "November" sits lower than "January" or "September", whose y/p need the room.

## Under the hood

* `server/`: Node.js (Express). `layout.js` is the port of buildcal.pl and emits drawing primitives
  (lines, text, icons) that both the browser preview (SVG) and the PDF (`pdf.js`, PDFKit) draw, so what
  you see is what prints. `images.js` crops/resizes (Lanczos) and fades with sharp; rendered pages are
  cached, so re-making a PDF after one tweak takes about a second.
* `shared/`: page structure/imposition (`book.js`) and the crop model (`crop.js`), used by both sides.
* `public/`: the web UI (plain ES modules, no build step).
* Development: `docker run -p 8080:8080 -v "%cd%:/app/src" -v "%cd%/data:/data" pocketcal` serves the
  working copy (restart the container after server changes; UI changes just need a reload).

## License

PocketCal is free for personal and other noncommercial use under the
[PolyForm Noncommercial License 1.0.0](LICENSE.md) (source-available, not OSI open source).
Commercial use, such as printing calendars for paying customers, is not permitted without a
separate agreement. Keep the `Required Notice:` line when you share it.

Credits: emoji artwork from [Twemoji](https://github.com/jdecked/twemoji) (CC-BY 4.0); fonts from
Debian packages: Latin Modern (GUST Font License), URW base35 (AGPL with font exception), Lobster
and Comfortaa (OFL), DejaVu.
