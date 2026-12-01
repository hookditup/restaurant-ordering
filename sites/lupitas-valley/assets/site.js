(function () {
  // Where guests come from (orders, bookings and sign-ups send it). See assets/ordering/track.js.
  if (!document.querySelector('script[src$="/track.js"]')) {
    var tr = document.createElement('script'); tr.src = '/assets/ordering/track.js'; document.head.appendChild(tr);
  }
  var cfg = window.LV || {};
  var PHONE = '(435) 654-3465';
  var HOURS = { 0: null, 1: ['10:30 AM', '9:00 PM'], 2: ['10:30 AM', '9:00 PM'], 3: ['10:30 AM', '9:00 PM'], 4: ['10:30 AM', '9:00 PM'], 5: ['10:30 AM', '10:00 PM'], 6: ['10:30 AM', '10:00 PM'] };

  // Today's hours, in restaurant time
  var dayName = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', weekday: 'short' }).format(new Date());
  var dayIdx = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(dayName);
  var h = HOURS[dayIdx];
  document.querySelectorAll('[data-today]').forEach(function (el) {
    el.textContent = h ? 'Today: ' + h[0] + ' - ' + h[1] : 'Closed today';
  });

  // Order buttons. When ordering goes through delivery apps (RO.apps), each one opens a chooser.
  var apps = (window.RO && window.RO.apps) || [];
  if (apps.length) {
    var pick = document.createElement('dialog');
    pick.className = 'apps-pick';
    pick.setAttribute('aria-labelledby', 'apps-pick-h');
    pick.innerHTML = '<h2 id="apps-pick-h">Order pickup or delivery</h2><p>Choose your app:</p><div class="apps-row"></div><button type="button" class="btn ghost sm" data-close>Close</button>';
    apps.forEach(function (x) {
      var a = document.createElement('a');
      a.className = 'btn'; a.href = x.url; a.rel = 'noopener'; a.target = '_blank'; a.textContent = x.name;
      pick.querySelector('.apps-row').appendChild(a);
    });
    pick.querySelector('[data-close]').addEventListener('click', function () { pick.close(); });
    pick.addEventListener('click', function (ev) { if (ev.target === pick) pick.close(); });
    document.body.appendChild(pick);
    var openPick = function (ev) { if (pick.showModal) { ev.preventDefault(); pick.showModal(); } };
    document.querySelectorAll('[data-order]').forEach(function (a) {
      a.href = apps[0].url;
      a.firstChild.textContent = 'Order now ';
      a.addEventListener('click', openPick);
    });
    var obar = document.querySelector('[data-order-bar]');
    if (obar) { obar.href = apps[0].url; obar.textContent = 'Order'; obar.addEventListener('click', openPick); }
    window.LVOrderApps = function () { if (pick.showModal) pick.showModal(); };
  } else if (cfg.orderUrl) {
    document.querySelectorAll('[data-order]').forEach(function (a) {
      a.href = cfg.orderUrl;
      a.firstChild.textContent = 'Order online ';
    });
    var bar = document.querySelector('[data-order-bar]');
    if (bar) { bar.href = cfg.orderUrl; bar.textContent = 'Order'; }
  }
  // Review button
  if (cfg.reviewUrl) document.querySelectorAll('[data-review]').forEach(function (a) { a.href = cfg.reviewUrl; });

  // Close open header menus on outside click
  document.addEventListener('click', function (ev) {
    document.querySelectorAll('.more[open],.mob[open]').forEach(function (d) { if (!d.contains(ev.target)) d.removeAttribute('open'); });
  });

  // Reservation time slots follow the hours for the chosen day
  var dateEl = document.getElementById('f-date'), timeEl = document.getElementById('f-time');
  if (dateEl && timeEl) {
    var now = new Date();
    dateEl.min = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver' }).format(now);
    var lastHalfHour = function (d) { return d === 5 || d === 6 ? 21.5 : 20.5; };
    var label = function (t) {
      var hr = Math.floor(t), m = t % 1 ? '30' : '00', ap = hr >= 12 ? 'PM' : 'AM', h12 = hr > 12 ? hr - 12 : hr;
      return h12 + ':' + m + ' ' + ap;
    };
    var fill = function (d) {
      timeEl.innerHTML = '<option value="">Select</option>';
      for (var t = 11; t <= lastHalfHour(d); t += 0.5) {
        var o = document.createElement('option'); o.textContent = label(t); timeEl.appendChild(o);
      }
    };
    fill(1);
    dateEl.addEventListener('change', function () {
      if (!dateEl.value) return;
      var p = dateEl.value.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]).getDay();
      if (d === 0) {
        dateEl.setCustomValidity('We are closed on Sundays. Please pick another day.');
        dateEl.reportValidity();
      } else { dateEl.setCustomValidity(''); fill(d); }
    });
  }

  // Highlight the section in view on the jump bar
  if (document.querySelector('.jump')) (function (selector) {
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
  })('.jump')();

  // Pause button for anything that moves on its own (WCAG 2.2.2)
  var moveBtn = function (label, after, onToggle, cls) {
    var b = document.createElement('button'), off = false;
    var icon = function () {
      b.innerHTML = '<svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="' + (off ? 'M4 2.5v11l9-5.5z' : 'M3.5 2.5h3.2v11H3.5zM9.3 2.5h3.2v11H9.3z') + '"/></svg>';
      b.setAttribute('aria-label', (off ? 'Play ' : 'Pause ') + label);
    };
    b.type = 'button'; b.className = 'move-btn' + (cls || ''); icon();
    b.addEventListener('click', function () { off = !off; icon(); onToggle(off); });
    after(b);
  };
  var heroVideo = document.querySelector('.hero video');
  if (heroVideo && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    moveBtn('background video', function (b) { heroVideo.parentNode.appendChild(b); }, function (off) { if (off) heroVideo.pause(); else heroVideo.play(); }, ' hero-btn');
  }

  // Auto-scrolling rows. Guests can swipe them. They stop on keyboard focus, briefly after a touch, or with Pause.
  document.querySelectorAll('[data-scroller]').forEach(function (box) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !window.requestAnimationFrame) return;
    var track = box.querySelector('.scroller-track'), items = [].slice.call(track.children);
    [1, 2].forEach(function () {
      items.forEach(function (el) {
        var c = el.cloneNode(true);
        c.setAttribute('aria-hidden', 'true');
        track.appendChild(c);
      });
    });
    var speed = +box.getAttribute('data-scroller'), pos = 0, last = 0, held = 0, paused = false, seen = true;
    var hold = function () { held = Date.now() + 2500; };
    var user = false, over = false;
    moveBtn(box.getAttribute('aria-label'), function (b) { box.parentNode.insertBefore(b, box.nextSibling); }, function (off) { user = off; paused = user || over; });
    var stop = function () { over = true; paused = true; }, go = function () { over = false; paused = user; };
    box.addEventListener('focusin', stop); box.addEventListener('focusout', go);
    ['touchstart', 'touchmove', 'wheel'].forEach(function (ev) { box.addEventListener(ev, hold, { passive: true }); });
    if (window.IntersectionObserver) new IntersectionObserver(function (e) { seen = e[0].isIntersecting; }).observe(box);
    var step = function (t) {
      var gap = Math.min(t - last, 100); last = t;
      var setWidth = track.children[items.length].offsetLeft - track.children[0].offsetLeft;
      if (paused || !seen || document.hidden || Date.now() < held) {
        pos = box.scrollLeft;
      } else {
        pos += speed * gap / 1000;
        if (pos >= setWidth) pos -= setWidth;
        box.scrollLeft = pos;
      }
      if (box.scrollLeft >= setWidth * 2) { box.scrollLeft -= setWidth; pos = box.scrollLeft; }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  // Home and tag pages start from saved text, then update from the live menu.
  // If the live menu can't load, guests still see the saved version.
  var feats = document.querySelector('.feats'), cards = document.querySelectorAll('.item[data-item]');
  if (window.RO && (feats || cards.length)) {
    var clean = function (t) { var d = document.createElement('div'); d.textContent = t == null ? '' : t; return d.innerHTML.replace(/"/g, '&quot;'); };
    var slug = function (n) { return n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };
    var fromPrice = function (i) {
      var min = i.price_cents, more = false;
      i.groups.forEach(function (g) {
        var p = g.options.map(function (o) { return o.price_cents; });
        if (g.min > 0 && p.length) { var low = Math.min.apply(null, p); min += low; if (Math.max.apply(null, p) > low) more = true; }
      });
      return '$' + (min / 100).toFixed(2) + (more ? '+' : '');
    };
    fetch(RO.url + '/rest/v1/rpc/get_menu', { method: 'POST', headers: { apikey: RO.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_slug: RO.restaurant }) })
      .then(function (r) { if (!r.ok) throw new Error('menu'); return r.json(); })
      .then(function (m) {
        var byExt = {}, byName = {};
        m.categories.forEach(function (c) {
          c.items.forEach(function (i) {
            byExt[i.ext] = i;
            if (!byName[i.name] || (!byName[i.name].item.image && i.image)) byName[i.name] = { item: i, cat: c.name };
          });
        });
        if (feats && m.popular.length) {
          feats.innerHTML = m.popular.filter(function (n) { return byName[n]; }).map(function (n) {
            var h = byName[n], i = h.item;
            return '<a class="feat" href="/menu#' + slug(h.cat) + '">' + (i.image ? '<img src="' + clean(i.image) + '" alt="" width="400" height="300" loading="lazy" decoding="async">' : '<i class="feat-noimg"></i>') + '<span>' + clean(i.name) + '</span></a>';
          }).join('');
        }
        cards.forEach(function (card) {
          var i = byExt[card.getAttribute('data-item')];
          if (!i) { card.remove(); return; } // sold out
          card.querySelector('h3').textContent = i.name;
          card.querySelector('p').textContent = i.description || '';
          card.querySelector('.price').textContent = fromPrice(i);
          var pic = card.querySelector('img');
          if (i.image) {
            if (!pic) { pic = document.createElement('img'); pic.width = 400; pic.height = 300; pic.loading = 'lazy'; card.appendChild(pic); card.classList.remove('noimg'); }
            if (pic.getAttribute('src') !== i.image) pic.src = i.image;
            pic.alt = i.name;
          } else if (pic) { pic.remove(); card.classList.add('noimg'); }
        });
      })
      .catch(function () { /* the saved version stays on the page */ });
  }

  // Forms
  document.querySelectorAll('form[data-form]').forEach(function (f) {
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var msg = f.querySelector('.form-msg');
      msg.className = 'form-msg';
      if (!f.checkValidity()) { f.reportValidity(); return; }
      var data = {};
      new FormData(f).forEach(function (v, k) { data[k] = v; });
      if (data.website) return; // honeypot
      delete data.website;
      var kind = f.getAttribute('data-form');
      var ro = window.RO;
      if (!ro) {
        msg.textContent = 'This form is not available yet. Please call us at ' + PHONE + '.';
        msg.className = 'form-msg err';
        return;
      }
      var btn = f.querySelector('button[type=submit]');
      btn.disabled = true;
      fetch(ro.url + '/functions/v1/ordering', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'form', restaurant: ro.restaurant, form: kind, page: location.pathname, data: data, attribution: window.HRA ? window.HRA.get() : undefined }) })
        .then(function (r) { return r.json(); })
        .then(function (r) {
          if (!r.ok) { msg.textContent = r.error || 'Something went wrong. Please call us at ' + PHONE + '.'; msg.className = 'form-msg err'; return; }
          f.reset();
          msg.textContent = r.member ? 'Welcome! Your rewards code is ' + r.member.code + '. Save it to use your points.'
            : r.existing ? 'You are already a member. Ask us for your rewards code next time you visit.'
            : "Request Sent! We'll be in touch soon.";
          msg.className = 'form-msg ok';
        })
        .catch(function () {
          msg.textContent = 'Something went wrong. Please call us at ' + PHONE + '.';
          msg.className = 'form-msg err';
        })
        .finally(function () { btn.disabled = false; });
    });
  });
})();

