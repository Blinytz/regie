// Photothèque : les visages que Jérémy ajoute lui-même, réutilisés dans toutes les vidéos.
import { SERVEUR, appel, estConnecte } from './serveur.js';
const $ = (s, r = document) => r.querySelector(s);
const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const texte = (h) => { const d = new DOMParser().parseFromString(h || '', 'text/html'); return d.body.textContent.replace(/\s+/g, ' ').trim(); };
const LIBRE = /^(cc0|cc by(-sa)? |public domain|pd|domaine public)/i;
let liste = [], attendus = [], avis = () => {}, nom = '', urls = {};

export async function chargerPhotos() {
  liste = await appel('/rest/v1/studio_photos?select=*&order=personne,cree');
  const m = liste.filter((x) => !urls[x.chemin] || urls[x.chemin].fin < Date.now()).map((x) => x.chemin);
  if (m.length) for (const x of await appel('/storage/v1/object/sign/studio-photos', { method: 'POST', body: JSON.stringify({ expiresIn: 3600, paths: m }) })) if (x.signedURL) urls[x.path] = { u: SERVEUR.url + '/storage/v1' + x.signedURL, fin: Date.now() + 33e5 };
}
/* Recherche dans Wikimedia Commons, depuis l'application : Jérémy touche les photos qu'il veut garder */
let R = null;   // { nom, plus, photos, suite, charge, erreur }
const API = 'https://commons.wikimedia.org/w/api.php?';
async function chercher(nomme, plus = '', suite = false) {
  if (!suite) R = { nom: nomme, plus, photos: [], suite: 0, charge: true };
  const moi = R; moi.charge = true; peindre();
  try {
    const q = new URLSearchParams({ action: 'query', generator: 'search', gsrnamespace: 6, gsrlimit: 50, gsroffset: moi.suite || 0, gsrsearch: `"${nomme.replace(/"/g, '')}" ${plus} filetype:bitmap`, prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiextmetadatafilter: 'LicenseShortName|Artist', iiurlwidth: 330, format: 'json', origin: '*' });
    let d;   // la recherche de Wikimedia se dit souvent occupée : on insiste avant de déranger
    for (let k = 0; ; k++) { const r = await fetch(API + q).catch(() => null); d = r?.ok ? await r.json() : { error: 1 }; if (!d.error || R !== moi) break; if (k === 5) throw new Error('Wikimedia est trop occupé. Touche « Chercher » dans une minute.'); await new Promise((f) => setTimeout(f, 1500 + k * 1000)); }
    for (const p of Object.values(d.query?.pages || {}).sort((a, b) => a.index - b.index)) { const i = p.imageinfo?.[0], l = texte(i?.extmetadata?.LicenseShortName?.value); if (i && Math.min(i.width, i.height) >= 500 && LIBRE.test(l)) moi.photos.push({ titre: p.title, vue: i.thumburl || i.url, page: i.descriptionurl, licence: l, l: i.width, h: i.height }); }
    moi.suite = d.continue?.gsroffset || 0; moi.erreur = '';
  } catch (e) { moi.erreur = e.message; }
  moi.charge = false; if (R === moi) peindre();
}
const resultats = () => `<div class="l"><h2 style="margin-top:0">${E(R.nom)}</h2><button class="btn clair" data-fermer>Fermer</button></div><p class="doux">Touche les photos à garder. Toutes sont libres de droits.</p>
  <form id="fcherche" class="rang" style="margin-top:10px"><input name="plus" value="${E(R.plus)}" placeholder="Préciser : 2026, rally, angry…" aria-label="Préciser la recherche" enterkeyhint="search"><button class="btn clair">Chercher</button></form>
  <div class="choix">${R.photos.map((p, k) => { const deja = p.etat || (liste.some((x) => x.page === p.page) ? 'ok' : ''); return `<button data-prendre="${k}" class="${deja}" ${deja ? 'disabled' : ''} aria-label="${E(p.titre.replace(/^File:/, ''))}"><img src="${E(p.vue)}" alt="" loading="lazy" referrerpolicy="no-referrer"><span>${deja === 'ok' ? 'Ajoutée' : deja === 'envoi' ? 'Envoi…' : `${p.l} × ${p.h}`}</span></button>`; }).join('')}</div>
  ${R.charge ? '<p class="doux">Recherche…</p>' : R.erreur ? `<p class="err">${E(R.erreur)}</p>` : !R.photos.length ? '<p class="doux">Rien trouvé. Essaie avec moins de mots.</p>' : ''}${!R.charge && R.suite ? '<button class="btn clair" style="width:100%;margin-top:12px" data-suite>Voir plus de photos</button>' : ''}`;
