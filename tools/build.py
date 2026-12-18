#!/usr/bin/env python3
"""Turn curation/picks.csv into web-ready, metadata-free media plus site/catalogue.js.

Edit curation/picks.csv (swatch, level, source) and run, from the repo root:  python3 tools/build.py
`source` is a path inside source/, where the full-size originals are kept (that folder is not committed to git).
The first row listed for a colour and level is shown first. Needs macOS (sips, avconvert), ffmpeg and Pillow.
Nothing here uploads or publishes anything.
"""
import csv, hashlib, io, json, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageCms, ImageOps

REPO = Path(__file__).resolve().parent.parent
LIBRARY = REPO / "source"
SITE = REPO / "site"
MEDIA = SITE / "media"
CURATION = REPO / "curation"
SWATCHES = [("mist", "Mist", "#dcd8d1"), ("blush", "Blush", "#d9a7b4"), ("terracotta", "Terracotta", "#b9533f"),
            ("amber", "Amber", "#c9762c"), ("gold", "Gold", "#cfa84a"), ("sage", "Sage", "#8f9b76"),
            ("teal", "Teal", "#2f8f8b"), ("sky", "Sky", "#5f93d8"), ("ink", "Ink", "#2c3a6b"),
            ("shadow", "Shadow", "#1d1b1a")]
LEVELS = [("spare", "Spare"), ("simple", "Simple"), ("layered", "Layered"), ("rich", "Rich")]
VIDEO_EXT = {".mp4", ".mov", ".m4v"}
MAX_SECONDS = 8


def run(*args):
    done = subprocess.run([str(a) for a in args], capture_output=True, text=True)
    if done.returncode:
        raise RuntimeError(f"{args[0]} failed: {done.stderr[-400:]}")
    return done.stdout


