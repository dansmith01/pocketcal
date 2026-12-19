# PocketCal

PocketCal is a small web app for making a **pocket-sized photo calendar**: a 36-page booklet with
a month on each two-page spread and one of your photos behind every page. You drop in photos, place
and crop them while seeing the calendar grid on top, add birthdays and other special dates, and
PocketCal produces a print-ready PDF. Print it double-sided at home, cut, fold and staple, and you
have a calendar about 4 × 3.4 inches that fits in a pocket or purse.

It runs on your own computer in Docker and opens in your web browser. Your photos never leave your
machine.

![PocketCal showing the spreads of an example calendar, with the photo library on the left](docs/screenshots/overview.jpg)

## What you get

* **36 pages**:
  * front and back covers, two inside covers, an opening page and a closing page
  * January to December, one spread each: the left page holds Sunday–Wednesday; the right page holds
    Thursday–Saturday plus a column for notes
  * six extra pages for photos or notes
* **Photos behind every page.** Pages you write on are lightened so ink shows up clearly. The cover
  pages are printed at full strength, so they can be laminated.
* **Special dates.** Birthdays, anniversaries and holidays get a small icon in the day's square and a
  line in that month's key, e.g. "14 Mom (60)".
* **A print-ready PDF.** Six US Letter pages, arranged so the strips can be cut out, folded and
  stacked into a booklet in the right order.

## Getting started

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows or Mac) or
Docker Engine with the Compose plugin (Linux), and a modern browser.

```sh
git clone https://github.com/dansmith01/pocketcal.git
cd pocketcal
docker compose up -d --build
```

Then open <http://localhost:8080>. The first build takes a few minutes; after that it starts in
seconds.

On Windows you can instead double-click **`start-pocketcal.bat`**, which does the same and opens
the browser. **`stop-pocketcal.bat`** (or `docker compose down`) stops it.

To update later: `git pull`, then start it again the same way.

## Making a calendar

### 1. Create a calendar

PocketCal opens with a calendar for the coming year. Use **New…** in the top bar for another year.
A new calendar can copy the special dates, settings and cover text from the current one, so next
year you only need new photos.

### 2. Add photos

Any of these work:

* Drag photos, or whole folders, from your file manager onto the **Photos** panel on the left.
* Drag a photo straight onto a page to add it and place it in one step.
* Use **Add…** or **Folder…**.
* Paste an image with Ctrl+V, or drag one in from another browser tab.

JPEG, PNG, WebP, HEIC (iPhone), TIFF and more are supported, and phone photos are turned the right
way up automatically. Your original files are kept untouched.

### 3. Put photos on pages

The main area shows every spread in booklet order. Drag a photo from the panel onto a page. Drag one
page onto another to swap their photos. **Auto-fill** puts all unused photos on empty pages in order.
In the photo panel, an orange dot marks photos not used yet, and the label shows where each one is.

### 4. Position and crop

Click a spread to open the editor. It shows the page exactly as it will print, with the grid, day
numbers and fade on top, so you can keep grid lines and month names off people's faces.

![The editor on the April spread: the left photo is being dragged and the parts outside the page show faintly](docs/screenshots/editor.jpg)

* **Drag** the photo to move it. **Scroll** to zoom. While you adjust, the parts of the photo
  outside the page show faintly.
* **Fit** resets the crop; **⟲ / ⟳** rotate by 90°.
* **One photo across both pages** stretches a single photo over the whole spread.
* **Fade** can be changed for an individual page.
* The panel shows the photo's print resolution and warns if it's enlarged so much it would look
  soft.

Nothing is cut or changed until you make the PDF, so you can come back and adjust any time.

Keyboard shortcuts in the editor:

| Key | Action |
|---|---|
| Arrow keys | Nudge the photo (hold Shift for bigger steps) |
| `+` / `-` | Zoom in / out |
| Tab | Switch between left and right page |
| `[` / `]` | Previous / next spread |
| G | Show or hide the grid |
| Delete | Remove the photo from the page |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Esc | Back to all pages |

### 5. Add text (optional)