function peindre() { const z = $('#recherche'); if (z) { z.hidden = !R; z.innerHTML = R ? resultats() : ''; } }
const memes = (a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0;
export function ecranPhotos(manquants = []) {
  attendus = manquants; const gens = [...new Set(liste.map((x) => x.personne))], reste = attendus.filter((n) => !gens.some((g) => memes(g, n)));
  return `<h1>Photos</h1><p class="doux">Les visages à montrer dans les vidéos. Chaque photo ajoutée ici resservira à chaque fois qu’on parle de la personne.</p>
  <div id="recherche" class="carte" style="margin-top:14px" ${R ? '' : 'hidden'}>${R ? resultats() : ''}</div>
  ${reste.length ? `<h2>Il me faut</h2>${reste.map((n) => `<div class="carte" style="margin-top:10px"><h3>${E(n)}</h3><button class="btn" style="width:100%" data-chercher="${E(n)}">Choisir des photos</button></div>`).join('')}` : ''}
  <h2>Chercher quelqu’un d’autre</h2><form id="fqui" class="carte rang"><input name="qui" placeholder="Prénom et nom" aria-label="Prénom et nom" required minlength="2" maxlength="80" autocomplete="off" enterkeyhint="search"><button class="btn">Chercher</button></form>
  <details class="carte" style="margin-top:16px"><summary style="min-height:32px"><b>Ajouter par lien ou par fichier</b></summary><form id="fphoto" style="margin-top:12px"><label class="champ" style="margin-top:0">Qui est sur la photo ?<input name="personne" list="gens" value="${E(nom)}" required minlength="2" maxlength="80" autocomplete="off"></label><datalist id="gens">${[...new Set([...gens, ...attendus])].map((n) => `<option value="${E(n)}">`).join('')}</datalist>
  <label class="champ">Lien Wikimedia Commons<input name="page" type="url" inputmode="url" placeholder="https://commons.wikimedia.org/wiki/File:…"></label><p class="doux" style="margin-top:6px">Le lien de la page ou celui de l’image, les deux marchent. La photo, l’auteur et la licence sont repris tout seuls.</p>
  <details><summary style="min-height:44px;padding-top:12px">Ou envoyer un fichier</summary><label class="champ" style="margin-top:4px">Photos<input name="fichiers" type="file" accept="image/*" multiple></label><label class="champ">Auteur<input name="auteur" maxlength="120"></label><label class="champ">Licence<select name="licence"><option value="">Je ne sais pas</option><option>Public domain</option><option>CC0</option><option>CC BY 2.0</option><option>CC BY 4.0</option><option>CC BY-SA 2.0</option><option>CC BY-SA 3.0</option><option>CC BY-SA 4.0</option></select></label><p class="doux" style="margin-top:6px">Sans auteur ni licence, la photo reste ici mais ne sera pas montée.</p></details>
  <button class="btn" style="margin-top:16px;width:100%">Ajouter</button></form></details>
  ${gens.map((g) => `<h2>${E(g)}</h2><button class="btn clair" data-chercher="${E(g)}">Ajouter d’autres photos</button><div class="visages">${liste.filter((x) => x.personne === g).map((x) => `<figure><img src="${E(urls[x.chemin]?.u || '')}" alt="${E(g)}" loading="lazy"><figcaption>${x.licence && x.auteur ? E(x.auteur) + ', ' + E(x.licence) : '<b class="err">Crédit manquant</b>'}</figcaption><button class="btn clair" data-oter="${x.id}">Retirer</button></figure>`).join('')}</div>`).join('') || '<p class="doux" style="margin-top:16px">Aucune photo pour l’instant.</p>'}`;
}
/* Toute image devient un JPEG de 2000 pixels au plus : même format partout, envoi rapide depuis un téléphone */
async function jpeg(blob) {
  const u = URL.createObjectURL(blob); try {
    const i = new Image(); i.src = u; await i.decode().catch(() => { throw new Error('ce fichier n’est pas une image lisible'); });
    const k = Math.min(1, 2000 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
    return await new Promise((ok, non) => c.toBlob((b) => (b ? ok(b) : non(new Error('image illisible'))), 'image/jpeg', 0.9));
  } finally { URL.revokeObjectURL(u); }
}
async function depuisCommons(lien) {
  let t; try { const u = new URL(lien); if (!/(^|\.)(wikimedia|wikipedia)\.org$/.test(u.hostname)) throw 0; t = decodeURIComponent(u.pathname + u.hash).match(/(?:File|Fichier|Datei|Archivo):([^#?]+)$/i)?.[1]
    || decodeURIComponent(u.searchParams.get('title') || '').match(/^(?:File|Fichier):(.+)$/i)?.[1]
    || decodeURIComponent(u.pathname.match(/\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/)?.[1] || ''); } catch { }
  if (!t && /MediaSearch|[?&]search=/.test(lien)) throw new Error('ce lien mène à la recherche, pas à une photo. Utilise « Choisir des photos » en haut de la page');
  if (!t) throw new Error('ce lien ne vient pas de Wikimedia Commons, ou ne mène pas à une photo');
  const q = new URLSearchParams({ action: 'query', titles: 'File:' + t, prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: 1920, format: 'json', origin: '*' });
  const i = Object.values((await (await fetch('https://commons.wikimedia.org/w/api.php?' + q)).json()).query?.pages || {})[0]?.imageinfo?.[0]; if (!i) throw new Error('photo introuvable sur Wikimedia Commons');
  const m = i.extmetadata || {}, licence = texte(m.LicenseShortName?.value); if (!LIBRE.test(licence)) throw new Error(`licence « ${licence || 'inconnue'} » : on ne peut pas l’utiliser`);
  let r = await fetch(i.thumburl || i.url).catch(() => null); if (!r?.ok) r = await fetch(i.url); if (!r.ok) throw new Error('téléchargement refusé');
  return { blob: await r.blob(), titre: t.replace(/_/g, ' '), page: i.descriptionurl, licence, auteur: texte(m.Artist?.value).slice(0, 200) || 'Auteur inconnu' };
}
async function ranger(personne, p) {
  const id = crypto.randomUUID(), chemin = id + '.jpg', corps = await jpeg(p.blob);
  await appel('/storage/v1/object/studio-photos/' + chemin, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: corps });
  try { await appel('/rest/v1/studio_photos', { method: 'POST', body: JSON.stringify({ id, personne, chemin, titre: p.titre || personne, page: p.page || null, auteur: p.auteur || null, licence: p.licence || null }) }); }
  catch (e) { await appel('/storage/v1/object/studio-photos/' + chemin, { method: 'DELETE' }).catch(() => {}); throw e; }
}
export function brancherPhotos(dessiner, dire) {
  avis = dire;
  document.addEventListener('submit', (ev) => { const f = ev.target; if (f.id === 'fcherche') { ev.preventDefault(); chercher(R.nom, f.plus.value.trim()); } else if (f.id === 'fqui') { ev.preventDefault(); const n = f.qui.value.trim(); chercher([...liste.map((x) => x.personne), ...attendus].find((x) => memes(x, n)) || n); $('#recherche').scrollIntoView({ block: 'start' }); } });
  document.addEventListener('submit', async (ev) => {
    const f = ev.target; if (f.id !== 'fphoto') return; ev.preventDefault();
    const b = $('button:not([type])', f), saisi = f.personne.value.trim(), personne = [...liste.map((x) => x.personne), ...attendus].find((n) => memes(n, saisi)) || saisi, page = f.page.value.trim(), fichiers = [...f.fichiers.files];
    if (!page && !fichiers.length) return avis('Colle un lien ou choisis un fichier');
    b.disabled = true; b.textContent = 'Envoi…';
    try {
      if (fichiers.length) for (const x of fichiers) await ranger(personne, { blob: x, page, auteur: f.auteur.value.trim(), licence: f.licence.value });
      else await ranger(personne, await depuisCommons(page));
      nom = personne; await chargerPhotos(); dessiner(); avis('Photo ajoutée');
    } catch (e) { b.disabled = false; b.textContent = 'Ajouter'; avis('Ça n’a pas marché : ' + e.message); }
  });
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.chercher) { chercher(b.dataset.chercher); $('#recherche').scrollIntoView({ block: 'start' }); }
    else if ('fermer' in b.dataset) { R = null; dessiner(); scrollTo(0, 0); }
    else if ('suite' in b.dataset) chercher(R.nom, R.plus, true);
    else if (b.dataset.prendre) { const moi = R, p = moi.photos[b.dataset.prendre]; if (p.etat) return; p.etat = 'envoi'; b.className = 'envoi'; b.disabled = true; $('span', b).textContent = 'Envoi…';
      try { await ranger(moi.nom, await depuisCommons(p.page)); p.etat = 'ok'; await chargerPhotos(); avis('Photo ajoutée'); } catch (e) { p.etat = ''; avis('Ça n’a pas marché : ' + e.message); }
      if (b.isConnected) { b.className = p.etat; b.disabled = !!p.etat; $('span', b).textContent = p.etat ? 'Ajoutée' : `${p.l} × ${p.h}`; } }
    else if (b.dataset.oter) { if (!confirm('Retirer cette photo ? Les vidéos déjà faites ne changent pas.')) return; b.disabled = true; const x = liste.find((y) => y.id === b.dataset.oter);
      try { await appel('/storage/v1/object/studio-photos/' + x.chemin, { method: 'DELETE' }); await appel('/rest/v1/studio_photos?id=eq.' + x.id, { method: 'DELETE' }); await chargerPhotos(); dessiner(); avis('Photo retirée'); } catch (e) { b.disabled = false; avis('Ça n’a pas marché : ' + e.message); } }
  });
}
