/* ============================================================
   ADMIN → CRÉATION DE CONTENU
   - Planning de la semaine : créneaux de 30 min (7h–22h), une colonne par personne dans
     chaque jour. On glisse des moments (Scripting, Tournage, Montage, Postage, bloc libre),
     on les étire par 30 min, on les déplace d'un jour, d'une heure ou d'une personne à l'autre.
   - Projets colorés (Upside, Sandglass, Privé…) : la couleur du bloc = le projet,
     un objectif de posts par semaine et par projet (compteurs en haut).
   - Bloc public ou privé : un bloc privé s'affiche « Occupé » pour les autres
     (la base ne leur envoie que le créneau, fonction content_busy).
   - Vue mois : les postages du mois, à la couleur de leur projet.
   - Banque d'idées en cartes + filtres (format, style, étape, personne, projet, recherche),
     saisie rapide, glisser une idée sur le planning (le moment proposé dépend de son étape).
   - Bibliothèque : modèles de stories, posts, pubs et guides (fournis, réservés à l'équipe, insérés
     directement en base, jamais dans le dépôt public), plus les accroches et scripts de l'équipe ;
     « Créer une idée » pré-remplit une fiche à partir d'un modèle.
   - Commentaires entre l'équipe sur chaque idée, mouvements de la bibliothèque liés à une idée.
   - Accès : admins Upside Down (role admin, sans studio) dans Admin → Création de contenu,
     et gestionnaires contenu (table content_members) via le bouton « Contenu » de la barre du bas.
     La base le vérifie aussi (RLS + fonctions content_*), le menu n'est qu'un confort.
   ============================================================ */
