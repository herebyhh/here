# Spare & Rich: running and changing the site

[← Back to the design story](../README.md)

Plain HTML, CSS and JavaScript, with no build step for the site itself.

## Run it

```bash
python3 tools/serve.py
```

Open http://localhost:8765. Use `python3 tools/serve.py 8766` for another port.

## What is where

```
site/             the website: index.html, style.css, app.js, catalogue.js, favicon.png, media/   <- this is what gets deployed
  media/          web-ready copies of the 400 pieces, no camera or location data
source/           full-size copies of the picked originals (local only, not in git, see below)
curation/
  picks.csv       the 400 pieces: colour, level, source file in source/. The first row per tile is shown first
  codes.csv       private lookup from site file names back to originals (local only, not in git)
tools/
  build.py        turns source/ + picks.csv into site/media and site/catalogue.js
  serve.py        local preview server
docs/
  BUILDING.md                  this page
  gallery.jpg                  the screenshots at the top of the README
  story/                       the other pictures in the README
  layout-studies.png / .html   the colour-block layout studies
  lofi-layouts.png             later layout sketches, from before the dots moved to the bottom
  axis-styles.png              picker styles; the site uses dots
  hue-detail-poster.jpg        every piece, arranged by hue and detail (full size)
  previous/       earlier versions of the site code
.github/workflows/pages.yml    deploys site/ to GitHub Pages
```

The menu (videos, photo books, social accounts) is plain links in `site/index.html`.

Start reading at `site/app.js`. It picks which pieces to show, lays them out to fill the window, and runs the two
rows of dots. Their look is in `site/style.css`. The page never scrolls. It shows at least ten pieces, more as colours are added and the
window allows, in hue order from left to right.

## Change the pieces

1. Edit `curation/picks.csv`. Swatches: mist, blush, terracotta, amber, gold, sage, teal, sky, ink, shadow.
   Levels: spare, simple, layered, rich.
2. Put the new original in `source/` at the path the `source` column names.
3. `python3 tools/build.py` (needs macOS, `ffmpeg` and Pillow). It only makes what is new and removes media that
   is no longer picked.

Photos become WebP in two sizes. Videos become muted H.264 in two sizes, trimmed to 8 seconds. All camera, location
and device data is stripped.

## Deploy to GitHub Pages

1. Make a repository on GitHub and push this folder to it (branch `main`).
2. In the repository, open Settings, then Pages, and set Source to **GitHub Actions**.
3. Each push to `main` publishes `site/`. The site uses relative links, so it works at `https://<name>.github.io/<repo>/`.

`site/media` is about 390 MB, well inside GitHub Pages' 1 GB limit. The page has `noindex` set, so search engines
are asked to skip it while it is a prototype.

## Not in git, on purpose

- **`source/`** holds the full-size originals (about 1.6 GB). They are too big to be comfortable in a repository and
  they carry camera and location data. The deployed site never uses them. To commit them anyway, take `/source/` out of
  `.gitignore`, but strip the metadata first.
- **`curation/codes.csv`** maps the site's anonymous file names to original file names.