def code_for(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()[:10]


def to_srgb(image):
    profile = image.info.get("icc_profile")
    image = image.convert("RGB")
    if profile:
        image = ImageCms.profileToProfile(image, ImageCms.ImageCmsProfile(io.BytesIO(profile)),
                                          ImageCms.createProfile("sRGB"), outputMode="RGB")
    return image


def save_webp(image, path, box, quality):
    copy = image.copy()
    copy.thumbnail(box, Image.LANCZOS)
    clean = Image.new("RGB", copy.size)       # a fresh image carries no EXIF, GPS or profile
    clean.paste(copy)
    clean.save(path, "WEBP", quality=quality, method=5)
    return clean.size


def photo(source, code, tmp):
    large, small = MEDIA / f"{code}.webp", MEDIA / f"{code}-s.webp"
    if large.exists() and small.exists():
        with Image.open(large) as done:
            return done.size
    if source.suffix.lower() == ".heic":
        converted = tmp / f"{code}.jpg"
        run("sips", "-s", "format", "jpeg", "-s", "formatOptions", "95", source, "--out", converted)
        source = converted
    with Image.open(source) as opened:
        image = to_srgb(ImageOps.exif_transpose(opened))
    size = save_webp(image, large, (1600, 2000), 80)
    save_webp(image, small, (560, 760), 76)
    return size


def probe(path):
    data = json.loads(run("ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                          "stream=width,height,color_transfer:format=duration", "-of", "json", path))
    stream = data["streams"][0]
    return stream, float(data["format"]["duration"])


def video(source, code, tmp):
    clip, poster, small = MEDIA / f"{code}.mp4", MEDIA / f"{code}.webp", MEDIA / f"{code}-s.webp"
    if not (clip.exists() and poster.exists() and small.exists()):
        stream, duration = probe(source)
        if stream.get("color_transfer") in ("arib-std-b67", "smpte2084"):   # HDR: let macOS map it to SDR
            sdr = tmp / f"{code}.mov"
            run("avconvert", "--preset", "Preset1920x1080", "--source", source, "--output", sdr)
            source = sdr
        start = (duration - MAX_SECONDS) / 2 if duration > MAX_SECONDS + 2 else 0
        length = MAX_SECONDS if start else min(duration, MAX_SECONDS + 2)
        partial = tmp / f"{code}.out.mp4"
        run("ffmpeg", "-v", "error", "-y", "-ss", f"{start:.2f}", "-t", f"{length:.2f}", "-i", source,
            "-map", "0:v:0", "-an", "-sn", "-dn", "-map_metadata", "-1", "-map_chapters", "-1",
            "-vf", "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))',fps=30,format=yuv420p",
            "-c:v", "libx264", "-preset", "slow", "-crf", "26", "-fflags", "+bitexact", "-flags:v", "+bitexact",
            "-movflags", "+faststart", partial)
        frame = tmp / f"{code}.png"
        run("ffmpeg", "-v", "error", "-y", "-i", partial, "-frames:v", "1", frame)
        with Image.open(frame) as opened:
            image = opened.convert("RGB")
        save_webp(image, poster, (1280, 1280), 80)
        save_webp(image, small, (560, 760), 76)
        clip.write_bytes(partial.read_bytes())
    preview = MEDIA / f"{code}-s.mp4"          # light copy so many tiles can move at once
    if not preview.exists():
        partial = tmp / f"{code}.small.mp4"
        run("ffmpeg", "-v", "error", "-y", "-i", clip, "-map", "0:v:0", "-an", "-map_metadata", "-1",
            "-vf", "scale='if(gt(iw,ih),min(640,iw),-2)':'if(gt(iw,ih),-2,min(640,ih))',format=yuv420p",
            "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-fflags", "+bitexact", "-flags:v", "+bitexact",
            "-movflags", "+faststart", partial)
        preview.write_bytes(partial.read_bytes())
    stream, _ = probe(clip)
    return stream["width"], stream["height"]


def main():
    MEDIA.mkdir(parents=True, exist_ok=True)
    with open(CURATION / "picks.csv", newline="") as handle:
        picks = list(csv.DictReader(handle))
    # codes from the last build, so a piece whose original has gone missing keeps the media already made for it
    known = {}
    if (CURATION / "codes.csv").exists():
        with open(CURATION / "codes.csv", newline="") as handle:
            known = {r["source"]: r["code"] for r in csv.DictReader(handle)}
    swatches, levels = {s[0] for s in SWATCHES}, {l[0] for l in LEVELS}
    for row in picks:
        if row["swatch"] not in swatches or row["level"] not in levels:
            sys.exit(f"Unknown swatch or level: {row}")
        if not (LIBRARY / row["source"]).is_file():
            if not (MEDIA / f"{known.get(row['source'], '-')}.webp").is_file():
                sys.exit(f"Missing file: {row['source']} (put it in source/, or take it out of picks.csv)")
            print(f"Original not in source/, keeping the media already built: {row['source']}")
    with tempfile.TemporaryDirectory() as folder:
        tmp = Path(folder)

        def convert(row):
            source = LIBRARY / row["source"]
            is_video = source.suffix.lower() in VIDEO_EXT
            if not source.is_file():
                code = known[row["source"]]
                if is_video:
                    stream, _ = probe(MEDIA / f"{code}.mp4")
                    width, height = stream["width"], stream["height"]
                else:
                    with Image.open(MEDIA / f"{code}.webp") as built:
                        width, height = built.size
                return {"id": code, "s": row["swatch"], "l": row["level"], "t": "v" if is_video else "p",
                        "w": width, "h": height}, row["source"]
            code = code_for(source)
            width, height = (video if is_video else photo)(source, code, tmp)
            return {"id": code, "s": row["swatch"], "l": row["level"], "t": "v" if is_video else "p",
                    "w": width, "h": height}, row["source"]

        with ThreadPoolExecutor(4) as pool:
            results = list(pool.map(convert, picks))
    items = [item for item, _ in results]
    if len({i["id"] for i in items}) != len(items):
        sys.exit("The same file is picked twice.")
    # drop generated files that are no longer picked, so removed pieces really leave the site
    wanted = {f"{i['id']}{suffix}" for i in items
              for suffix in ((".webp", "-s.webp", ".mp4", "-s.mp4") if i["t"] == "v" else (".webp", "-s.webp"))}
    for old in MEDIA.iterdir():
        if old.suffix in (".webp", ".mp4") and old.name not in wanted:
            old.unlink()
    catalogue = {"swatches": [dict(zip(("id", "name", "hex"), s)) for s in SWATCHES],
                 "levels": [dict(zip(("id", "name"), l)) for l in LEVELS], "items": items}
    (SITE / "catalogue.js").write_text("window.CATALOGUE = " + json.dumps(catalogue, separators=(",", ":")) + ";\n")
    # private lookup (code -> original file); lives outside site/, is git-ignored, and must not be published
    with open(CURATION / "codes.csv", "w", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["code", "swatch", "level", "source"])
        writer.writerows([i["id"], i["s"], i["l"], src] for i, src in results)
    size = sum(f.stat().st_size for f in MEDIA.iterdir())
    print(f"{len(items)} pieces ({sum(i['t'] == 'v' for i in items)} videos), {size / 1e6:.0f} MB in site/media")


if __name__ == "__main__":
    main()
