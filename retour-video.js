/* =========================================================================
   RETOURS VIDÉO — l'athlète envoie une vidéo sous chaque séance, le coach
   la regarde dans l'app et répond (notification dans les deux sens).
   Table session_videos + bucket privé session-videos (<athlete>/<fichier>).
   Vidéos supprimées automatiquement après 33 jours (fonction rappels-suivi).
   Option par coach : coach_options.retours_video (coach référent de l'athlète).
   Ouverture directe : /?video=<id>
   ========================================================================= */
(function () {
  if (window.openSessionVideo) return;
  var KEEP_DAYS = 33, MAX_MB = 250;
  var MINE = {}, ON = null, busy = {}, PERSO = {};

  function uid() { return typeof currentUser !== 'undefined' && currentUser ? currentUser.id : null; }
  function prof() { return typeof currentProfile !== 'undefined' ? currentProfile : null; }
  function isAdm() { var p = prof(); return !!(p && p.role === 'admin'); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(m) { if (typeof showToast === 'function') showToast(m); }
  function dExp(v) { var d = new Date(v.created_at); d.setDate(d.getDate() + KEEP_DAYS); return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }); }
  function dFr(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }); }

  var CSS = [
    '.rvid-btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:44px;margin-top:8px;border-radius:12px;border:1px dashed var(--border2);background:transparent;color:var(--text);font:700 13.5px "DM Sans",sans-serif;cursor:pointer}',
    '.rvid-btn.has{border-style:solid;border-color:color-mix(in srgb,var(--accent) 50%,var(--border));background:color-mix(in srgb,var(--accent) 7%,transparent)}',
    '.rvid-btn .rp{font-size:11px;font-weight:800;color:var(--on-accent,#000);background:var(--accent);border-radius:8px;padding:2px 7px}',
    '.rvid-btn svg,.rvid-ov svg{width:18px;height:18px}',
    '.rvid-ov{position:fixed;inset:0;z-index:430;background:rgba(0,0,0,.7);display:flex;justify-content:center;align-items:flex-start;overflow-y:auto;padding:14px 10px 40px}',
    '.rvid{width:100%;max-width:560px;background:var(--dark);border:1px solid var(--border2);border-radius:18px;padding:14px;color:var(--text);font:14px/1.5 "DM Sans",sans-serif}',
    '.rvid-top{display:flex;align-items:center;gap:10px;margin-bottom:10px}',
    '.rvid-top h2{flex:1;margin:0;font:400 24px/1.05 "Bebas Neue",sans-serif;letter-spacing:1.5px}',
    '.rvid-top small{display:block;font:12px "DM Sans",sans-serif;color:var(--muted);letter-spacing:0}',
    '.rvid-x{width:40px;height:40px;border-radius:20px;border:1px solid var(--border2);background:var(--card);color:var(--text);cursor:pointer;flex:none}',
    '.rvid video{width:100%;max-height:62vh;border-radius:12px;background:#000;display:block}',
    '.rvid-note{margin-top:10px;background:var(--card);border:1px solid var(--border);border-radius:12px;padding:10px 12px;font-size:13.5px}',
    '.rvid-note b{display:block;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:var(--muted);margin-bottom:3px}',
    '.rvid-note.coach{border-color:color-mix(in srgb,var(--accent) 45%,var(--border))}',
    '.rvid-note.coach b{color:var(--accent)}',
    '.rvid textarea{width:100%;box-sizing:border-box;min-height:90px;margin-top:10px;background:var(--card);border:1px solid var(--border2);color:var(--text);border-radius:10px;padding:10px;font:14px "DM Sans",sans-serif;resize:vertical}',
    '.rvid-act{display:flex;gap:8px;justify-content:flex-end;margin-top:10px;flex-wrap:wrap}',
    '.rvid-act button{min-height:42px;padding:0 16px;border-radius:10px;border:1px solid var(--border2);background:var(--card);color:var(--text);font:700 13px "DM Sans",sans-serif;cursor:pointer}',
    '.rvid-act .pri{background:var(--accent);border-color:var(--accent);color:var(--on-accent,#000)}',
    '.rvid-act .del{color:var(--red)}',
    '.rvid-hint{color:var(--muted);font-size:12px;margin-top:8px}',
    '.rvid-list{margin:0 0 12px}',
    '.rvid-pill{display:inline-flex;align-items:center;gap:5px;margin:6px 0 2px;min-height:28px;padding:0 9px;border-radius:8px;border:1px solid color-mix(in srgb,var(--accent) 45%,var(--border));background:color-mix(in srgb,var(--accent) 8%,transparent);color:var(--text);font:700 11px "DM Sans",sans-serif;cursor:pointer}',
    '.rvid-pill svg{width:14px;height:14px}',
    '.rvid-pill.todo{background:var(--accent);border-color:var(--accent);color:var(--on-accent,#000)}',
    '.rvid-list .read-retour-t{margin-bottom:6px}'
  ].join('\n');
  function css() { if (!document.getElementById('rvid-css')) { var s = document.createElement('style'); s.id = 'rvid-css'; s.textContent = CSS; document.head.appendChild(s); } }
  var CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="M15.5 10.5l6-3.5v10l-6-3.5z"/></svg>';

  /* ---------- côté athlète : bouton sous chaque séance ---------- */
  async function enabled() {
    if (ON !== null) return ON;
    var p = prof(); if (!p) return false;
    if (!p.coach_id) { ON = false; return ON; }
    var o = window.udtCoachOption ? await window.udtCoachOption(p.coach_id) : (await sb.from('coach_options').select('retours_video').eq('coach_id', p.coach_id).maybeSingle()).data || {};
    ON = !!o.retours_video; return ON;
  }
  async function scan() {
    if (!uid()) return;
    var page = document.getElementById('page-prog'); if (!page) return;
    var cards = Array.prototype.filter.call(page.querySelectorAll('.session-card[id^="sc-"]'), function (c) { return !c.querySelector('.rvid-btn'); });
    if (!cards.length || !(await enabled())) return;
    css();
    var ids = cards.map(function (c) { return c.id.slice(3); }).filter(function (i) { return !(i in MINE); });
    if (ids.length) {
      // Retours vidéo uniquement sur les séances du suivi individuel (espace perso), pas sur les programmations
      var pr = await sb.from('personal_sessions').select('id').in('id', ids);
      (pr.data || []).forEach(function (x) { PERSO[x.id] = 1; });
      ids.forEach(function (i) { MINE[i] = []; });
      var r = await sb.from('session_videos').select('id,personal_session_id,session_id,coach_reply,created_at').eq('athlete_id', uid())
        .or('personal_session_id.in.(' + ids.join(',') + '),session_id.in.(' + ids.join(',') + ')');
      (r.data || []).forEach(function (v) { var k = v.personal_session_id || v.session_id; (MINE[k] = MINE[k] || []).push(v); });
    }
    cards.forEach(function (c) { if (PERSO[c.id.slice(3)] && !c.querySelector('.rvid-btn')) place(c); });
  }
  function place(card) {
    var id = card.id.slice(3), list = MINE[id] || [];
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'rvid-btn' + (list.length ? ' has' : '');
    var replied = list.some(function (v) { return v.coach_reply; });
    b.innerHTML = CAM + (list.length ? (list.length > 1 ? list.length + ' vidéos envoyées' : 'Vidéo envoyée') + ' · voir' + (replied ? ' <span class="rp">Réponse du coach</span>' : '') : 'Envoyer un retour vidéo');
    b.onclick = function () { list.length ? openSessionVideo(list[list.length - 1].id) : pick(card, id); };
    var anchor = card.querySelector('.btn-open-scores');
    if (anchor) anchor.insertAdjacentElement('beforebegin', b); else (card.querySelector('.session-body') || card).appendChild(b);
  }
  function pick(card, id) {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'video/*';
    inp.onchange = function () { if (inp.files && inp.files[0]) upload(card, id, inp.files[0]); };
    inp.click();
  }
  async function upload(card, id, file) {
    if (busy[id]) return;
    if (file.size > MAX_MB * 1024 * 1024) return toast('Vidéo trop lourde (' + Math.round(file.size / 1048576) + ' Mo, max ' + MAX_MB + ' Mo). Coupe-la ou filme en 1080p.');
    busy[id] = true;
    var b = card.querySelector('.rvid-btn'); if (b) { b.disabled = true; b.innerHTML = CAM + 'Envoi en cours… ne ferme pas l’app'; }
    try {
      var ps = await sb.from('personal_sessions').select('id,date,title').eq('id', id).maybeSingle();
      var ses = ps.data, isPerso = true;
      if (!ses) throw new Error('séance introuvable');
      var ext = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'mp4';
      var path = uid() + '/' + Date.now() + '-' + id.slice(0, 8) + '.' + ext;
      var up = await sb.storage.from('session-videos').upload(path, file, { contentType: file.type || 'video/mp4', upsert: false });
      if (up.error) throw up.error;
      var row = { athlete_id: uid(), date: ses.date, session_title: ses.title || null, path: path, size_bytes: file.size };
      row[isPerso ? 'personal_session_id' : 'session_id'] = id;
      var ins = await sb.from('session_videos').insert(row).select('id,personal_session_id,session_id,coach_reply,created_at').single();
      if (ins.error) { await sb.storage.from('session-videos').remove([path]); throw ins.error; }
      (MINE[id] = MINE[id] || []).push(ins.data);
      toast('✅ Vidéo envoyée à ton coach');
    } catch (e) {
      var msg = String((e && (e.message || e.error)) || e);
      if (/exceeded the maximum|too large|EntityTooLarge|413/i.test(msg)) msg = 'vidéo trop lourde (' + Math.round(file.size / 1048576) + ' Mo). Coupe-la ou filme en 1080p, puis réessaie.';
      else if (/network|fetch|Load failed/i.test(msg)) msg = 'connexion interrompue. Garde l’app ouverte pendant l’envoi et réessaie.';
      toast('❌ Envoi impossible : ' + msg);
    }
    busy[id] = false;
    if (b) b.remove();
    place(card);
  }

  /* ---------- lecteur + réponse ---------- */
  async function openSessionVideo(id, onClose) {
    css();
    var ov = document.createElement('div'); ov.className = 'rvid-ov';
    ov.innerHTML = '<div class="rvid"><div class="spinner"></div></div>';
    document.body.appendChild(ov);
    var close = function () { ov.remove(); document.removeEventListener('keydown', key); if (onClose) onClose(); };
    var key = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    var r = await sb.from('session_videos').select('*').eq('id', id).maybeSingle(), v = r.data;
    var box = ov.querySelector('.rvid');
    if (!v) { box.innerHTML = '<div class="rvid-top"><h2>Vidéo indisponible</h2><button type="button" class="rvid-x" aria-label="Fermer">✕</button></div><p class="rvid-hint">Elle a peut-être été supprimée (conservation ' + KEEP_DAYS + ' jours).</p>'; box.querySelector('.rvid-x').onclick = close; return; }
    var mine = v.athlete_id === uid(), coach = isAdm();
    var nm = '';
    if (coach && !mine) { var pr = await sb.from('profiles').select('full_name').eq('id', v.athlete_id).maybeSingle(); nm = (pr.data && pr.data.full_name) || ''; }
    var su = await sb.storage.from('session-videos').createSignedUrl(v.path, 3600);
    box.innerHTML = '<div class="rvid-top"><h2>' + esc(nm || 'Retour vidéo') + '<small>' + esc(v.session_title || 'Séance') + ' · ' + dFr(v.date) + '</small></h2><button type="button" class="rvid-x" aria-label="Fermer">✕</button></div>' +
      (su.data ? '<video src="' + esc(su.data.signedUrl) + '" controls playsinline preload="metadata"></video>' : '<p class="rvid-hint">Lecture impossible.</p>') +
      (v.coach_reply ? '<div class="rvid-note coach"><b>Retour du coach</b>' + esc(v.coach_reply).replace(/\n/g, '<br>') + '</div>' : (mine && !coach ? '<div class="rvid-note"><b>En attente</b>Ton coach n’a pas encore répondu.</div>' : '')) +
      (coach ? '<textarea id="rvid-rep" placeholder="Ton analyse : positions, placement, points à corriger…">' + esc(v.coach_reply || '') + '</textarea>' : '') +
      '<div class="rvid-act">' + (mine ? '<button type="button" class="del" id="rvid-del">Supprimer</button><button type="button" id="rvid-more">Envoyer une autre vidéo</button>' : '') + (coach ? '<button type="button" class="pri" id="rvid-send">' + (v.coach_reply ? 'Mettre à jour la réponse' : 'Envoyer ma réponse') + '</button>' : '') + '</div>' +
      '<p class="rvid-hint">Supprimée automatiquement le ' + dExp(v) + '.</p>';
    box.querySelector('.rvid-x').onclick = close;
    if (coach && !mine && !v.coach_seen_at) sb.from('session_videos').update({ coach_seen_at: new Date().toISOString() }).eq('id', v.id).then(function () {});
    var send = box.querySelector('#rvid-send');
    if (send) send.onclick = async function () {
      var txt = box.querySelector('#rvid-rep').value.trim(); if (!txt) return toast('Écris ta réponse');
      send.disabled = true;
      var u = await sb.from('session_videos').update({ coach_reply: txt, replied_at: new Date().toISOString(), replied_by: uid(), coach_seen_at: v.coach_seen_at || new Date().toISOString() }).eq('id', v.id);
      if (u.error) { send.disabled = false; return toast('❌ ' + u.error.message); }
      toast('✅ Réponse envoyée'); close();
    };
    var del = box.querySelector('#rvid-del');
    if (del) del.onclick = async function () {
      var ok = window.udtConfirm ? await window.udtConfirm('Supprimer cette vidéo ?') : confirm('Supprimer cette vidéo ?');
      if (!ok) return;
      await sb.storage.from('session-videos').remove([v.path]);
      await sb.from('session_videos').delete().eq('id', v.id);
      var k = v.personal_session_id || v.session_id;
      if (MINE[k]) MINE[k] = MINE[k].filter(function (x) { return x.id !== v.id; });
      var b = document.querySelector('#sc-' + k + ' .rvid-btn'); if (b) b.remove();
      toast('Vidéo supprimée'); close(); scan();
    };
    var more = box.querySelector('#rvid-more');
    if (more) more.onclick = function () { var k = v.personal_session_id || v.session_id, c = document.getElementById('sc-' + k); close(); if (c) pick(c, k); else toast('Ouvre la séance pour envoyer une autre vidéo'); };
  }
  window.openSessionVideo = openSessionVideo;

  /* ---------- côté coach : vidéos dans la fiche séance de l'espace perso ---------- */
  var CL = { sid: null };
  async function coachList() {
    var body = document.getElementById('read-modal-body'); if (!body || !isAdm()) return;
    var s = typeof readModalSession !== 'undefined' ? readModalSession : null;
    if (!s || !s.athlete_id || body.querySelector('.rvid-list')) return;
    var mark = document.createElement('div'); mark.className = 'rvid-list'; mark.hidden = true;
    body.insertAdjacentElement('afterbegin', mark);
    var r = await sb.from('session_videos').select('id,created_at,coach_reply').eq('athlete_id', s.athlete_id).eq('personal_session_id', s.id).order('created_at');
    var list = r.data || [];
    if (!list.length || !mark.isConnected) return;
    css();
    mark.hidden = false;
    mark.innerHTML = list.map(function (v) {
      return '<button type="button" class="rvid-btn has" data-v="' + v.id + '">' + CAM + 'Retour vidéo du ' + new Date(v.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + (v.coach_reply ? ' · répondu' : ' <span class="rp">À analyser</span>') + '</button>';
    }).join('');
    mark.querySelectorAll('[data-v]').forEach(function (b) { b.onclick = function () { openSessionVideo(b.dataset.v); }; });
  }

  /* ---------- côté coach : pastille vidéo sur les cartes du calendrier de l'espace perso ---------- */
  var CAL = { ath: null, at: 0, map: {} };
  async function calBadges() {
    var area = document.getElementById('perso-calendar-area'); if (!area || !isAdm()) return;
    var a = null; try { a = currentPersoAthlete; } catch (e) {}
    if (!a) return;
    var cards = area.querySelectorAll('.cal-rich[data-sid]:not([data-rv])');
    if (!cards.length) return;
    if (CAL.ath !== a.id || Date.now() - CAL.at > 60000) {
      CAL.ath = a.id; CAL.at = Date.now(); CAL.map = {};
      var r = await sb.from('session_videos').select('id,personal_session_id,coach_reply').eq('athlete_id', a.id);
      (r.data || []).forEach(function (v) { if (v.personal_session_id) (CAL.map[v.personal_session_id] = CAL.map[v.personal_session_id] || []).push(v); });
    }
    css();
    area.querySelectorAll('.cal-rich[data-sid]:not([data-rv])').forEach(function (c) {
      c.setAttribute('data-rv', '1');
      var vs = CAL.map[c.dataset.sid]; if (!vs) return;
      var todo = vs.some(function (v) { return !v.coach_reply; });
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'rvid-pill' + (todo ? ' todo' : '');
      b.innerHTML = CAM + (vs.length > 1 ? vs.length + ' vidéos' : 'Vidéo') + (todo ? ' · à analyser' : ' · répondu');
      b.onclick = function (e) { e.stopPropagation(); openSessionVideo(vs[vs.length - 1].id, function () { CAL.at = 0; }); };
      c.appendChild(b);
    });
  }

  function init() {
    var t = null;
    new MutationObserver(function () { clearTimeout(t); t = setTimeout(function () { scan(); coachList(); calBadges(); }, 250); }).observe(document.body, { childList: true, subtree: true });
    setTimeout(function () { scan(); calBadges(); }, 1500);
    try {
      var q = new URLSearchParams(location.search), id = q.get('video');
      if (id) {
        q.delete('video'); var s = q.toString();
        history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
        var n = 0; (function w() { if (uid()) openSessionVideo(id); else if (++n < 40) setTimeout(w, 500); })();
      }
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
