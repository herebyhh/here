(() => {
  "use strict";
  const { swatches, levels, items } = window.CATALOGUE;
  const $ = (selector) => document.querySelector(selector);
  const wall = $("#wall"), field = $("#field"), reset = $("#reset"), viewer = $("#viewer"), stage = $("#stage");
  const behind = [$(".panel"), wall, $("#colour-control"), $("#detail-control")];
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

  const full = { colour: [0, swatches.length - 1], detail: [0, levels.length - 1] };
  const chosen = { colour: [...full.colour], detail: [...full.detail] };
  const within = (i, [low, high]) => i >= low && i <= high;

  // Deal from every selected combination in turn until the wall is full. A narrower selection has fewer
  // combinations to share the same places, so it keeps what was showing and brings out more.
  function pick(places) {
    const open = queues.filter((q) => within(q.c, chosen.colour) && within(q.d, chosen.detail));
    const total = open.reduce((sum, q) => sum + q.list.length, 0);
    const list = [];
    for (let round = 0; list.length < Math.min(places, total); round++) {
      for (const q of open) {
        if (list.length < places && q.list[round]) list.push({ item: q.list[round], c: q.c, d: q.d, round });
      }
    }
    list.sort((a, b) => a.c - b.c || a.d - b.d || a.round - b.round);
    return { list, total };
  }

  // ---------- layout: justified rows, sized so the selection fills the window and never scrolls ----------
  function breakRows(ratios, width, gap, target) {
    const cost = [0], from = [0];
    for (let end = 1; end <= ratios.length; end++) {
      cost[end] = Infinity;
      let sum = 0;
      for (let start = end - 1; start >= 0; start--) {
        sum += ratios[start];
        const height = (width - gap * (end - start - 1)) / sum;
        if (height < target * 0.5 && end - start > 1) break;
        const total = cost[start] + (height / target - 1) ** 2;
        if (total < cost[end]) { cost[end] = total; from[end] = start; }
      }
    }
    const rows = [];
    for (let end = ratios.length; end > 0; end = from[end]) {
      const ratio = ratios.slice(from[end], end).reduce((a, b) => a + b, 0);
      rows.unshift({ start: from[end], end, height: (width - gap * (end - from[end] - 1)) / ratio });
    }
    return rows;
  }

  function fit(list, width, height, gap, narrow) {
    const ratios = list.map(({ item }) => item.w / item.h);
    const smallest = narrow ? 92 : clamp(height / 5, 72, 108);
    const largest = Math.max(smallest, Math.min(height, 720));
    const used = (rows) => rows.reduce((sum, row) => sum + Math.min(row.height, largest), 0) + gap * (rows.length - 1);
    // Full-width rows only come in certain total heights, so pick the arrangement that covers most of the
    // window. A near miss is closed by growing or shrinking row heights a little (pictures are cropped to
    // suit); rows that are much too tall are instead scaled down whole and centred.
    let best = null;
    for (let target = largest; target > smallest - 3; target -= 3) {
      const rows = breakRows(ratios, width, gap, Math.max(target, smallest));
      const gaps = gap * (rows.length - 1), factor = (height - gaps) / (used(rows) - gaps);
      const tall = factor < 0.86;
      if (tall && Math.min(...rows.map((row) => Math.min(row.height, largest))) * factor < smallest) continue;
      const cover = factor > 1.15 ? 1.15 / factor : tall ? factor : 1;
      const miss = Math.abs(Math.log(factor));
      if (!best || cover > best.cover || (cover === best.cover && miss < best.miss)) {
        best = { rows, cover, miss, scale: tall ? factor : 1, stretch: tall ? 1 : Math.min(factor, 1.15) };
      }
    }
    // no arrangement fits: render() sees the overflow and tries again with fewer pieces
    const { rows, scale, stretch } = best || { rows: breakRows(ratios, width, gap, smallest), scale: 1, stretch: 1 };
    const gaps = gap * (rows.length - 1);
    let y = Math.max(0, Math.floor((height - ((used(rows) - gaps) * scale * stretch + gaps)) / 2));
    const boxes = [];
    for (const row of rows) {
      const natural = Math.min(row.height, largest) * scale;
      const tall = Math.floor(natural * stretch);
      const rowWidth = ratios.slice(row.start, row.end).reduce((sum, r) => sum + r * natural, 0) + gap * (row.end - row.start - 1);
      let x = Math.max(0, (width - rowWidth) / 2);
      for (let i = row.start; i < row.end; i++) {
        const next = x + ratios[i] * natural;
        boxes.push({ x: Math.round(x), y, w: Math.round(next) - Math.round(x), h: tall });
        x = next + gap;
      }
      y += tall + gap;
    }
    return { boxes, bottom: Math.max(0, y - gap) };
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
    const name = `${swatches[c].name} · ${levels[d].name}`;
    node.setAttribute("aria-label", `View ${item.t === "v" ? "video" : "photo"} large: ${name}`);
    if (item.t === "v") {
      const video = makeVideo();
      node.append(video);
      observer.observe(video);
    } else {
      node.append(el("img", { alt: "", decoding: "async" }));
    }
    node.append(el("span", { textContent: name }));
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
    const narrow = width < 600;
    // as many places as the window can hold at a comfortable size; fewer if they would not fit on one screen
    let places = Math.round(clamp(width * height / (narrow ? 9000 : 16000), 8, 60));
    let list, total, boxes, bottom;
    for (;; places -= 2) {
      ({ list, total } = pick(places));
      ({ boxes, bottom } = fit(list, width, height, narrow ? 4 : 6, narrow));
      if (bottom <= height || places <= 4) break;
    }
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
      const box = boxes[i];
      Object.assign(node.style, { translate: `${box.x}px ${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
      dress(node, item, box.w);
      following = node;
    }
    void field.offsetWidth;     // let new tiles take their place before they fade in
    for (const node of arriving) node.classList.remove("entering");
    field.classList.add("live");

    $("#count").textContent = list.length < total ? `${list.length} of ${total} pieces` : `All ${total} pieces`;
    playVisible();
  }

  let queued = 0;
  const schedule = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; render(); }); };

  // ---------- the two sliders ----------
  const sliders = {};
  function slider(key, options, everything, paint) {
    const root = $(`#${key}`), out = $(`#${key}-out`), count = options.length;
    root.style.setProperty("--count", count);
    const control = root.closest(".control");
    const segments = options.map((option, i) => {
      const segment = el("div", { className: `segment${i === 0 ? " first" : ""}${i === count - 1 ? " last" : ""}` });
      segment.setAttribute("aria-hidden", "true");
      segment.title = option.name;
      segment.append(el("span", { className: "name", textContent: option.name }));
      paint(segment, option, i);
      return segment;
    });
    const handles = ["start", "end"].map((end) => {
      const handle = el("button", { type: "button", className: `handle ${end}` });
      handle.dataset.end = end;
      handle.setAttribute("role", "slider");
      handle.setAttribute("aria-label", `${end === "start" ? "First" : "Last"} ${key}`);
      handle.setAttribute("aria-valuemin", 1);
      handle.setAttribute("aria-valuemax", count);
      return handle;
    });
    root.append(...segments, el("div", { className: "window" }), ...handles);

    function show() {
      const [low, high] = chosen[key];
      root.style.setProperty("--lo", low);
      root.style.setProperty("--hi", high);
      segments.forEach((segment, i) => segment.classList.toggle("off", !within(i, chosen[key])));
      handles.forEach((handle, end) => {
        const i = chosen[key][end];
        handle.setAttribute("aria-valuenow", i + 1);
        handle.setAttribute("aria-valuetext", options[i].name);
      });
      out.textContent = low === 0 && high === count - 1 ? everything
        : low === high ? options[low].name : `${options[low].name} to ${options[high].name}`;
    }
    sliders[key] = show;

    function set(low, high) {
      if (chosen[key][0] === low && chosen[key][1] === high) return;
      chosen[key] = [low, high];
      changed();
    }
    // drag a handle to move one end; drag across the blocks to sweep out a range; tap a block for just that one
    let drag = null;
    // along the slider, in blocks: left to right, or top to bottom when it stands up
    const along = (event) => {
      const box = root.getBoundingClientRect();
      return control.dataset.axis === "y" ? (event.clientY - box.top) / box.height * count : (event.clientX - box.left) / box.width * count;
    };
    root.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      const spot = along(event), [low, high] = chosen[key];
      let end = event.target.closest(".handle")?.dataset.end;
      if (!end && document.body.dataset.style !== "chips") {
        const box = root.getBoundingClientRect(), pixels = (control.dataset.axis === "y" ? box.height : box.width) / count;
        const toStart = Math.abs(spot - low) * pixels, toEnd = Math.abs(spot - (high + 1)) * pixels;
        if (Math.min(toStart, toEnd) < 10) end = toStart < toEnd ? "start" : "end";
      }
      const block = clamp(Math.floor(spot), 0, count - 1);
      drag = end ? { end } : { anchor: block, moved: false };
      root.setPointerCapture(event.pointerId);
    });
    root.addEventListener("pointermove", (event) => {
      if (!drag) return;
      const share = along(event);
      const [low, high] = chosen[key];
      if (drag.end === "start") set(clamp(Math.round(share), 0, high), high);
      else if (drag.end === "end") set(low, clamp(Math.round(share) - 1, low, count - 1));
      else {
        const block = clamp(Math.floor(share), 0, count - 1);
        if (!drag.moved && block === drag.anchor) return;
        drag.moved = true;
        set(Math.min(drag.anchor, block), Math.max(drag.anchor, block));
      }
    });
    root.addEventListener("pointerup", () => {
      if (drag && !drag.end && !drag.moved) {
        const alone = chosen[key][0] === drag.anchor && chosen[key][1] === drag.anchor;
        if (alone) set(0, count - 1); else set(drag.anchor, drag.anchor);
      }
      drag = null;
    });
    root.addEventListener("pointercancel", () => { drag = null; });
    root.addEventListener("keydown", (event) => {
      const end = event.target.dataset.end;
      const down = control.dataset.axis === "y";   // standing up, the ends run top (spare) to bottom (rich)
      const move = { ArrowLeft: -1, ArrowUp: down ? -1 : 1, ArrowRight: 1, ArrowDown: down ? 1 : -1, Home: -count, End: count }[event.key];
      if (!end || !move) return;
      event.preventDefault();
      const [low, high] = chosen[key];
      if (end === "start") set(clamp(low + move, 0, high), high);
      else set(low, clamp(high + move, low, count - 1));
    });
  }

  slider("colour", swatches, "All colours", (segment, swatch) => segment.style.setProperty("--hex", swatch.hex));
  slider("detail", levels, "All levels", (segment, level, i) => {
    segment.style.setProperty("--hex", `hsl(33 12% ${84 - i * 19}%)`);
    if (i > 1) segment.style.setProperty("--text", "#fff");
  });

  // ---------- the address bar remembers the selection ----------
  const lists = { colour: swatches, detail: levels };
  function writeAddress() {
    const parts = Object.entries(lists).filter(([key, options]) => chosen[key][0] > 0 || chosen[key][1] < options.length - 1)
      .map(([key, options]) => `${key}=${options[chosen[key][0]].id}-${options[chosen[key][1]].id}`);
    const query = new URLSearchParams(location.search);
    query.set("layout", document.body.dataset.layout);
    query.set("style", document.body.dataset.style);
    try {
      history.replaceState(null, "", `${location.pathname}?${query}${parts.length ? `#${parts.join("&")}` : ""}`);
    } catch { /* some browsers refuse this for a page opened straight from disk; the sliders still work */ }
  }
  function readAddress() {
    const wanted = new URLSearchParams(location.hash.slice(1));
    for (const [key, options] of Object.entries(lists)) {
      const ends = (wanted.get(key) || "").split("-").map((id) => options.findIndex((option) => option.id === id));
      chosen[key] = ends.length === 2 && ends[0] >= 0 && ends[1] >= ends[0] ? ends : [...full[key]];
    }
  }
  function refresh() {
    for (const show of Object.values(sliders)) show();
    const open = Object.keys(full).every((key) => String(chosen[key]) === String(full[key]));
    reset.disabled = open;
    // a title for what is showing, e.g. "Teal · Spare to Simple"
    $("#caption").textContent = open ? "Everything"
      : ["colour", "detail"].filter((key) => String(chosen[key]) !== String(full[key])).map((key) => $(`#${key}-out`).textContent).join(" · ");
    schedule();
  }
  function changed() { writeAddress(); refresh(); }
  reset.addEventListener("click", () => {
    chosen.colour = [...full.colour];
    chosen.detail = [...full.detail];
    changed();
  });

  // ---------- layout and slider style (the prototype's options) ----------
  const layouts = ["a", "b", "c", "d"], styles = ["blocks", "line", "chips"];
  function look(layout, style) {
    const body = document.body;
    body.dataset.layout = layouts.includes(layout) ? layout : body.dataset.layout;
    body.dataset.style = styles.includes(style) ? style : body.dataset.style;
    // layouts A and D stand the detail slider up beside the wall
    $("#detail-control").dataset.axis = "ad".includes(body.dataset.layout) ? "y" : "x";
    for (const button of document.querySelectorAll("[data-layout]:not(body)")) {
      button.setAttribute("aria-pressed", String(button.dataset.layout === body.dataset.layout));
    }
    for (const button of document.querySelectorAll("[data-style]:not(body)")) {
      button.setAttribute("aria-pressed", String(button.dataset.style === body.dataset.style));
    }
  }
  document.querySelector(".options").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    look(button.dataset.layout, button.dataset.style);
    writeAddress();
  });
  document.addEventListener("keydown", (event) => {
    if (!viewer.hidden || menu.open || event.metaKey || event.ctrlKey || event.altKey || event.target.closest("input, textarea")) return;
    if (layouts[Number(event.key) - 1]) look(layouts[Number(event.key) - 1]);
    else if (event.key.toLowerCase() === "s") look(null, styles[(styles.indexOf(document.body.dataset.style) + 1) % styles.length]);
    else return;
    writeAddress();
  });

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
  window.addEventListener("hashchange", () => { readAddress(); refresh(); });
  const asked = new URLSearchParams(location.search);
  look(asked.get("layout"), asked.get("style"));
  $("#options").open = window.innerWidth > 760;
  readAddress();
  refresh();
})();
