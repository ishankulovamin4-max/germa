(() => {
  "use strict";

  const SOURCE = "https://ishankulovamin4-max.github.io/germa-catalog/";
  const BOT = "https://t.me/germa_mebel_bot?start=";
  const PAGE = 24;
  const CODE = /^[A-Z]+-\d+$/;
  const SORTS = ["", "wa", "wd"];
  const TITLE = document.title;

  const $ = id => document.getElementById(id);
  const view = {
    top: document.querySelector(".top"),
    skip: document.querySelector(".skip"),
    list: $("list-view"),
    total: $("total"),
    search: $("search"),
    q: $("q"),
    sections: $("sections"),
    types: $("types"),
    widthBox: $("width-box"),
    width: $("width"),
    sort: $("sort"),
    sized: $("sized"),
    found: $("found"),
    reset: $("reset"),
    status: $("status"),
    grid: $("grid"),
    more: $("more"),
    card: $("card"),
    cardBody: $("card-body"),
    back: $("back"),
    backText: $("back-text")
  };
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  let data = null;
  const state = { s: "", t: "", w: "", size: false, q: "", sort: "" };
  let filtered = [];
  let shown = 0;
  let cardCode = null;
  let returnCode = null;
  let searchTimer = 0;

  if ("scrollRestoration" in history) history.scrollRestoration = "manual";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function plural(n, one, few, many) {
    const tens = n % 100;
    const units = n % 10;
    if (tens >= 11 && tens <= 14) return many;
    if (units === 1) return one;
    if (units >= 2 && units <= 4) return few;
    return many;
  }

  const models = n => `${n} ${plural(n, "модель", "моделі", "моделей")}`;

  function normalize(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/ґ/g, "г")
      .replace(/[^a-zа-яіїєґ0-9]+/g, " ")
      .trim();
  }

  function typeOf(name) {
    const head = name.split(/\d/)[0].replace(/[\s,;:–—-]+$/u, "").trim();
    return head || name;
  }

  function widthOf(size) {
    const match = size.match(/(\d+(?:[.,]\d+)?)/);
    return match ? Number.parseFloat(match[1].replace(",", ".")) : null;
  }


  function prepare(json) {
    const items = json && typeof json.items === "object" && json.items ? json.items : {};
    const sections = [];
    const sectionOf = new Map();
    const order = [];
    const info = new Map();

    for (const raw of Array.isArray(json && json.sections) ? json.sections : []) {
      if (!raw || typeof raw.id !== "string" || !Array.isArray(raw.items)) continue;
      const codes = raw.items.filter(code =>
        typeof code === "string" && CODE.test(code) && items[code] && typeof items[code] === "object"
      );
      if (!codes.length) continue;
      sections.push({ id: raw.id, name: String(raw.name || raw.id), codes });
      for (const code of codes) {
        if (sectionOf.has(code)) continue;
        sectionOf.set(code, raw.id);
        order.push(code);
      }
    }

    for (const code of order) {
      const item = items[code];
      const name = typeof item.n === "string" && item.n.trim() ? item.n.trim() : "Модель";
      const size = typeof item.s === "string" ? item.s.trim() : "";
      info.set(code, {
        code,
        name,
        size,
        desc: typeof item.d === "string" ? item.d.trim() : "",
        type: typeOf(name),
        width: size ? widthOf(size) : null,
        photos: Number.isSafeInteger(item.p) && item.p > 0 ? Math.min(item.p, 40) : 0,
        v: typeof item.v === "string" ? item.v : "",
        tw: Number(item.tw) || 0,
        th: Number(item.th) || 0,
        search: `${normalize(name)} ${normalize(code)} ${code.toLowerCase().replace(/[^a-z0-9]/g, "")}`
      });
    }

    for (const section of sections) {
      const counts = new Map();
      for (const code of section.codes) {
        const type = info.get(code).type;
        counts.set(type, (counts.get(type) || 0) + 1);
      }
      section.types = [...counts].map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ru"));
      section.buckets = buckets(section.codes.map(code => info.get(code).width));
    }

    return { sections, byId: new Map(sections.map(section => [section.id, section])), sectionOf, order, info };
  }

  function buckets(widths) {
    const list = widths.filter(width => width !== null && width > 0).sort((a, b) => a - b);
    if (list.length < 12) return [];
    const step = list[Math.floor(list.length / 2)] >= 100 ? 10 : 5;
    const at = q => Math.round(list[Math.floor((list.length - 1) * q)] / step) * step;
    const cuts = [...new Set([at(.25), at(.5), at(.75)])]
      .filter(cut => cut > list[0] && cut <= list[list.length - 1])
      .sort((a, b) => a - b);
    if (!cuts.length) return [];

    const result = [];
    let from = null;
    for (const cut of cuts) {
      result.push({ from, to: cut });
      from = cut;
    }
    result.push({ from, to: null });

    return result.map(range => ({
      ...range,
      key: `${range.from === null ? "" : range.from}-${range.to === null ? "" : range.to}`,
      label: range.from === null
        ? `до ${range.to} см`
        : range.to === null
          ? `від ${range.from} см`
          : `${range.from}–${range.to} см`
    }));
  }

  const inRange = (width, range) =>
    width !== null && (range.from === null || width >= range.from) && (range.to === null || width < range.to);

  const thumbUrl = it => `${SOURCE}img/t/${it.code}.webp?v=${encodeURIComponent(it.v)}`;
  const photoUrl = (it, n) => `${SOURCE}img/p/${it.code}/${n}.webp?v=${encodeURIComponent(it.v)}`;


  function readUrl() {
    const params = new URLSearchParams(location.search);
    const s = params.get("s") || "";
    const section = data.byId.get(s) || null;
    const sort = params.get("sort") || "";
    const filters = {
      s: section ? s : "",
      t: "",
      w: "",
      size: params.get("size") === "1",
      q: (params.get("q") || "").slice(0, 80),
      sort: SORTS.includes(sort) ? sort : ""
    };
    if (section) {
      const t = params.get("t") || "";
      if (section.types.some(type => type.name === t)) filters.t = t;
      const w = params.get("w") || "";
      if (section.buckets.some(range => range.key === w)) filters.w = w;
    }
    const raw = (params.get("item") || "").toUpperCase();
    return { filters, item: CODE.test(raw) && data.info.has(raw) ? raw : null };
  }

  function urlFor(filters, item) {
    const params = new URLSearchParams();
    if (filters.s) params.set("s", filters.s);
    if (filters.t) params.set("t", filters.t);
    if (filters.w) params.set("w", filters.w);
    if (filters.size) params.set("size", "1");
    if (filters.q.trim()) params.set("q", filters.q.trim());
    if (filters.sort) params.set("sort", filters.sort);
    if (item) params.set("item", item);
    const query = params.toString();
    return location.pathname + (query ? `?${query}` : "");
  }

  const sameFilters = (a, b) =>
    a.s === b.s && a.t === b.t && a.w === b.w && a.size === b.size && a.q === b.q && a.sort === b.sort;

  const hasFilters = () => Boolean(state.t || state.w || state.size || state.q.trim() || state.sort);

  function saveListPlace() {
    if (cardCode) return;
    try {
      history.replaceState({ ...(history.state || {}), listScroll: window.scrollY, listShown: shown }, "", location.href);
    } catch {
    }
  }


  function filter() {
    const section = state.s ? data.byId.get(state.s) : null;
    let codes = section ? section.codes : data.order;
    if (section && state.t) codes = codes.filter(code => data.info.get(code).type === state.t);
    const range = section && state.w ? section.buckets.find(entry => entry.key === state.w) : null;
    if (range) codes = codes.filter(code => inRange(data.info.get(code).width, range));
    if (state.size) codes = codes.filter(code => data.info.get(code).size);
    const tokens = normalize(state.q).split(" ").filter(Boolean);
    if (tokens.length) {
      codes = codes.filter(code => {
        const text = data.info.get(code).search;
        return tokens.every(token => text.includes(token));
      });
    }
    if (state.sort) {
      const dir = state.sort === "wa" ? 1 : -1;
      codes = codes.slice().sort((a, b) => {
        const wa = data.info.get(a).width;
        const wb = data.info.get(b).width;
        if (wa === null && wb === null) return 0;
        if (wa === null) return 1;
        if (wb === null) return -1;
        return (wa - wb) * dir;
      });
    }
    return codes;
  }

  function chip(label, count, onClick) {
    const node = el("button", "chip");
    node.type = "button";
    node.setAttribute("aria-pressed", "false");
    node.append(label);
    if (count !== undefined) node.append(el("small", "", String(count)));
    node.addEventListener("click", onClick);
    return node;
  }

  function centerChip(box, node) {
    if (box.scrollWidth <= box.clientWidth) return;
    box.scrollLeft = node.offsetLeft - (box.clientWidth - node.offsetWidth) / 2;
  }

  function buildSections() {
    view.sections.textContent = "";
    const all = chip("Всі", data.order.length, () => setFilters({ s: "", t: "", w: "" }));
    all.dataset.id = "";
    view.sections.append(all);
    for (const section of data.sections) {
      const node = chip(section.name, section.codes.length, () => setFilters({ s: section.id, t: "", w: "" }));
      node.dataset.id = section.id;
      view.sections.append(node);
    }
  }

  function buildSectionControls() {
    const section = state.s ? data.byId.get(state.s) : null;

    view.types.textContent = "";
    view.types.hidden = !section || section.types.length < 2;
    if (!view.types.hidden) {
      const all = chip("Всі типи", undefined, () => setFilters({ t: "" }));
      all.dataset.type = "";
      view.types.append(all);
      for (const type of section.types) {
        const node = chip(type.name, type.count, () => setFilters({ t: state.t === type.name ? "" : type.name }));
        node.dataset.type = type.name;
        view.types.append(node);
      }
      view.types.scrollLeft = 0;
    }

    view.width.textContent = "";
    view.widthBox.hidden = !section || !section.buckets.length;
    if (!view.widthBox.hidden) {
      view.width.append(new Option("Будь-яка ширина", ""));
      for (const range of section.buckets) view.width.append(new Option(range.label, range.key));
    }
  }

  function syncControls() {
    for (const node of view.sections.children) {
      const active = node.dataset.id === state.s;
      node.setAttribute("aria-pressed", String(active));
      if (active) centerChip(view.sections, node);
    }
    for (const node of view.types.children) {
      const active = node.dataset.type === state.t;
      node.setAttribute("aria-pressed", String(active));
      if (active && state.t) centerChip(view.types, node);
    }
    view.width.value = state.w;
    view.sort.value = state.sort;
    view.sized.checked = state.size;
    if (document.activeElement !== view.q) view.q.value = state.q;
    view.reset.hidden = !hasFilters();
  }

  function setFilters(patch, { keepScroll = false } = {}) {
    const sectionBefore = state.s;
    Object.assign(state, patch);
    history.replaceState(history.state, "", urlFor(state, null));
    if (state.s !== sectionBefore) buildSectionControls();
    syncControls();
    renderList();
    if (!keepScroll) toResults();
  }

  function toResults() {
    const bar = view.top.getBoundingClientRect().height;
    const top = view.found.parentElement.getBoundingClientRect().top;
    if (top < bar) window.scrollTo({ top: Math.max(0, window.scrollY + top - bar - 8), behavior: "auto" });
  }


  function missing(code) {
    const node = el("div", "thumb-missing");
    node.append(el("span", "", "Фото недоступне"), el("small", "", code));
    return node;
  }

  function edges(frame, image) {
    try {
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      if (!width || !height) return;
      frame.style.setProperty("--thumb-wide-height", `${Math.min(100, 100 * 4 * height / (3 * width))}%`);
      const canvas = document.createElement("canvas");
      canvas.width = 48;
      canvas.height = 2;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.fillStyle = "#d8d3cb";
      context.fillRect(0, 0, 48, 2);
      context.drawImage(image, 0, 0, width, 1, 0, 0, 48, 1);
      context.drawImage(image, 0, height - 1, width, 1, 0, 1, 48, 1);
      const pixels = context.getImageData(0, 0, 48, 2).data;
      for (let row = 0; row < 2; row += 1) {
        const color = [];
        for (let channel = 0; channel < 3; channel += 1) {
          const values = [];
          for (let x = 0; x < 48; x += 1) values.push(pixels[(row * 48 + x) * 4 + channel]);
          values.sort((a, b) => a - b);
          color.push(Math.round((values[23] + values[24]) / 2));
        }
        frame.style.setProperty(row === 0 ? "--thumb-edge-top" : "--thumb-edge-bottom", `rgb(${color.join(" ")})`);
      }
    } catch {
    }
  }

  function thumb(it) {
    const frame = el("div", "thumb");
    if (!it.v) {
      frame.append(missing(it.code));
      return frame;
    }
    const image = new Image();
    image.alt = `${it.name} ${it.code}`;
    image.width = 600;
    image.height = 450;
    image.decoding = "async";
    image.loading = "lazy";
    const wide = it.tw > 0 && it.th > 0 && it.tw / it.th >= 1.8;
    if (wide) {
      frame.classList.add("thumb--wide");
      frame.style.setProperty("--thumb-wide-height", `${100 * 4 * it.th / (3 * it.tw)}%`);
      image.crossOrigin = "anonymous";
    }
    image.addEventListener("load", () => {
      if (wide) edges(frame, image);
      frame.classList.add("is-loaded");
    }, { once: true });
    image.addEventListener("error", () => {
      image.remove();
      frame.append(missing(it.code));
    }, { once: true });
    image.src = thumbUrl(it);
    frame.append(image);
    return frame;
  }

  function tile(code) {
    const it = data.info.get(code);
    const item = el("li");
    const link = el("a", "tile");
    link.href = urlFor(state, code);
    link.dataset.code = code;
    const text = el("div", "tile-text");
    text.append(
      el("h3", "tile-name", it.name),
      el("p", "tile-size", it.size || "Розмір на запит"),
      el("p", "tile-code", code)
    );
    link.append(thumb(it), text);
    item.append(link);
    return item;
  }

  function renderList() {
    filtered = filter();
    shown = 0;
    view.grid.textContent = "";
    view.found.textContent = filtered.length ? models(filtered.length) : "";
    view.status.textContent = filtered.length ? "" : "Нічого не знайшли. Змініть пошук або фільтри.";
    showMore();
  }

  function showMore() {
    const end = Math.min(filtered.length, shown + PAGE);
    if (end <= shown) {
      view.more.hidden = true;
      return;
    }
    const fragment = document.createDocumentFragment();
    for (let index = shown; index < end; index += 1) fragment.append(tile(filtered[index]));
    view.grid.append(fragment);
    shown = end;
    view.more.hidden = shown >= filtered.length;
  }

  function ensureShown(count) {
    while (shown < Math.min(count, filtered.length)) showMore();
  }

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting) || view.more.hidden || cardCode) return;
      showMore();
      observer.unobserve(view.more);
      requestAnimationFrame(() => observer.observe(view.more));
    }, { rootMargin: "0px 0px 900px 0px" });
    observer.observe(view.more);
  }


  function fact(term, value) {
    const row = el("div");
    row.append(el("dt", "", term), el("dd", "", value));
    return row;
  }

  function gallery(it) {
    const box = el("div", "gallery");
    const track = el("div", "gallery-track");
    track.tabIndex = 0;
    track.setAttribute("aria-label", `Фото: ${it.name} ${it.code}`);
    box.append(track);

    const count = it.v ? it.photos : 0;
    if (!count) {
      const slide = el("div", "gallery-slide has-error");
      slide.append(missing(it.code));
      track.append(slide);
      return box;
    }

    for (let n = 1; n <= count; n += 1) {
      const slide = el("div", "gallery-slide");
      const image = new Image();
      image.alt = count > 1 ? `${it.name} ${it.code}, фото ${n} з ${count}` : `${it.name} ${it.code}`;
      image.decoding = "async";
      if (n > 2) image.loading = "lazy";
      image.addEventListener("load", () => slide.classList.add("is-loaded"), { once: true });
      image.addEventListener("error", () => {
        slide.classList.add("has-error");
        image.remove();
        slide.append(missing(it.code));
      }, { once: true });
      image.src = photoUrl(it, n);
      slide.append(image);
      track.append(slide);
    }

    if (count > 1) {
      const counter = el("p", "gallery-count", `1 / ${count}`);
      counter.setAttribute("aria-hidden", "true");
      const prev = el("button", "gallery-arrow gallery-prev", "←");
      prev.type = "button";
      prev.setAttribute("aria-label", "Попереднє фото");
      const next = el("button", "gallery-arrow gallery-next", "→");
      next.type = "button";
      next.setAttribute("aria-label", "Наступне фото");
      box.append(counter, prev, next);

      let index = 0;
      let frame = 0;
      const sync = () => {
        frame = 0;
        index = Math.max(0, Math.min(count - 1, Math.round(track.scrollLeft / Math.max(1, track.clientWidth))));
        counter.textContent = `${index + 1} / ${count}`;
        prev.disabled = index === 0;
        next.disabled = index === count - 1;
      };
      const go = to => {
        const target = Math.max(0, Math.min(count - 1, to));
        track.scrollTo({ left: target * track.clientWidth, behavior: reduced.matches ? "auto" : "smooth" });
      };
      track.addEventListener("scroll", () => {
        if (!frame) frame = requestAnimationFrame(sync);
      }, { passive: true });
      prev.addEventListener("click", () => go(index - 1));
      next.addEventListener("click", () => go(index + 1));
      track.addEventListener("keydown", event => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        go(index + (event.key === "ArrowRight" ? 1 : -1));
      });
      sync();
    }
    return box;
  }

  function details(it) {
    const box = el("div", "card-info");
    const section = data.byId.get(data.sectionOf.get(it.code));
    if (section) box.append(el("p", "card-eyebrow", section.name));
    const title = el("h1", "", it.name);
    title.id = "card-title";
    box.append(title);

    const facts = el("dl", "card-facts");
    facts.append(fact("Розмір", it.size || "На запит"), fact("Код моделі", it.code));
    box.append(facts);
    if (it.desc) box.append(el("p", "card-desc", it.desc));

    const actions = el("div", "card-actions");
    const tryOn = el("a", "btn btn-main", "Приміряти в моїй кімнаті");
    tryOn.href = `../?pick=${encodeURIComponent(it.code)}#send`;
    const price = el("a", "btn btn-line", "Дізнатися ціну в Telegram");
    price.href = `${BOT}price_${it.code}`;
    price.target = "_blank";
    price.rel = "noopener";
    actions.append(tryOn, price);
    box.append(actions);
    return box;
  }

  function related(it) {
    const section = data.byId.get(data.sectionOf.get(it.code));
    if (!section || section.codes.length < 2) return document.createDocumentFragment();
    const at = section.codes.indexOf(it.code);
    const picks = [];
    for (let step = 1; picks.length < 8 && step < section.codes.length; step += 1) {
      picks.push(section.codes[(at + step) % section.codes.length]);
    }
    const box = el("section", "related");
    box.append(el("h2", "", `Ще в розділі «${section.name}»`));
    const grid = el("ul", "grid");
    for (const code of picks) grid.append(tile(code));
    box.append(grid);
    return box;
  }

  function setInert(value) {
    for (const node of [view.top, view.list, view.skip]) {
      if (!node) continue;
      node.inert = value;
      if (value) node.setAttribute("aria-hidden", "true");
      else node.removeAttribute("aria-hidden");
    }
  }

  function openCard(code, push) {
    const it = data.info.get(code);
    if (!it) return;
    if (push) {
      saveListPlace();
      history.pushState({ germaCard: code, fromList: true }, "", urlFor(state, code));
    }
    if (!cardCode) returnCode = code;
    if (cardCode === code && !view.card.hidden) return;

    cardCode = code;
    view.cardBody.textContent = "";
    const main = el("div", "card-main");
    main.append(gallery(it), details(it));
    view.cardBody.append(main, related(it));

    view.card.hidden = false;
    document.documentElement.classList.add("card-open");
    setInert(true);
    view.card.scrollTop = 0;
    view.backText.textContent = history.state && history.state.fromList ? "Назад" : "Весь каталог";
    document.title = `${it.name} ${it.code} — каталог Germa`;
    view.back.focus({ preventScroll: true });
  }

  function hideCard() {
    if (!cardCode) return;
    view.card.hidden = true;
    view.cardBody.textContent = "";
    document.documentElement.classList.remove("card-open");
    setInert(false);
    document.title = TITLE;
    const focusCode = returnCode;
    cardCode = null;
    returnCode = null;
    const link = focusCode ? view.grid.querySelector(`a.tile[data-code="${focusCode}"]`) : null;
    if (link) link.focus({ preventScroll: true });
  }

  function leaveCard() {
    if (history.state && history.state.fromList) {
      history.back();
      return;
    }
    history.replaceState(null, "", urlFor(state, null));
    hideCard();
  }

  function onTileClick(event) {
    const link = event.target.closest("a.tile[data-code]");
    if (
      !link ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) return;
    event.preventDefault();
    openCard(link.dataset.code, true);
  }

  function restoreListPlace() {
    const saved = history.state;
    if (!saved || typeof saved.listScroll !== "number") return;
    if (Number.isFinite(saved.listShown)) ensureShown(saved.listShown);
    if (Math.abs(window.scrollY - saved.listScroll) > 2) window.scrollTo(0, saved.listScroll);
  }


  view.grid.addEventListener("click", onTileClick);
  view.cardBody.addEventListener("click", onTileClick);
  view.back.addEventListener("click", leaveCard);
  view.more.addEventListener("click", showMore);
  view.reset.addEventListener("click", () => setFilters({ t: "", w: "", size: false, q: "", sort: "" }));
  view.width.addEventListener("change", () => setFilters({ w: view.width.value }));
  view.sort.addEventListener("change", () => setFilters({ sort: view.sort.value }));
  view.sized.addEventListener("change", () => setFilters({ size: view.sized.checked }));
  view.q.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => setFilters({ q: view.q.value }, { keepScroll: true }), 250);
  });
  view.search.addEventListener("submit", event => {
    event.preventDefault();
    clearTimeout(searchTimer);
    setFilters({ q: view.q.value });
    view.q.blur();
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && cardCode) {
      event.preventDefault();
      leaveCard();
    }
  });

  window.addEventListener("popstate", () => {
    if (!data) return;
    const { filters, item } = readUrl();
    if (!sameFilters(filters, state)) {
      const sectionChanged = filters.s !== state.s;
      Object.assign(state, filters);
      if (sectionChanged) buildSectionControls();
      syncControls();
      renderList();
    }
    if (item) {
      openCard(item, false);
    } else {
      hideCard();
      restoreListPlace();
    }
  });

  window.addEventListener("pagehide", saveListPlace);


  async function start() {
    view.status.textContent = "Завантажуємо каталог…";
    try {
      const response = await fetch(`${SOURCE}data/catalog.json`, { mode: "cors" });
      if (!response.ok) throw new Error(String(response.status));
      data = prepare(await response.json());
      if (!data.order.length) throw new Error("empty");
    } catch {
      data = null;
      view.status.textContent = "Каталог не завантажився. Перевірте інтернет і спробуйте ще раз.";
      const retry = el("button", "", "Повторити");
      retry.type = "button";
      retry.addEventListener("click", start, { once: true });
      view.status.append(el("br"), retry);
      return;
    }

    view.total.textContent = models(data.order.length);
    const { filters, item } = readUrl();
    Object.assign(state, filters);
    if (item && !state.s && !(history.state && history.state.fromList)) state.s = data.sectionOf.get(item) || "";
    history.replaceState(history.state, "", urlFor(state, item));

    buildSections();
    buildSectionControls();
    syncControls();
    renderList();
    if (!item) restoreListPlace();
    if (item) openCard(item, false);
  }

  start();
})();
