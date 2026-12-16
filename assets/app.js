/* Orfèvre — siteconcept. Geen afhankelijkheden; werkt ook via file://. */
(() => {
  "use strict";

  const MAIL = "mandawillems@gmail.com";
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ARROW = {
    left: '<svg class="arrow" viewBox="0 0 20 20" aria-hidden="true"><path d="M16 10H4M9 5l-5 5 5 5"/></svg>',
    right: '<svg class="arrow" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12M11 5l5 5-5 5"/></svg>',
    close: '<svg class="arrow" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>',
  };

  /* ======================================================================
     Rail: de index in de marge.
     Collectie → categorieën, verhaalpagina's → hoofdstukken. Eén gedrag:
     klik = zacht naar de sectie, scrollen = de actieve sectie krijgt de punt.
     ====================================================================== */
  function initRail(rail) {
    const links = $$("a[data-target]", rail);
    const sections = links.map((a) => document.getElementById(a.dataset.target));
    if (!links.length || sections.some((s) => !s)) return;
    const list = $(".rail-list", rail);

    let active = null;
    function setActive(id) {
      if (id === active) return;
      active = id;
      links.forEach((a) => {
        const on = a.dataset.target === id;
        a.classList.toggle("is-active", on);
        if (on) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
        // Smalle schermen: de balk kan horizontaal scrollen; houd het actieve woord in beeld.
        if (on && list && list.scrollWidth > list.clientWidth + 1) {
          list.scrollTo({ left: a.offsetLeft - (list.clientWidth - a.offsetWidth) / 2, behavior: reduceMotion.matches ? "auto" : "smooth" });
        }
      });
    }

    // Tijdens het (zachte) scrollen staat de scrollspy op slot, zodat de punt niet
    // langs tussenliggende secties flikkert. Het slot gaat eraf zodra het scrollen
    // stopt, of zodra de bezoeker zelf ingrijpt.
    let locked = false, lockTimer = 0, settleTimer = 0;
    const unlock = () => { locked = false; clearTimeout(lockTimer); requestSpy(); };

    function go(id, smooth = true) {
      const el = document.getElementById(id);
      if (!el || !sections.includes(el)) return;
      locked = true;
      setActive(id);
      el.scrollIntoView({ behavior: smooth && !reduceMotion.matches ? "smooth" : "auto", block: "start" });
      history.replaceState(null, "", "#" + id);
      // Toetsenbord en schermlezer gaan mee naar de nieuwe sectie.
      const h = $("h2", el);
      if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
      clearTimeout(lockTimer);
      lockTimer = setTimeout(unlock, 1600);
    }

    rail.addEventListener("click", (e) => {
      const a = e.target.closest("a[data-target]");
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      go(a.dataset.target);
    });
    addEventListener("scrollend", () => { if (locked) unlock(); });
    ["wheel", "touchstart", "keydown"].forEach((t) => addEventListener(t, (e) => {
      if (!locked) return;
      if (t === "keydown" && !["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) return;
      unlock();
    }, { passive: true }));
    addEventListener("hashchange", () => go(location.hash.slice(1)));

    let ticking = false;
    function requestSpy() { if (!ticking) { ticking = true; requestAnimationFrame(spy); } }
    function spy() {
      ticking = false;
      clearTimeout(settleTimer);
      if (locked) { settleTimer = setTimeout(unlock, 180); return; } // vangnet zonder 'scrollend'
      const line = innerHeight * 0.35;
      let cur = sections[0].id;
      for (const s of sections) if (s.getBoundingClientRect().top <= line) cur = s.id;
      // Helemaal onderaan: het laatste hoofdstuk, ook als het te kort is om de lijn te halen.
      if (sections.length > 1 && innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = sections[sections.length - 1].id;
      setActive(cur);
    }
    addEventListener("scroll", requestSpy, { passive: true });
    addEventListener("resize", requestSpy);

    // Diepe link (#oorbellen) bij laden: na het renderen en na de fonts.
    const initial = location.hash.slice(1);
    if (initial && sections.some((s) => s.id === initial)) {
      if ("scrollRestoration" in history) history.scrollRestoration = "manual";
      go(initial, false);
      document.fonts && document.fonts.ready.then(() => { if (active === initial) go(initial, false); });
    }
    requestSpy();
  }

  /* ======================================================================
     Collectie: rail (categorieën) + stukken + viewer
     ====================================================================== */

  // Onderschrift: materiaal en steen, afgeleid uit de naam.
  const STONES = ["sterrobijn", "robijn", "saffier", "smaragd", "diamant", "topaas", "amethist", "amathist", "labradoriet", "maansteen",
    "chalcedoon", "toermalijn", "granaat", "parel", "onyx", "peridot", "opaal", "aquamarijn", "turkoois", "spinel", "rozekwarts", "roze kwarts", "rookkwarts"];
  function material(name) {
    const n = name.toLowerCase(), out = [];
    const silver = /zilver/.test(n), gold = /goud|gouden|verguld/.test(n);
    if (silver && gold) out.push("Zilver & goud"); else if (silver) out.push("Zilver"); else if (gold) out.push("Goud");
    const stone = STONES.find((s) => n.includes(s));
    if (stone) out.push(stone === "amathist" ? "Amethist" : stone === "roze kwarts" ? "Rozekwarts" : stone[0].toUpperCase() + stone.slice(1));
    return out.join(" · ");
  }

  // Materiaal per categorie: Zilver · Goud · Met steen staan onder de actieve categorie in de rail
  // (groot scherm) en onder de categoriekop (klein scherm). Iedere categorie onthoudt haar eigen keuze.
  const FILTERS = [["", "Alles"], ["zilver", "Zilver"], ["goud", "Goud"], ["steen", "Met steen"]];
  function tags(name) {
    const n = name.toLowerCase(), t = [];
    if (/zilver/.test(n)) t.push("zilver");
    if (/goud|gouden|verguld/.test(n)) t.push("goud");
    if (STONES.some((s) => n.includes(s))) t.push("steen");
    return t;
  }
  // Alleen keuzes tonen die in deze categorie ook iets opleveren.
  const optionsFor = (c) => FILTERS.filter(([f]) => !f || c.items.some((p) => tags(p.name).includes(f)));
  const filterButtons = (c) => optionsFor(c).map(([f, label]) =>
    `<button type="button" class="filter-btn${f ? "" : " is-on"}" data-cat="${c.id}" data-f="${f}" aria-pressed="${f ? "false" : "true"}">${label}</button>`).join("");

  function initCollection(cats, kind) {
    const rail = $("#rail");
    const host = $("#cats");
    const askLabel = kind === "opdrachten" ? "Bespreek je idee" : "Vraag naar dit stuk";

    rail.innerHTML = `
      <div class="rail-inner">
        <ul class="rail-list">${cats.map((c) => `
          <li class="rail-item">
            <a class="rail-link" href="#${c.id}" data-target="${c.id}">${esc(c.title)}</a>
            <div class="rail-sub"><div class="rail-sub-inner" role="group" aria-label="${esc(c.title)} op materiaal">${filterButtons(c)}</div></div>
          </li>`).join("")}
        </ul>
        <p class="rail-foot"><a href="cadeaukaart.html">Cadeaukaart</a></p>
      </div>`;

    host.innerHTML = cats.map((c) => `
      <section class="cat" id="${c.id}" aria-labelledby="t-${c.id}">
        <header class="cat-head">
          <h2 class="h2" id="t-${c.id}">${esc(c.title)}<span class="cat-count"><span class="sr">, </span><span class="cat-num">${c.items.length}</span><span class="sr"> stuks</span></span></h2>
          ${c.intro ? `<p class="cat-intro">${esc(c.intro)}</p>` : ""}
        </header>
        <ul class="pieces">${c.items.map((p, i) => {
          const m = material(p.name);
          return `
          <li data-m="${tags(p.name).join(" ")}"><button class="piece" type="button" data-view data-cat="${c.id}" data-i="${i}" aria-label="Bekijk ${esc(p.name)}">
            <span class="piece-img"><img src="${esc(p.src)}" alt="" width="${p.w}" height="${p.h}" loading="lazy" decoding="async" onload="this.classList.add('is-in')" onerror="this.classList.add('is-in')"></span>
            <span class="piece-cap" aria-hidden="true">
              <span class="piece-meta meta">${m ? esc(m) : ""}</span>
              <span class="piece-name">${esc(p.name)}</span>
            </span>
          </button></li>`;
        }).join("")}
        </ul>
        <p class="cat-empty is-hidden">Geen ${esc(c.title.toLowerCase())} in deze selectie.</p>
      </section>`).join("");

    // Filter op één categorie: stukken verbergen, aantal bijwerken, knoppen in rail en kop gelijk houden.
    function applyFilter(id, f) {
      $$(`.filter-btn[data-cat="${id}"]`).forEach((b) => {
        const on = b.dataset.f === f;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-pressed", on);
      });
      const sec = document.getElementById(id);
      let n = 0;
      $$(".pieces > li", sec).forEach((li) => {
        const show = !f || li.dataset.m.split(" ").includes(f);
        li.hidden = !show;
        if (show) n++;
      });
      $(".cat-num", sec).textContent = n;
      $(".cat-empty", sec).classList.toggle("is-hidden", n > 0);
      // Stond je al halverwege de categorie? Dan terug naar haar begin, zodat de selectie in beeld is.
      if (sec.getBoundingClientRect().top < 0) sec.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
      dispatchEvent(new Event("scroll")); // rail opnieuw laten meten
    }
    document.addEventListener("click", (e) => {
      const b = e.target.closest(".filter-btn");
      if (b) applyFilter(b.dataset.cat, b.dataset.f);
    });

    initRail(rail);
    initViewer(cats, askLabel, kind);
  }

  /* ======================================================================
     Verhaalpagina's: foto's openen in dezelfde viewer
     ====================================================================== */
  function initStoryViewer(kind) {
    const chapters = $$(".chapter").filter((ch) => $(".shot img", ch));
    if (!chapters.length || !$("#viewer")) return;
    const groups = chapters.map((ch) => {
      const imgs = $$(".shot img", ch);
      imgs.forEach((img, i) => {
        const cap = img.closest("figure")?.querySelector("figcaption")?.textContent.trim() || img.alt;
        Object.assign(img.dataset, { view: "", cat: ch.id, i });
        img.tabIndex = 0;
        img.setAttribute("role", "button");
        img.setAttribute("aria-label", `Vergroot: ${cap}`);
      });
      return {
        id: ch.id,
        title: $(".chapter-label", ch)?.textContent.trim() || "",
        items: imgs.map((img) => ({ src: img.getAttribute("src"), name: img.closest("figure")?.querySelector("figcaption")?.textContent.trim() || img.alt })),
      };
    });
    document.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches("img[data-view]")) { e.preventDefault(); e.target.click(); }
    });
    initViewer(groups, kind === "opdrachten" ? "Bespreek je idee" : "Stuur een bericht", kind);
  }

  function initViewer(cats, askLabel, kind) {
    const dlg = $("#viewer");
    if (!dlg) return;
    dlg.innerHTML = `
      <div class="viewer-stage"><img class="viewer-img" alt=""></div>
      <div class="viewer-bar grid">
        <button class="cell" type="button" data-v="prev" aria-label="Vorige">${ARROW.left}</button>
        <div class="cell viewer-info" aria-live="polite"><span class="viewer-name"></span><span class="meta muted viewer-count"></span></div>
        <a class="cell viewer-ask cell--ink" href="#">${askLabel} ${ARROW.right}</a>
        <button class="cell" type="button" data-v="next" aria-label="Volgende">${ARROW.right}</button>
        <button class="cell" type="button" data-v="close" aria-label="Sluiten" autofocus>${ARROW.close}</button>
      </div>`;
    const img = $(".viewer-img", dlg), name = $(".viewer-name", dlg), count = $(".viewer-count", dlg), ask = $(".viewer-ask", dlg);
    let cat = null, i = 0, token = 0, opener = null;

    const el = (k) => $(`[data-view][data-cat="${cat.id}"][data-i="${k}"]`);
    // Bladeren gaat alleen langs wat zichtbaar is (respecteert het filter).
    const visible = () => cat.items.map((_, k) => k).filter((k) => { const e = el(k); return !e || !e.closest("[hidden]"); });

    function show(n) {
      const items = cat.items, list = visible();
      i = n;
      const pos = Math.max(0, list.indexOf(i));
      const p = items[i], t = ++token;
      name.textContent = p.name;
      count.textContent = `${cat.title ? cat.title + " · " : ""}${pos + 1} / ${list.length}`;
      const subject = kind === "opdrachten" ? `Speciale opdracht — ${p.name}` : kind === "collectie" ? `Vraag over: ${p.name}` : "Bericht via orfevre.nl";
      ask.href = `mailto:${MAIL}?subject=${encodeURIComponent(subject)}`;
      const multi = list.length > 1;
      $$("[data-v=prev], [data-v=next]", dlg).forEach((b) => { b.disabled = !multi; });
      img.classList.add("is-loading");
      const next = new Image();
      next.src = p.src;
      (next.decode ? next.decode() : Promise.resolve()).catch(() => {}).then(() => {
        if (t !== token) return;
        img.src = p.src; img.alt = p.name;
        img.classList.remove("is-loading");
      });
      [list[(pos + 1) % list.length], list[(pos - 1 + list.length) % list.length]].forEach((k) => { new Image().src = items[k].src; });
    }
    function step(d) {
      const list = visible();
      const pos = list.indexOf(i);
      show(list[(pos + d + list.length) % list.length]);
    }

    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-view]");
      if (!b || dlg.contains(b)) return;
      opener = b;
      cat = cats.find((c) => c.id === b.dataset.cat);
      show(+b.dataset.i);
      if (!dlg.open) dlg.showModal();
    });
    dlg.addEventListener("click", (e) => {
      const v = e.target.closest("[data-v]")?.dataset.v;
      if (v === "prev") step(-1);
      else if (v === "next") step(1);
      else if (v === "close" || e.target === dlg || e.target.classList.contains("viewer-stage")) dlg.close();
    });
    dlg.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
      if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    });
    // Na sluiten: terug naar het stuk dat je als laatste bekeek (niet naar het stuk waarmee je begon).
    dlg.addEventListener("close", () => {
      const target = el(i) || opener;
      if (!target) return;
      const r = target.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) target.scrollIntoView({ block: "center" });
      target.focus({ preventScroll: true });
    });
    // vegen op touch
    let x0 = null, y0 = 0;
    const stage = $(".viewer-stage", dlg);
    stage.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") { x0 = e.clientX; y0 = e.clientY; } });
    stage.addEventListener("pointerup", (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0, dy = e.clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
    });
    stage.addEventListener("pointercancel", () => { x0 = null; });
  }

  /* ======================================================================
     Cadeaukaart
     ====================================================================== */
  function initGift() {
    const form = $("#gift-form");
    if (!form) return;
    const card = $(".giftcard");
    const out = {
      amount: $("[data-out=amount]"), to: $("[data-out=to]"), from: $("[data-out=from]"),
      msg: $("[data-out=msg]"), pay: $("[data-out=pay]"),
    };
    const custom = $("#amt-custom-value");
    const customRadio = $("#amt-custom");
    const msg = form.elements.message, msgCount = $("[data-out=count]");
    const fmt = (n) => "€ " + (Number.isInteger(n) ? n + ",-" : n.toFixed(2).replace(".", ","));

    function amount() {
      const r = form.querySelector('input[name="amount"]:checked');
      if (!r) return 0;
      if (r === customRadio) return Math.round(parseFloat(custom.value) || 0);
      return +r.value;
    }
    function update(bump) {
      const a = amount();
      $$(".amt", form).forEach((l) => l.classList.toggle("is-on", l.querySelector('input[type="radio"]').checked));
      out.amount.textContent = a ? fmt(a) : "€ —";
      out.pay.textContent = a ? fmt(a) : "";
      out.to.textContent = form.elements.to.value.trim() || "—";
      out.from.textContent = form.elements.from.value.trim() || "—";
      out.msg.textContent = msg.value.trim();
      msgCount.textContent = `${msg.value.length}/140`;
      const direct = form.elements.send.value === "direct";
      $$("[data-direct]", form).forEach((el) => el.classList.toggle("is-hidden", !direct));
      form.elements.recipientEmail.required = direct;
      $$(".send", form).forEach((l) => l.classList.toggle("is-on", l.querySelector("input").checked));
      if (bump) { card.classList.add("is-bump"); setTimeout(() => card.classList.remove("is-bump"), 180); }
    }
    custom.addEventListener("focus", () => { customRadio.checked = true; update(true); });
    custom.addEventListener("input", () => {
      customRadio.checked = true;
      const v = parseFloat(custom.value);
      custom.setCustomValidity(v >= 10 && v <= 500 ? "" : "Kies een bedrag tussen € 10 en € 500");
      update();
    });
    form.addEventListener("change", (e) => {
      if (e.target.name === "amount" && e.target !== customRadio) custom.setCustomValidity("");
      if (e.target === customRadio) custom.focus();
      update(e.target.name === "amount");
    });
    form.addEventListener("input", () => update());

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (customRadio.checked && !custom.value) custom.setCustomValidity("Vul een bedrag in");
      if (!form.reportValidity()) return;
      const direct = form.elements.send.value === "direct";
      const to = direct ? form.elements.recipientEmail.value : form.elements.email.value;
      $("[data-out=done-amount]").textContent = fmt(amount());
      $("[data-out=done-mail]").textContent = to;
      form.classList.add("is-hidden");
      const done = $("#gift-done");
      done.classList.remove("is-hidden");
      done.querySelector("[tabindex]").focus();
    });
    $("#gift-again").addEventListener("click", () => {
      $("#gift-done").classList.add("is-hidden");
      form.classList.remove("is-hidden");
      form.elements.to.focus();
    });
    update();
  }

  /* ======================================================================
     Contactformulier → opent mailprogramma met ingevuld bericht
     ====================================================================== */
  function initContact() {
    const form = $("#contact-form");
    if (!form) return;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const f = form.elements;
      const body = `${f.message.value}\n\n— ${f.name.value}${f.email.value ? " (" + f.email.value + ")" : ""}`;
      location.href = `mailto:${MAIL}?subject=${encodeURIComponent(f.subject.value || "Bericht via orfevre.nl")}&body=${encodeURIComponent(body)}`;
    });
  }

  /* ====================================================================== */
  const kind = document.body.dataset.collection;
  if (kind && window.ORFEVRE && window.ORFEVRE[kind]) initCollection(window.ORFEVRE[kind], kind);
  $$(".rail--story").forEach(initRail);
  if (document.body.dataset.story) initStoryViewer(document.body.dataset.story);
  initGift();
  initContact();
})();