Any page can carry a line or two of text, typically the year on the front cover. In the editor click
**Add text**, type your text (`{year}` becomes the calendar's year), and drag it into place on the
page. You can pick a font, **B** bold or **I** italic, size, opacity, fill and outline colours, and a
drop shadow. Bold and italic are available when the chosen font includes them; script fonts such as
Lobster have neither.

![The outside cover with one photo across both pages and the year on the front, shown in the dark theme](docs/screenshots/cover-text-dark.jpg)

### 6. Add special dates (optional)

Click **Special dates** and enter one date per line (see below). A preview beside the text box shows
how each line was understood and flags any problems.

![The special dates dialog: the list on the left and how each line was understood on the right](docs/screenshots/special-dates.jpg)

### 7. Make the PDF

Click **Make PDF**, then **Open PDF** or **Download**. Making it again after small changes takes
only a second or two.

## Printing and assembling

1. Print the PDF **double-sided** on US Letter paper, **flipping on the long edge**, at **100 % /
   "actual size"** (not "fit to page").
2. Cut out the nine strips along the outside edge of their black frames.
3. Optionally laminate the cover strip: the one with the front and back covers, whose photos aren't
   lightened.
4. Fold each strip in half.
5. Nest the folded strips so the pages run in order, with the cover strip on the outside and the
   August spread in the middle.
6. Staple along the fold. A long-reach stapler makes this easier.

If the backs of the pages don't line up with the fronts on your printer, measure the offset and
enter it under **Settings → Printing alignment** (separately for front and back pages).

<img src="docs/screenshots/print-sheet.jpg" width="420" alt="One printed page with three strips: August across the top, then July beside September and June beside October">

Each printed page holds three strips. A strip's two halves usually belong to different months; they
land in the right places once the strips are folded and nested.

## Special dates format

One entry per line: `date, icon, label`. Commas, tabs, semicolons or `|` can separate the parts.
Lines starting with `#` are ignored.

```
1966-03-14, birthday, Mom
06-21, anniversary, Mom & Dad
2nd Sun May, 💐, Mother's Day
2027-07-04, trip, Lake weekend
```

* **Dates:** `03-14`, `3/14`, `Mar 14`, `14 March`, `1966-03-14`, `3/14/1966`, nth-weekday rules
  (`2nd Sun May`, `last Mon May`, `4th Thu Nov`) and `Easter`, `Easter-2`, `Easter+1`.
  * Without a year, the date repeats every year.
  * With an earlier year, it also repeats every year, and the key shows the count, e.g. "Mom (60)".
  * With the calendar's own year, it appears only that year; later years are skipped.
  * A Feb 29 birthday shows on Feb 28 in non-leap years.
* **Icons:** a keyword such as `birthday`, `anniversary`, `wedding`, `holiday`, `party`, `gift`,
  `christmas`, `memorial`, `trip`, `school`, `graduation`, `baby`, `pet` or `doctor`, or any emoji
  pasted in. The full list of keywords is under **Icon keywords** in the dialog.
* **Labels** appear in the key in the month's right-hand column; the text shrinks automatically
  when a month is busy.

`examples/special-dates.txt` is a ready-made starting file. You can load a text or CSV file into
the dialog with **Load file…**, or by dropping it on the text box.

## Settings

| Setting | What it does |
|---|---|
| Name, Year | The calendar's name and the year it covers |
| Fade | How much the writable pages are lightened (50 % by default) |
| Print resolution, JPEG quality | Image quality in the PDF (300 dpi by default) |
| Icon size, key text size, key position | Look of the special-date icons and key |
| Show ages / years since | Adds "(60)" after dates that include a starting year |
| Printing alignment | Shift front or back pages to match your printer; top margin and gap between strips |

The ☾ / ☀ button in the top bar switches between light and dark themes. Page previews always show
the paper as it will print.

## Tips

* **Pre-named photos are placed automatically.** If a file's name starts with a page code, it goes
  straight to that page (when the page is still empty):

  | Pages | Codes |
  |---|---|
  | Covers and opening | `01-Frnt`, `02-InfL`, `03-InfR` |
  | Months | `04-JanL`, `05-JanR` … `26-DecL`, `27-DecR` |
  | Extra pages | `28-Bk1L` … `33-Bk3R` |
  | Closing and back | `34-InbL`, `35-InbR`, `36-Back` |

* Landscape photos work best: each page's photo area is about 3.9 × 3.15 inches, slightly wider
  than tall.
* Months with six weeks share squares for the last days, shown like "23/30".

## Your data

Everything is stored in the **`data`** folder next to `docker-compose.yml`: your original photos,
your crops and settings, and the generated PDFs (under `data/projects/<calendar>/output/`). Copy
that folder to back up your calendars or move them to another computer. To remove a calendar and its
photos, use **Settings → Delete this calendar…**.

By default PocketCal can only be reached from the same computer. To open it from other devices on
your network, change the `ports:` line in `docker-compose.yml` to `"8080:8080"` and restart it.

## Troubleshooting

* **"Port is already allocated":** something else uses port 8080. Change the first `8080` in the
  `ports:` line of `docker-compose.yml` (e.g. `"127.0.0.1:8090:8080"`) and open that port instead.
* **Printed pages are smaller than expected or don't line up:** make sure the printer is set to
  100 % / actual size, then use the printing alignment settings for any remaining offset.
* **`start-pocketcal.bat` says it could not start PocketCal:** usually Docker Desktop isn't running.
  Start it, wait until it's ready, and try again.

## Development

PocketCal is a Node.js app (Express, [sharp](https://sharp.pixelplumbing.com/) for images,
[PDFKit](https://pdfkit.org/) for the PDF) with a plain-JavaScript front end and no build step.

* `server/`: the API, storage, image processing (`images.js`), calendar layout (`layout.js`) and PDF
  assembly (`pdf.js`). The layout is computed once and drawn both by the browser preview (as SVG)
  and by the PDF renderer, so the preview matches the print.
* `shared/`: page structure, booklet imposition and the crop model, used by server and browser.
* `public/`: the web interface.

To work on it, run the image with your working copy mounted:

```sh
docker build -t pocketcal .
docker run --rm -p 8080:8080 -v "${PWD}:/app/src" -v "${PWD}/data:/data" pocketcal
```

Reload the browser after front-end changes; restart the container after server changes.

## License

PocketCal is free for personal and other noncommercial use under the
[PolyForm Noncommercial License 1.0.0](LICENSE.md). Commercial use, such as printing calendars for
paying customers, needs a separate agreement. Please keep the `Required Notice:` line when you share
it.

The example photos in the screenshots are public domain or CC0, from Wikimedia Commons; see
[docs/screenshots/CREDITS.md](docs/screenshots/CREDITS.md).

Credits: emoji artwork from [Twemoji](https://github.com/jdecked/twemoji) (CC-BY 4.0). Fonts come
from Debian packages: Latin Modern (GUST Font License), URW base35 (AGPL with font exception),
Lobster and Comfortaa (SIL Open Font License) and DejaVu.
