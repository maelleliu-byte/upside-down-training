/* ============================================================================
 * retour-app.js — Retour du coach sur une séance, envoyé dans l'app
 * ----------------------------------------------------------------------------
 * Remplace whatsapp-retour.js. Dans l'espace perso d'un athlète, sous le bloc
 * « Retour athlète » : le fil des messages déjà échangés sur ce score, une zone
 * de texte et « Envoyer dans l'app ».
 *
 * Le message est un commentaire du score (score_comments). Le trigger
 * notif_comment envoie à l'athlète une notification « Message de ton coach »
 * (type coach_message, non désactivable) qui ouvre la séance sur ce fil.
 * Le texte part tel que le coach l'a écrit.
 * ========================================================================== */
(function () {
  'use strict';
  if (window.__patchBound_retourApp) return;
  window.__patchBound_retourApp = true;

  function esc(s) {
    return (s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function toast(m) { if (typeof showToast === 'function') showToast(m); }
  function me() { return (typeof currentUser !== 'undefined' && currentUser) ? currentUser : null; }
  function prof() { return (typeof currentProfile !== 'undefined' && currentProfile) ? currentProfile : null; }
  function isCoach() { var p = prof(); return !!(p && (p.role === 'admin' || p.role === 'coach' || p.is_coach)); }
  function viewed() { return (typeof currentPersoAthlete !== 'undefined' && currentPersoAthlete) ? currentPersoAthlete : (window.currentPersoAthlete || null); }
  function canSend() { var u = me(), a = viewed(); return !!(u && a && isCoach() && a.id !== u.id); }
  function first(n) { return (n || '').trim().split(/\s+/)[0] || ''; }
  function cache() { return window._persoRetoursCache || (typeof _persoRetoursCache !== 'undefined' ? _persoRetoursCache : null); }
  function scoreOf(sid) { var c = cache(); return c && c.scoresBySid ? c.scoresBySid[sid] : null; }
  function when(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }

  var THREADS = {}; // score_id -> [{id, athlete_id, content, created_at, name}]

  async function loadThreads(scoreIds) {
    if (!scoreIds.length || typeof sb === 'undefined') return;
    try {
      var r = await sb.from('score_comments').select('id,score_id,athlete_id,content,created_at,profiles:member_cards(full_name)').in('score_id', scoreIds).order('created_at');
      scoreIds.forEach(function (id) { THREADS[id] = []; });
      (r.data || []).forEach(function (c) {
        (THREADS[c.score_id] = THREADS[c.score_id] || []).push({ id: c.id, athlete_id: c.athlete_id, content: c.content, created_at: c.created_at, name: c.profiles && c.profiles.full_name });
      });
    } catch (e) { console.warn('retour-app threads', e); }
  }

  function threadHTML(scId) {
    var a = viewed(), list = THREADS[scId] || [];
    if (!list.length) return '';
    return '<div class="ra-thread">' + list.map(function (c) {
      var ath = a && c.athlete_id === a.id;
      return '<div class="ra-msg' + (ath ? ' ath' : '') + '"><div class="ra-who">' + esc(ath ? first(a.full_name) : (c.athlete_id === (me() || {}).id ? 'Toi' : first(c.name) || 'Coach')) + ' · ' + esc(when(c.created_at)) + '</div>' + esc(c.content).replace(/\n/g, '<br>') + '</div>';
    }).join('') + '</div>';
  }

  function boxHTML(sid) {
    var a = viewed(), who = first(a && a.full_name) || 'ton athlète';
    var sc = scoreOf(sid);
    if (!sc) return '<div class="ra-box"><span class="ra-off">Le retour se fait sur le score : il pourra t’écrire ici dès qu’' + esc(who) + ' aura saisi son score.</span></div>';
    return '<div class="ra-box" id="ra-box-' + esc(sc.id) + '">' + threadHTML(sc.id) +
      '<textarea class="ra-ta" id="ra-ta-' + esc(sc.id) + '" rows="3" placeholder="Ton retour pour ' + esc(who) + '…"></textarea>' +
      '<button type="button" class="ra-send" data-sc="' + esc(sc.id) + '">Envoyer dans l’app</button>' +
      '<div class="ra-hint">' + esc(who) + ' reçoit une notification et retrouve ton message sous son score.</div></div>';
  }

  async function send(scId, btn) {
    var ta = document.getElementById('ra-ta-' + scId);
    var txt = ta ? ta.value.trim() : '';
    if (!txt) { toast('Écris ton retour avant d’envoyer'); if (ta) ta.focus(); return; }
    btn.disabled = true; btn.textContent = 'Envoi…';
    var r = await sb.from('score_comments').insert({ score_id: scId, athlete_id: me().id, content: txt }).select('id,created_at').single();
    btn.disabled = false; btn.textContent = 'Envoyer dans l’app';
    if (r.error) { toast('❌ ' + r.error.message); return; }
    (THREADS[scId] = THREADS[scId] || []).push({ id: r.data.id, athlete_id: me().id, content: txt, created_at: r.data.created_at });
    var box = document.getElementById('ra-box-' + scId);
    if (box) {
      var old = box.querySelector('.ra-thread'); if (old) old.remove();
      box.insertAdjacentHTML('afterbegin', threadHTML(scId));
    }
    if (ta) ta.value = '';
    var a = viewed();
    toast('Retour envoyé à ' + (first(a && a.full_name) || 'l’athlète'));
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('.ra-send') : null;
    if (!t) return;
    ev.preventDefault(); ev.stopPropagation();
    send(t.getAttribute('data-sc'), t);
  }, true);

  function styles() {
    if (document.getElementById('ra-styles')) return;
    var st = document.createElement('style'); st.id = 'ra-styles';
    st.textContent =
      '.ra-box{margin-top:10px;padding-top:10px;border-top:1px dashed var(--border2)}' +
      '.ra-off{font-size:11px;color:var(--muted);font-style:italic;line-height:1.4}' +
      '.ra-thread{display:flex;flex-direction:column;gap:6px;margin-bottom:8px}' +
      '.ra-msg{font-size:12.5px;line-height:1.45;background:color-mix(in srgb,var(--accent) 10%,var(--dark));border:1px solid color-mix(in srgb,var(--accent) 35%,var(--border2));border-radius:10px;padding:7px 9px;overflow-wrap:anywhere}' +
      '.ra-msg.ath{background:var(--dark);border-color:var(--border2)}' +
      '.ra-who{font-size:10.5px;color:var(--muted);font-weight:700;margin-bottom:2px}' +
      '.ra-ta{width:100%;background:var(--dark);border:1.5px solid var(--border2);border-radius:10px;color:var(--text);font-family:inherit;font-size:13px;padding:9px;resize:vertical;box-sizing:border-box}' +
      '.ra-send{width:100%;margin-top:8px;background:var(--accent);border:1px solid var(--accent);border-radius:10px;color:var(--on-accent,#000);font-family:inherit;font-size:13px;font-weight:700;padding:9px;cursor:pointer}' +
      '.ra-send:disabled{opacity:.6}' +
      '.ra-hint{font-size:10.5px;color:var(--muted);margin-top:6px;line-height:1.4}';
    document.head.appendChild(st);
  }

  function bind() {
    styles();
    var origLoad = window.loadPersoRetours;
    if (typeof origLoad === 'function') {
      window.loadPersoRetours = async function () {
        var r = await origLoad.apply(this, arguments);
        try {
          if (canSend()) {
            var c = cache(), ids = [];
            if (c && c.scoresBySid) Object.keys(c.scoresBySid).forEach(function (k) { var s = c.scoresBySid[k]; if (s && s.id) ids.push(s.id); });
            await loadThreads(ids);
          }
        } catch (e) { console.warn('retour-app load', e); }
        return r;
      };
    }
    var origBlock = window.persoRetourBlock;
    if (typeof origBlock === 'function') {
      window.persoRetourBlock = function (sid) {
        var html = origBlock.apply(this, arguments);
        if (!canSend() || html.indexOf('perso-r-drawer') < 0) return html;
        var i = html.lastIndexOf('</div>');
        return i < 0 ? html : html.slice(0, i) + boxHTML(sid) + html.slice(i);
      };
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
})();
