(() => {
  "use strict";
  const { swatches, levels, items } = window.CATALOGUE;
  const MAX_PLAYING = 6;
  const $ = (selector) => document.querySelector(selector);
  const home = $("#home"), grid = $("#grid"), gallery = $("#gallery"), rows = $("#rows"),
    map = $("#map"), viewer = $("#viewer"), stage = $("#stage");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");

  const cells = new Map();
  for (const item of items) {
    const key = `${item.s}/${item.l}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(item);
  }

  let current = null;      // { x, y } of the open gallery
  let viewing = -1;        // index of the piece in the single view
  let returnFocus = null;
  let cameFromGrid = false;

  const el = (tag, props = {}, vars = {}) => {
    const node = Object.assign(document.createElement(tag), props);
    for (const [name, value] of Object.entries(vars)) node.style.setProperty(name, value);
    return node;
  };
  const keyAt = (x, y) => `${swatches[x].id}/${levels[y].id}`;
  const nameAt = (x, y) => `${levels[y].name} ${swatches[x].name.toLowerCase()}`;
  const smallWidth = (item) => Math.round(item.w * Math.min(1, 560 / item.w, 760 / item.h));

  // ---------- home grid ----------
  swatches.forEach((swatch, x) => {
    const label = el("div", { className: "label swatch" }, { "--c": x + 2, "--r": 1, "--hex": swatch.hex });
    label.append(el("i"), swatch.name);
    grid.append(label);
  });
  levels.forEach((level, y) => {
    grid.append(el("div", { className: "label level", textContent: level.name }, { "--c": 1, "--r": y + 2 }));
    swatches.forEach((swatch, x) => {
      const list = cells.get(keyAt(x, y));
      const place = { "--c": x + 2, "--r": y + 2, "--hex": swatch.hex };
      if (!list) { grid.append(el("div", { className: "empty" }, place)); return; }
      const tile = el("button", { type: "button", className: "tile" }, place);
      tile.dataset.key = keyAt(x, y);
      tile.setAttribute("aria-label", `${nameAt(x, y)}, ${list.length} pieces`);
      tile.append(el("img", { src: `media/${list[0].id}-s.webp`, alt: "" }),
        el("span", { textContent: `${nameAt(x, y)} · ${list.length}` }));
      tile.addEventListener("click", () => { cameFromGrid = true; location.hash = `/${keyAt(x, y)}`; });
      grid.append(tile);
    });
  });

  // ---------- videos: silent, looping, only while on screen ----------
  const onScreen = new Set();
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) onScreen.add(entry.target); else onScreen.delete(entry.target);
    }
    playVisible();
  }, { threshold: 0.35 });

  function makeVideo(item) {
    const video = el("video", { muted: true, defaultMuted: true, loop: true, playsInline: true, preload: "none",
      poster: `media/${item.id}.webp`, disablePictureInPicture: true });
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    video.dataset.src = `media/${item.id}.mp4`;
    return video;
  }
  function play(video) {
    if (still.matches) return;
    if (!video.getAttribute("src")) video.src = video.dataset.src;
    video.play().catch(() => {});   // blocked autoplay leaves the poster showing
  }
  function playVisible() {
    const order = [...rows.querySelectorAll("video")].filter((v) => onScreen.has(v));
    const allowed = new Set(viewer.hidden && !document.hidden ? order.slice(0, MAX_PLAYING) : []);
    for (const video of rows.querySelectorAll("video")) {
      if (allowed.has(video)) play(video); else video.pause();
    }
  }
  function release(container) {
    for (const video of container.querySelectorAll("video")) {
      observer.unobserve(video);
      onScreen.delete(video);
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    container.replaceChildren();
  }

  // ---------- gallery: rows of equal height ----------
  function partition(list, width, gap, target) {
    const out = [];
    let row = [], ratio = 0;
    const heightOf = (count, sum) => (width - gap * (count - 1)) / sum;
    for (const item of list) {
      const r = item.w / item.h;
      if (row.length && heightOf(row.length + 1, ratio + r) < target) {
        const without = Math.abs(heightOf(row.length, ratio) - target);
        const withIt = Math.abs(heightOf(row.length + 1, ratio + r) - target);
        if (without < withIt) { out.push({ row, ratio }); row = []; ratio = 0; }
      }
      row.push(item);
      ratio += r;
      if (heightOf(row.length, ratio) <= target) { out.push({ row, ratio }); row = []; ratio = 0; }
    }
    if (row.length) out.push({ row, ratio });
    return out;
  }

  function layout() {
    if (!current) return;
    const list = cells.get(keyAt(current.x, current.y)) || [];
    const width = rows.clientWidth;
    const narrow = width < 600;
    const gap = narrow ? 8 : 14;
    const target = narrow ? width * 0.85 : Math.max(260, Math.min(520, window.innerHeight * 0.52));
    const nodes = new Map([...rows.querySelectorAll(".piece")].map((n) => [n.dataset.id, n]));
    const fresh = partition(list, width, gap, target).map(({ row, ratio }) => {
      const line = el("div", { className: "row" });
      const height = Math.min((width - gap * (row.length - 1)) / ratio, target * 1.25, window.innerHeight * 0.8);
      for (const item of row) {
        let node = nodes.get(item.id);
        if (!node) node = makePiece(item, list.indexOf(item));
        const w = Math.floor(height * item.w / item.h);
        node.style.width = `${w}px`;
        node.style.height = `${Math.floor(height)}px`;
        const img = node.querySelector("img");
        if (img) img.sizes = `${w}px`;
        line.append(node);
      }
      return line;
    });
    rows.replaceChildren(...fresh);
    playVisible();
  }

  function makePiece(item, index) {
    const swatch = swatches[current.x];
    const node = el("button", { type: "button", className: "piece" }, { "--hex": swatch.hex });
    node.dataset.id = item.id;
    node.setAttribute("aria-label", `View ${item.t === "v" ? "video" : "photo"} ${index + 1} large`);
    if (item.t === "v") {
      const video = makeVideo(item);
      node.append(video);
      observer.observe(video);
    } else {
      const img = el("img", { alt: "", decoding: "async" });
      img.sizes = "400px";
      img.srcset = `media/${item.id}-s.webp ${smallWidth(item)}w, media/${item.id}.webp ${item.w}w`;
      node.append(img);
    }
    node.addEventListener("click", () => openViewer(index));
    return node;
  }

  function buildMap() {
    map.replaceChildren();
    levels.forEach((level, y) => swatches.forEach((swatch, x) => {
      const dot = el("button", { type: "button", title: nameAt(x, y) },
        { "--hex": swatch.hex, "--fade": 0.28 + y * 0.12 });
      dot.setAttribute("aria-label", nameAt(x, y));
      dot.disabled = !cells.has(keyAt(x, y));
      if (current.x === x && current.y === y) dot.setAttribute("aria-current", "true");
      dot.addEventListener("click", () => go(x, y));
      map.append(dot);
    }));
  }

  // moving between galleries replaces the history entry, so Back returns to the grid
  const go = (x, y) => location.replace(`#/${keyAt(x, y)}`);
  function step(dx, dy) {
    let x = current.x + dx, y = current.y + dy;
    while (x >= 0 && x < swatches.length && y >= 0 && y < levels.length) {
      if (cells.has(keyAt(x, y))) { go(x, y); return; }
      x += dx; y += dy;
    }
  }

  function route() {
    const [, s, l] = location.hash.split("/");
    const x = swatches.findIndex((w) => w.id === s), y = levels.findIndex((v) => v.id === l);
    closeViewer(false);
    release(rows);
    if (x < 0 || y < 0 || !cells.has(keyAt(x, y))) {
      const last = current;
      current = null;
      gallery.hidden = true;
      home.hidden = false;
      document.title = "Light Index";
      if (last) grid.querySelector(`[data-key="${keyAt(last.x, last.y)}"]`)?.focus();
      return;
    }
    current = { x, y };
    home.hidden = true;
    gallery.hidden = false;
    const count = cells.get(keyAt(x, y)).length;
    $("#gallery-title").textContent = nameAt(x, y);
    $("#gallery-count").textContent = `${count} ${count === 1 ? "piece" : "pieces"}`;
    document.title = `${nameAt(x, y)} · Light Index`;
    buildMap();
    window.scrollTo(0, 0);
    rows.style.animation = "none";
    void rows.offsetWidth;
    rows.style.animation = "";
    layout();
    gallery.focus({ preventScroll: true });
  }

  // ---------- single piece ----------
  function show(index) {
    const list = cells.get(keyAt(current.x, current.y));
    viewing = (index + list.length) % list.length;
    const item = list[viewing];
    release(stage);
    if (item.t === "v") {
      const video = makeVideo(item);
      stage.append(video);
      play(video);
    } else {
      stage.append(el("img", { src: `media/${item.id}.webp`, alt: "" }));
    }
  }
  function openViewer(index) {
    returnFocus = document.activeElement;
    viewer.hidden = false;
    document.body.style.overflow = "hidden";
    gallery.inert = true;
    show(index);
    playVisible();
    viewer.focus();
  }
  function closeViewer(restore = true) {
    if (viewer.hidden) return;
    viewer.hidden = true;
    viewing = -1;
    release(stage);
    document.body.style.overflow = "";
    gallery.inert = false;
    if (restore) { returnFocus?.focus({ preventScroll: true }); playVisible(); }
  }

  // ---------- controls ----------
  $("#back").addEventListener("click", () => {
    if (cameFromGrid) { cameFromGrid = false; history.back(); } else location.hash = "";
  });
  viewer.querySelector(".close").addEventListener("click", () => closeViewer());
  stage.addEventListener("click", (event) => { if (event.target === stage) closeViewer(); });

  document.addEventListener("keydown", (event) => {
    if (!current || event.metaKey || event.ctrlKey || event.altKey) return;
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!viewer.hidden) {
      if (event.key === "Escape") closeViewer();
      else if (event.key === "ArrowLeft") show(viewing - 1);
      else if (event.key === "ArrowRight") show(viewing + 1);
      else return;
    } else if (event.key === "Escape") $("#back").click();
    else if (arrows[event.key]) step(...arrows[event.key]);
    else return;
    event.preventDefault();
  });

  let touch = null;
  document.addEventListener("touchstart", (event) => {
    touch = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
  }, { passive: true });
  document.addEventListener("touchend", (event) => {
    if (!touch || !current || event.target.closest("#map")) return;
    const dx = event.changedTouches[0].clientX - touch.x, dy = event.changedTouches[0].clientY - touch.y;
    touch = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    if (!viewer.hidden) show(viewing + (dx < 0 ? 1 : -1)); else step(dx < 0 ? 1 : -1, 0);
  }, { passive: true });

  let resizeTimer;
  window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 150); });
  document.addEventListener("visibilitychange", playVisible);
  window.addEventListener("hashchange", route);
  route();
})();
