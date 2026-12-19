(() => {
  "use strict";
  const { swatches, levels, items } = window.CATALOGUE;
  const $ = (selector) => document.querySelector(selector);
  const wall = $("#wall"), field = $("#field"), viewer = $("#viewer"), stage = $("#stage");
  const behind = [$(".topbar"), $("#home")];
  const menu = $("#menu");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const el = (tag, props = {}, vars = {}) => {
    const node = Object.assign(document.createElement(tag), props);
    for (const [name, value] of Object.entries(vars)) node.style.setProperty(name, value);
    return node;
  };

  // ---------- which pieces to show ----------
  // Each colour x detail combination has a queue, taking photos and videos in turn.
  const queues = [];
  swatches.forEach((swatch, c) => levels.forEach((level, d) => {
    const list = items.filter((item) => item.s === swatch.id && item.l === level.id);
    // every other combination leads with a video, so a small window still has both
    const photos = list.filter((item) => item.t === "p"), videos = list.filter((item) => item.t === "v");
    const [first, second] = (c + d) % 2 ? [videos, photos] : [photos, videos];
    const turns = [];
    for (let i = 0; i < Math.max(first.length, second.length); i++) turns.push(...[first[i], second[i]].filter(Boolean));
    // dealt in diagonals: the first ten places hold every colour once, at mixed levels
    if (turns.length) queues.push({ c, d, list: turns, order: ((d - c % levels.length + levels.length) % levels.length) * 100 + c });
  }));
  queues.sort((a, b) => a.order - b.order);

  // Any mix of colours and exactly one level. There are at least ten pictures, and more as colours are added.
  const SHOW = 10, MOST = 60;
  const chosen = { colour: new Set(), detail: 0 };
  function pick(width, height) {
    const open = queues.filter((q) => chosen.colour.has(q.c) && q.d === chosen.detail);
    const total = open.reduce((sum, q) => sum + q.list.length, 0);
    const shape = grid(chosen.colour.size, total, width, height);
    const list = [];
    for (let round = 0; list.length < shape.cols * shape.rows; round++) {
      for (const q of open) {
        if (list.length < shape.cols * shape.rows && q.list[round]) list.push({ item: q.list[round], c: q.c, d: q.d, round });
      }
    }
    list.sort((a, b) => a.c - b.c || a.round - b.round);   // hue order, as in the dots
    return { list, total, shape };
  }

  // ---------- how many, and where: a full grid that fits the space exactly, so nothing scrolls ----------
  // About a dozen pictures per colour, as far as there is room for tiles big enough to see.
  function grid(colours, total, width, height) {
    const side = width < 600 ? 80 : height < 360 ? 95 : 130;   // smaller on phones, either way up
    const least = Math.min(SHOW, total);
    const most = Math.max(least, Math.min(total, MOST, Math.floor(width * height / (side * side))));
    const want = clamp(12 * colours, least, most);
    let best;
    for (let cols = 1; cols <= most; cols++) {
      for (let rows = Math.max(1, Math.ceil(least / cols)); cols * rows <= most; rows++) {
        const shape = Math.abs(Math.log((width / cols) / (height / rows) / .9));   // a little taller than wide
        const score = shape + 1.5 * Math.abs(Math.log(cols * rows / want));
        if (!best || score < best.score) best = { cols, rows, score };
      }
    }
    return best;
  }
  // filled one column at a time, so a list in hue order reads as hues from left to right
  function cells({ cols, rows }, width, height, gap) {
    const edge = (i, n, size) => Math.round(i * (size + gap) / n);
    return Array.from({ length: cols * rows }, (_, i) => {
      const c = Math.floor(i / rows), r = i % rows;
      const x = edge(c, cols, width), y = edge(r, rows, height);
      return { x, y, w: edge(c + 1, cols, width) - gap - x, h: edge(r + 1, rows, height) - gap - y };
    });
  }

  // ---------- videos: silent, looping, only while on screen ----------
  const onScreen = new Set();
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) onScreen.add(entry.target); else onScreen.delete(entry.target);
    }
    playVisible();
  }, { root: wall, threshold: 0.25 });

  function makeVideo() {
    const video = el("video", { muted: true, defaultMuted: true, loop: true, playsInline: true, preload: "none",
      disablePictureInPicture: true });
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    return video;
  }
  function play(video) {
    if (still.matches) return;
    if (!video.getAttribute("src")) video.src = video.dataset.src;
    video.play().catch(() => {});   // blocked autoplay leaves the poster showing
  }
  function playVisible() {
    const limit = wall.clientWidth < 600 ? 6 : 24;
    const videos = [...field.querySelectorAll(".tile:not(.leaving) video")];
    const allowed = new Set(viewer.hidden && !menu.open && !document.hidden ? videos.filter((v) => onScreen.has(v)).slice(0, limit) : []);
    for (const video of field.querySelectorAll("video")) {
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
  }

  // ---------- the wall ----------
  const tiles = new Map();   // piece id -> tile
  let shown = [];

  function makeTile({ item, c, d }) {
    const node = el("button", { type: "button", className: "tile entering" }, { "--hex": swatches[c].hex });
    const name = `${swatches[c].name} \u00b7 ${levels[d].name}`;
    if (item.t === "v") {
      const video = makeVideo();
      node.append(video);
      observer.observe(video);
    } else {
      node.append(el("img", { alt: "", decoding: "async" }));
    }
    node.append(el("span", { textContent: name }));
    node.dataset.name = `${item.t === "v" ? "video" : "photo"}: ${name}`;
    node.addEventListener("click", () => openViewer(shown.findIndex((entry) => entry.item === item)));
    return node;
  }

  // light files for small tiles, full files once a tile is big enough to need them
  function dress(node, item, width) {
    const smallWidth = Math.round(item.w * Math.min(1, 560 / item.w, 760 / item.h));
    const img = node.querySelector("img");
    if (img) {
      img.sizes = `${width}px`;
      if (!img.srcset) img.srcset = `media/${item.id}-s.webp ${smallWidth}w, media/${item.id}.webp ${item.w}w`;
      return;
    }
    const video = node.querySelector("video");
    const big = video.dataset.big === "yes" || width * window.devicePixelRatio > 760;
    const src = `media/${item.id}${big ? "" : "-s"}.mp4`;
    if (video.dataset.src === src) return;
    video.dataset.big = big ? "yes" : "";
    video.dataset.src = src;
    video.poster = `media/${item.id}${big ? "" : "-s"}.webp`;
    if (video.getAttribute("src")) video.src = src;
  }

  function render() {
    const width = wall.clientWidth, height = wall.clientHeight;
    const { list, total, shape } = pick(width, height);
    const boxes = cells(shape, width, height, width < 600 ? 4 : 6);
    shown = list;
    field.style.height = `${height}px`;

    const keep = new Set(list.map((entry) => entry.item.id));
    for (const [id, node] of tiles) {
      if (keep.has(id) || node.classList.contains("leaving")) continue;
      node.classList.add("leaving");
      node.tabIndex = -1;
      node.timer = setTimeout(() => { release(node); node.remove(); tiles.delete(id); }, still.matches ? 0 : 450);
    }

    const arriving = [];
    let following = null;   // insert from the end so that tab order matches what you see
    for (let i = list.length - 1; i >= 0; i--) {
      const { item } = list[i];
      let node = tiles.get(item.id);
      if (!node) {
        node = makeTile(list[i]);
        tiles.set(item.id, node);
        field.insertBefore(node, following);
        arriving.push(node);
      }
      clearTimeout(node.timer);
      node.classList.remove("leaving");
      node.removeAttribute("tabindex");
      node.setAttribute("aria-label", `View large, ${node.dataset.name}`);
      const box = boxes[i];
      Object.assign(node.style, { translate: `${box.x}px ${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
      dress(node, item, box.w);
      following = node;
    }
    void field.offsetWidth;     // let new tiles take their place before they fade in
    for (const node of arriving) node.classList.remove("entering");
    field.classList.add("live");

    $("#count").textContent = `${list.length} of ${total} pieces`;
    playVisible();
  }

  let queued = 0;
  const schedule = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; render(); }); };

  // ---------- dots on a thread: colours add up, levels swap ----------
  const lists = { colour: swatches, detail: levels };
  for (const [key, options] of Object.entries(lists)) {
    options.forEach((option, i) => {
      const dot = el("button", { type: "button", className: "dot", title: option.name }, option.hex ? { "--hex": option.hex } : {});
      dot.setAttribute("aria-label", option.name);
      dot.append(el("span", { textContent: option.name }));
      dot.addEventListener("click", () => {
        if (key === "detail") {
          chosen.detail = i;
        } else {
          const set = chosen.colour;
          if (set.size === options.length) { set.clear(); set.add(i); }   // from all colours, a tap picks just that one
          else if (!set.delete(i)) set.add(i);
          if (!set.size) everyColour();
        }
        refresh();
      });
      $(`#${key}`).append(dot);
    });
  }

  const everyColour = () => swatches.forEach((_, i) => chosen.colour.add(i));
  $("#all").addEventListener("click", () => { everyColour(); refresh(); });
  $("#one").addEventListener("click", () => {
    // never the colour already showing on its own, so every tap changes something
    const others = swatches.map((_, i) => i).filter((i) => !(chosen.colour.size === 1 && chosen.colour.has(i)));
    chosen.colour = new Set([others[Math.floor(Math.random() * others.length)]]);
    refresh();
  });

  // every visit starts on a different run of neighbouring colours and a different level
  function surprise() {
    const size = 2 + Math.floor(Math.random() * 3);
    const from = Math.floor(Math.random() * (swatches.length - size + 1));
    chosen.colour = new Set(Array.from({ length: size }, (_, i) => from + i));
    chosen.detail = Math.floor(Math.random() * levels.length);
  }
  function refresh() {
    $("#all").setAttribute("aria-pressed", String(chosen.colour.size === swatches.length));
    $("#one").setAttribute("aria-pressed", String(chosen.colour.size === 1));
    [...$("#colour").children].forEach((dot, i) => dot.setAttribute("aria-pressed", String(chosen.colour.has(i))));
    [...$("#detail").children].forEach((dot, i) => dot.setAttribute("aria-pressed", String(chosen.detail === i)));
    schedule();
  }

  // ---------- the bar along the bottom: tucked away until asked for, and it never covers a picture ----------
  const dock = $("#dock"), drawer = $("#drawer"), handle = $("#dock-handle");
  function expand(open) {
    drawer.classList.toggle("open", open);
    drawer.inert = !open;
    handle.setAttribute("aria-expanded", String(open));
  }
  handle.addEventListener("click", () => expand(!drawer.classList.contains("open")));
  let pull = null;   // a swipe up opens it, a swipe down puts it away
  dock.addEventListener("touchstart", (event) => { pull = event.touches.length === 1 ? event.touches[0].clientY : null; }, { passive: true });
  dock.addEventListener("touchend", (event) => {
    if (pull === null) return;
    const dy = event.changedTouches[0].clientY - pull;
    pull = null;
    if (Math.abs(dy) < 24) return;   // an ordinary tap
    event.preventDefault();
    expand(dy < 0);
  });

  // the icons in the top bar are copies of the links in the Projects menu
  for (const link of document.querySelectorAll("#menu .social a")) {
    const icon = el("a", { href: link.href, target: "_blank", rel: "noopener", title: link.textContent.trim() });
    icon.setAttribute("aria-label", icon.title);
    icon.append(link.querySelector("svg").cloneNode(true));
    $(".socials").append(icon);
  }

  // ---------- the menu ----------
  $("#menu-open").addEventListener("click", () => { menu.showModal(); playVisible(); });
  menu.addEventListener("close", playVisible);

  // ---------- single piece ----------
  let viewing = -1;
  function show(index) {
    viewing = (index + shown.length) % shown.length;
    const { item } = shown[viewing];
    release(stage);
    if (item.t === "v") {
      const video = makeVideo();
      video.poster = `media/${item.id}.webp`;
      video.dataset.src = `media/${item.id}.mp4`;
      stage.replaceChildren(video);
      play(video);
    } else {
      stage.replaceChildren(el("img", { src: `media/${item.id}.webp`, alt: "" }));
    }
  }
  function openViewer(index) {
    if (index < 0) return;
    viewer.hidden = false;
    for (const part of behind) part.inert = true;
    show(index);
    playVisible();
    viewer.focus();
  }
  function closeViewer() {
    const last = shown[viewing];
    viewer.hidden = true;
    viewing = -1;
    release(stage);
    stage.replaceChildren();
    for (const part of behind) part.inert = false;
    if (last) tiles.get(last.item.id)?.focus({ preventScroll: true });
    playVisible();
  }
  viewer.querySelector(".close").addEventListener("click", closeViewer);
  stage.addEventListener("click", (event) => { if (event.target === stage) closeViewer(); });
  document.addEventListener("keydown", (event) => {
    if (viewer.hidden || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Escape") closeViewer();
    else if (event.key === "ArrowLeft") show(viewing - 1);
    else if (event.key === "ArrowRight") show(viewing + 1);
    else return;
    event.preventDefault();
  });
  let touch = null;
  viewer.addEventListener("touchstart", (event) => {
    touch = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
  }, { passive: true });
  viewer.addEventListener("touchend", (event) => {
    if (!touch) return;
    const dx = event.changedTouches[0].clientX - touch.x, dy = event.changedTouches[0].clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) show(viewing + (dx < 0 ? 1 : -1));
  }, { passive: true });

  // ---------- start ----------
  let size = "", timer;
  new ResizeObserver(() => {
    const now = `${wall.clientWidth}x${wall.clientHeight}`;
    if (now === size) return;
    const first = !size;
    size = now;
    clearTimeout(timer);
    timer = setTimeout(schedule, first ? 0 : 150);
  }).observe(wall);
  document.addEventListener("visibilitychange", playVisible);
  surprise();
  refresh();
})();
