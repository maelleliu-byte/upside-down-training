/* Retrouver un WOD — carte dans Profil (athlète).
   Recherche par mots-clés dans les séances déjà passées (progs + espace perso). */
(function () {
  var S = { q: '', res: null, busy: false, seq: 0 };
  function cu() { return typeof currentUser !== 'undefined' ? currentUser : null; }
  function client() { return typeof sb !== 'undefined' ? sb : null; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function plain(h) { var d = document.createElement('div'); d.innerHTML = String(h || '').replace(/<br\s*\/?>/gi, ' · ').replace(/<\/(p|div|li)>/gi, ' · '); return (d.textContent || '').replace(/\s+/g, ' ').replace(/( · )+/g, ' · ').replace(/^ ?· | ·$/g, '').trim(); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fmtD(s) { if (!s) return ''; try { return new Date(s + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return s; } }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  var CSS = [
    '#rw-card{margin:0 20px 16px;background:var(--card);border:1px solid var(--border);border-radius:12px;overflow:hidden}',
    '#rw-card .rw-head{display:flex;align-items:center;gap:10px;justify-content:space-between;width:100%;min-height:46px;padding:12px 14px;background:none;border:none;color:var(--text);font:700 13px "DM Sans",sans-serif;letter-spacing:0;cursor:pointer;text-align:left}',
    '#rw-card .rw-chev{font-size:12px;color:var(--muted);transition:transform .2s}',
    '#rw-card.open .rw-chev{transform:rotate(180deg)}',
    '#rw-card .rw-body{display:none;padding:0 14px 14px}',
    '#rw-card.open .rw-body{display:block}',
    '#rw-card .rw-in{width:100%;min-height:46px;padding:0 14px;border-radius:12px;border:1px solid var(--border);background:var(--bg,#111);color:var(--text);font:16px "DM Sans",sans-serif}',
    '#rw-card .rw-hint{font-size:12px;color:var(--muted);margin:8px 2px 4px}',
    '#rw-card .rw-list{display:flex;flex-direction:column;gap:8px;margin-top:10px}',
    '#rw-card .rw-it{background:var(--card2);border:1px solid var(--border);border-radius:12px;padding:12px}',
    '#rw-card .rw-top{display:flex;justify-content:space-between;gap:10px;align-items:baseline}',
    '#rw-card .rw-t{font-family:"Bebas Neue",sans-serif;font-size:18px;letter-spacing:1px;line-height:1.1}',
    '#rw-card .rw-d{font-size:11px;color:var(--muted);white-space:nowrap}',
    '#rw-card .rw-p{font-size:11px;color:var(--muted);margin-top:2px}',
    '#rw-card .rw-x{font-size:12.5px;color:var(--text);opacity:.85;margin-top:6px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}',
    '#rw-card .rw-x mark{background:color-mix(in srgb,var(--accent) 35%,transparent);color:inherit;border-radius:3px;padding:0 1px}',
    '#rw-card .rw-sc{display:inline-block;margin-top:8px;padding:4px 10px;border-radius:999px;background:color-mix(in srgb,var(--accent) 16%,transparent);color:var(--accent);font:700 12px "DM Sans",sans-serif}',
    '#rw-card .rw-btns{display:flex;gap:8px;margin-top:10px}',
    '#rw-card .rw-btns button{flex:1;min-height:40px;border-radius:10px;border:1px solid var(--border);background:var(--card);color:var(--text);font:600 13px "DM Sans",sans-serif;cursor:pointer}',
    '#rw-card .rw-btns button.pri{background:var(--accent);border-color:var(--accent);color:#000}',
    '#rw-card .rw-empty{font-size:13px;color:var(--muted);padding:10px 2px}'
  ].join('\n');
  function css() { if (!document.getElementById('rw-css')) { var s = document.createElement('style'); s.id = 'rw-css'; s.textContent = CSS; document.head.appendChild(s); } }

  function words(q) { return q.split(/\s+/).map(function (w) { return w.replace(/[%,()]/g, '').trim(); }).filter(function (w) { return w.length >= 2; }).slice(0, 5); }
  function filt(qb, ws) { ws.forEach(function (w) { qb = qb.or('title.ilike.%' + w + '%,content.ilike.%' + w + '%'); }); return qb; }

  async function run(q) {
    var ws = words(q), my = ++S.seq;
    if (!ws.length) { S.res = null; render(); return; }
    S.busy = true; render();
    var c = client(), u = cu(), t = today();
    var cols = 'id,date,title,content,type,score_type,sets,week_number';
    try {
      var r = await Promise.all([
        filt(c.from('sessions').select(cols + ',programme_id'), ws).lte('date', t).order('date', { ascending: false }).limit(25),
        filt(c.from('personal_sessions').select(cols).eq('athlete_id', u.id).neq('type', 'separator'), ws).lte('date', t).order('date', { ascending: false }).limit(25)
      ]);
      var list = (r[0].data || []).map(function (s) { s._src = 'session'; return s; })
        .concat((r[1].data || []).map(function (s) { s._src = 'personal'; return s; }))
        .sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); }).slice(0, 30);
      var ids = list.map(function (s) { return s.id; }), mine = {};
      if (ids.length) {
        var sc = await c.from('wod_scores').select('session_id,score_text,score_value,level,rx').eq('athlete_id', u.id).in('session_id', ids);
        (sc.data || []).forEach(function (x) { mine[x.session_id] = x; });
      }
      list.forEach(function (s) { s._mine = mine[s.id] || null; });
      if (my !== S.seq) return;
      S.res = list;
    } catch (e) { console.error('[recherche-wod]', e); S.res = []; }
    S.busy = false; render();
  }

  function snippet(s, ws) {
    var txt = plain(s.content), n = norm(txt), at = -1;
    ws.forEach(function (w) { var i = n.indexOf(norm(w)); if (i !== -1 && (at === -1 || i < at)) at = i; });
    var from = Math.max(0, at - 40), part = (from ? '…' : '') + txt.slice(from, from + 220);
    var h = esc(part);
    ws.forEach(function (w) { h = h.replace(new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<mark>$1</mark>'); });
    return h;
  }
  function progName(s) {
    if (s._src === 'personal') return 'Mon espace perso';
    var p = typeof getProgById === 'function' ? getProgById(s.programme_id) : null;
    return p ? p.name : '';
  }
  function scoreTxt(m) {
    if (!m) return '';
    var v = m.score_text || (m.score_value != null ? String(m.score_value) : '');
    var lvl = { rx: 'RX', intermediate: 'Inter', scaled: 'Scaled', foundation: 'Fondation' }[m.level] || '';
    return v ? 'Mon score : ' + v + (lvl ? ' · ' + lvl : '') : 'Séance faite';
  }

  function render() {
    var c = document.getElementById('rw-card'); if (!c) return;
    var body = c.querySelector('.rw-body'), ws = words(S.q);
    var h = '';
    if (S.busy) h = '<div class="rw-empty">Recherche…</div>';
    else if (S.res === null) h = '<div class="rw-hint">Tape un ou plusieurs mots : nom du WOD, mouvement, format… (ex : « murph », « thruster 21-15-9 »)</div>';
    else if (!S.res.length) h = '<div class="rw-empty">Aucune séance trouvée pour « ' + esc(S.q) + ' »</div>';
    else h = '<div class="rw-list">' + S.res.map(function (s, i) {
      var when = s.date ? fmtD(s.date) : (s.week_number ? 'Sem. ' + s.week_number : '');
      return '<div class="rw-it"><div class="rw-top"><div class="rw-t">' + esc(s.title || 'Séance') + '</div><div class="rw-d">' + esc(when) + '</div></div>' +
        '<div class="rw-p">' + esc(progName(s)) + '</div>' +
        '<div class="rw-x">' + snippet(s, ws) + '</div>' +
        (s._mine ? '<span class="rw-sc">' + esc(scoreTxt(s._mine)) + '</span>' : '') +
        '<div class="rw-btns"><button type="button" data-see="' + i + '">Voir la séance</button>' +
        (s.score_type && s._src === 'session' ? '<button type="button" class="pri" data-res="' + i + '">Résultats</button>' : '') + '</div></div>';
    }).join('') + '</div>';
    body.querySelector('.rw-out').innerHTML = h;
    body.querySelectorAll('[data-see]').forEach(function (b) {
      b.onclick = function () { var s = S.res[+b.dataset.see]; if (typeof openReadSession === 'function') openReadSession(s.id, s._src); };
    });
    body.querySelectorAll('[data-res]').forEach(function (b) {
      b.onclick = function () { var s = S.res[+b.dataset.res]; if (typeof openScoresModal === 'function') openScoresModal(s.id, s.score_type, s.sets); };
    });
  }

  var timer = null;
  function host() { return document.getElementById('pf-top') || document.getElementById('page-profil'); }
  function inject() {
    var h = host(), cur = document.getElementById('rw-card');
    if (!cu() || !h) return;
    if (cur && h.contains(cur)) return;
    if (cur) cur.remove();
    css();
    var c = document.createElement('div');
    c.id = 'rw-card';
    try { if (localStorage.getItem('udt_rw_open') === '1') c.classList.add('open'); } catch (e) {}
    c.innerHTML = '<button type="button" class="rw-head" aria-expanded="' + c.classList.contains('open') + '">🔎 Retrouver un WOD<span class="rw-chev">▾</span></button>' +
      '<div class="rw-body"><input class="rw-in" type="search" placeholder="Mots-clés…" enterkeyhint="search" autocomplete="off" aria-label="Rechercher un ancien WOD"><div class="rw-out"></div></div>';
    h.appendChild(c);
    var head = c.querySelector('.rw-head'), inp = c.querySelector('.rw-in');
    head.onclick = function () {
      var o = c.classList.toggle('open'); head.setAttribute('aria-expanded', o);
      try { localStorage.setItem('udt_rw_open', o ? '1' : '0'); } catch (e) {}
      if (o) setTimeout(function () { inp.focus(); }, 50);
    };
    inp.value = S.q;
    inp.oninput = function () { S.q = inp.value.trim(); clearTimeout(timer); timer = setTimeout(function () { run(S.q); }, 350); };
    inp.onkeydown = function (e) { if (e.key === 'Enter') { clearTimeout(timer); run(S.q); inp.blur(); } };
    render();
  }
  function init() { inject(); setInterval(inject, 1500); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
