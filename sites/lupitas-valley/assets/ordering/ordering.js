/* Restaurant ordering widget. No dependencies.
   Page needs: <div id="ro-menu"></div> and window.RO = { url, key, restaurant }.
   Prices shown here are for display only; the server prices every order. */
(function () {
  const cfg = window.RO;
  const root = document.getElementById('ro-menu');
  if (!cfg || !root) return;

  const API = `${cfg.url}/functions/v1/ordering`;
  const KEY = `ro-cart-${cfg.restaurant}`;
  const money = (c) => `$${(c / 100).toFixed(2)}`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } },
    set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* cart still works this visit */ } syncCart(); },
  };
  const rpc = (fn, args) => fetch(`${cfg.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // A signed-in guest's cart is also kept on their account, for the "left in cart" reminder and other devices.
  let cartTimer = null;
  function syncCart() {
    if (!acctToken || !items.size) return;
    clearTimeout(cartTimer);
    cartTimer = setTimeout(() => rpc('guest_save_cart', { p_slug: cfg.restaurant, p_session: acctToken, p_lines: cart, p_names: cart.filter((l) => items.has(l.id)).map((l) => `${l.qty} × ${items.get(l.id).item.name}`) }), 1500);
  }

  let menu, slots = [], pickupSlotsList = [], deliverySlots = [], deliveryMode = 'off', fulfillment = 'pickup', pickup = null, cart = store.get(), tip = 0, tipPct = 0, accepting = true;
  // Table QR ordering (?table=12) and catering (order days ahead, with a minimum).
  let tableLabel = null, catering = false, cateringSlots = [];
  const items = new Map();
  // Ordering through delivery apps only (window.RO.apps): show the menu with app buttons, no cart or checkout.
  const apps = Array.isArray(cfg.apps) ? cfg.apps.filter((a) => a && a.name && /^https:\/\//.test(a.url)) : [];

  const post = (body) => fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurant: cfg.restaurant, ...body }) }).then((r) => r.json());

  const zoned = (date, tz) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).map((x) => [x.type, x.value]));
    return { day: p.weekday.toLowerCase().slice(0, 3), minutes: +p.hour * 60 + +p.minute };
  };
  const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const openAt = (hours, d) => {
    const z = zoned(d, menu.restaurant.timezone);
    return (hours?.[z.day] ?? []).some(([a, b]) => z.minutes >= toMin(a) && z.minutes < toMin(b));
  };
  const catOpen = (c) => pickup && (!c.hours || openAt(c.hours, new Date(pickup)));
  const slotText = (iso) => {
    const tz = menu.restaurant.timezone, d = new Date(iso);
    const day = (x) => x.toLocaleDateString('en-US', { timeZone: tz });
    const now = new Date(), tom = new Date(now.getTime() + 86400000);
    const label = day(d) === day(now) ? 'Today' : day(d) === day(tom) ? 'Tomorrow' : d.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', ...(d - now > 6 * 86400000 ? { month: 'short', day: 'numeric' } : {}) });
    return `${label}, ${d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })}`;
  };
  // Catering picks a date, then a time.
  const dayKey = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: menu.restaurant.timezone });
  const dayText = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric' });
  const timeOnly = (iso) => new Date(iso).toLocaleTimeString('en-US', { timeZone: menu.restaurant.timezone, hour: 'numeric', minute: '2-digit' });
  // Lowest possible price, counting choices that must be made.
  const fromPrice = (i) => {
    let min = i.price_cents, more = false;
    for (const g of i.groups) {
      const prices = g.options.map((o) => o.price_cents);
      if (g.min > 0 && prices.length) { const low = Math.min(...prices); min += low; if (Math.max(...prices) > low) more = true; }
    }
    return money(min) + (more ? '+' : '');
  };

  // Highlights the category in view and keeps its pill visible in the bar.
  const watchJump = (function (selector) {
    var nav = null, active = null, queued = false;
    function update() {
      queued = false;
      nav = document.querySelector(selector);
      if (!nav) return;
      var links = [].slice.call(nav.querySelectorAll('a[href^="#"]'));
      var line = nav.getBoundingClientRect().bottom + 24, hit = links[0];
      var pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      links.forEach(function (a) {
        var s = document.getElementById(a.getAttribute('href').slice(1));
        // A tapped link can land its section lower than the bar, so allow for that gap.
        if (s && s.getBoundingClientRect().top <= Math.max(line, pad + (parseFloat(getComputedStyle(s).scrollMarginTop) || 0) + 8)) hit = a;
      });
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) hit = links[links.length - 1];
      links.forEach(function (a) { if (a !== hit) a.removeAttribute('aria-current'); });
      if (!hit || hit.getAttribute('aria-current')) return;
      hit.setAttribute('aria-current', 'true');
      var moved = active !== hit;
      active = hit;
      if (moved) nav.scrollTo({ left: hit.offsetLeft - (nav.clientWidth - hit.offsetWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    function queue() { if (!queued) { queued = true; requestAnimationFrame(update); } }
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    return queue;
  })('.ro-jump');

  async function start() {
    try {
      const [m, s] = await Promise.all([
        fetch(`${cfg.url}/rest/v1/rpc/get_menu`, { method: 'POST', headers: { apikey: cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_slug: cfg.restaurant }) }).then((r) => r.json()),
        post({ action: 'slots' }),
      ]);
      menu = m; pickupSlotsList = slots = s.slots || []; deliverySlots = s.delivery_slots || []; deliveryMode = s.delivery_mode || 'off';
      accepting = s.accepting !== false && slots.length > 0;
      cateringSlots = s.catering_slots || [];
      const qt = new URLSearchParams(location.search).get('table');
      let t = qt; try { if (qt) sessionStorage.setItem(`ro-table-${cfg.restaurant}`, qt); else t = sessionStorage.getItem(`ro-table-${cfg.restaurant}`); } catch { /* fine */ }
      if (t && menu.restaurant.dine_in_enabled) {
        tableLabel = String(t).replace(/[<>]/g, '').slice(0, 12);
        fulfillment = 'dine_in'; pickup = new Date().toISOString();
        accepting = s.accepting !== false && s.open_now === true;
      }
      pickup = slots[0] || null;
      for (const c of menu.categories) for (const i of c.items) items.set(i.id, { item: i, category: c });
      cart = cart.filter((l) => items.has(l.id));
      if (apps.length) { renderApps(); window.dispatchEvent(new CustomEvent('ro:ready')); return; }
      await loadAccount();
      await reorderFromLink();
      render();
      const q = new URLSearchParams(location.search);
      if (q.get('account')) { history.replaceState(null, '', location.pathname + location.hash); openAccount(); }
      else if (q.get('cart')) { history.replaceState(null, '', location.pathname + location.hash); if (cart.length) openCart(); }
      // Photos and fonts can move the page while it loads, so settle on the section again.
      const goTo = () => document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
      if (location.hash) { goTo(); setTimeout(goTo, 600); }
      window.dispatchEvent(new CustomEvent('ro:ready'));
    } catch {
      /* keep the static menu already on the page */
    }
  }

  // "Order again" links (/menu/?reorder=<order token>) refill the cart with what's still on the menu.
  async function reorderFromLink() {
    const t = new URLSearchParams(location.search).get('reorder');
    if (!t) return;
    history.replaceState(null, '', location.pathname + location.hash);
    await reorder(t);
  }
  async function reorder(t) {
    const r = await post({ action: 'status', token: t }).catch(() => null);
    if (!r?.ok) return;
    let missing = 0;
    for (const i of r.order.items) {
      if (!items.has(i.menu_item_id)) { missing++; continue; }
      cart.push({ id: i.menu_item_id, qty: i.qty, options: i.option_ids || [], note: i.note || '' });
    }
    store.set(cart);
    requestAnimationFrame(() => {
      updateCartButton();
      if (cart.length) openCart();
      if (missing) dialog.querySelector('#ro-pay .ro-err')?.replaceChildren(`${missing} item${missing === 1 ? ' is' : 's are'} no longer on the menu and weren't added.`);
    });
  }

  // "Remember me": name, phone and email stay on this device only.
  const GUEST = `ro-guest-${cfg.restaurant}`;
  const savedGuest = () => { try { return JSON.parse(localStorage.getItem(GUEST)) || null; } catch { return null; } };

  function render() {
    const cats = menu.categories.filter(catOpen);
    const pop = (menu.popular || []).map(openByName).filter(Boolean);
    const test = menu.restaurant.test_mode ? '<p class="ro-test">Test mode. No real orders or charges.</p>' : '';
    const closed = accepting ? '' : `<p class="ro-closed">Online ordering isn't available right now. Please call ${esc(menu.restaurant.phone)}.</p>`;
    root.innerHTML = `${test}${closed}
      ${tableLabel ? `<div class="ro-bar"><p class="ro-table">Ordering for <strong>table ${esc(tableLabel)}</strong>. We'll bring it to you. <button type="button" class="ro-link" id="ro-notable">Order for pickup instead</button></p>
        <button type="button" class="ro-acctbtn" id="ro-acct">${acct ? `Hi, ${esc(acct.first_name || 'there')}` : 'Sign in'}</button></div>` : `
      <div class="ro-bar">
        ${modes().length > 1 ? `<fieldset class="ro-mode"><legend>How would you like your order?</legend>${modes().map(([v, t]) => `<label><input type="radio" name="ro-mode" value="${v}"${mode() === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>` : ''}
        <button type="button" class="ro-acctbtn" id="ro-acct">${acct ? `Hi, ${esc(acct.first_name || 'there')}` : 'Sign in'}</button>
        ${catering ? `<label>Catering date<select id="ro-day">${[...new Set(slots.map(dayKey))].map((d) => `<option value="${d}"${d === dayKey(pickup) ? ' selected' : ''}>${esc(dayText(d))}</option>`).join('')}</select></label>
        <label>Pickup time<select id="ro-time">${slots.filter((x) => dayKey(x) === dayKey(pickup)).map((s) => `<option value="${s}"${s === pickup ? ' selected' : ''}>${esc(timeOnly(s))}</option>`).join('')}</select></label>`
        : `<label>${fulfillment === 'delivery' ? 'Delivery time' : 'Pickup time'}
          <select id="ro-time">${slots.map((s) => `<option value="${s}"${s === pickup ? ' selected' : ''}>${esc(slotText(s))}</option>`).join('')}</select>
        </label>`}
      </div>
      ${catering ? `<p class="ro-note">Catering orders start at ${money(menu.restaurant.catering_min_cents)} and need ${menu.restaurant.catering_lead_hours} hours' notice. Questions? Call ${esc(menu.restaurant.phone)}.</p>` : ''}`}
      ${deliveryMode === 'link' && menu.restaurant.doordash_store_url ? `<p class="ro-note"><a href="${esc(menu.restaurant.doordash_store_url)}" rel="noopener">Order delivery on DoorDash</a></p>` : ''}
      <nav class="ro-jump" aria-label="Menu categories">${pop.length ? '<a href="#ro-popular">Popular</a>' : ''}${cats.map((c) => `<a href="#${slug(c.name)}">${esc(c.name)}</a>`).join('')}</nav>
      ${pop.length ? `<section class="ro-cat" id="ro-popular"><h2>Popular</h2><div class="ro-items">${pop.map(card).join('')}</div></section>` : ''}
      ${cats.map((c) => `<section class="ro-cat" id="${slug(c.name)}"><h2>${esc(c.name)}</h2>
        ${c.note ? `<p class="ro-note">${esc(c.note)}</p>` : ''}${c.description ? `<p class="ro-note">${esc(c.description)}</p>` : ''}
        <div class="ro-items">${c.items.map(card).join('')}</div></section>`).join('')}
      <button class="ro-cartbtn" id="ro-open" type="button" hidden></button>`;
    root.querySelector('#ro-time')?.addEventListener('change', (e) => { pickup = e.target.value; render(); });
    root.querySelector('#ro-day')?.addEventListener('change', (e) => { pickup = slots.find((x) => dayKey(x) === e.target.value) || pickup; render(); });
    root.querySelector('#ro-notable')?.addEventListener('click', () => { tableLabel = null; try { sessionStorage.removeItem(`ro-table-${cfg.restaurant}`); } catch { /* fine */ } accepting = slots.length > 0; setMode('pickup'); });
    root.querySelectorAll('[name=ro-mode]').forEach((r) => r.addEventListener('change', () => setMode(r.value)));
    root.querySelector('#ro-open').addEventListener('click', openCart);
    root.querySelector('#ro-acct').addEventListener('click', () => openAccount());
    root.querySelectorAll('[data-item]').forEach((b) => b.addEventListener('click', () => openItem(b.dataset.item)));
    updateCartButton();
    watchJump();
  }

  function renderApps() {
    const cats = menu.categories; // the apps have their own hours, so show every section
    const buttons = apps.map((a) => `<a class="ro-appbtn" href="${esc(a.url)}" rel="noopener" target="_blank">Order on ${esc(a.name)}</a>`).join('');
    const plain = (i) => `<div class="ro-item ro-item-static">
      <span class="ro-item-t"><strong>${esc(i.name)}</strong><span>${esc(i.description)}</span><b>${fromPrice(i)}</b></span>
      ${i.image ? `<img src="${esc(i.image)}" alt="${esc(i.name)}" width="110" height="110" loading="lazy">` : ''}
    </div>`;
    root.innerHTML = `<section class="ro-apps" aria-label="Order online"><p><strong>Order pickup or delivery</strong></p><div class="ro-apps-row">${buttons}</div></section>
      <nav class="ro-jump" aria-label="Menu categories">${cats.map((c) => `<a href="#${slug(c.name)}">${esc(c.name)}</a>`).join('')}</nav>
      ${cats.map((c) => `<section class="ro-cat" id="${slug(c.name)}"><h2>${esc(c.name)}</h2>
        ${c.note ? `<p class="ro-note">${esc(c.note)}</p>` : ''}${c.description ? `<p class="ro-note">${esc(c.description)}</p>` : ''}
        <div class="ro-items">${c.items.map(plain).join('')}</div></section>`).join('')}`;
    watchJump();
  }

  const slug = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const canDeliver = () => ['drive', 'test', 'own'].includes(deliveryMode) && deliverySlots.length > 0;
  const modes = () => [['pickup', 'Pickup'], ...(canDeliver() ? [['delivery', 'Delivery']] : []), ...(cateringSlots.length ? [['catering', 'Catering']] : [])];
  const mode = () => (catering ? 'catering' : fulfillment);
  function setMode(m) {
    catering = m === 'catering';
    fulfillment = catering ? 'pickup' : m;
    slots = catering ? cateringSlots : m === 'delivery' ? deliverySlots : pickupSlotsList;
    const at = new Date(pickup).getTime();
    pickup = slots.find((s) => new Date(s).getTime() >= at) || slots[0] || null;
    render();
  }
  // Lunch and dinner versions share a name, so find the one on the menu at this time.
  function openByName(name) {
    for (const c of menu.categories) {
      if (!catOpen(c)) continue;
      const hit = c.items.find((i) => i.name === name);
      if (hit) return hit;
    }
    return null;
  }
  const pairsFor = (i) => (i.pairs || []).map((id) => items.get(id)?.item).filter(Boolean).map((p) => openByName(p.name)).filter(Boolean);
  const pairButton = (p) => `<button type="button" class="ro-pair" data-pair="${p.id}"><span>${esc(p.name)}</span><b>${fromPrice(p)}</b></button>`;
  // Adds a dish with no required choices straight away. A dish that needs choices opens on top of
  // the current screen; adding it or backing out returns the guest to where they were, with
  // nothing they had picked lost.
  function addPair(id, added, returnTo, returnLabel) {
    const { item } = items.get(id);
    if (item.groups.some((g) => g.min > 0)) { openItem(id, null, returnTo, returnLabel); return; }
    cart.push({ id, qty: 1, options: [], note: '' });
    store.set(cart); updateCartButton(); added();
  }

  const card = (i) => `<button class="ro-item" type="button" data-item="${i.id}">
      <span class="ro-item-t"><strong>${esc(i.name)}</strong><span>${esc(i.description)}</span><b>${fromPrice(i)}</b></span>
      ${i.image ? `<img src="${esc(i.image)}" alt="${esc(i.name)}" width="110" height="110" loading="lazy">` : ''}
    </button>`;

  function updateCartButton() {
    const b = root.querySelector('#ro-open');
    if (!b) return;
    const n = cart.reduce((s, l) => s + l.qty, 0);
    b.hidden = !n;
    b.textContent = `View cart (${n}) · ${money(cartTotal())}`;
  }

  // ----- item -----
  const dialog = document.createElement('dialog');
  dialog.className = 'ro-dialog';
  document.body.appendChild(dialog);
  // When a pairing is open on top of a dish (or the cart), closing it goes back there instead.
  let back = null;
  const close = () => { if (back) { const b = back; back = null; b(false); } else dialog.close(); };
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  dialog.addEventListener('cancel', (e) => { if (back) { e.preventDefault(); close(); } });

  const linePrice = (item, picked) => {
    let c = item.price_cents;
    const walk = (gs) => { for (const g of gs) for (const o of g.options) if (picked.has(o.id)) { c += o.price_cents; walk(o.groups || []); } };
    walk(item.groups);
    return c;
  };
  const optionNames = (item, ids) => {
    const set = new Set(ids), out = [];
    const walk = (gs) => { for (const g of gs) for (const o of g.options) if (set.has(o.id)) { out.push(o.name); walk(o.groups || []); } };
    walk(item.groups);
    return out;
  };
  const cartTotal = () => cart.reduce((s, l) => { const hit = items.get(l.id); return s + (hit ? linePrice(hit.item, new Set(l.options)) * l.qty : 0); }, 0);

  function openItem(id, editIndex, returnTo, returnLabel) {
    const { item } = items.get(id);
    back = returnTo ?? null;
    const old = editIndex != null ? cart[editIndex] : null;
    const picked = new Set(old ? old.options : []);
    let qty = old ? old.qty : 1;

    const groupHtml = (g) => {
      const radio = g.max === 1 && g.min === 1;
      const need = g.min > 0 ? (g.max === g.min ? `Choose ${g.min}` : `Choose ${g.min} to ${g.max ?? 'any'}`) : (g.max ? `Optional, up to ${g.max}` : 'Optional');
      return `<fieldset data-group="${g.id}"><legend>${esc(g.name)} <small>${need}</small></legend>
        ${g.options.map((o) => `<label class="ro-opt"><input type="${radio ? 'radio' : 'checkbox'}" name="g${g.id}" value="${o.id}"${picked.has(o.id) ? ' checked' : ''}>
          <span>${esc(o.name)}</span>${o.price_cents ? `<em>+${money(o.price_cents)}</em>` : ''}</label>${(o.groups || []).length && picked.has(o.id) ? o.groups.map(groupHtml).join('') : ''}`).join('')}
      </fieldset>`;
    };
    const missing = () => {
      const bad = [];
      const walk = (gs) => { for (const g of gs) {
        const n = g.options.filter((o) => picked.has(o.id));
        if (n.length < g.min) bad.push(g.name);
        n.forEach((o) => walk(o.groups || []));
      } };
      walk(item.groups);
      return bad;
    };
    const added = new Set();
    const pairs = pairsFor(item);
    const tags = [item.gluten_free && 'Gluten free', item.vegetarian && 'Vegetarian', item.allergens.length && `Contains: ${item.allergens.join(', ')}`].filter(Boolean).join(' · ');

    const draw = () => {
      dialog.innerHTML = `<form method="dialog" class="ro-sheet">
        <button class="ro-x" type="button" aria-label="${returnTo ? 'Back' : 'Close'}">×</button>
        ${returnTo ? `<button class="ro-back" type="button">← Back to ${esc(returnLabel || 'your order')}</button>` : ''}
        ${item.image ? `<img class="ro-hero" src="${esc(item.image)}" alt="${esc(item.name)}">` : ''}
        <h2>${esc(item.name)}</h2><p>${esc(item.description)}</p>${tags ? `<p class="ro-tags">${esc(tags)}</p>` : ''}
        ${item.groups.map(groupHtml).join('')}
        <label class="ro-field">Special instructions<textarea id="ro-note" rows="2" maxlength="200">${esc(noteText)}</textarea></label>
        ${!old && !returnTo && pairs.length ? `<section class="ro-pairs"><h3>Pairs well with</h3>${pairs.map((p) => added.has(p.id) ? `<button type="button" class="ro-pair" disabled><span>${esc(p.name)}</span><b>Added</b></button>` : pairButton(p)).join('')}</section>` : ''}
        <p class="ro-err" role="alert"></p>
        <div class="ro-foot"><div class="ro-qty"><button type="button" data-q="-1" aria-label="Fewer">−</button><span>${qty}</span><button type="button" data-q="1" aria-label="More">+</button></div>
        <button class="ro-add" type="button">${old ? 'Update' : 'Add to cart'} · ${money(linePrice(item, picked) * qty)}</button></div></form>`;
      dialog.querySelector('.ro-x').onclick = close;
      dialog.querySelector('.ro-back')?.addEventListener('click', close);
      dialog.querySelectorAll('[data-pair]').forEach((b) => {
        b.onclick = () => {
          noteDraft();
          const pid = b.dataset.pair;
          const markAdded = () => { added.add(pid); draw(); };
          // Come back to this dish exactly as the guest left it.
          addPair(pid, markAdded, (ok) => { back = returnTo ?? null; if (ok) added.add(pid); draw(); dialog.scrollTop = 0; if (!dialog.open) dialog.showModal(); }, item.name);
        };
      });
      dialog.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => { noteDraft(); qty = Math.max(1, Math.min(50, qty + +b.dataset.q)); draw(); }; });
      dialog.querySelectorAll('fieldset input').forEach((inp) => {
        inp.onchange = () => {
          noteDraft();
          const g = findGroup(item.groups, inp.closest('fieldset').dataset.group);
          if (g.max === 1 && inp.checked) g.options.forEach((o) => picked.delete(o.id));
          if (inp.checked) {
            if (g.max && g.options.filter((o) => picked.has(o.id)).length >= g.max) { inp.checked = false; return; }
            picked.add(inp.value);
          } else picked.delete(inp.value);
          draw();
        };
      });
      dialog.querySelector('.ro-add').onclick = () => {
        const bad = missing();
        if (bad.length) { dialog.querySelector('.ro-err').textContent = `Please choose: ${bad.join(', ')}`; return; }
        const line = { id, qty, options: [...picked], note: dialog.querySelector('#ro-note').value.trim() };
        if (old) cart[editIndex] = line; else cart.push(line);
        store.set(cart); updateCartButton();
        const b = back; back = null;
        if (b) b(true); else dialog.close();
      };
    };
    let noteText = old?.note ?? '';
    const noteDraft = () => { const n = dialog.querySelector('#ro-note'); if (n) noteText = n.value; };
    draw();
    dialog.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
  }
  // ----- guest accounts: mobile number (or email) + a 6-digit code, no passwords -----
  const SESSION = `ro-acct-${cfg.restaurant}`;
  let acct = null, acctToken = (() => { try { return localStorage.getItem(SESSION); } catch { return null; } })();
  const saveToken = (t) => { acctToken = t; try { t ? localStorage.setItem(SESSION, t) : localStorage.removeItem(SESSION); } catch { /* signed in for this visit */ } };
  async function loadAccount() {
    if (!acctToken) return;
    const r = await post({ action: 'acct_me', session: acctToken }).catch(() => null);
    if (r?.ok) setAccount(r.profile); else if (r?.signed_out) saveToken(null);
    if (acct) await loadExtras();
  }
  async function loadExtras() {
    const x = await rpc('guest_extras', { p_slug: cfg.restaurant, p_session: acctToken });
    if (x) { acct.birth_month = x.birth_month; acct.birth_day = x.birth_day; }
    // Empty cart on this device: bring back the one saved on the account.
    if (!cart.length && Array.isArray(x?.cart)) { cart = x.cart.filter((l) => items.has(l.id)); try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch { /* fine */ } }
  }
  function setAccount(p) {
    if (p && acct) { p.birth_month ??= acct.birth_month; p.birth_day ??= acct.birth_day; }
    acct = p;
    if (!p) return;
    // Fill checkout from the account (what the guest already typed wins).
    const nice = (ph) => ph.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
    for (const k of ['first_name', 'last_name', 'phone', 'email']) if (!cartDraft[k] && p[k]) cartDraft[k] = k === 'phone' ? nice(p[k]) : p[k];
    cartDraft.sms_updates = cartDraft.sms_updates || p.sms_updates;
  }
  const accountBack = { fn: null };
  // Opens the account sheet. done() runs after a successful sign-in (e.g. back to the cart).
  function openAccount(done, login) {
    back = null;
    accountBack.fn = done || null;
    if (acct) return accountView();
    signInView(login || {});
  }
  function signInView(prefill, step) {
    const byEmail = !!prefill.byEmail;
    dialog.innerHTML = `<div class="ro-sheet ro-acct"><button class="ro-x" type="button" aria-label="Close">×</button>
      <h2>${step ? 'Enter your code' : 'Sign in or create an account'}</h2>
      ${step ? `<p>We sent a 6-digit code to <strong>${esc(prefill.phone || prefill.email)}</strong>.</p>${prefill.test_code ? `<p class="ro-test">Test mode: your code is <strong>${esc(prefill.test_code)}</strong></p>` : ''}
        <form id="ro-code" novalidate><label class="ro-field">Code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></label>
        <p class="ro-err" role="alert"></p><button class="ro-add" type="submit">Sign in</button>
        <button type="button" class="ro-apply" id="ro-again">Send a new code</button></form>`
      : `<p>Save your info, see past orders and reorder in one tap. No password needed.</p>
        <form id="ro-login" novalidate>${byEmail
          ? `<label class="ro-field">Email<input name="email" type="email" autocomplete="email" required value="${esc(prefill.email || cartDraft.email || '')}"></label>`
          : `<label class="ro-field">Mobile phone<input name="phone" type="tel" autocomplete="tel" required value="${esc(prefill.phone || cartDraft.phone || '')}"></label>`}
        <p class="ro-err" role="alert"></p><button class="ro-add" type="submit">${byEmail ? 'Email me a code' : 'Text me a code'}</button>
        <button type="button" class="ro-apply" id="ro-switch">${byEmail ? 'Use my phone number instead' : 'Use my email instead'}</button>
        ${byEmail ? '' : '<p class="ro-note">We\'ll text a one-time code. Msg &amp; data rates may apply.</p>'}</form>`}</div>`;
    dialog.querySelector('.ro-x').onclick = close;
    const err = dialog.querySelector('.ro-err');
    const send = async (who) => {
      const r = await post({ action: 'acct_start', ...who }).catch(() => null);
      if (r?.ok) return signInView({ ...who, byEmail: !!who.email, test_code: r.test_code }, 'code');
      if (r?.use_email) return signInView({ byEmail: true, email: cartDraft.email }, null), (dialog.querySelector('.ro-err').textContent = r.error);
      err.textContent = r?.error || 'Something went wrong. Please try again.';
    };
    if (!step) {
      dialog.querySelector('#ro-switch').onclick = () => signInView({ byEmail: !byEmail });
      dialog.querySelector('#ro-login').onsubmit = async (e) => {
        e.preventDefault();
        const v = (e.target.elements.phone || e.target.elements.email).value.trim();
        e.target.querySelector('.ro-add').disabled = true;
        await send(byEmail ? { email: v } : { phone: v });
        const b = dialog.querySelector('#ro-login .ro-add'); if (b) b.disabled = false;
      };
    } else {
      const who = prefill.email ? { email: prefill.email } : { phone: prefill.phone };
      dialog.querySelector('#ro-again').onclick = () => send(who);
      const f = dialog.querySelector('#ro-code');
      f.elements.code.focus();
      f.onsubmit = async (e) => {
        e.preventDefault();
        f.querySelector('.ro-add').disabled = true;
        const r = await post({ action: 'acct_verify', ...who, code: f.elements.code.value, attribution: window.HRA ? window.HRA.get() : undefined }).catch(() => null);
        f.querySelector('.ro-add').disabled = false;
        if (!r?.ok) { err.textContent = r?.error || 'Something went wrong. Please try again.'; return; }
        saveToken(r.session); setAccount(r.profile); await loadExtras(); syncCart(); render(); updateCartButton();
        if (accountBack.fn) { const fn = accountBack.fn; accountBack.fn = null; fn(); } else accountView(r.created ? 'Your account is ready.' : '');
      };
    }
    if (!dialog.open) dialog.showModal();
  }
  function accountView(msg) {
    const p = acct, rw = p.rewards, when = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    dialog.innerHTML = `<div class="ro-sheet ro-acct"><button class="ro-x" type="button" aria-label="Close">×</button><h2>Your account</h2>
      ${msg ? `<p class="ro-ok" role="status">${esc(msg)}</p>` : ''}
      ${rw ? `<section class="ro-acct-box"><h3>Rewards</h3><p><strong>${rw.points}</strong> points. ${rw.points >= rw.redeem_points ? `You have a ${money(rw.redeem_cents)} reward ready to use at checkout.` : `${rw.redeem_points - rw.points} more for a ${money(rw.redeem_cents)} reward.`}</p></section>` : ''}
      <section class="ro-acct-box"><h3>Past orders</h3>${p.orders.length ? `<ul class="ro-past">${p.orders.map((o) => `<li><div><strong>${esc(when(o.created_at))}</strong> · ${money(o.total_cents)}<span>${esc(o.items.map((i) => `${i.qty} × ${i.name}`).join(', '))}</span></div><button type="button" class="ro-apply" data-again="${esc(o.token)}">Order again</button></li>`).join('')}</ul>` : '<p>Your orders will show up here.</p>'}</section>
      <form id="ro-prof" class="ro-acct-box" novalidate><h3>Your details</h3>
        <div class="ro-two"><label class="ro-field">First name<input name="first_name" autocomplete="given-name" value="${esc(p.first_name)}"></label>
        <label class="ro-field">Last name<input name="last_name" autocomplete="family-name" value="${esc(p.last_name)}"></label></div>
        ${p.phone ? `<p class="ro-note">Mobile: ${esc(p.phone.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3'))}</p>` : ''}
        <label class="ro-field">Email<input name="email" type="email" autocomplete="email" value="${esc(p.email)}"></label>
        <div class="ro-two"><label class="ro-field">Birthday month<select name="bm"><option value="">-</option>${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m, i) => `<option value="${i + 1}"${p.birth_month === i + 1 ? ' selected' : ''}>${m}</option>`).join('')}</select></label>
        <label class="ro-field">Day<input name="bd" type="number" min="1" max="31" inputmode="numeric" value="${p.birth_day || ''}"></label></div>
        <p class="ro-note">Add your birthday for a treat from us.</p>
        <fieldset class="ro-consent"><legend class="ro-sr">Updates and offers</legend>
          ${p.phone ? `<label class="ro-consent-opt"><input type="checkbox" name="sms_updates"${p.sms_updates ? ' checked' : ''}> Text me when my order is ready</label>
          <label class="ro-consent-opt"><input type="checkbox" name="sms_marketing"${p.sms_marketing ? ' checked' : ''}> Text me deals and rewards news from ${esc(menu.restaurant.name)}. Up to 4 msgs/month. Msg &amp; data rates may apply. Reply STOP to opt out, HELP for help.</label>` : ''}
          <label class="ro-consent-opt"><input type="checkbox" name="email_marketing"${p.email_marketing ? ' checked' : ''}> Email me specials and rewards news. Unsubscribe anytime.</label></fieldset>
        ${p.addresses.length ? `<h3>Saved addresses</h3><ul class="ro-past">${p.addresses.map((a, n) => `<li><div>${esc(`${a.street}${a.unit ? ` ${a.unit}` : ''}, ${a.city} ${a.zip}`)}</div><button type="button" class="ro-apply" data-deladdr="${n}">Remove</button></li>`).join('')}</ul>` : ''}
        <p class="ro-err" role="alert"></p><button class="ro-add" type="submit">Save</button></form>
      <button type="button" class="ro-apply" id="ro-out">Sign out</button></div>`;
    dialog.querySelector('.ro-x').onclick = close;
    const save = async (profile, note) => {
      const r = await post({ action: 'acct_update', session: acctToken, profile }).catch(() => null);
      if (r?.signed_out) { saveToken(null); acct = null; render(); return signInView({}); }
      if (!r?.ok) { dialog.querySelector('#ro-prof .ro-err').textContent = r?.error || 'That did not save.'; return; }
      setAccount(r.profile); render(); accountView(note);
    };
    dialog.querySelector('#ro-prof').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target.elements, bm = +f.bm.value || null, bd = +f.bd.value || null;
      if ((bm || bd) && !(bm && bd >= 1 && bd <= 31)) { dialog.querySelector('#ro-prof .ro-err').textContent = 'Pick the month and day of your birthday.'; return; }
      if (bm !== (p.birth_month || null) || bd !== (p.birth_day || null)) {
        await rpc('guest_birthday', { p_slug: cfg.restaurant, p_session: acctToken, p_month: bm, p_day: bd });
        acct.birth_month = bm; acct.birth_day = bd;
      }
      save({ first_name: f.first_name.value, last_name: f.last_name.value, email: f.email.value, email_marketing: f.email_marketing.checked, ...(f.sms_updates ? { sms_updates: f.sms_updates.checked, sms_marketing: f.sms_marketing.checked } : {}) }, 'Saved.');
    };
    dialog.querySelectorAll('[data-deladdr]').forEach((b) => { b.onclick = () => save({ addresses: p.addresses.filter((_, n) => n !== +b.dataset.deladdr) }, 'Address removed.'); });
    dialog.querySelectorAll('[data-again]').forEach((b) => { b.onclick = async () => { b.disabled = true; await reorder(b.dataset.again); if (!cart.length) b.disabled = false; }; });
    dialog.querySelector('#ro-out').onclick = async () => {
      await post({ action: 'acct_signout', session: acctToken }).catch(() => null);
      saveToken(null); acct = null; render(); close();
    };
    if (!dialog.open) dialog.showModal();
  }

  const findGroup = (gs, id) => { for (const g of gs) { if (g.id === id) return g; for (const o of g.options) { const f = findGroup(o.groups || [], id); if (f) return f; } } return null; };

  // ----- cart and checkout -----
  function openCart() {
    back = null;
    const draft = cartDraft;
    const sub = cartTotal();
    const pct = [0, 15, 18, 20];
    const inCart = new Set(cart.map((l) => items.get(l.id).item.name));
    const extras = [...new Map(cart.flatMap((l) => pairsFor(items.get(l.id).item)).filter((p) => !inCart.has(p.name)).map((p) => [p.name, p])).values()].slice(0, 3);
    dialog.innerHTML = `<div class="ro-sheet"><button class="ro-x" type="button" aria-label="Close">×</button><h2>Your order</h2>
      <ul class="ro-lines">${cart.map((l, n) => {
        const { item } = items.get(l.id);
        const open = catOpen(items.get(l.id).category);
        return `<li><div><strong>${l.qty} × ${esc(item.name)}</strong> <span>${esc(optionNames(item, l.options).join(', '))}</span>${l.note ? `<span>${esc(l.note)}</span>` : ''}
          ${open ? '' : '<span class="ro-err">Not available at this pickup time</span>'}
          <button type="button" data-edit="${n}">Edit</button><button type="button" data-del="${n}">Remove</button></div><b>${money(linePrice(item, new Set(l.options)) * l.qty)}</b></li>`;
      }).join('')}</ul>
      ${extras.length ? `<section class="ro-pairs"><h3>Add to your order</h3>${extras.map(pairButton).join('')}</section>` : ''}
      <p class="ro-when">${tableLabel ? `Table <strong>${esc(tableLabel)}</strong> · we'll bring it out when it's ready` : `${catering ? 'Catering pickup' : fulfillment === 'delivery' ? 'Delivery' : 'Pickup'}: <strong>${esc(slotText(pickup))}</strong>`}</p>
      <form id="ro-pay" novalidate>
        ${acct ? `<p class="ro-signed">Signed in as ${esc([acct.first_name, acct.last_name].filter(Boolean).join(' ') || acct.phone || acct.email)}. <button type="button" class="ro-link" id="ro-acct2">Your account</button></p>`
          : '<p class="ro-signed"><button type="button" class="ro-link" id="ro-acct2">Sign in</button> for faster checkout and your past orders.</p>'}
        ${acct?.rewards && acct.rewards.points >= acct.rewards.redeem_points && !draft.rewards_code ? `<p class="ro-signed">You have a ${money(acct.rewards.redeem_cents)} reward. <button type="button" class="ro-link" id="ro-userw">Use it</button></p>` : ''}
        <div class="ro-two"><label class="ro-field">First name<input name="first_name" autocomplete="given-name" required value="${esc(draft.first_name)}"></label>
        <label class="ro-field">Last name<input name="last_name" autocomplete="family-name" required value="${esc(draft.last_name)}"></label></div>
        <label class="ro-field">Mobile phone<input name="phone" type="tel" autocomplete="tel" required value="${esc(draft.phone)}"></label>
        <label class="ro-field">Email for your receipt<input name="email" type="email" autocomplete="email" required value="${esc(draft.email)}"></label>
        ${fulfillment === 'delivery' ? `<fieldset class="ro-address"><legend>Delivery address</legend>${deliveryMode === 'own' && (menu.restaurant.own_delivery_zips || []).length ? `<p class="ro-note">We deliver to ZIP code${menu.restaurant.own_delivery_zips.length > 1 ? 's' : ''} ${esc(menu.restaurant.own_delivery_zips.map((z) => z.zip).join(', '))}.</p>` : ''}
          ${acct?.addresses?.length ? `<label class="ro-field">Saved address<select id="ro-saved"><option value="">Choose one</option>${acct.addresses.map((a, n) => `<option value="${n}">${esc(`${a.street}${a.unit ? ` ${a.unit}` : ''}, ${a.city}`)}</option>`).join('')}</select></label>` : ''}
          <label class="ro-field">Street address<input name="street" autocomplete="address-line1" required value="${esc(draft.street)}"></label>
          <label class="ro-field">Apartment or unit<input name="unit" autocomplete="address-line2" value="${esc(draft.unit)}"></label>
          <div class="ro-two"><label class="ro-field">City<input name="city" autocomplete="address-level2" required value="${esc(draft.city)}"></label>
          <label class="ro-field">ZIP code<input name="zip" autocomplete="postal-code" inputmode="numeric" maxlength="5" required value="${esc(draft.zip)}"></label></div>
          <label class="ro-field">Driver instructions<input name="instructions" maxlength="200" value="${esc(draft.instructions)}"></label>
          <button type="button" class="ro-apply" id="ro-fee">Get delivery fee</button></fieldset>` : ''}
        <label class="ro-field">Order note<input name="note" maxlength="300" value="${esc(draft.note)}"></label>
        <details class="ro-credits"${draft.gift_code || draft.rewards_code || draft.promo_code ? ' open' : ''}><summary>Promo, gift card or rewards code</summary>
          <label class="ro-field">Promo code<input name="promo_code" autocomplete="off" value="${esc(draft.promo_code)}"></label>
          <label class="ro-field">Gift card code<input name="gift_code" autocomplete="off" value="${esc(draft.gift_code)}"></label>
          <label class="ro-field">Rewards code<input name="rewards_code" autocomplete="off" value="${esc(draft.rewards_code)}"></label>
          <button type="button" class="ro-apply" id="ro-apply">Apply</button></details>
        <fieldset class="ro-consent"><legend class="ro-sr">Updates and offers</legend>
          <label class="ro-consent-opt"><input type="checkbox" name="sms_updates"${draft.sms_updates ? ' checked' : ''}> Text me when my order is ready</label>
          <label class="ro-consent-opt"><input type="checkbox" name="sms_marketing"${draft.sms_marketing ? ' checked' : ''}> Text me deals and rewards news from ${esc(menu.restaurant.name)}. Up to 4 msgs/month. Msg &amp; data rates may apply. Reply STOP to opt out, HELP for help. Not required to order.</label>
          <label class="ro-consent-opt"><input type="checkbox" name="email_marketing"${draft.email_marketing === false ? '' : ' checked'}> Email me specials and rewards news. Unsubscribe anytime.</label>
          <label class="ro-consent-opt"><input type="checkbox" name="remember"${draft.remember === false ? '' : ' checked'}> Remember my name, phone and email on this device</label></fieldset>
        <fieldset class="ro-tip"><legend>Tip</legend>${pct.map((p) => `<button type="button" data-tip="${p}"${tipPct === p ? ' aria-pressed="true"' : ''}>${p ? `${p}%` : 'None'}</button>`).join('')}</fieldset>
        <dl class="ro-sum" id="ro-sum"><dt>Subtotal</dt><dd>${money(sub)}</dd></dl>
        <p class="ro-err" role="alert"></p>
        <button class="ro-add" type="submit">${menu.restaurant.test_mode ? 'Place test order' : 'Continue to payment'}</button>
      </form></div>`;
    dialog.querySelector('.ro-x').onclick = close;
    const keep = () => { const f = dialog.querySelector('#ro-pay'); cartDraft = { ...Object.fromEntries(new FormData(f).entries()), sms_updates: f.elements.sms_updates.checked, sms_marketing: f.elements.sms_marketing.checked, email_marketing: f.elements.email_marketing.checked, remember: f.elements.remember.checked }; };
    dialog.querySelectorAll('[data-del]').forEach((b) => { b.onclick = () => { keep(); cart.splice(+b.dataset.del, 1); store.set(cart); updateCartButton(); cart.length ? openCart() : close(); }; });
    dialog.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => { keep(); close(); openItem(cart[+b.dataset.edit].id, +b.dataset.edit); }; });
    dialog.querySelectorAll('[data-tip]').forEach((b) => { b.onclick = () => { keep(); tipPct = +b.dataset.tip; tip = Math.round(cartTotal() * tipPct / 100); openCart(); }; });
    dialog.querySelector('#ro-apply').onclick = () => { keep(); refreshTotals(); };
    dialog.querySelector('#ro-acct2').onclick = () => { keep(); openAccount(acct ? null : openCart); };
    dialog.querySelector('#ro-userw')?.addEventListener('click', () => { keep(); cartDraft.rewards_code = acct.rewards.code; if (acct.phone) cartDraft.phone = acct.phone.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3'); openCart(); });
    dialog.querySelector('#ro-saved')?.addEventListener('change', (e) => { const a = acct.addresses[+e.target.value]; if (!a) return; keep(); Object.assign(cartDraft, { street: a.street, unit: a.unit || '', city: a.city, zip: a.zip, instructions: a.instructions || '' }); openCart(); });
    dialog.querySelector('#ro-fee')?.addEventListener('click', () => { keep(); refreshTotals(); });
    dialog.querySelectorAll('.ro-pairs [data-pair]').forEach((b) => { b.onclick = () => { keep(); addPair(b.dataset.pair, openCart, () => openCart(), 'your order'); }; });
    dialog.querySelector('#ro-pay').addEventListener('submit', submit);
    if (!dialog.open) dialog.showModal();
    refreshTotals();
  }
  let cartDraft = { first_name: '', last_name: '', phone: '', email: '', note: '', gift_code: '', rewards_code: '', promo_code: '', street: '', unit: '', city: '', zip: '', instructions: '', ...(savedGuest() || {}) };
  const addressFrom = (val) => ({ street: val('street'), unit: val('unit'), city: val('city'), zip: val('zip'), instructions: val('instructions') });

  async function refreshTotals() {
    tip = Math.round(cartTotal() * tipPct / 100);
    const form = dialog.querySelector('#ro-pay');
    const val = (n) => form?.elements[n]?.value.trim() || undefined;
    const haveAddress = fulfillment === 'delivery' && val('street') && val('city') && val('zip');
    const r = await post({ action: 'quote', pickup_at: pickup, tip_cents: tip, items: cart, phone: val('phone'), gift_code: val('gift_code'), rewards_code: val('rewards_code'), promo_code: val('promo_code'), ...(haveAddress ? { fulfillment, address: addressFrom(val) } : {}) }).catch(() => null);
    const box = dialog.querySelector('#ro-sum');
    if (!box) return;
    const msg = dialog.querySelector('#ro-pay .ro-err');
    if (!r?.ok) { msg.textContent = r?.error || 'Could not price your order.'; return; }
    msg.textContent = '';
    box.innerHTML = `<dt>Subtotal</dt><dd>${money(r.subtotal_cents)}</dd>${r.discount_cents - (r.promo_cents || 0) ? `<dt>Rewards</dt><dd>−${money(r.discount_cents - (r.promo_cents || 0))}</dd>` : ''}${r.promo_cents ? `<dt>Promo ${esc(r.promo_code || '')}</dt><dd>−${money(r.promo_cents)}</dd>` : ''}${r.guest_fee_cents ? `<dt>Service fee</dt><dd>${money(r.guest_fee_cents)}</dd>` : ''}${r.delivery_fee_cents ? `<dt>Delivery</dt><dd>${money(r.delivery_fee_cents)}</dd>` : ''}
      <dt>Tax</dt><dd>${money(r.tax_cents)}</dd>${r.tip_cents ? `<dt>Tip</dt><dd>${money(r.tip_cents)}</dd>` : ''}<dt class="ro-total">Total</dt><dd class="ro-total">${money(r.total_cents)}</dd>${r.gift_applied_cents ? `<dt>Gift card</dt><dd>−${money(r.gift_applied_cents)}</dd><dt class="ro-total">Amount due</dt><dd class="ro-total">${money(r.amount_due_cents)}</dd>` : ''}`;
  }

  // Some card processors (Authorize.net) take the guest to their page with a form POST instead of a link.
  const leave = (r, fallback) => {
    if (!r.post) { location.href = r.redirect || fallback; return; }
    const f = document.createElement('form');
    f.method = 'POST'; f.action = r.post.url;
    for (const [k, v] of Object.entries(r.post.fields || {})) { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; f.append(i); }
    document.body.append(f); f.submit();
  };

  async function submit(e) {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.ro-err'), btn = f.querySelector('.ro-add');
    const guest = Object.fromEntries(new FormData(f).entries());
    err.textContent = '';
    btn.disabled = true;
    const { gift_code, rewards_code, promo_code } = guest;
    const val = (n) => String(guest[n] ?? '').trim();
    const consent = { sms_updates: f.elements.sms_updates.checked, sms_marketing: f.elements.sms_marketing.checked, email_marketing: f.elements.email_marketing.checked };
    try { if (f.elements.remember.checked) localStorage.setItem(GUEST, JSON.stringify({ first_name: val('first_name'), last_name: val('last_name'), phone: val('phone'), email: val('email') })); else localStorage.removeItem(GUEST); } catch { /* not saved on this device */ }
    for (const k of ['sms_updates', 'sms_marketing', 'email_marketing', 'remember', 'promo_code']) delete guest[k];
    const r = await post({ action: 'checkout', pickup_at: pickup, tip_cents: tip, items: cart, guest, gift_code, rewards_code, promo_code, consent, fulfillment, table: tableLabel || undefined, catering: catering || undefined, address: fulfillment === 'delivery' ? addressFrom(val) : undefined, session: acctToken || undefined, return_url: location.origin, attribution: window.HRA ? window.HRA.get() : undefined }).catch(() => null);
    if (!r?.ok) { err.textContent = r?.error || 'Something went wrong. Please try again or call us.'; btn.disabled = false; return; }
    cart = []; store.set(cart);
    if (r.test) location.href = `/order/?t=${r.token}`; else leave(r, `/order/?t=${r.token}`);
  }

  start();
})();