(function () {
  if (window.__contenuAdmin) return;
  window.__contenuAdmin = true;

  var PANEL_ID = 'ct-admin-panel';
  var BTNS = { plan: 'ct-btn-plan', ideas: 'ct-btn-ideas', lib: 'ct-btn-lib', team: 'ct-btn-team' };
  var VIEWS = [['plan', 'Planning'], ['ideas', "Banque d'idées"], ['lib', 'Bibliothèque'], ['team', 'Projets et équipe']];
  var TKINDS = [['story', 'Stories'], ['post', 'Posts'], ['ad', 'Pubs'], ['guide', 'Guides'], ['hook', 'Nos accroches'], ['script', 'Nos scripts']];
  var START = 7, END = 22, SL = (END - START) * 2, H = 22;
  var KINDS = {
    script: { l: 'Scripting', a: 'Script', d: 2 },
    tournage: { l: 'Tournage', a: 'Tourn.', d: 4 },
    montage: { l: 'Montage', a: 'Mont.', d: 4 },
    postage: { l: 'Postage', a: 'Post.', d: 1 },
    libre: { l: 'Bloc libre', a: 'Libre', d: 2 }
  };
  var KORDER = ['script', 'tournage', 'montage', 'postage', 'libre'];
  var STAGES = ['Idée', 'Scriptée', 'Tournée', 'Montée', 'Programmée', 'Publiée'];
  var NEXT_KIND = ['script', 'tournage', 'montage', 'postage', 'postage', 'postage'];
  var DONE_STAGE = { script: 1, tournage: 2, montage: 3, postage: 5 };
  var FORMATS = ['Reel', 'Carrousel', 'Story', 'Post photo', 'Vidéo longue', 'Ad'];
  var STYLES = ['Face cam', 'Explicatif', 'Démonstratif', 'Avant / après', 'Coulisses', 'Témoignage', 'Storytelling', 'FAQ', 'Tendance / humour'];
  var THEMES = ['Force', 'Endurance', 'Kids', 'Studio', 'Mental', 'Nutrition', 'Communauté'];
  var SWATCHES = ['#14A595', '#7FF0DF', '#0F8F80', '#F6F4E8', '#C9A66B', '#B07D4F', '#5E5E5E', '#9A9A9A', '#4F7CA8', '#8C6BB8'];
  var JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  var MCOURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

  var view = 'plan', mode = 'week', weekStart = monday(new Date()), monthRef = new Date(), mDay = (new Date().getDay() + 6) % 7;
  var members = [], projects = [], slots = [], busy = [], ideas = [], monthSlots = [], templates = [], commentCounts = {};
  var TK = 'story', TF = 'Tout', tsearch = '';
  var who = null, activeProj = null, openSw = null, loading = false, loadedOnce = false;
  var F = { format: [], style: [], stage: [], people: [], project: [] }, search = '', sideSearch = '';
  var act = null, dragInfo = null, pop = null;
  var myTpl = null, appliedWeeks = {}, tplReady = false;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function prof() { try { return typeof currentProfile !== 'undefined' ? currentProfile : null; } catch (e) { return null; } }
  function client() { try { return typeof sb !== 'undefined' ? sb : null; } catch (e) { return null; } }
  function me() { var p = prof(); return p && p.id; }
  function superadmin() { var p = prof(); return !!(p && p.role === 'admin' && !p.studio_id); }
  function panel() { return document.getElementById(PANEL_ID); }
  function narrowScreen() { return window.innerWidth < 760; }
  function toast(m, bad) {
    var t = $('#ct-toast'); if (!t) { t = document.createElement('div'); t.id = 'ct-toast'; document.body.appendChild(t); }
    t.textContent = m; t.className = 'on' + (bad ? ' bad' : ''); clearTimeout(t._t); t._t = setTimeout(function () { t.className = ''; }, 2800);
  }
  function fail(e) { console.error('[contenu]', e); toast((e && (e.message || e.error_description)) || 'Erreur, réessaie.', true); }

  /* ---------- dates ---------- */
  function monday(d) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parseYmd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function weekDays() { var a = []; for (var i = 0; i < 7; i++) a.push(addDays(weekStart, i)); return a; }
  function hm(min) { return Math.floor(min / 60) + 'h' + (min % 60 ? String(min % 60).padStart(2, '0') : ''); }
  function dur(min) { return min < 60 ? min + ' min' : Math.floor(min / 60) + 'h' + (min % 60 ? '30' : ''); }
  function hours(min) { return Math.floor(min / 60) + 'h' + (min % 60 ? '30' : ''); }
  function slotTop(min) { return (min - START * 60) / 30 * H; }

  /* ---------- couleurs ---------- */
  function ink(hex) { var n = parseInt(String(hex).slice(1), 16), r = n >> 16, g = n >> 8 & 255, b = n & 255; return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#161616' : '#FFFFFF'; }
  function proj(id) { return projects.find(function (p) { return p.id === id; }) || null; }
  function projColor(id) { var p = proj(id); return p ? p.color : '#9A9A9A'; }
  function member(id) { return members.find(function (m) { return m.user_id === id; }) || null; }
  function mName(id) { var m = member(id); return m ? m.name : '?'; }
  function mIni(id) { var m = member(id); return m ? (m.initials || m.name.slice(0, 1).toUpperCase()) : '?'; }
  function idea(id) { return ideas.find(function (i) { return i.id === id; }) || null; }
  function liveProjects() { return projects.filter(function (p) { return !p.archived; }); }

  /* ---------- accès ---------- */
  var isMember = false, memberFor = null;
  function checkMember() {
    var p = prof(), c = client();
    if (!p || !p.id || !c) { isMember = false; memberFor = null; return; }
    if (memberFor === p.id) return;
    memberFor = p.id; isMember = false;
    c.rpc('content_is_member').then(function (r) { if (memberFor === p.id) { isMember = r.data === true; ensureTabs(); } });
  }
  function allowed() { return superadmin() || isMember; }

  /* ---------- styles (charte v2 : fond gris, crème, teal, Anton pour les titres) ---------- */
  var P = '#' + PANEL_ID;
  var css = [
    P + ' *,#ct-pop *,#ct-modal *,#ct-pop,#ct-modal{box-sizing:border-box}',
    P + '{color:#F6F4E8;font-family:Inter,system-ui,sans-serif;font-size:14px;padding-bottom:70px;user-select:none;-webkit-user-select:none}',
    P + ' input,' + P + ' textarea,#ct-modal input,#ct-modal textarea,#ct-modal select,#ct-pop select,#ct-pop textarea,#ct-pop input[type=text]{user-select:text;-webkit-user-select:text}',
    P + ' .ct-sur{font:700 11px "Space Grotesk",system-ui;letter-spacing:.24em;text-transform:uppercase;color:#14A595}',
    P + ' .ct-h1{font-family:Anton,"Space Grotesk",sans-serif;font-weight:400;text-transform:uppercase;font-size:34px;line-height:1.04;margin:4px 0 8px;transform:skewX(-9deg);transform-origin:left bottom}',
    P + ' .ct-bar{width:96px;height:5px;background:#14A595;border-radius:3px;margin-bottom:16px}',
    P + ' .ct-tabs{display:flex;gap:22px;border-bottom:1px solid rgba(246,244,232,.12);margin-bottom:16px;overflow-x:auto}',
    P + ' .ct-tabs button{background:none;border:none;color:rgba(246,244,232,.62);font:600 14px "Space Grotesk",system-ui;padding:10px 0;border-bottom:2px solid transparent;margin-bottom:-1px;cursor:pointer;white-space:nowrap}',
    P + ' .ct-tabs button.on{color:#F6F4E8;border-bottom-color:#14A595}',
    P + ' .ct-head{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:14px}',
    P + ' .ct-switch{display:inline-flex;background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.1);border-radius:999px;padding:3px;gap:3px}',
    P + ' .ct-switch button{background:none;border:0;color:rgba(246,244,232,.62);font:700 13px "Space Grotesk",system-ui;padding:7px 14px;border-radius:999px;cursor:pointer}',
    P + ' .ct-switch button.on{background:#14A595;color:#fff}',
    P + ' .ct-nav{display:flex;gap:6px;align-items:center;flex-wrap:wrap}',
    P + ' .ct-nav b{font:700 14px "Space Grotesk",system-ui;min-width:170px;text-align:center}',
    P + ' .ct-nb{background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.1);color:#F6F4E8;border-radius:8px;padding:6px 11px;font:700 13px "Space Grotesk",system-ui;cursor:pointer}',
    P + ' .ct-nb.t{color:#7FF0DF}',
    P + ' .ct-who{display:flex;gap:6px;margin-left:auto;flex-wrap:wrap}',
    P + ' .ct-chip{border:1px solid rgba(246,244,232,.1);background:rgba(246,244,232,.05);color:#F6F4E8;border-radius:999px;padding:5px 11px;font:500 13px Inter,system-ui;cursor:pointer}',
    P + ' .ct-chip.on{border-color:#14A595;background:rgba(20,165,149,.18);color:#7FF0DF}',
    P + ' .ct-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;margin-bottom:14px}',
    P + ' .ct-kpi{background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.1);border-left:5px solid var(--c);border-radius:12px;padding:10px 12px}',
    P + ' .ct-kpi .n{font-family:Anton,sans-serif;font-size:26px;display:inline-block;transform:skewX(-9deg)}',
    P + ' .ct-kpi .n small{font-size:16px;color:rgba(246,244,232,.55)}',
    P + ' .ct-kpi .l{font:700 12px "Space Grotesk",system-ui;text-transform:uppercase;letter-spacing:.12em;color:rgba(246,244,232,.75)}',
    P + ' .ct-kpi .s{font-size:12px;color:rgba(246,244,232,.55);margin-top:2px}',
    P + ' .ct-kpi .pg{height:4px;background:rgba(246,244,232,.08);border-radius:2px;margin-top:7px;overflow:hidden}',
    P + ' .ct-kpi .pg i{display:block;height:100%;background:var(--c)}',
    P + ' .ct-layout{display:grid;grid-template-columns:210px 1fr;gap:12px;align-items:start}',
    P + ' .ct-side{display:grid;gap:12px}',
    P + ' .ct-sb{background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.1);border-radius:14px;padding:11px}',
    P + ' .ct-st{font:700 10.5px "Space Grotesk",system-ui;letter-spacing:.2em;text-transform:uppercase;color:#14A595;margin-bottom:9px}',
    P + ' .ct-hint{color:rgba(246,244,232,.55);font-size:11.5px;margin:8px 0 0;line-height:1.4}',
    P + ' .ct-pj{display:flex;align-items:center;gap:8px;padding:5px 4px;border-radius:8px;cursor:pointer}',
    P + ' .ct-pj.on{background:rgba(20,165,149,.14);outline:1px solid rgba(20,165,149,.5)}',
    P + ' .ct-pj span{flex:1;font-weight:600;font-size:13.5px}',
    P + ' .ct-pj small{color:rgba(246,244,232,.55);font-size:11px}',
    P + ' .ct-dot{width:18px;height:18px;border-radius:50%;border:2px solid rgba(246,244,232,.25);flex:none;display:inline-block}',
    P + ' .ct-pal{display:flex;justify-content:space-between;align-items:center;border-radius:9px;padding:8px 10px;margin-bottom:6px;cursor:grab;font:700 13.5px "Space Grotesk",system-ui}',
    P + ' .ct-pal small{font-weight:500;opacity:.75}',
    P + ' .ct-sidesearch{width:100%;background:rgba(0,0,0,.38);border:1px solid rgba(246,244,232,.1);color:#F6F4E8;border-radius:8px;padding:6px 9px;font:inherit;font-size:12.5px;margin-bottom:7px}',
    P + ' .ct-idea{border:1px solid rgba(246,244,232,.1);border-radius:9px;padding:7px 9px;margin-bottom:6px;cursor:grab;background:rgba(0,0,0,.25);border-left:4px solid var(--c)}',
    P + ' .ct-idea .f{font-family:Anton,sans-serif;text-transform:uppercase;color:#7FF0DF;font-size:11.5px;display:inline-block;transform:skewX(-9deg)}',
    P + ' .ct-idea .t{font-size:12.5px;font-weight:600;margin-top:1px}',
    P + ' .ct-idea .e{font-size:11px;color:rgba(246,244,232,.55);margin-top:2px}',
    P + ' .ct-cal{background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.1);border-radius:14px;padding:6px 6px 10px;display:grid;overflow-x:auto}',
    P + ' .ct-dh{text-align:center;padding:5px 0 0;border-bottom:1px solid rgba(246,244,232,.1);min-width:0}',
    P + ' .ct-dh b{font-family:Anton,sans-serif;font-weight:400;text-transform:uppercase;font-size:15px;display:inline-block;transform:skewX(-9deg)}',
    P + ' .ct-dh span{display:block;font-size:11.5px;color:rgba(246,244,232,.55)}',
    P + ' .ct-dh.today b{color:#7FF0DF}',
    P + ' .ct-lh{display:flex;margin-top:5px;border-top:1px solid rgba(246,244,232,.1)}',
    P + ' .ct-lh i{flex:1;font-style:normal;font-size:10.5px;font-weight:700;color:rgba(246,244,232,.55);padding:3px 0;text-align:center;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}',
    P + ' .ct-hours div{height:' + (2 * H) + 'px;font-size:10.5px;color:rgba(246,244,232,.55);text-align:right;padding-right:5px;transform:translateY(-6px)}',
    P + ' .ct-day{display:flex;border-left:1px solid rgba(246,244,232,.1);height:' + (SL * H) + 'px;min-width:0}',
    P + ' .ct-day.today{background:rgba(20,165,149,.05)}',
    P + ' .ct-lane{flex:1;position:relative;min-width:0;cursor:copy;background-image:repeating-linear-gradient(to bottom,rgba(246,244,232,.07) 0 1px,transparent 1px ' + H + 'px,rgba(246,244,232,.03) ' + H + 'px ' + (H + 1) + 'px,transparent ' + (H + 1) + 'px ' + (2 * H) + 'px)}',
    P + ' .ct-lane+.ct-lane{border-left:1px dashed rgba(246,244,232,.06)}',
    P + ' .ct-lane.over{background-color:rgba(20,165,149,.12)}',
    P + ' .ct-ghost{position:absolute;left:2px;right:2px;border:2px dashed #7FF0DF;border-radius:6px;pointer-events:none;background:rgba(127,240,223,.08)}',
    P + ' .ct-blk{position:absolute;left:2px;right:2px;border-radius:6px;padding:3px 5px;font-size:11px;overflow:hidden;cursor:grab;box-shadow:0 2px 8px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:1px;touch-action:none}',
    P + ' .ct-blk b{font:700 10.5px "Space Grotesk",system-ui;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}',
    P + ' .ct-blk .pj{font-size:9.5px;opacity:.8;font-weight:700;text-transform:uppercase;letter-spacing:.05em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    P + ' .ct-blk .i{font-size:10.5px;opacity:.88;line-height:1.2;overflow:hidden}',
    P + ' .ct-blk.s1{flex-direction:row;align-items:center;padding:0 5px}',
    P + ' .ct-blk.s1 .pj,' + P + ' .ct-blk.s1 .i{display:none}',
    P + ' .ct-blk.done{opacity:.55}',
    P + ' .ct-blk.done b::after{content:" ✓"}',
    P + ' .ct-blk.priv{background-image:repeating-linear-gradient(135deg,rgba(0,0,0,.18) 0 6px,transparent 6px 12px)}',
    P + ' .ct-blk.busy{background:#3a3a3a repeating-linear-gradient(135deg,rgba(255,255,255,.06) 0 6px,transparent 6px 12px);color:rgba(246,244,232,.7);cursor:default;box-shadow:none}',
    P + ' .ct-blk.drag{opacity:.35}',
    P + ' .ct-blk .rz{position:absolute;left:0;right:0;bottom:0;height:8px;cursor:ns-resize}',
    P + ' .ct-blk:hover .rz::after{content:"";position:absolute;left:50%;bottom:2px;width:16px;height:2px;margin-left:-8px;border-radius:2px;background:currentColor;opacity:.45}',
    P + ' .ct-cal.narrow .ct-blk .pj,' + P + ' .ct-cal.narrow .ct-blk .i{display:none}',
    P + ' .ct-cal.narrow .ct-blk b{white-space:normal;overflow-wrap:anywhere;line-height:1.15;font-size:10px;letter-spacing:0}',
    P + ' .ct-cal.narrow .ct-blk.s1 b{white-space:nowrap}',
    P + ' .ct-days{display:none;gap:5px;margin-bottom:10px;overflow-x:auto}',
    P + ' .ct-days button{flex:1;min-width:44px;background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.1);color:#F6F4E8;border-radius:9px;padding:6px 0;font:700 12px "Space Grotesk",system-ui;cursor:pointer}',
    P + ' .ct-days button.on{background:#14A595;border-color:#14A595}',
    P + ' .ct-month{display:grid;grid-template-columns:repeat(7,1fr);gap:6px}',
    P + ' .ct-mh{text-align:center;color:rgba(246,244,232,.55);font:700 11px "Space Grotesk",system-ui;text-transform:uppercase;letter-spacing:.14em}',
    P + ' .ct-mc{background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.1);border-radius:10px;min-height:96px;padding:6px;display:flex;flex-direction:column;gap:4px;min-width:0}',
    P + ' .ct-mc.out{opacity:.3}' + P + ' .ct-mc.today{border-color:#14A595}',
    P + ' .ct-mc .n{font-family:Anton,sans-serif;font-size:15px;color:rgba(246,244,232,.55)}',
    P + ' .ct-mc.today .n{color:#7FF0DF}',
    P + ' .ct-mp{font-size:11px;border-radius:5px;padding:3px 5px;background:rgba(246,244,232,.07);border-left:4px solid var(--c);line-height:1.2;overflow:hidden}',
    P + ' .ct-mp.done{opacity:.6}',
    P + ' .ct-mp em{font-style:normal;color:#7FF0DF;font-size:9.5px;text-transform:uppercase;letter-spacing:.06em;display:block}',
    P + ' .ct-quick{display:flex;gap:8px;margin-bottom:14px}',
    P + ' .ct-quick input{flex:1;background:#F6F4E8;color:#161616;border:0;border-radius:10px;padding:11px 13px;font:inherit}',
    P + ' .ct-btn{background:#0F8F80;color:#fff;border:none;border-radius:8px;padding:9px 15px;font:700 13px "Space Grotesk",system-ui;cursor:pointer}',
    P + ' .ct-btn:hover{background:#14A595}',
    P + ' .ct-ln{background:none;border:1px solid rgba(246,244,232,.2);color:#F6F4E8;border-radius:8px;padding:8px 12px;font:600 13px "Space Grotesk",system-ui;cursor:pointer}',
    P + ' .ct-filters{background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.1);border-radius:14px;padding:12px;display:grid;gap:8px;margin-bottom:14px}',
    P + ' .ct-frow{display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
    P + ' .ct-fl{width:58px;font:700 10.5px "Space Grotesk",system-ui;text-transform:uppercase;letter-spacing:.16em;color:rgba(246,244,232,.55)}',
    P + ' .ct-search{background:rgba(0,0,0,.38);border:1px solid rgba(246,244,232,.1);color:#F6F4E8;border-radius:9px;padding:8px 11px;font:inherit}',
    P + ' .ct-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}',
    P + ' .ct-card{background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.1);border-radius:14px;padding:13px;display:flex;flex-direction:column;gap:9px;cursor:pointer;border-top:4px solid var(--c)}',
    P + ' .ct-card:hover{border-color:rgba(20,165,149,.55);border-top-color:var(--c)}',
    P + ' .ct-card .top{display:flex;justify-content:space-between;align-items:center;gap:8px}',
    P + ' .ct-card .fmt{font-family:Anton,sans-serif;text-transform:uppercase;font-size:14px;color:#7FF0DF;transform:skewX(-9deg);display:inline-block}',
    P + ' .ct-card .stg{font:700 10.5px "Space Grotesk",system-ui;text-transform:uppercase;letter-spacing:.1em;padding:3px 8px;border-radius:999px;border:1px solid rgba(246,244,232,.12);color:rgba(246,244,232,.62)}',
    P + ' .ct-card .stg.s3,' + P + ' .ct-card .stg.s4{color:#fff;border-color:#14A595;background:rgba(20,165,149,.25)}',
    P + ' .ct-card .stg.s5{color:#161616;background:#7FF0DF;border-color:#7FF0DF}',
    P + ' .ct-card .tt{font-weight:600;font-size:15.5px;line-height:1.25}',
    P + ' .ct-card .hk{color:rgba(246,244,232,.62);font-size:13.5px;font-style:italic;border-left:3px solid #14A595;padding-left:8px}',
    P + ' .ct-tags{display:flex;gap:5px;flex-wrap:wrap}',
    P + ' .ct-tag{font-size:11.5px;padding:2px 7px;border-radius:5px;background:rgba(246,244,232,.07);color:rgba(246,244,232,.8)}',
    P + ' .ct-tag.d{background:none;border:1px dashed rgba(246,244,232,.25)}',
    P + ' .ct-card .bot{display:flex;justify-content:space-between;align-items:center;margin-top:auto;font-size:12px;color:rgba(246,244,232,.55)}',
    P + ' .ct-avs{display:flex}',
    P + ' .ct-av{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:10.5px;font-weight:700;border:2px solid #1c1c1c;margin-left:-6px;background:#F6F4E8;color:#161616}',
    P + ' .ct-av:first-child{margin-left:0}',
    P + ' .ct-stats{font-size:11.5px;color:#7FF0DF}',
    P + ' .ct-empty{color:rgba(246,244,232,.55);padding:30px 0;text-align:center;grid-column:1/-1}',
    P + ' .ct-row{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid rgba(246,244,232,.08);flex-wrap:wrap}',
    P + ' .ct-row:last-child{border-bottom:none}',
    P + ' .ct-row input[type=text],' + P + ' .ct-row input[type=number]{background:#F6F4E8;color:#161616;border:0;border-radius:6px;padding:6px 8px;font:inherit;font-size:13.5px}',
    P + ' .ct-sws{display:flex;gap:5px;flex-wrap:wrap}',
    P + ' .ct-sws button{width:20px;height:20px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0}',
    P + ' .ct-sws button.on{border-color:#fff}',
    P + ' .ct-card2{background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.1);border-radius:12px;padding:14px 16px;margin-bottom:14px}',
    P + ' .ct-card2 h3{font:700 16px "Space Grotesk",system-ui;margin:0 0 6px}',
    P + ' .ct-tag.mv{border:1px solid rgba(127,240,223,.35);color:#7FF0DF;background:none}',
    P + ' .ct-lib{grid-template-columns:repeat(auto-fill,minmax(330px,1fr));align-items:start}',
    P + ' .ct-tpl{background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.1);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:8px;user-select:text;-webkit-user-select:text}',
    P + ' .ct-tpl .top{display:flex;justify-content:space-between;align-items:center;gap:8px}',
    P + ' .ct-tpl .fam{font:700 10.5px "Space Grotesk",system-ui;letter-spacing:.16em;text-transform:uppercase;color:#14A595}',
    P + ' .ct-tpl .stg{font:700 10.5px "Space Grotesk",system-ui;text-transform:uppercase;letter-spacing:.08em;padding:3px 8px;border-radius:999px;border:1px solid rgba(246,244,232,.14);color:rgba(246,244,232,.7)}',
    P + ' .ct-tpl .nm{font-family:Anton,sans-serif;text-transform:uppercase;font-size:21px;line-height:1.05;transform:skewX(-9deg);transform-origin:left}',
    P + ' .ct-tm{font-size:12px;color:rgba(246,244,232,.55)}',
    P + ' .ct-tw{font-size:13.5px;color:rgba(246,244,232,.78);line-height:1.45}',
    P + ' .ct-sl{background:rgba(0,0,0,.3);border:1px solid rgba(246,244,232,.08);border-radius:10px;padding:9px 11px;font-size:13.5px;line-height:1.45}',
    P + ' .ct-sl b{display:block;font:700 10.5px "Space Grotesk",system-ui;color:#7FF0DF;text-transform:uppercase;letter-spacing:.08em;margin-bottom:3px}',
    P + ' .ct-sl i{display:block;font-style:normal;font-size:12px;color:rgba(246,244,232,.5);margin-top:4px}',
    P + ' .ct-hk2{font-weight:700;font-size:16px;line-height:1.25;border-left:3px solid #14A595;padding-left:9px}',
    P + ' .ct-tb{font-size:13.5px;line-height:1.5;white-space:pre-line;color:rgba(246,244,232,.85)}',
    P + ' .ct-cta{font-size:13.5px;background:rgba(20,165,149,.12);border-left:3px solid #14A595;padding:8px 10px;border-radius:6px}',
    P + ' .ct-tact{display:flex;gap:8px;flex-wrap:wrap;margin-top:4px}',
    P + ' .ct-src{font-size:11.5px;color:rgba(246,244,232,.45);border-top:1px dashed rgba(246,244,232,.12);padding-top:6px}',
    '#ct-modal .ct-com{margin-top:20px;border-top:1px solid rgba(246,244,232,.12);padding-top:12px}',
    '#ct-modal .ct-com>label{font:700 10.5px "Space Grotesk",system-ui;text-transform:uppercase;letter-spacing:.14em;color:rgba(246,244,232,.55);display:block;margin-bottom:8px}',
    '#ct-modal .ct-cm{background:rgba(246,244,232,.05);border-radius:8px;padding:8px 10px;margin-bottom:6px}',
    '#ct-modal .ct-cm .h{font-size:12px;color:rgba(246,244,232,.55)}#ct-modal .ct-cm .h b{color:#F6F4E8}',
    '#ct-modal .ct-cm .b{font-size:14px;white-space:pre-line;margin-top:2px}',
    '#ct-modal .x2{background:none;border:none;color:rgba(246,244,232,.45);font-size:11.5px;cursor:pointer;text-decoration:underline;padding:0 0 0 6px}',
    '#ct-pop{position:fixed;z-index:9990;background:#1e1e1e;border:1px solid rgba(246,244,232,.16);border-radius:12px;padding:13px;width:280px;max-height:92vh;overflow:auto;box-shadow:0 12px 30px rgba(0,0,0,.5);display:grid;gap:9px;color:#F6F4E8;font-family:Inter,system-ui,sans-serif;font-size:13px}',
    '#ct-pop h3{margin:0;font-family:Anton,sans-serif;font-weight:400;text-transform:uppercase;font-size:19px;transform:skewX(-9deg);transform-origin:left}',
    '#ct-pop .sub{color:rgba(246,244,232,.6);font-size:12.5px}',
    '#ct-pop label{font:700 10.5px "Space Grotesk",system-ui;text-transform:uppercase;letter-spacing:.14em;color:rgba(246,244,232,.55);display:grid;gap:5px}',
    '#ct-pop select,#ct-pop textarea,#ct-pop input[type=text]{width:100%;background:#F6F4E8;color:#161616;border:0;border-radius:7px;padding:7px 9px;font:500 13px Inter,system-ui;text-transform:none;letter-spacing:0}',
    '#ct-pop .opts{display:flex;gap:5px;flex-wrap:wrap}',
    '#ct-pop .opts button{flex:1;border:1px solid rgba(246,244,232,.12);background:rgba(246,244,232,.05);color:#F6F4E8;border-radius:7px;padding:6px;font:500 12.5px Inter,system-ui;cursor:pointer;white-space:nowrap}',
    '#ct-pop .opts button.on{border-color:#14A595;background:rgba(20,165,149,.22)}',
    '#ct-pop .ck{display:flex;gap:8px;align-items:center;text-transform:none;letter-spacing:0;font:500 12.5px Inter,system-ui;color:#F6F4E8;grid-template-columns:none;cursor:pointer}',
    '#ct-pop .act{display:flex;gap:8px}',
    '#ct-pop .act button{flex:1;border:0;border-radius:8px;padding:9px;font:700 13px "Space Grotesk",system-ui;cursor:pointer}',
    '#ct-pop .ok{background:#0F8F80;color:#fff}#ct-pop .del{background:rgba(229,72,59,.15);color:#ffb3ab}',
    '#ct-ov{position:fixed;inset:0;background:rgba(0,0,0,.62);z-index:9998;display:none}#ct-ov.on{display:block}',
    '#ct-modal .ct-row{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid rgba(246,244,232,.08)}#ct-modal .ct-row:last-child{border-bottom:none}',
    '#ct-modal .ct-tag{font-size:12px;padding:3px 7px;border-radius:5px;background:rgba(246,244,232,.07);color:rgba(246,244,232,.8)}#ct-modal .ct-tag.d{background:none;border:1px dashed rgba(246,244,232,.25)}',
    '#ct-modal .ct-card2{background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.1);border-radius:12px}#ct-modal .ct-hint{color:rgba(246,244,232,.55);font-size:12.5px}',
    '#ct-modal{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(620px,94vw);max-height:90vh;overflow:auto;background:#1a1a1a;color:#F6F4E8;border-radius:12px;z-index:9999;padding:22px;display:none;font-family:Inter,system-ui,sans-serif;font-size:14px}',
    '#ct-modal.on{display:block}',
    '#ct-modal h3{font-family:Anton,sans-serif;font-weight:400;text-transform:uppercase;font-size:24px;margin:2px 0 4px;padding-right:30px;transform:skewX(-9deg);transform-origin:left}',
    '#ct-modal .x{position:absolute;z-index:2;top:10px;right:10px;background:none;border:none;color:rgba(246,244,232,.6);font-size:24px;cursor:pointer;width:36px;height:36px}',
    '#ct-modal .f{display:flex;flex-direction:column;gap:5px;margin-top:11px}',
    '#ct-modal .f label{font:700 10.5px "Space Grotesk",system-ui;text-transform:uppercase;letter-spacing:.14em;color:rgba(246,244,232,.55)}',
    '#ct-modal .f2{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
    '#ct-modal .f3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px}',
    '#ct-modal input,#ct-modal textarea,#ct-modal select{font:inherit;font-size:14px;background:#F6F4E8;color:#161616;border:0;border-radius:7px;padding:8px 10px;width:100%}',
    '#ct-modal .opts{display:flex;gap:6px;flex-wrap:wrap}',
    '#ct-modal .opt{background:none;border:1px solid rgba(246,244,232,.2);color:#F6F4E8;border-radius:7px;padding:7px 11px;font-size:13px;cursor:pointer}',
    '#ct-modal .opt.on{background:#F6F4E8;color:#161616}',
    '#ct-modal .act{display:flex;gap:10px;justify-content:space-between;margin-top:18px;flex-wrap:wrap}',
    '#ct-modal .ct-btn{background:#0F8F80;color:#fff;border:none;border-radius:8px;padding:11px 18px;font:700 14px "Space Grotesk",system-ui;cursor:pointer}',
    '#ct-modal .del{background:rgba(229,72,59,.15);color:#ffb3ab;border:none;border-radius:8px;padding:11px 16px;font:700 13px "Space Grotesk",system-ui;cursor:pointer}',
    '#ct-modal .meta{font-size:12px;color:rgba(246,244,232,.5);margin-top:4px}',
    '#ct-toast{font-family:Inter,system-ui,sans-serif;position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#F6F4E8;color:#161616;font-size:14px;padding:10px 16px;border-radius:8px;z-index:10000;opacity:0;transition:opacity .2s;pointer-events:none;max-width:90vw}',
    '#ct-toast.on{opacity:1}#ct-toast.bad{background:#F58A1F}',
    '@media(max-width:760px){' + P + ' .ct-layout{grid-template-columns:1fr}' + P + ' .ct-side{order:2}' + P + ' .ct-days{display:flex}' + P + ' .ct-who{margin-left:0}' + P + ' .ct-pal{cursor:pointer}' + P + ' .ct-nav b{min-width:0}' + P + ' .ct-month{gap:3px}' + P + ' .ct-mc{min-height:64px;padding:4px}' + P + ' .ct-mp{font-size:9.5px}' + P + ' .ct-mp em{display:none}}',
    '@media(max-width:560px){#ct-modal{top:auto;bottom:0;left:0;transform:none;width:100%;border-radius:14px 14px 0 0;max-height:92vh}#ct-modal .f2,#ct-modal .f3{grid-template-columns:1fr}}'
  ].join('\n');
  function injectCss() { if ($('#ct-css')) return; var s = document.createElement('style'); s.id = 'ct-css'; s.textContent = css; document.head.appendChild(s); }

  /* ---------- données ---------- */
  function rangeOf() {
    if (mode === 'month') {
      var a = new Date(monthRef.getFullYear(), monthRef.getMonth(), 1), b = new Date(monthRef.getFullYear(), monthRef.getMonth() + 1, 0);
      return [ymd(a), ymd(b)];
    }
    return [ymd(weekStart), ymd(addDays(weekStart, 6))];
  }
  function loadBase() {
    var c = client(); if (!c) return Promise.resolve();
    return Promise.all([
      c.from('content_members').select('*').order('sort').order('name'),
      c.from('content_projects').select('*').order('sort').order('name'),
      c.from('content_ideas').select('*').order('updated_at', { ascending: false }).limit(2000),
      c.from('content_templates').select('*').order('sort').order('created_at'),
      c.from('content_comments').select('idea_id').limit(10000),
      me() ? c.from('content_week_templates').select('*').eq('user_id', me()).maybeSingle() : null,
      me() ? c.from('content_week_applied').select('week').eq('user_id', me()) : null
    ]).then(function (r) {
      r.slice(0, 3).forEach(function (x) { if (x.error) throw x.error; });
      members = r[0].data || []; projects = r[1].data || []; ideas = r[2].data || [];
      templates = (r[3] && !r[3].error && r[3].data) || [];
      tplReady = !!(r[5] && !r[5].error);
      myTpl = tplReady ? r[5].data || null : null;
      if (r[6] && !r[6].error) (r[6].data || []).forEach(function (x) { appliedWeeks[x.week] = true; });
      commentCounts = {}; ((r[4] && !r[4].error && r[4].data) || []).forEach(function (x) { commentCounts[x.idea_id] = (commentCounts[x.idea_id] || 0) + 1; });
      if (!who) who = members.map(function (m) { return m.user_id; });
      else who = who.filter(function (id) { return member(id); });
      if (!who.length) who = members.map(function (m) { return m.user_id; });
      if (!activeProj || !proj(activeProj)) { var lp = liveProjects(); activeProj = lp.length ? lp[0].id : null; }
    });
  }
  function loadSlots() {
    var c = client(); if (!c) return Promise.resolve();
    var r = rangeOf();
    return Promise.all([
      c.from('content_slots').select('*').gte('day', r[0]).lte('day', r[1]).order('day').order('start_min'),
      c.rpc('content_busy', { d1: r[0], d2: r[1] })
    ]).then(function (x) {
      if (x[0].error) throw x[0].error;
      if (mode === 'month') monthSlots = x[0].data || [];
      else { slots = x[0].data || []; busy = (x[1] && !x[1].error && x[1].data) || []; }
    });
  }
  function loadAll(silent) {
    if (!silent) { loading = true; draw(); }
    return loadBase().then(loadSlots).then(autoFill).then(function () { loading = false; loadedOnce = true; draw(); })
      .catch(function (e) { loading = false; draw(); fail(e); });
  }
  function reloadSlots() { return loadSlots().then(autoFill).then(draw).catch(fail); }

  /* ---------- semaine type : recopiée à l'ouverture de chaque nouvelle semaine, puis ajustée à la main ---------- */
  function tplBlocks() { return (myTpl && Array.isArray(myTpl.blocks)) ? myTpl.blocks : []; }
  function tplRows(week) {
    return tplBlocks().filter(function (b) { return b.wd >= 0 && b.wd <= 6 && b.dur_min >= 30; }).map(function (b) {
      return { day: ymd(addDays(week, b.wd)), start_min: b.start_min, dur_min: b.dur_min, kind: KINDS[b.kind] ? b.kind : 'libre', title: b.title || '',
        project_id: b.project_id && proj(b.project_id) ? b.project_id : null, private: !!b.private, people: [me()], created_by: me() };
    });
  }
  function autoFill() {
    if (mode !== 'week' || !myTpl || !myTpl.auto || !tplBlocks().length || !member(me())) return Promise.resolve();
    var w = ymd(weekStart), first = myTpl.from_week && myTpl.from_week > ymd(monday(new Date())) ? myTpl.from_week : ymd(monday(new Date()));
    if (w < first || appliedWeeks[w]) return Promise.resolve();
    appliedWeeks[w] = true;
    var c = client();
    return c.from('content_week_applied').insert({ user_id: me(), week: w }).then(function (r) {
      if (r.error) { if (r.error.code !== '23505') appliedWeeks[w] = false; return; }
      return c.from('content_slots').insert(tplRows(weekStart)).then(function (x) {
        if (x.error) throw x.error;
        toast('Ta semaine type est posée : ajuste-la selon tes horaires');
        return loadSlots();
      });
    }).catch(fail);
  }
  function tplLabel(b) { return b.kind === 'libre' ? (b.title || 'Bloc libre') : KINDS[b.kind].l + (b.title ? ' · ' + b.title : ''); }
  function openWeekTpl() {
    var m = modalShell(), mine = function () { return slots.filter(function (s) { return s.created_by === me() && s.people.indexOf(me()) !== -1; }); };
    function render() {
      var bl = tplBlocks().slice().sort(function (a, b) { return a.wd - b.wd || a.start_min - b.start_min; });
      var days = JOURS.map(function (j, i) {
        var l = bl.filter(function (b) { return b.wd === i; });
        return '<div class="ct-row" style="align-items:flex-start"><b style="width:38px;font-family:Anton,sans-serif;font-weight:400;text-transform:uppercase">' + j + '</b><div style="flex:1;display:flex;flex-wrap:wrap;gap:5px">' +
          (l.length ? l.map(function (b) { var c = projColor(b.project_id); return '<span class="ct-tag" style="background:' + c + ';color:' + ink(c) + '">' + hm(b.start_min) + '–' + hm(b.start_min + b.dur_min) + ' ' + esc(tplLabel(b)) + (b.private ? ' 🔒' : '') + '</span>'; }).join('') : '<span class="ct-tag d">rien</span>') + '</div></div>';
      }).join('');
      m.innerHTML = '<button type="button" class="x" data-mx>×</button><h3>Ma semaine type</h3>' +
        '<div class="meta" style="font-size:13.5px;color:rgba(246,244,232,.75)">Ta semaine idéale. Elle se pose toute seule dans le planning quand tu ouvres une nouvelle semaine' + (myTpl && myTpl.from_week && myTpl.from_week > ymd(new Date()) ? ' (à partir du ' + parseYmd(myTpl.from_week).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) + ')' : '') + ', puis tu glisses, étires ou supprimes les blocs selon tes horaires. Les blocs 🔒 sont privés : les autres voient « Occupé ».</div>' +
        '<div class="ct-card2" style="margin:14px 0 0;padding:6px 12px">' + (bl.length ? days : '<div class="ct-hint" style="padding:8px 0">Pas encore de semaine type. Place tes blocs sur une semaine, puis « Garder cette semaine comme semaine type ».</div>') + '</div>' +
        '<label style="display:flex;gap:8px;align-items:center;margin-top:12px;cursor:pointer"><input type="checkbox" id="cw-auto"' + (!myTpl || myTpl.auto ? ' checked' : '') + ' style="width:auto"> Poser automatiquement chaque nouvelle semaine</label>' +
        '<div class="act"><button type="button" class="del" data-wclear>Vider mes blocs de cette semaine</button><span style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<button type="button" class="ct-btn" style="background:none;border:1px solid rgba(246,244,232,.25)" data-wsave>Garder cette semaine comme semaine type</button>' +
        (bl.length ? '<button type="button" class="ct-btn" data-wapply>Poser sur cette semaine</button>' : '') + '</span></div>';
    }
    function saveTpl(patch) {
      var row = Object.assign({ user_id: me(), blocks: tplBlocks(), auto: myTpl ? myTpl.auto : true, from_week: myTpl ? myTpl.from_week : null }, patch, { updated_at: new Date().toISOString() });
      return client().from('content_week_templates').upsert(row, { onConflict: 'user_id' }).select('*').single().then(function (r) { if (r.error) throw r.error; myTpl = r.data; });
    }
    render();
    m.onchange = function (e) { if (e.target.id === 'cw-auto') saveTpl({ auto: e.target.checked }).then(function () { toast(myTpl.auto ? 'Pose automatique activée' : 'Pose automatique coupée'); }).catch(fail); };
    m.onclick = function (e) {
      var t = e.target.closest('[data-mx],[data-wsave],[data-wapply],[data-wclear]'); if (!t) return;
      if (t.hasAttribute('data-mx')) { closeModal(); return; }
      var w = ymd(weekStart), c = client();
      if (t.hasAttribute('data-wsave')) {
        var l = mine(); if (!l.length) { toast('Aucun bloc à toi cette semaine.', true); return; }
        if (tplBlocks().length && !confirm('Remplacer ta semaine type par les ' + l.length + ' blocs de cette semaine ?')) return;
        saveTpl({ blocks: l.map(function (s) { return { wd: (parseYmd(s.day).getDay() + 6) % 7, start_min: s.start_min, dur_min: s.dur_min, kind: s.kind, title: s.title || '', project_id: s.project_id, private: !!s.private }; }) })
          .then(function () { appliedWeeks[w] = true; return c.from('content_week_applied').upsert({ user_id: me(), week: w }, { onConflict: 'user_id,week', ignoreDuplicates: true }); })
          .then(function () { render(); toast('Semaine type enregistrée'); }).catch(fail);
        return;
      }
      if (t.hasAttribute('data-wapply')) {
        var n = mine().length;
        if (n && !confirm('Tu as déjà ' + n + ' bloc' + (n > 1 ? 's' : '') + ' cette semaine. La semaine type s\'ajoute par-dessus. Continuer ?')) return;
        appliedWeeks[w] = true;
        c.from('content_slots').insert(tplRows(weekStart)).then(function (r) {
          if (r.error) throw r.error;
          return c.from('content_week_applied').upsert({ user_id: me(), week: w }, { onConflict: 'user_id,week', ignoreDuplicates: true });
        }).then(function () { closeModal(); toast('Semaine type posée'); return reloadSlots(); }).catch(fail);
        return;
      }
      if (t.hasAttribute('data-wclear')) {
        var ids = mine().map(function (s) { return s.id; }); if (!ids.length) { toast('Aucun bloc à toi cette semaine.', true); return; }
        if (!confirm('Supprimer tes ' + ids.length + ' blocs de cette semaine ? Ceux des autres ne bougent pas.')) return;
        c.from('content_slots').delete().in('id', ids).then(function (r) { if (r.error) throw r.error; closeModal(); toast('Semaine vidée'); return reloadSlots(); }).catch(fail);
      }
    };
  }

  /* ---------- rendu général ---------- */
  function draw() {
    var p = panel(); if (!p) return;
    closePop();
    var h = '<div class="ct-sur">Admin · Création de contenu</div><div class="ct-h1">' +
      (view === 'plan' ? 'Planning contenu' : view === 'ideas' ? "Banque d'idées" : view === 'lib' ? 'Bibliothèque' : 'Projets et équipe') + '</div><div class="ct-bar"></div>' +
      '<div class="ct-tabs">' + VIEWS.map(function (t) {
        return '<button type="button" data-view="' + t[0] + '" class="' + (view === t[0] ? 'on' : '') + '">' + t[1] + '</button>';
      }).join('') + '</div>';
    if (loading && !loadedOnce) h += '<div class="ct-empty">Chargement…</div>';
    else if (view === 'plan') h += drawPlan();
    else if (view === 'ideas') h += drawIdeas();
    else if (view === 'lib') h += drawLib();
    else h += drawTeam();
    p.innerHTML = h;
    if (view === 'plan' && mode === 'week') placeBlocks();
  }

  /* ---------- planning ---------- */
  function lanes() { return members.filter(function (m) { return who.indexOf(m.user_id) !== -1; }); }
  function weekLabel() {
    var a = weekStart, b = addDays(weekStart, 6);
    return 'Semaine du ' + a.getDate() + (a.getMonth() !== b.getMonth() ? ' ' + MOIS[a.getMonth()] : '') + ' au ' + b.getDate() + ' ' + MOIS[b.getMonth()];
  }
  function drawPlan() {
    var h = '<div class="ct-head"><div class="ct-switch"><button type="button" data-mode="week" class="' + (mode === 'week' ? 'on' : '') + '">Semaine</button><button type="button" data-mode="month" class="' + (mode === 'month' ? 'on' : '') + '">Mois</button></div>' +
      '<div class="ct-nav"><button type="button" class="ct-nb" data-nav="-1">‹</button><b>' + (mode === 'week' ? weekLabel() : MOIS[monthRef.getMonth()].replace(/^./, function (c) { return c.toUpperCase(); }) + ' ' + monthRef.getFullYear()) +
      '</b><button type="button" class="ct-nb" data-nav="1">›</button><button type="button" class="ct-nb t" data-nav="0">Aujourd\'hui</button>' +
      (mode === 'week' && tplReady && member(me()) ? '<button type="button" class="ct-nb t" data-wtpl>Ma semaine type</button>' : '') + '</div>';
    if (mode === 'week') h += '<div class="ct-who">' + members.map(function (m) { return '<button type="button" class="ct-chip ' + (who.indexOf(m.user_id) !== -1 ? 'on' : '') + '" data-who="' + m.user_id + '">' + esc(m.name) + '</button>'; }).join('') + '</div>';
    h += '</div>';
    if (!members.length) return h + '<div class="ct-card2"><h3>Personne dans l\'équipe pour l\'instant</h3><div class="ct-hint">Ajoute les gestionnaires dans l\'onglet « Projets et équipe » : chacun aura sa colonne dans le planning.</div></div>';
    h += drawKpis();
    if (mode === 'month') return h + drawMonth();
    var days = weekDays();
    h += '<div class="ct-days">' + days.map(function (d, i) { return '<button type="button" data-mday="' + i + '" class="' + (i === mDay ? 'on' : '') + '">' + JOURS[i] + ' ' + d.getDate() + '</button>'; }).join('') + '</div>';
    h += '<div class="ct-layout"><aside class="ct-side">' + drawSide() + '</aside><div class="ct-cal" id="ct-cal">' + drawGrid() + '</div></div>';
    return h;
  }
  function drawKpis() {
    var list = mode === 'month' ? monthSlots : slots;
    var ps = liveProjects().filter(function (p) { return p.weekly_goal > 0 || list.some(function (s) { return s.project_id === p.id; }); });
    if (!ps.length) return '';
    return '<div class="ct-kpis">' + ps.map(function (p) {
      var mine = list.filter(function (s) { return s.project_id === p.id; });
      var posts = mine.filter(function (s) { return s.kind === 'postage'; }).length;
      var goal = mode === 'month' ? Math.round(p.weekly_goal * 52 / 12) : p.weekly_goal;
      var parts = ['script', 'tournage', 'montage'].map(function (k) {
        var m = mine.filter(function (s) { return s.kind === k; }).reduce(function (a, s) { return a + s.dur_min; }, 0);
        return m ? KINDS[k].l + ' ' + hours(m) : '';
      }).filter(Boolean);
      return '<div class="ct-kpi" style="--c:' + p.color + '"><div class="l">' + esc(p.name) + '</div><span class="n">' + posts + (goal ? '<small> / ' + goal + '</small>' : '') + '</span> <span class="s" style="display:inline">posts ' + (mode === 'month' ? 'ce mois' : 'cette semaine') + '</span>' +
        (goal ? '<div class="pg"><i style="width:' + Math.min(100, posts / goal * 100) + '%"></i></div>' : '') +
        '<div class="s">' + (parts.join(' · ') || '&nbsp;') + '</div></div>';
    }).join('') + '</div>';
  }
  function drawSide() {
    var ap = proj(activeProj), c = ap ? ap.color : '#14A595';
    var h = '<div class="ct-sb"><div class="ct-st">Projets</div>' + liveProjects().map(function (p) {
      return '<div class="ct-pj ' + (p.id === activeProj ? 'on' : '') + '" data-proj="' + p.id + '"><i class="ct-dot" style="background:' + p.color + '"></i><span>' + esc(p.name) + '</span></div>';
    }).join('') + '<p class="ct-hint">Le projet sélectionné s\'applique aux nouveaux blocs.</p></div>';
    h += '<div class="ct-sb"><div class="ct-st">Moments à glisser</div>' + KORDER.map(function (k) {
      return '<div class="ct-pal" draggable="true" data-kind="' + k + '" style="background:' + c + ';color:' + ink(c) + '">' + KINDS[k].l + '<small>' + dur(KINDS[k].d * 30) + '</small></div>';
    }).join('') + '<p class="ct-hint">' + (narrowScreen() ? 'Touche un créneau vide pour ajouter un bloc.' : 'Glisse un moment sur le planning, ou clique un créneau vide. Étire le bas d\'un bloc pour changer sa durée.') + '</p></div>';
    var q = sideSearch.toLowerCase();
    var list = ideas.filter(function (i) { return i.stage < 5 && (!q || (i.title + ' ' + i.hook).toLowerCase().indexOf(q) !== -1); }).slice(0, 12);
    h += '<div class="ct-sb"><div class="ct-st">Idées à planifier</div><input class="ct-sidesearch" id="ct-sidesearch" placeholder="Chercher une idée…" value="' + esc(sideSearch) + '">' +
      (list.length ? list.map(function (i) {
        return '<div class="ct-idea" draggable="true" data-idea="' + i.id + '" style="--c:' + projColor(i.project_id) + '"><span class="f">' + esc(i.format || 'À définir') + '</span><div class="t">' + esc(i.title) + '</div><div class="e">' + STAGES[i.stage] + ' → <b>' + KINDS[NEXT_KIND[i.stage]].l + '</b></div></div>';
      }).join('') : '<div class="ct-hint">Aucune idée en cours. Ajoute-en dans la banque d\'idées.</div>') +
      (narrowScreen() ? '' : '<p class="ct-hint">Glisse une idée sur le planning : le moment proposé dépend de son étape.</p>') + '</div>';
    return h;
  }
  function visibleDays() { var d = weekDays(); return narrowScreen() ? [d[mDay]] : d; }
  function drawGrid() {
    var L = lanes(), days = visibleDays(), today = ymd(new Date());
    var h = '<div></div>' + days.map(function (d) {
      var i = (d.getDay() + 6) % 7;
      return '<div class="ct-dh ' + (ymd(d) === today ? 'today' : '') + '"><b>' + JOURS[i] + '</b><span>' + d.getDate() + ' ' + MCOURT[d.getMonth()] + '</span><div class="ct-lh">' +
        L.map(function (m) { return '<i title="' + esc(m.name) + '">' + esc(L.length > 1 && days.length > 1 ? (m.initials || m.name.slice(0, 1)) : m.name) + '</i>'; }).join('') + '</div></div>';
    }).join('');
    h += '<div class="ct-hours">' + Array.from({ length: END - START }, function (_, i) { return '<div>' + (START + i) + 'h</div>'; }).join('') + '</div>';
    days.forEach(function (d) {
      h += '<div class="ct-day ' + (ymd(d) === today ? 'today' : '') + '">' + L.map(function (m) { return '<div class="ct-lane" data-day="' + ymd(d) + '" data-p="' + m.user_id + '"></div>'; }).join('') + '</div>';
    });
    return h;
  }
  function placeBlocks() {
    var cal = $('#ct-cal'); if (!cal) return;
    var L = lanes(), days = visibleDays();
    cal.style.gridTemplateColumns = '40px repeat(' + days.length + ',minmax(' + (L.length * (days.length > 1 ? 34 : 60)) + 'px,1fr))';
    var narrow = L.length > 1 && days.length > 1;
    cal.classList.toggle('narrow', narrow);
    slots.forEach(function (s) {
      s.people.forEach(function (pid) {
        var lane = cal.querySelector('.ct-lane[data-day="' + s.day + '"][data-p="' + pid + '"]'); if (!lane) return;
        var c = projColor(s.project_id), el = document.createElement('div'), n = s.dur_min / 30;
        var titre = s.kind === 'libre' ? (s.title || 'Bloc libre') : (narrow ? KINDS[s.kind].a : KINDS[s.kind].l);
        var i = idea(s.idea_id), p = proj(s.project_id);
        el.className = 'ct-blk' + (n === 1 ? ' s1' : '') + (s.done ? ' done' : '') + (s.private ? ' priv' : '');
        el.dataset.id = s.id; el.dataset.p = pid;
        el.style.background = c; el.style.color = ink(c);
        el.style.top = slotTop(s.start_min) + 'px'; el.style.height = (n * H - 2) + 'px';
        el.title = (s.kind === 'libre' ? (s.title || 'Bloc libre') : KINDS[s.kind].l) + (p ? ' · ' + p.name : '') + ' · ' + hm(s.start_min) + '–' + hm(s.start_min + s.dur_min) +
          (i ? ' · ' + i.title : '') + (s.people.length > 1 ? ' · avec ' + s.people.map(mName).join(', ') : '') + (s.private ? ' · privé' : '');
        el.innerHTML = '<b>' + esc(titre) + '</b><div class="pj">' + esc(p ? p.name : '') + '</div><div class="i">' + hm(s.start_min) + '–' + hm(s.start_min + s.dur_min) + (i ? ' · ' + esc(i.title) : (s.kind !== 'libre' && s.title ? ' · ' + esc(s.title) : '')) + '</div><div class="rz"></div>';
        lane.appendChild(el);
      });
    });
    busy.forEach(function (s) {
      s.people.forEach(function (pid) {
        var lane = cal.querySelector('.ct-lane[data-day="' + s.day + '"][data-p="' + pid + '"]'); if (!lane) return;
        var el = document.createElement('div'), n = s.dur_min / 30;
        el.className = 'ct-blk busy' + (n === 1 ? ' s1' : '');
        el.style.top = slotTop(s.start_min) + 'px'; el.style.height = (n * H - 2) + 'px';
        el.title = 'Occupé · ' + hm(s.start_min) + '–' + hm(s.start_min + s.dur_min);
        el.innerHTML = '<b>Occupé</b>';
        lane.appendChild(el);
      });
    });
  }
  function drawMonth() {
    var y = monthRef.getFullYear(), m = monthRef.getMonth(), first = new Date(y, m, 1), off = (first.getDay() + 6) % 7, nd = new Date(y, m + 1, 0).getDate();
    var cells = Math.ceil((off + nd) / 7) * 7, today = ymd(new Date());
    var h = '<div class="ct-month">' + JOURS.map(function (j) { return '<div class="ct-mh">' + j + '</div>'; }).join('');
    for (var i = 0; i < cells; i++) {
      var dn = i - off + 1, inM = dn >= 1 && dn <= nd, key = inM ? ymd(new Date(y, m, dn)) : '';
      var posts = inM ? monthSlots.filter(function (s) { return s.day === key && s.kind === 'postage'; }) : [];
      h += '<div class="ct-mc ' + (inM ? '' : 'out') + (key === today ? ' today' : '') + '"' + (inM ? ' data-goday="' + key + '"' : '') + '><span class="n">' + (inM ? dn : '') + '</span>' +
        posts.map(function (s) {
          var i2 = idea(s.idea_id), p = proj(s.project_id);
          return '<div class="ct-mp ' + (s.done ? 'done' : '') + '" style="--c:' + projColor(s.project_id) + '"><em>' + esc((i2 && i2.format) || 'Post') + (p ? ' · ' + esc(p.name) : '') + (s.done ? ' · publié' : '') + '</em>' + esc(i2 ? i2.title : (s.title || 'Postage')) + '</div>';
        }).join('') + '</div>';
    }
    return h + '</div><p class="ct-hint">Les postages du mois. Clique un jour pour ouvrir sa semaine.</p>';
  }

  /* ---------- planning : glisser depuis la palette ou les idées (souris) ---------- */
  function slotAt(lane, clientY, n) {
    var r = lane.getBoundingClientRect();
    return Math.max(0, Math.min(SL - n, Math.floor((clientY - r.top) / H)));
  }
  function ghost(lane, s, n) {
    clearGhost();
    var g = document.createElement('div'); g.className = 'ct-ghost'; g.style.top = s * H + 'px'; g.style.height = n * H + 'px';
    lane.appendChild(g); lane.classList.add('over');
  }
  function clearGhost() { $$('.ct-ghost').forEach(function (g) { g.remove(); }); $$('.ct-lane.over').forEach(function (l) { l.classList.remove('over'); }); }
  function onDragStart(e) {
    var p = e.target.closest && e.target.closest('#' + PANEL_ID + ' [data-kind],#' + PANEL_ID + ' [data-idea]'); if (!p) return;
    if (p.dataset.kind) dragInfo = { kind: p.dataset.kind };
    else { var i = idea(p.dataset.idea); if (!i) return; dragInfo = { kind: NEXT_KIND[i.stage], idea: i }; }
    try { e.dataTransfer.setData('text/plain', 'ct'); e.dataTransfer.effectAllowed = 'copy'; } catch (x) {}
  }
  function onDragOver(e) {
    if (!dragInfo) return; var lane = e.target.closest && e.target.closest('.ct-lane'); if (!lane) return;
    e.preventDefault(); var n = KINDS[dragInfo.kind].d; ghost(lane, slotAt(lane, e.clientY, n), n);
  }
  function onDrop(e) {
    if (!dragInfo) return; var lane = e.target.closest && e.target.closest('.ct-lane'); if (!lane) return;
    e.preventDefault(); var d = dragInfo; dragInfo = null; clearGhost();
    var n = KINDS[d.kind].d;
    var row = {
      day: lane.dataset.day, start_min: START * 60 + slotAt(lane, e.clientY, n) * 30, dur_min: n * 30, kind: d.kind,
      project_id: d.idea ? (d.idea.project_id || activeProj) : activeProj, idea_id: d.idea ? d.idea.id : null,
      people: [lane.dataset.p], created_by: me()
    };
    insertSlot(row, true);
  }
  function insertSlot(row, openAfter) {
    client().from('content_slots').insert(row).select('*').single().then(function (r) {
      if (r.error) throw r.error;
      slots.push(r.data); draw();
      if (openAfter) openPop(r.data.id, row.people[0]);
    }).catch(fail);
  }

  /* ---------- planning : déplacer / étirer (souris et doigt) ---------- */
  function onPointerDown(e) {
    var el = e.target.closest && e.target.closest('#ct-cal .ct-blk');
    if (!el || el.classList.contains('busy')) return;
    var s = slots.find(function (x) { return x.id === el.dataset.id; }); if (!s) return;
    act = { s: s, el: el, p: el.dataset.p, mode: e.target.classList.contains('rz') ? 'rz' : 'mv', x0: e.clientX, y0: e.clientY, d0: s.dur_min, moved: false,
      off: Math.floor((e.clientY - el.getBoundingClientRect().top) / H), to: null };
    try { el.setPointerCapture(e.pointerId); } catch (x) {}
    e.preventDefault();
  }
  function onPointerMove(e) {
    if (!act) return;
    if (Math.abs(e.clientY - act.y0) > 4 || Math.abs(e.clientX - act.x0) > 4) act.moved = true;
    if (!act.moved) return;
    var s = act.s;
    if (act.mode === 'rz') {
      var maxN = SL - (s.start_min - START * 60) / 30;
      var n = Math.max(1, Math.min(maxN, act.d0 / 30 + Math.round((e.clientY - act.y0) / H)));
      act.newDur = n * 30;
      $$('#ct-cal .ct-blk[data-id="' + s.id + '"]').forEach(function (b) { b.style.height = (n * H - 2) + 'px'; b.classList.toggle('s1', n === 1); });
    } else {
      act.el.classList.add('drag');
      var lane = document.elementsFromPoint(e.clientX, e.clientY).find(function (x) { return x.classList && x.classList.contains('ct-lane'); });
      if (lane) {
        var n2 = s.dur_min / 30, st = Math.max(0, Math.min(SL - n2, Math.floor((e.clientY - lane.getBoundingClientRect().top) / H) - act.off));
        act.to = { day: lane.dataset.day, p: lane.dataset.p, start: START * 60 + st * 30 };
        ghost(lane, st, n2);
      }
    }
  }
  function onPointerUp() {
    if (!act) return;
    var a = act; act = null; clearGhost();
    if (!a.moved) { openPop(a.s.id, a.p); return; }
    var s = a.s, patch = {};
    if (a.mode === 'rz') { if (a.newDur && a.newDur !== s.dur_min) patch.dur_min = a.newDur; }
    else if (a.to) {
      if (a.to.day !== s.day) patch.day = a.to.day;
      if (a.to.start !== s.start_min) patch.start_min = a.to.start;
      if (a.to.p !== a.p && s.people.indexOf(a.to.p) === -1) { var pp = s.people.slice(); pp[pp.indexOf(a.p)] = a.to.p; patch.people = pp; }
    }
    if (!Object.keys(patch).length) { draw(); return; }
    updateSlot(s, patch);
  }
  function updateSlot(s, patch) {
    var before = Object.assign({}, s);
    Object.assign(s, patch); draw();
    patch.updated_at = new Date().toISOString();
    return client().from('content_slots').update(patch).eq('id', s.id).then(function (r) {
      if (r.error) { Object.assign(s, before); draw(); throw r.error; }
    }).catch(fail);
  }
  function onLaneClick(e) {
    var lane = e.target.classList && e.target.classList.contains('ct-lane') ? e.target : null;
    if (!lane || act || popJustClosed) return;
    var n = KINDS.script.d;
    openPop(null, lane.dataset.p, { day: lane.dataset.day, start_min: START * 60 + slotAt(lane, e.clientY, n) * 30, dur_min: n * 30, kind: 'script', project_id: activeProj, idea_id: null, people: [lane.dataset.p], note: '', title: '', done: false, private: false });
  }

  /* ---------- planning : fenêtre d'un bloc ---------- */
  function closePop() { var p = $('#ct-pop'); if (p) p.remove(); pop = null; }
  function openPop(id, lanePid, draft) {
    closePop();
    var s = id ? slots.find(function (x) { return x.id === id; }) : null;
    var d = Object.assign({}, s || draft); d.people = (d.people || []).slice();
    pop = { id: id, d: d };
    var el = document.createElement('div'); el.id = 'ct-pop';
    document.body.appendChild(el);
    renderPop();
    var anchor = id ? ($('#ct-cal .ct-blk[data-id="' + id + '"][data-p="' + lanePid + '"]') || $('#ct-cal .ct-blk[data-id="' + id + '"]')) : $('#ct-cal .ct-lane[data-day="' + d.day + '"][data-p="' + lanePid + '"]');
    var r = anchor ? anchor.getBoundingClientRect() : { left: 20, right: 20, top: 80 };
    var w = 280, x = r.right + 10, y = id ? r.top : r.top + slotTop(d.start_min);
    if (x + w > window.innerWidth - 8) x = r.left - w - 10;
    if (x < 8) x = Math.max(8, (window.innerWidth - w) / 2);
    y = Math.max(8, Math.min(y, window.innerHeight - el.offsetHeight - 8));
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }
  function renderPop() {
    var el = $('#ct-pop'); if (!el || !pop) return;
    var d = pop.d, k = KINDS[d.kind];
    var dt = parseYmd(d.day), ji = (dt.getDay() + 6) % 7;
    var ideaOpts = ideas.filter(function (i) { return i.stage < 5 || i.id === d.idea_id; });
    el.innerHTML = '<h3>' + esc(d.kind === 'libre' ? (d.title || 'Bloc libre') : k.l) + '</h3>' +
      '<div class="sub">' + JOURS[ji] + ' ' + dt.getDate() + ' ' + MOIS[dt.getMonth()] + ' · ' + hm(d.start_min) + '–' + hm(d.start_min + d.dur_min) + ' (' + dur(d.dur_min) + ')</div>' +
      '<label>Moment<div class="opts">' + KORDER.map(function (kk) { return '<button type="button" data-pkind="' + kk + '" class="' + (kk === d.kind ? 'on' : '') + '">' + KINDS[kk].a + '</button>'; }).join('') + '</div></label>' +
      '<label>Durée<select id="ct-pdur">' + Array.from({ length: 16 }, function (_, i) { var m = (i + 1) * 30; return '<option value="' + m + '"' + (m === d.dur_min ? ' selected' : '') + '>' + dur(m) + '</option>'; }).join('') + '</select></label>' +
      '<label>Projet<div class="opts">' + liveProjects().map(function (p) { return '<button type="button" data-pproj="' + p.id + '" class="' + (p.id === d.project_id ? 'on' : '') + '"><i class="ct-dot" style="background:' + p.color + ';width:11px;height:11px;border-width:1px;vertical-align:-1px;margin-right:4px"></i>' + esc(p.name) + '</button>'; }).join('') + '</div></label>' +
      '<label>Titre<input type="text" id="ct-ptitle" maxlength="80" value="' + esc(d.title || '') + '" placeholder="' + (d.kind === 'libre' ? 'Coaching, rendez-vous, perso…' : 'Facultatif') + '"></label>' +
      '<label>Qui<div class="opts">' + members.map(function (m) { return '<button type="button" data-ppl="' + m.user_id + '" class="' + (d.people.indexOf(m.user_id) !== -1 ? 'on' : '') + '">' + esc(m.name) + '</button>'; }).join('') + '</div></label>' +
      (d.kind !== 'libre' ? '<label>Idée liée<select id="ct-pidea"><option value="">— aucune —</option>' + ideaOpts.map(function (i) { return '<option value="' + i.id + '"' + (i.id === d.idea_id ? ' selected' : '') + '>' + esc(i.title) + ' (' + STAGES[i.stage] + ')</option>'; }).join('') + '</select></label>' : '') +
      '<label>Note<textarea rows="2" id="ct-pnote" placeholder="Lieu, matériel, qui filme…">' + esc(d.note || '') + '</textarea></label>' +
      '<label class="ck"><input type="checkbox" id="ct-ppriv"' + (d.private ? ' checked' : '') + '> Privé : les autres voient seulement « Occupé »</label>' +
      (pop.id ? '<label class="ck"><input type="checkbox" id="ct-pdone"' + (d.done ? ' checked' : '') + '> Fait</label>' : '') +
      '<div class="act">' + (pop.id ? '<button type="button" class="del" data-pdel>Supprimer</button>' : '<button type="button" class="del" data-pclose>Annuler</button>') + '<button type="button" class="ok" data-pok>' + (pop.id ? 'Enregistrer' : 'Ajouter') + '</button></div>';
  }
  function readPop() {
    var d = pop.d;
    var t = $('#ct-ptitle'); if (t) d.title = t.value.trim();
    var n = $('#ct-pnote'); if (n) d.note = n.value;
    var i = $('#ct-pidea'); if (i) d.idea_id = i.value || null;
    var pv = $('#ct-ppriv'); if (pv) d.private = pv.checked;
    var dn = $('#ct-pdone'); if (dn) d.done = dn.checked;
    var du = $('#ct-pdur'); if (du) d.dur_min = Math.min(+du.value, END * 60 - d.start_min);
  }
  function onPopClick(e) {
    if (!pop) return;
    var t = e.target.closest('button'); if (!t) return;
    var d = pop.d;
    if (t.dataset.pkind) { readPop(); var was = d.kind; d.kind = t.dataset.pkind; if (!pop.id && was !== d.kind) d.dur_min = Math.min(KINDS[d.kind].d * 30, END * 60 - d.start_min); if (d.kind === 'libre') d.idea_id = null; renderPop(); return; }
    if (t.dataset.pproj) { readPop(); d.project_id = t.dataset.pproj; renderPop(); return; }
    if (t.dataset.ppl) {
      readPop(); var k = t.dataset.ppl, ix = d.people.indexOf(k);
      if (ix === -1) d.people.push(k); else if (d.people.length > 1) d.people.splice(ix, 1);
      renderPop(); return;
    }
    if (t.hasAttribute('data-pclose')) { closePop(); return; }
    if (t.hasAttribute('data-pdel')) {
      var id = pop.id; closePop();
      client().from('content_slots').delete().eq('id', id).then(function (r) {
        if (r.error) throw r.error; slots = slots.filter(function (s) { return s.id !== id; }); draw(); toast('Bloc supprimé');
      }).catch(fail);
      return;
    }
    if (t.hasAttribute('data-pok')) {
      readPop();
      var row = { day: d.day, start_min: d.start_min, dur_min: d.dur_min, kind: d.kind, title: d.title || '', project_id: d.project_id || null, idea_id: d.kind === 'libre' ? null : (d.idea_id || null), people: d.people, note: d.note || '', private: !!d.private };
      if (!pop.id) { row.created_by = me(); closePop(); insertSlot(row, false); return; }
      var s = slots.find(function (x) { return x.id === pop.id; }); row.done = !!d.done;
      var becameDone = row.done && !s.done; closePop();
      updateSlot(s, row).then(function () { if (becameDone) advanceIdea(s); });
    }
  }
  // Un moment fait fait avancer l'idée liée (scripting fait → Scriptée, postage fait → Publiée)
  function advanceIdea(s) {
    var i = idea(s.idea_id), st = DONE_STAGE[s.kind];
    if (!i || st == null || i.stage >= st) return;
    i.stage = st;
    client().from('content_ideas').update({ stage: st, updated_at: new Date().toISOString() }).eq('id', i.id).then(function (r) {
      if (r.error) throw r.error; toast('Idée « ' + i.title + ' » passée à : ' + STAGES[st]); draw();
    }).catch(fail);
  }

  /* ---------- banque d'idées (cartes + filtres) ---------- */
  function drawIdeas() {
    var h = '<div class="ct-quick"><input id="ct-qi" placeholder="+ Une idée en vitesse : le titre suffit, on complète plus tard…" maxlength="140"><button type="button" class="ct-btn" data-qadd>Ajouter</button></div>';
    var fdefs = [
      ['format', 'Format', FORMATS.map(function (x) { return [x, x]; })],
      ['style', 'Style', STYLES.map(function (x) { return [x, x]; })],
      ['stage', 'Étape', STAGES.map(function (x, i) { return [String(i), x]; })],
      ['people', 'Qui', members.map(function (m) { return [m.user_id, m.name]; })],
      ['project', 'Projet', liveProjects().map(function (p) { return [p.id, p.name]; })]
    ];
    h += '<div class="ct-filters">' + fdefs.map(function (f) {
      if (!f[2].length) return '';
      return '<div class="ct-frow"><span class="ct-fl">' + f[1] + '</span>' + f[2].map(function (o) {
        return '<button type="button" class="ct-chip ' + (F[f[0]].indexOf(o[0]) !== -1 ? 'on' : '') + '" data-fk="' + f[0] + '" data-fv="' + esc(o[0]) + '">' + esc(o[1]) + '</button>';
      }).join('') + '</div>';
    }).join('') + '<input class="ct-search" id="ct-search" placeholder="Rechercher un titre, une accroche, un script…" value="' + esc(search) + '"></div>';
    h += '<div class="ct-grid" id="ct-grid">' + ideaCards() + '</div>';
    return h;
  }
  function filteredIdeas() {
    var q = search.toLowerCase();
    return ideas.filter(function (i) {
      return (!F.format.length || F.format.indexOf(i.format) !== -1) &&
        (!F.style.length || F.style.indexOf(i.style) !== -1) &&
        (!F.stage.length || F.stage.indexOf(String(i.stage)) !== -1) &&
        (!F.people.length || i.people.some(function (p) { return F.people.indexOf(p) !== -1; })) &&
        (!F.project.length || F.project.indexOf(i.project_id) !== -1) &&
        (!q || (i.title + ' ' + i.hook + ' ' + i.script + ' ' + i.notes).toLowerCase().indexOf(q) !== -1);
    });
  }
  function ideaCards() {
    var l = filteredIdeas();
    if (!ideas.length) return '<div class="ct-empty">Aucune idée pour l\'instant. Écris la première dans le champ du dessus.</div>';
    if (!l.length) return '<div class="ct-empty">Aucune idée avec ces filtres.</div>';
    return l.map(function (i) {
      var p = proj(i.project_id), st = i.stats || {};
      var nf = function (x) { return Number(x).toLocaleString('fr-FR'); };
      var stats = [st.vues ? nf(st.vues) + ' vues' : '', st.enregistrements ? nf(st.enregistrements) + ' enreg.' : '', st.partages ? nf(st.partages) + ' partages' : ''].filter(Boolean).join(' · ');
      return '<div class="ct-card" data-open="' + i.id + '" style="--c:' + (p ? p.color : 'rgba(246,244,232,.1)') + '">' +
        '<div class="top"><span class="fmt">' + esc(i.format || 'À définir') + '</span><span class="stg s' + i.stage + '">' + STAGES[i.stage] + '</span></div>' +
        '<div class="tt">' + esc(i.title) + '</div>' + (i.hook ? '<div class="hk">' + esc(i.hook) + '</div>' : '') +
        '<div class="ct-tags">' + (i.style ? '<span class="ct-tag">' + esc(i.style) + '</span>' : '') + (i.theme ? '<span class="ct-tag d">' + esc(i.theme) + '</span>' : '') + (p ? '<span class="ct-tag" style="color:' + p.color + '">' + esc(p.name) + '</span>' : '') +
        (i.movements || []).map(function (id) { var mv = mvName(id); return mv ? '<span class="ct-tag mv">' + esc(mv) + '</span>' : ''; }).join('') + '</div>' +
        (stats ? '<div class="ct-stats">' + stats + '</div>' : '') +
        '<div class="bot"><div class="ct-avs">' + i.people.map(function (pid) { return '<div class="ct-av" title="' + esc(mName(pid)) + '">' + esc(mIni(pid)) + '</div>'; }).join('') + '</div><span>' + [i.script ? 'Script prêt' : '', commentCounts[i.id] ? commentCounts[i.id] + ' comm.' : ''].filter(Boolean).join(' · ') + '</span></div></div>';
    }).join('');
  }
  function quickAdd() {
    var inp = $('#ct-qi'); if (!inp) return; var t = inp.value.trim(); if (!t) return;
    inp.value = '';
    client().from('content_ideas').insert({ title: t, project_id: activeProj, people: me() && member(me()) ? [me()] : [], created_by: me() }).select('*').single().then(function (r) {
      if (r.error) throw r.error; ideas.unshift(r.data); var g = $('#ct-grid'); if (g) g.innerHTML = ideaCards(); toast('Idée ajoutée');
    }).catch(fail);
  }

  /* ---------- fiche idée ---------- */
  function modalShell() {
    var ov = $('#ct-ov'); if (!ov) { ov = document.createElement('div'); ov.id = 'ct-ov'; ov.onclick = closeModal; document.body.appendChild(ov); }
    var m = $('#ct-modal'); if (!m) { m = document.createElement('div'); m.id = 'ct-modal'; document.body.appendChild(m); }
    ov.classList.add('on'); m.classList.add('on'); return m;
  }
  function closeModal() { var o = $('#ct-ov'), m = $('#ct-modal'); if (o) o.classList.remove('on'); if (m) { m.classList.remove('on'); m.innerHTML = ''; m.onclick = null; m.oninput = null; m.onchange = null; } }
  function selectOpts(list, cur) { return '<option value="">—</option>' + list.map(function (x) { return '<option' + (x === cur ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + (cur && list.indexOf(cur) === -1 ? '<option selected>' + esc(cur) + '</option>' : ''); }
  function openIdea(id) {
    var src = idea(id); if (!src) return;
    var d = JSON.parse(JSON.stringify(src));
    var m = modalShell();
    function render() {
      var st = d.stats || {};
      m.innerHTML = '<button type="button" class="x" data-mx>×</button><h3>' + esc(d.title || 'Idée') + '</h3>' +
        '<div class="f"><label>Titre</label><input id="ci-title" maxlength="140" value="' + esc(d.title) + '"></div>' +
        '<div class="f"><label>Accroche (les 3 premières secondes)</label><input id="ci-hook" maxlength="200" value="' + esc(d.hook) + '"></div>' +
        '<div class="f3"><div class="f"><label>Format</label><select id="ci-format">' + selectOpts(FORMATS, d.format) + '</select></div>' +
        '<div class="f"><label>Style</label><select id="ci-style">' + selectOpts(STYLES, d.style) + '</select></div>' +
        '<div class="f"><label>Thème</label><select id="ci-theme">' + selectOpts(THEMES, d.theme) + '</select></div></div>' +
        '<div class="f"><label>Projet</label><div class="opts">' + liveProjects().map(function (p) { return '<button type="button" class="opt ' + (p.id === d.project_id ? 'on' : '') + '" data-iproj="' + p.id + '"><i class="ct-dot" style="background:' + p.color + ';width:11px;height:11px;border-width:1px;vertical-align:-1px;margin-right:5px"></i>' + esc(p.name) + '</button>'; }).join('') + '</div></div>' +
        '<div class="f"><label>Étape</label><div class="opts">' + STAGES.map(function (s, i) { return '<button type="button" class="opt ' + (i === d.stage ? 'on' : '') + '" data-istage="' + i + '">' + s + '</button>'; }).join('') + '</div></div>' +
        '<div class="f"><label>Qui s\'en occupe</label><div class="opts">' + members.map(function (mm) { return '<button type="button" class="opt ' + (d.people.indexOf(mm.user_id) !== -1 ? 'on' : '') + '" data-ippl="' + mm.user_id + '">' + esc(mm.name) + '</button>'; }).join('') + '</div></div>' +
        '<div class="f"><label>Mouvements liés</label><div class="opts">' + (d.movements || []).map(function (id) { return '<button type="button" class="opt on" data-imvdel="' + id + '">' + esc(mvName(id) || 'Mouvement') + ' ×</button>'; }).join('') + '</div>' +
        (allMovements().length ? '<input id="ci-mv" placeholder="Ajouter un mouvement de la bibliothèque…" autocomplete="off"><div class="opts" id="ci-mvres"></div>' : '<div class="meta">Bibliothèque de mouvements non chargée.</div>') + '</div>' +
        '<div class="f"><label>Script</label><textarea id="ci-script" rows="6" placeholder="Hook, problème, solution + preuve, CTA…">' + esc(d.script) + '</textarea></div>' +
        '<div class="f"><label>Liens (inspiration, rushes…)</label><textarea id="ci-links" rows="2">' + esc(d.links) + '</textarea></div>' +
        '<div class="f"><label>Notes</label><textarea id="ci-notes" rows="2">' + esc(d.notes) + '</textarea></div>' +
        (d.stage === 5 ? '<div class="f3"><div class="f"><label>Vues</label><input id="ci-vues" type="number" min="0" value="' + esc(st.vues || '') + '"></div><div class="f"><label>Enregistrements</label><input id="ci-enr" type="number" min="0" value="' + esc(st.enregistrements || '') + '"></div><div class="f"><label>Partages</label><input id="ci-par" type="number" min="0" value="' + esc(st.partages || '') + '"></div></div>' : '') +
        '<div class="meta">Créée le ' + new Date(src.created_at).toLocaleDateString('fr-FR') + (src.created_by && member(src.created_by) ? ' par ' + esc(mName(src.created_by)) : '') + '</div>' +
        '<div class="act"><button type="button" class="del" data-idel>Supprimer</button><button type="button" class="ct-btn" data-isave>Enregistrer</button></div>' +
        '<div class="ct-com"><label>Commentaires</label><div id="ci-comments"></div><textarea id="ci-com" rows="2" placeholder="Écrire à l\'équipe…" maxlength="4000"></textarea><div style="text-align:right;margin-top:6px"><button type="button" class="ct-btn" data-icom>Envoyer</button></div></div>';
      drawComments();
    }
    var comments = null;
    function drawComments() {
      var box = $('#ci-comments'); if (!box) return;
      if (!comments) { box.innerHTML = '<div class="meta">Chargement…</div>'; return; }
      box.innerHTML = comments.length ? comments.map(function (x) {
        return '<div class="ct-cm"><div class="h"><b>' + esc(mName(x.author)) + '</b> · ' + new Date(x.created_at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) +
          (x.author === me() ? ' <button type="button" class="x2" data-icomdel="' + x.id + '">Supprimer</button>' : '') + '</div><div class="b">' + esc(x.body) + '</div></div>';
      }).join('') : '<div class="meta">Pas encore de commentaire.</div>';
    }
    client().from('content_comments').select('*').eq('idea_id', d.id).order('created_at').then(function (r) {
      if (r.error) throw r.error; comments = r.data || []; drawComments();
    }).catch(fail);
    function read() {
      ['title', 'hook', 'format', 'style', 'theme', 'script', 'links', 'notes'].forEach(function (k) { var e = $('#ci-' + k); if (e) d[k] = e.value; });
      var v = $('#ci-vues'); if (v) d.stats = { vues: +v.value || 0, enregistrements: +$('#ci-enr').value || 0, partages: +$('#ci-par').value || 0 };
    }
    if (!d.movements) d.movements = [];
    render();
    m.oninput = function (e) {
      if (e.target.id !== 'ci-mv') return;
      var q = e.target.value.trim().toLowerCase(), box = $('#ci-mvres'); if (!box) return;
      var l = q.length < 2 ? [] : allMovements().filter(function (x) { return d.movements.indexOf(x.id) === -1 && (x.name || '').toLowerCase().indexOf(q) !== -1; }).slice(0, 8);
      box.innerHTML = l.map(function (x) { return '<button type="button" class="opt" data-imv="' + x.id + '">+ ' + esc(x.name) + '</button>'; }).join('');
    };
    m.onclick = function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.hasAttribute('data-mx')) { closeModal(); return; }
      if (t.dataset.imv) { read(); d.movements.push(t.dataset.imv); render(); var mi = $('#ci-mv'); if (mi) mi.focus(); return; }
      if (t.dataset.imvdel) { read(); d.movements = d.movements.filter(function (x) { return x !== t.dataset.imvdel; }); render(); return; }
      if (t.hasAttribute('data-icom')) {
        var ta = $('#ci-com'), txt = ta ? ta.value.trim() : ''; if (!txt) return;
        t.disabled = true;
        client().from('content_comments').insert({ idea_id: d.id, author: me(), body: txt }).select('*').single().then(function (r) {
          t.disabled = false; if (r.error) throw r.error;
          (comments = comments || []).push(r.data); commentCounts[d.id] = (commentCounts[d.id] || 0) + 1; ta.value = ''; drawComments();
        }).catch(function (er) { t.disabled = false; fail(er); });
        return;
      }
      if (t.dataset.icomdel) {
        var cid = t.dataset.icomdel;
        client().from('content_comments').delete().eq('id', cid).then(function (r) {
          if (r.error) throw r.error; comments = comments.filter(function (x) { return x.id !== cid; }); commentCounts[d.id] = Math.max(0, (commentCounts[d.id] || 1) - 1); drawComments();
        }).catch(fail);
        return;
      }
      if (t.dataset.iproj) { read(); d.project_id = d.project_id === t.dataset.iproj ? null : t.dataset.iproj; render(); return; }
      if (t.dataset.istage) { read(); d.stage = +t.dataset.istage; render(); return; }
      if (t.dataset.ippl) { read(); var k = t.dataset.ippl, ix = d.people.indexOf(k); if (ix === -1) d.people.push(k); else d.people.splice(ix, 1); render(); return; }
      if (t.hasAttribute('data-idel')) {
        if (!confirm('Supprimer cette idée ? Les blocs du planning qui y sont liés restent, sans idée liée.')) return;
        client().from('content_ideas').delete().eq('id', d.id).then(function (r) {
          if (r.error) throw r.error; ideas = ideas.filter(function (i) { return i.id !== d.id; });
          slots.forEach(function (s) { if (s.idea_id === d.id) s.idea_id = null; }); closeModal(); draw(); toast('Idée supprimée');
        }).catch(fail);
        return;
      }
      if (t.hasAttribute('data-isave')) {
        read(); if (!d.title.trim()) { toast('Il faut un titre', true); return; }
        var row = { title: d.title.trim(), hook: d.hook.trim(), format: d.format, style: d.style, theme: d.theme, project_id: d.project_id, stage: d.stage, people: d.people, script: d.script, links: d.links, notes: d.notes, stats: d.stats || {}, movements: d.movements || [], updated_at: new Date().toISOString() };
        t.disabled = true;
        client().from('content_ideas').update(row).eq('id', d.id).then(function (r) {
          t.disabled = false; if (r.error) throw r.error;
          Object.assign(src, row); ideas.sort(function (a, b) { return a.updated_at < b.updated_at ? 1 : -1; }); closeModal(); draw(); toast('Idée enregistrée');
        }).catch(function (e) { t.disabled = false; fail(e); });
      }
    };
  }

  /* ---------- mouvements (bibliothèque de l'app, chargée par core.js) ---------- */
  function allMovements() { try { return typeof movements !== 'undefined' && Array.isArray(movements) ? movements : []; } catch (e) { return []; } }
  function mvName(id) { var m = allMovements().find(function (x) { return x.id === id; }); return m ? m.name : ''; }

  /* ---------- bibliothèque de modèles ---------- */
  function tplOf(kind) { return templates.filter(function (t) { return t.kind === kind; }); }
  function tplText(t) {
    var b = t.body || {};
    if (t.kind === 'story') return t.name + '\n' + (b.steps || []).map(function (s, i) { return 'Slide ' + (i + 1) + ' · ' + s.title + ' : ' + s.text + (s.note ? ' (' + s.note + ')' : ''); }).join('\n');
    if (t.kind === 'post') return b.hook + '\n\n' + b.body + '\n\nCTA : ' + b.cta;
    if (t.kind === 'ad') return t.name + '\n\nHOOKS\n' + (b.hooks || []).map(function (h, i) { return (i + 1) + '. ' + h; }).join('\n') + '\n\nPROBLÈME\n' + b.probleme + '\n\nSOLUTION + PREUVE\n' + b.solution + '\n\nCTA\n' + b.cta;
    if (t.kind === 'guide') return t.name + '\n\n' + (b.sections || []).map(function (s) { return s.title + '\n' + s.text; }).join('\n\n');
    return b.text || '';
  }
  function tplFormat(t) {
    if (t.kind === 'story') return 'Story';
    if (t.kind === 'ad') return 'Ad';
    if (t.kind !== 'post') return '';
    var l = (t.label || '').toLowerCase();
    if (l.indexOf('carousel') !== -1 || l.indexOf('carrousel') !== -1) return 'Carrousel';
    if (l.indexOf('reel') !== -1 || l.indexOf('caméra') !== -1 || l.indexOf('vidéo') !== -1) return 'Reel';
    return 'Post photo';
  }
  function tplStyle(t) {
    var l = (t.label || '').toLowerCase(), f = t.family || '';
    if (l.indexOf('face caméra') !== -1) return 'Face cam';
    if (/Preuve|Histoires d/.test(f)) return 'Témoignage';
    if (/Pédagogie/.test(f)) return 'Explicatif';
    if (/Coulisses|Ambiance/.test(f)) return 'Coulisses';
    if (t.kind === 'post') return 'Storytelling';
    return '';
  }
  function tplHook(t) {
    var b = t.body || {};
    if (t.kind === 'post') return b.hook || '';
    if (t.kind === 'ad') return (b.hooks || [])[0] || '';
    if (t.kind === 'story') return ((b.steps || [])[0] || {}).text || '';
    if (t.kind === 'hook') return b.text || '';
    return '';
  }
  function copyText(txt, btn) {
    var ok = function () { if (btn) { var o = btn.textContent; btn.textContent = 'Copié ✓'; setTimeout(function () { btn.textContent = o; }, 1500); } };
    try { navigator.clipboard.writeText(txt).then(ok, function () { fallback(); }); } catch (e) { fallback(); }
    function fallback() { var ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); ok(); } catch (x) { toast('Copie impossible', true); } ta.remove(); }
  }
  function ideaFromTpl(t) {
    var row = {
      title: t.kind === 'hook' ? (t.body && t.body.text || t.name).slice(0, 140) : t.name, hook: tplHook(t).slice(0, 200), format: tplFormat(t), style: tplStyle(t),
      project_id: activeProj, people: me() && member(me()) ? [me()] : [], script: t.kind === 'hook' ? '' : tplText(t),
      notes: 'Modèle : ' + t.name + (t.source ? ' (' + t.source + ')' : ''), created_by: me()
    };
    client().from('content_ideas').insert(row).select('*').single().then(function (r) {
      if (r.error) throw r.error; ideas.unshift(r.data); view = 'ideas'; draw(); openIdea(r.data.id);
      toast('Idée créée : remplace les crochets par du vrai');
    }).catch(fail);
  }
  function drawLib() {
    var h = '<div class="ct-head"><div class="ct-who" style="margin-left:0">' + TKINDS.map(function (k) {
      var n = tplOf(k[0]).length;
      return '<button type="button" class="ct-chip ' + (TK === k[0] ? 'on' : '') + '" data-tk="' + k[0] + '">' + k[1] + (n ? ' · ' + n : '') + '</button>';
    }).join('') + '</div><button type="button" class="ct-btn" data-tadd style="margin-left:auto">+ Ajouter une accroche ou un script</button></div>';
    var list = tplOf(TK), fams = ['Tout'];
    list.forEach(function (t) { if (t.family && fams.indexOf(t.family) === -1) fams.push(t.family); });
    if (fams.length > 2) h += '<div class="ct-frow" style="margin-bottom:10px">' + fams.map(function (f) {
      return '<button type="button" class="ct-chip ' + (TF === f ? 'on' : '') + '" data-tf="' + esc(f) + '">' + esc(f) + (f === 'Tout' ? '' : ' · ' + list.filter(function (t) { return t.family === f; }).length) + '</button>';
    }).join('') + '</div>';
    h += '<input class="ct-search" id="ct-tsearch" placeholder="Rechercher dans les modèles…" value="' + esc(tsearch) + '" style="width:100%;margin-bottom:12px">';
    if (TK === 'ad' || TK === 'story' || TK === 'post') h += '<p class="ct-hint" style="margin:0 0 12px">La règle : les crochets se remplissent avec du vrai. Vrais prénoms, vraies phrases, vrais chiffres.</p>';
    h += '<div class="ct-grid ct-lib" id="ct-tgrid">' + tplCards() + '</div>';
    return h;
  }
  function tplCards() {
    var q = tsearch.toLowerCase();
    var l = tplOf(TK).filter(function (t) { return (TF === 'Tout' || t.family === TF) && (!q || (t.name + ' ' + t.why + ' ' + JSON.stringify(t.body)).toLowerCase().indexOf(q) !== -1); });
    if (!l.length) return '<div class="ct-empty">' + (TK === 'hook' || TK === 'script' ? 'Rien pour l\'instant. Ajoute vos accroches et scripts qui marchent avec le bouton du dessus.' : 'Aucun modèle trouvé.') + '</div>';
    return l.map(function (t) {
      var b = t.body || {}, inner = '';
      if (t.kind === 'story') inner = (t.freq ? '<div class="ct-tm">Quand : ' + esc(t.freq) + '</div>' : '') + (t.why ? '<div class="ct-tw">' + esc(t.why) + '</div>' : '') +
        (b.steps || []).map(function (s, i) { return '<div class="ct-sl"><b>Slide ' + (i + 1) + ' · ' + esc(s.title) + '</b>' + esc(s.text) + (s.note ? '<i>' + esc(s.note) + '</i>' : '') + '</div>'; }).join('');
      else if (t.kind === 'post') inner = '<div class="ct-hk2">' + esc(b.hook) + '</div><div class="ct-tb">' + esc(b.body) + '</div><div class="ct-cta">CTA : ' + esc(b.cta) + '</div>';
      else if (t.kind === 'ad') inner = '<div class="ct-tm">' + esc(t.why) + '</div><div class="ct-sl"><b>A · 3 hooks</b>' + (b.hooks || []).map(function (x, i) { return (i + 1) + '. ' + esc(x); }).join('<br>') + '</div>' +
        '<div class="ct-sl"><b>B · Problème</b>' + esc(b.probleme) + '</div><div class="ct-sl"><b>C · Solution + preuve</b>' + esc(b.solution) + '</div><div class="ct-cta">D · CTA : ' + esc(b.cta) + '</div>';
      else if (t.kind === 'guide') inner = (t.why ? '<div class="ct-tw">' + esc(t.why) + '</div>' : '') + (b.sections || []).map(function (s) { return '<div class="ct-sl"><b>' + esc(s.title) + '</b>' + esc(s.text) + '</div>'; }).join('');
      else inner = '<div class="ct-tb">' + esc(b.text) + '</div>';
      return '<div class="ct-tpl"><div class="top"><span class="fam">' + esc(t.family || (t.kind === 'hook' ? 'Accroche' : 'Script')) + '</span>' + (t.label ? '<span class="stg">' + esc(t.label) + '</span>' : '') + '</div>' +
        '<div class="nm">' + esc(t.name) + '</div>' + inner +
        '<div class="ct-tact"><button type="button" class="ct-ln" data-tcopy="' + t.id + '">Copier</button>' + (t.kind !== 'guide' ? '<button type="button" class="ct-btn" data-tidea="' + t.id + '">→ Créer une idée</button>' : '') +
        (t.created_by ? '<button type="button" class="ct-ln" data-tdel="' + t.id + '" style="margin-left:auto">Supprimer</button>' : '') + '</div>' +
        (t.source ? '<div class="ct-src">Source : ' + esc(t.source) + '</div>' : (t.created_by ? '<div class="ct-src">Ajouté par ' + esc(mName(t.created_by)) + '</div>' : '')) + '</div>';
    }).join('');
  }
  function openTplForm() {
    var m = modalShell(), kind = TK === 'script' ? 'script' : 'hook';
    function render() {
      m.innerHTML = '<button type="button" class="x" data-mx>×</button><h3>Ajouter à la bibliothèque</h3>' +
        '<div class="f"><label>Type</label><div class="opts"><button type="button" class="opt ' + (kind === 'hook' ? 'on' : '') + '" data-tk2="hook">Accroche</button><button type="button" class="opt ' + (kind === 'script' ? 'on' : '') + '" data-tk2="script">Script</button></div></div>' +
        '<div class="f"><label>Nom</label><input id="ct-tn" maxlength="100" placeholder="' + (kind === 'hook' ? 'Ex. Contraste âge / exploit' : 'Ex. Reel erreur technique en 3 temps') + '"></div>' +
        '<div class="f"><label>Famille (facultatif)</label><input id="ct-tf" maxlength="60" placeholder="Pédagogie, preuve, vente…"></div>' +
        '<div class="f"><label>' + (kind === 'hook' ? 'L\'accroche' : 'Le script') + '</label><textarea id="ct-tt" rows="' + (kind === 'hook' ? 3 : 10) + '" maxlength="6000"></textarea></div>' +
        '<div class="act"><span></span><button type="button" class="ct-btn" data-tsave>Ajouter</button></div>';
    }
    render();
    m.oninput = null;
    m.onclick = function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.hasAttribute('data-mx')) { closeModal(); return; }
      if (t.dataset.tk2) { var keep = [$('#ct-tn').value, $('#ct-tf').value, $('#ct-tt').value]; kind = t.dataset.tk2; render(); $('#ct-tn').value = keep[0]; $('#ct-tf').value = keep[1]; $('#ct-tt').value = keep[2]; return; }
      if (t.hasAttribute('data-tsave')) {
        var name = $('#ct-tn').value.trim(), txt = $('#ct-tt').value.trim();
        if (!txt) { toast('Le texte est vide', true); return; }
        if (!name) name = txt.split('\n')[0].slice(0, 100);
        t.disabled = true;
        client().from('content_templates').insert({ kind: kind, family: $('#ct-tf').value.trim(), name: name, body: { text: txt }, sort: 9000, created_by: me() }).select('*').single().then(function (r) {
          t.disabled = false; if (r.error) throw r.error; templates.push(r.data); TK = kind; TF = 'Tout'; closeModal(); draw(); toast('Ajouté à la bibliothèque');
        }).catch(function (er) { t.disabled = false; fail(er); });
      }
    };
  }

  /* ---------- projets et équipe ---------- */
  function drawTeam() {
    var h = '<div class="ct-card2"><h3>Projets</h3><div class="ct-hint" style="margin:0 0 6px">La couleur des blocs dans le planning, et l\'objectif de posts par semaine (0 = pas de compteur).</div>' +
      projects.map(function (p) {
        return '<div class="ct-row" data-prow="' + p.id + '" style="' + (p.archived ? 'opacity:.45' : '') + '"><i class="ct-dot" style="background:' + p.color + '"></i>' +
          '<input type="text" data-pname="' + p.id + '" value="' + esc(p.name) + '" maxlength="40" style="width:150px">' +
          '<span class="ct-sws">' + SWATCHES.map(function (c) { return '<button type="button" data-pcol="' + c + '" data-pfor="' + p.id + '" class="' + (c.toLowerCase() === p.color.toLowerCase() ? 'on' : '') + '" style="background:' + c + '"></button>'; }).join('') + '</span>' +
          '<label style="font-size:12.5px;color:rgba(246,244,232,.62)">Objectif <input type="number" min="0" max="50" data-pgoal="' + p.id + '" value="' + p.weekly_goal + '" style="width:60px"> posts / sem.</label>' +
          '<button type="button" class="ct-ln" data-parch="' + p.id + '">' + (p.archived ? 'Réactiver' : 'Archiver') + '</button></div>';
      }).join('') +
      '<div style="margin-top:10px"><button type="button" class="ct-btn" data-padd>+ Ajouter un projet</button></div></div>';
    h += '<div class="ct-card2"><h3>Équipe (gestionnaires contenu)</h3><div class="ct-hint" style="margin:0 0 6px">Chaque personne de l\'équipe a sa colonne dans le planning. ' +
      (superadmin() ? 'Les gestionnaires qui ne sont pas admins Upside Down accèdent au module par le bouton « Contenu » de la barre du bas, sans le reste de l\'admin.' : 'Seuls les admins Upside Down peuvent modifier l\'équipe.') + '</div>' +
      (members.length ? members.map(function (m) {
        return '<div class="ct-row"><div class="ct-av" style="width:30px;height:30px">' + esc(m.initials || m.name.slice(0, 1)) + '</div>' +
          (superadmin() ? '<input type="text" data-mname="' + m.user_id + '" value="' + esc(m.name) + '" maxlength="30" style="width:140px"><input type="text" data-mini="' + m.user_id + '" value="' + esc(m.initials) + '" maxlength="3" style="width:52px" title="Initiales">' +
            '<input type="number" data-msort="' + m.user_id + '" value="' + m.sort + '" style="width:60px" title="Ordre des colonnes"><button type="button" class="ct-ln" data-mdel="' + m.user_id + '">Retirer</button>'
            : '<b>' + esc(m.name) + '</b>') + '</div>';
      }).join('') : '<div class="ct-hint">Personne pour l\'instant.</div>') +
      (superadmin() ? '<div class="ct-row"><input type="text" id="ct-msearch" placeholder="Ajouter : nom d\'un compte…" style="flex:1;min-width:180px"><button type="button" class="ct-btn" data-msearch>Chercher</button></div><div id="ct-mres"></div>' : '') + '</div>';
    return h;
  }
  function saveProject(id, patch) {
    var p = proj(id); if (!p) return; Object.assign(p, patch);
    client().from('content_projects').update(patch).eq('id', id).then(function (r) { if (r.error) throw r.error; }).catch(function (e) { fail(e); loadAll(true); });
  }
  function saveMember(id, patch) {
    var m = member(id); if (!m) return; Object.assign(m, patch);
    client().from('content_members').update(patch).eq('user_id', id).then(function (r) { if (r.error) throw r.error; }).catch(function (e) { fail(e); loadAll(true); });
  }
  function searchProfiles() {
    var q = ($('#ct-msearch') || {}).value; q = (q || '').trim(); var box = $('#ct-mres'); if (!box) return;
    if (q.length < 2) { box.innerHTML = '<div class="ct-hint">Tape au moins 2 lettres.</div>'; return; }
    client().from('profiles').select('id,full_name,role').ilike('full_name', '%' + q.replace(/[%_]/g, '') + '%').limit(8).then(function (r) {
      if (r.error) throw r.error;
      var l = (r.data || []).filter(function (p) { return !member(p.id); });
      box.innerHTML = l.length ? l.map(function (p) { return '<div class="ct-row"><span style="flex:1">' + esc(p.full_name || 'Sans nom') + ' <small style="color:rgba(246,244,232,.5)">' + esc(p.role || '') + '</small></span><button type="button" class="ct-btn" data-madd="' + p.id + '" data-mn="' + esc(p.full_name || '') + '">Ajouter</button></div>'; }).join('') : '<div class="ct-hint">Aucun compte trouvé.</div>';
    }).catch(fail);
  }

  /* ---------- évènements ---------- */
  function onClick(e) {
    var p = panel(); if (!p || !p.contains(e.target)) return;
    var t = e.target.closest('[data-view],[data-mode],[data-nav],[data-who],[data-mday],[data-proj],[data-goday],[data-fk],[data-qadd],[data-open],[data-pcol],[data-parch],[data-padd],[data-mdel],[data-msearch],[data-madd],[data-tk],[data-tf],[data-tadd],[data-tcopy],[data-tidea],[data-tdel],[data-wtpl]');
    if (!t) { if (view === 'plan' && mode === 'week') onLaneClick(e); return; }
    var c = client();
    if (t.dataset.view) { view = t.dataset.view; draw(); return; }
    if (t.hasAttribute('data-wtpl')) { openWeekTpl(); return; }
    if (t.dataset.tk) { TK = t.dataset.tk; TF = 'Tout'; draw(); return; }
    if (t.dataset.tf) { TF = t.dataset.tf; draw(); return; }
    if (t.hasAttribute('data-tadd')) { openTplForm(); return; }
    var tpl = function (id) { return templates.find(function (x) { return x.id === id; }); };
    if (t.dataset.tcopy) { var tc = tpl(t.dataset.tcopy); if (tc) copyText(tplText(tc), t); return; }
    if (t.dataset.tidea) { var ti = tpl(t.dataset.tidea); if (ti) ideaFromTpl(ti); return; }
    if (t.dataset.tdel) {
      var td = tpl(t.dataset.tdel); if (!td || !confirm('Supprimer « ' + td.name + ' » de la bibliothèque ?')) return;
      c.from('content_templates').delete().eq('id', td.id).then(function (r) { if (r.error) throw r.error; templates = templates.filter(function (x) { return x !== td; }); draw(); }).catch(fail);
      return;
    }
    if (t.dataset.mode) {
      if (t.dataset.mode === mode) return; mode = t.dataset.mode;
      if (mode === 'month') monthRef = new Date(weekStart.getFullYear(), weekStart.getMonth(), Math.min(28, weekStart.getDate()) + 3);
      loading = true; draw(); reloadSlots().then(function () { loading = false; }); return;
    }
    if (t.dataset.nav != null) {
      var n = +t.dataset.nav;
      if (mode === 'week') { weekStart = n ? addDays(weekStart, 7 * n) : monday(new Date()); if (!n) mDay = (new Date().getDay() + 6) % 7; }
      else monthRef = n ? new Date(monthRef.getFullYear(), monthRef.getMonth() + n, 1) : new Date();
      reloadSlots(); return;
    }
    if (t.dataset.goday) { weekStart = monday(parseYmd(t.dataset.goday)); mDay = (parseYmd(t.dataset.goday).getDay() + 6) % 7; mode = 'week'; reloadSlots(); return; }
    if (t.dataset.who) { var k = t.dataset.who, ix = who.indexOf(k); if (ix !== -1) { if (who.length > 1) who.splice(ix, 1); } else who.push(k); draw(); return; }
    if (t.dataset.mday) { mDay = +t.dataset.mday; draw(); return; }
    if (t.dataset.proj) { activeProj = t.dataset.proj; draw(); return; }
    if (t.dataset.fk) { var a = F[t.dataset.fk], v = t.dataset.fv, j = a.indexOf(v); if (j === -1) a.push(v); else a.splice(j, 1); draw(); return; }
    if (t.hasAttribute('data-qadd')) { quickAdd(); return; }
    if (t.dataset.open) { openIdea(t.dataset.open); return; }
    if (t.dataset.pcol) { saveProject(t.dataset.pfor, { color: t.dataset.pcol }); draw(); return; }
    if (t.dataset.parch) { var pr = proj(t.dataset.parch); saveProject(pr.id, { archived: !pr.archived }); if (activeProj === pr.id) activeProj = null; loadAll(true); return; }
    if (t.hasAttribute('data-padd')) {
      var name = prompt('Nom du projet ?'); if (!name || !name.trim()) return;
      c.from('content_projects').insert({ name: name.trim().slice(0, 40), color: SWATCHES[(projects.length * 3) % SWATCHES.length], sort: projects.length + 1 }).select('*').single().then(function (r) {
        if (r.error) throw r.error; projects.push(r.data); draw(); toast('Projet ajouté');
      }).catch(fail);
      return;
    }
    if (t.dataset.mdel) {
      if (!confirm('Retirer ' + mName(t.dataset.mdel) + ' de l\'équipe ? Ses blocs restent dans la base mais n\'apparaissent plus dans le planning.')) return;
      c.from('content_members').delete().eq('user_id', t.dataset.mdel).then(function (r) { if (r.error) throw r.error; loadAll(true); }).catch(fail);
      return;
    }
    if (t.hasAttribute('data-msearch')) { searchProfiles(); return; }
    if (t.dataset.madd) {
      var nm = (t.dataset.mn || '').split(' ')[0] || 'Membre';
      c.from('content_members').insert({ user_id: t.dataset.madd, name: nm, initials: nm.slice(0, 1).toUpperCase(), sort: members.length + 1 }).then(function (r) {
        if (r.error) throw r.error; who = null; toast(nm + ' ajouté(e) à l\'équipe'); loadAll(true);
      }).catch(fail);
    }
  }
  function onInput(e) {
    var p = panel(); if (!p || !p.contains(e.target)) return;
    if (e.target.id === 'ct-search') { search = e.target.value; var g = $('#ct-grid'); if (g) g.innerHTML = ideaCards(); }
    if (e.target.id === 'ct-tsearch') { tsearch = e.target.value; var tg = $('#ct-tgrid'); if (tg) tg.innerHTML = tplCards(); }
    if (e.target.id === 'ct-sidesearch') {
      sideSearch = e.target.value; var pos = e.target.selectionStart; draw();
      var s = $('#ct-sidesearch'); if (s) { s.focus(); try { s.setSelectionRange(pos, pos); } catch (x) {} }
    }
  }
  function onChange(e) {
    var p = panel(); if (!p || !p.contains(e.target)) return;
    var d = e.target.dataset;
    if (d.pname) { var v = e.target.value.trim(); if (v) saveProject(d.pname, { name: v.slice(0, 40) }); }
    if (d.pgoal) saveProject(d.pgoal, { weekly_goal: Math.max(0, Math.min(50, parseInt(e.target.value, 10) || 0)) });
    if (d.mname) { var n = e.target.value.trim(); if (n) saveMember(d.mname, { name: n.slice(0, 30) }); }
    if (e.target.hasAttribute('data-mini')) saveMember(e.target.getAttribute('data-mini'), { initials: e.target.value.trim().slice(0, 3) });
    if (d.msort) saveMember(d.msort, { sort: parseInt(e.target.value, 10) || 0 });
  }
  function onKey(e) {
    if (e.key === 'Escape') { closePop(); closeModal(); return; }
    if (e.key !== 'Enter') return;
    if (e.target.id === 'ct-qi') { e.preventDefault(); quickAdd(); }
    if (e.target.id === 'ct-msearch') { e.preventDefault(); searchProfiles(); }
  }
  var popJustClosed = false;
  function onDocPointerDown(e) {
    var pp = $('#ct-pop');
    popJustClosed = false;
    if (pp && !pp.contains(e.target) && !(e.target.closest && e.target.closest('#ct-cal .ct-blk'))) { closePop(); popJustClosed = true; }
  }
  var bound = false;
  function bind() {
    if (bound) return; bound = true;
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('keydown', onKey);
    document.addEventListener('dragstart', onDragStart);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('drop', onDrop);
    document.addEventListener('dragend', function () { dragInfo = null; clearGhost(); });
    document.addEventListener('pointerdown', function (e) { onDocPointerDown(e); onPointerDown(e); }, true);
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', function () { act = null; clearGhost(); draw(); });
    document.addEventListener('click', function (e) { var pp = $('#ct-pop'); if (pp && pp.contains(e.target)) onPopClick(e); });
    var lastW = window.innerWidth;
    window.addEventListener('resize', function () { var w = window.innerWidth; if ((w < 760) !== (lastW < 760) && panelVisible()) draw(); lastW = w; });
    // rafraîchit le planning de temps en temps (travail à plusieurs)
    setInterval(function () {
      if (!panelVisible() || act || pop || $('#ct-modal.on') || document.hidden || view !== 'plan') return;
      reloadSlots();
    }, 60000);
  }
  function panelVisible() { var p = panel(); return !!(p && p.offsetParent); }
  function open(v) { view = v || view; injectCss(); bind(); loadAll(); }

  /* ---------- membres non admin : onglet « Contenu » du bouton Admin (gestion-nav.js) ---------- */
  var mgrReg = false;
  function ensureMgrPage() {
    if (!window.UDGestion) return;
    if (!mgrReg) {
      mgrReg = true;
      UDGestion.register('contenu', { label: 'Contenu', order: 2, allowed: function () { return isMember && !superadmin(); }, open: function () { open(); } });
    }
    if (!isMember || superadmin()) { UDGestion.sync(); return; }
    var h = UDGestion.host('contenu');
    if (h && !panel()) { var p = document.createElement('div'); p.id = PANEL_ID; h.appendChild(p); }
    UDGestion.sync();
  }

  /* ---------- onglets admin (repris par le menu admin-nav.js) ---------- */
  function ensureTabs() {
    checkMember(); ensureMgrPage();
    var page = document.getElementById('page-admin'), bar = page && page.querySelector('.admin-tabs');
    if (!superadmin()) { Object.keys(BTNS).forEach(function (k) { var b = document.getElementById(BTNS[k]); if (b) b.style.display = 'none'; }); return; }
    if (!bar) return;
    if (!panel() || !page.contains(panel())) { var p = document.createElement('div'); p.className = 'admin-panel'; p.id = PANEL_ID; page.appendChild(p); }
    [['plan', 'Planning contenu'], ['ideas', "Banque d'idées"], ['lib', 'Bibliothèque'], ['team', 'Projets et équipe']].forEach(function (t) {
      var b = document.getElementById(BTNS[t[0]]);
      if (!b) {
        b = document.createElement('button'); b.type = 'button'; b.className = 'admin-tab-btn'; b.id = BTNS[t[0]]; b.textContent = t[1];
        b.addEventListener('click', function () {
          document.querySelectorAll('.admin-tab-btn').forEach(function (x) { x.classList.remove('active'); });
          document.querySelectorAll('#page-admin .admin-panel').forEach(function (x) { x.classList.remove('active'); });
          b.classList.add('active'); panel().classList.add('active');
          open(t[0]);
        });
        bar.appendChild(b);
      }
      if (b.style.display === 'none') b.style.display = '';
    });
  }

  function init() { ensureTabs(); setInterval(ensureTabs, 1500); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
