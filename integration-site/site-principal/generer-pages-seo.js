#!/usr/bin/env node
/*
 * SEO : génère coach.html, athlete.html et mentions-legales.html à partir de index.html,
 * et pro.html à partir de boutique.html.
 * Chaque fichier a ses propres <title>, description, canonical et balises Open Graph,
 * et affiche directement la bonne section, sans attendre le JavaScript.
 * Google voit ainsi /coach, /athlete, /mentions-legales et /pro comme de vraies pages, pas comme des copies de l'accueil.
 *
 * À relancer après chaque modification de index.html ou boutique.html, avant le déploiement :
 *   node generer-pages-seo.js
 */
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const src = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');

const metaMatch = src.match(/window\.__UDT_META=(\{.*?\});\n/);
if (!metaMatch) throw new Error('window.__UDT_META introuvable dans index.html');
const META = JSON.parse(metaMatch[1]);

const PAGES = [
  { id: 'coach', file: 'coach.html', url: 'https://upsidedown-training.fr/coach', nav: 1 },
  { id: 'athlete', file: 'athlete.html', url: 'https://upsidedown-training.fr/athlete', nav: 2 },
  { id: 'legal', file: 'mentions-legales.html', url: 'https://upsidedown-training.fr/mentions-legales' },
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function replaceOnce(html, re, by, label) {
  if (typeof re === 'string' ? !html.includes(re) : !re.test(html)) throw new Error('Motif introuvable : ' + label);
  return html.replace(re, by);
}

for (const p of PAGES) {
  const [title, desc] = META[p.id];
  let h = src;
  h = replaceOnce(h, /<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`, 'title');
  h = replaceOnce(h, /<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(desc)}">`, 'description');
  h = replaceOnce(h, /<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${p.url}">`, 'canonical');
  h = replaceOnce(h, /<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(title)}">`, 'og:title');
  h = replaceOnce(h, /<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(desc)}">`, 'og:description');
  h = replaceOnce(h, /<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${p.url}">`, 'og:url');

  // Section visible dès le HTML brut
  h = replaceOnce(h, '<div id="page-home" class="page active">', '<div id="page-home" class="page">', 'page-home active');
  h = replaceOnce(h, new RegExp(`<div id="page-${p.id}" class="page"`), `<div id="page-${p.id}" class="page active"`, `page-${p.id}`);

  // Lien de navigation actif
  h = replaceOnce(h, `<a href="/" class="nav-link active"`, `<a href="/" class="nav-link"`, 'nav accueil');
  if (p.nav) h = replaceOnce(h, `<a href="/${p.id}" class="nav-link"`, `<a href="/${p.id}" class="nav-link active"`, `nav ${p.id}`);

  // Un seul <h1> par page : celui de la section affichée. Les autres titres principaux
  // sont des <h2 data-h1> (même rendu, voir le CSS .coach-hero / .athlete-hero).
  let sections = 0;
  h = h.replace(/<div id="page-(home|coach|athlete|legal)" class="page[^"]*"[^>]*>[\s\S]*?(?=<div id="page-|<script>\s*\nfunction showPage)/g, (block, id) => {
    sections++;
    return id === p.id
      ? block.replace(/<h2 data-h1(\s[^>]*)?>([\s\S]*?)<\/h2>/g, '<h1$1>$2</h1>')
      : block.replace(/<h1(\s[^>]*)?>([\s\S]*?)<\/h1>/g, '<h2 data-h1$1>$2</h2>');
  });
  if (sections !== 4) throw new Error('Sections trouvées : ' + sections + ' (4 attendues)');
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) throw new Error('Il doit rester exactement un <h1> dans ' + p.file);

  h = h.replace('<!DOCTYPE html>', '<!DOCTYPE html>\n<!-- Fichier généré par generer-pages-seo.js depuis index.html : ne pas modifier à la main. -->');
  fs.writeFileSync(path.join(dir, p.file), h);
  console.log('Écrit :', p.file);
}

/* ── /pro : même fichier que /shop (boutique.html), avec la vue Pro affichée ── */
{
  const shop = fs.readFileSync(path.join(dir, 'boutique.html'), 'utf8');
  const m = shop.match(/window\.__SHOP_META=(\{.*?\});\n/);
  if (!m) throw new Error('window.__SHOP_META introuvable dans boutique.html');
  const [title, desc, url] = JSON.parse(m[1]).pro;
  let h = shop;
  h = replaceOnce(h, /<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`, 'pro title');
  h = replaceOnce(h, /<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(desc)}">`, 'pro description');
  h = replaceOnce(h, /<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`, 'pro canonical');
  h = replaceOnce(h, /<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(title)}">`, 'pro og:title');
  h = replaceOnce(h, /<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(desc)}">`, 'pro og:description');
  h = replaceOnce(h, /<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${url}">`, 'pro og:url');
  h = replaceOnce(h, '<main class="page active" id="page-shop">', '<main class="page" id="page-shop">', 'page-shop active');
  h = replaceOnce(h, '<main class="page" id="page-pro">', '<main class="page active" id="page-pro">', 'page-pro');
  h = replaceOnce(h, '<h1 class="big">Shop</h1>', '<h2 class="big" data-h1>Shop</h2>', 'h1 shop');
  h = replaceOnce(h, /<h2 class="big" data-h1>(Personnali&shy;sation)<\/h2>/, '<h1 class="big">$1</h1>', 'h1 pro');
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) throw new Error('Il doit rester exactement un <h1> dans pro.html');
  h = h.replace('<!DOCTYPE html>', '<!DOCTYPE html>\n<!-- Fichier généré par generer-pages-seo.js depuis boutique.html : ne pas modifier à la main. -->');
  fs.writeFileSync(path.join(dir, 'pro.html'), h);
  console.log('Écrit : pro.html');
}