/* Banner, specials and special hours from the admin's Website tab. Cached for 5 minutes per visitor. */
(function () {
  var ro = window.RO;
  if (!ro || /^\/(kitchen|admin)(\/|$)/.test(location.pathname)) return;
  var KEY = 'lv-site-info', box = document.getElementById('main');
  var clean = function (t) { var d = document.createElement('div'); d.textContent = t == null ? '' : t; return d.innerHTML; };
  var safeUrl = function (u) { return /^(https:\/\/|\/(?!\/))/.test(u || '') ? u.replace(/"/g, '%22') : ''; };
  var t12 = function (s) { var p = s.split(':'), h = +p[0], m = p[1]; return (h % 12 || 12) + (m === '00' ? '' : ':' + m) + (h < 12 ? ' AM' : ' PM'); };
  function show(d) {
    if (!d || !d.ok) return;
    if (d.banner && box) {
      var b = document.createElement('div');
      b.className = 'site-banner'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Announcement');
      var link = safeUrl(d.banner.link_url);
      b.innerHTML = '<div class="wrap"><p><strong>' + clean(d.banner.title) + '</strong>' + (d.banner.body ? ' ' + clean(d.banner.body) : '') +
        (link ? ' <a href="' + link + '">' + clean(d.banner.link_text || 'Learn more') + '</a>' : '') + '</p></div>';
      box.insertBefore(b, box.firstChild);
    }
    var sp = document.querySelector('[data-specials]');
    if (sp && d.specials && d.specials.length) {
      sp.querySelector('.specials-list').innerHTML = d.specials.map(function (s) {
        var link = safeUrl(s.link_url);
        return '<article class="special"><h3>' + clean(s.title) + '</h3>' + (s.body ? '<p>' + clean(s.body) + '</p>' : '') + (link ? '<a class="btn sm" href="' + link + '">' + clean(s.link_text || 'Learn more') + '</a>' : '') + '</article>';
      }).join('');
      sp.hidden = false;
    }
    var today = d.days && d.days[0];
    if (today && today.special) document.querySelectorAll('[data-today]').forEach(function (el) {
      el.textContent = 'Today (' + today.special + '): ' + (today.ranges.length ? today.ranges.map(function (r) { return t12(r[0]) + ' - ' + t12(r[1]); }).join(', ') : 'Closed');
    });
    var upcoming = (d.days || []).filter(function (x) { return x.special; });
    if (upcoming.length) document.querySelectorAll('ul.hours').forEach(function (ul) {
      var n = document.createElement('p');
      n.className = 'hours-note';
      n.innerHTML = '<strong>Special hours:</strong> ' + upcoming.map(function (x) {
        var day = new Date(x.date + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
        return clean(day + ', ' + x.special + ': ' + (x.ranges.length ? x.ranges.map(function (r) { return t12(r[0]) + '-' + t12(r[1]); }).join(', ') : 'closed'));
      }).join('; ');
      ul.parentNode.insertBefore(n, ul);
    });
  }
  try { var c = JSON.parse(sessionStorage.getItem(KEY)); if (c && Date.now() - c.at < 300000) return show(c.d); } catch (e) { /* fetch fresh */ }
  fetch(ro.url + '/functions/v1/ordering', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'site_info', restaurant: ro.restaurant }) })
    .then(function (r) { return r.json(); })
    .then(function (d) { try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), d: d })); } catch (e) { /* fine */ } show(d); })
    .catch(function () { /* the page works without it */ });
})();

/* Installable app: offline fallback only. Menu, ordering and payments always come from the network. */
if ('serviceWorker' in navigator && !/^\/(kitchen|admin)(\/|$)/.test(location.pathname)) {
  window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () { /* fine */ }); });
}
