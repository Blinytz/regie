import { SERVEUR, appel, connexion, deconnexion, estConnecte } from './serveur.js';
import { chargerPhotos, ecranPhotos, brancherPhotos } from './photos.js';
const FACTURATION = 'https://aistudio.google.com/billing';
const $ = (s, r = document) => r.querySelector(s), scene = $('#scene'), nav = $('#onglets');
const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CLE = 'regie_copie'; const copie = () => { try { return JSON.parse(localStorage.getItem(CLE)); } catch { return null; } };
let D = copie() || { videos: [], etat: {}, ordres: [], releves: [] }, vue = 'accueil', filtre = 'tout', chaine = '', ouverte = null, pret = null;
const ETATS = { texte: 'Texte à relire', regarder: 'À regarder avant', validee: 'À poster', postee: 'Postée', prete: 'Prête', privee: 'Prête, en privé', retenue: 'Retenue par toi', programmee: 'Programmée', publiee: 'Publiée', bloquee: 'Bloquée', fabrication: 'En fabrication' };
const RESEAUX = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' };
const nb = (n) => Number(n || 0).toLocaleString('fr-FR'), usd = (n) => Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' $';
const quand = (d) => { const x = new Date(d), j = (t) => new Date(t).toLocaleDateString('fr-FR'), h = x.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h '); const n = Date.now();
  return (j(x) === j(n) ? 'aujourd’hui' : j(x) === j(n + 864e5) ? 'demain' : j(x) === j(n - 864e5) ? 'hier' : x.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })) + ' à ' + h; };
const avis = (t) => { $('#avis').innerHTML = `<p>${E(t)}</p>`; clearTimeout(avis.t); avis.t = setTimeout(() => { $('#avis').innerHTML = ''; }, 4000); };
const resume = () => D.etat.resume || { chaines: {}, alertes: [], depenses: {} }, reglages = () => D.etat.reglages || {}, postes = () => D.etat.postes || {};
// YouTube publie seul à l'heure dite : on n'attend pas le passage suivant pour l'afficher.
const sortie = (v) => (v.etat === 'programmee' && yt(v)?.prevue && new Date(yt(v).prevue) <= new Date() ? { ...v, etat: 'publiee' } : ['validee', 'regarder'].includes(v.etat) && postes()[v.id]?.tiktok ? { ...v, etat: 'postee' } : v);
const videos = () => D.videos.filter((v) => !chaine || v.chaine === chaine).map(sortie);
const yt = (v) => v.en_ligne?.youtube, attente = (id) => D.ordres.filter((o) => o.video === id && ['attente', 'en_cours'].includes(o.etat));

/* Images et vidéos privées : adresses signées, valables une heure */
const signees = new Map();
async function signer(chemins) {
  const m = chemins.filter((c) => c && !(signees.get(c)?.fin > Date.now()));
  if (m.length) for (const x of await appel('/storage/v1/object/sign/studio-videos', { method: 'POST', body: JSON.stringify({ expiresIn: 3600, paths: m }) }))
    if (x.signedURL) signees.set(x.path, { url: SERVEUR.url + '/storage/v1' + x.signedURL, fin: Date.now() + 33e5 });
  return chemins.map((c) => signees.get(c)?.url);
}
async function affiches() { const i = [...document.querySelectorAll('img[data-c]')]; try { const u = await signer(i.map((x) => x.dataset.c)); i.forEach((x, k) => { if (u[k]) x.src = u[k]; }); } catch {} }
// Le compte à utiliser : logo, nom et couleur viennent du serveur, jamais écrits ici.
const compte = (v) => resume().chaines[v.chaine] || { nom: v.chaine }, teinte = (c) => `style="background:${E(c.couleur || '#333')};color:${E(c.encre || '#fff')}"`;
const pastille = (v) => { const c = compte(v); return `<span class="compte" ${teinte(c)}>${c.logo ? `<img src="${E(c.logo)}" alt="">` : ''}${E(c.nom)}</span>`; };
const img = (v) => v?.fichiers?.affiche ? `<img data-c="${E(v.fichiers.affiche)}" alt="" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E">` : '<span class="vide"></span>';

async function charger() {
  const [v, e, o, r] = await Promise.all([appel('/rest/v1/studio_videos?select=*&order=id'), appel('/rest/v1/studio_etat?select=*'), appel('/rest/v1/studio_ordres?select=*&order=id.desc&limit=40'), appel('/rest/v1/studio_releves?select=*&order=jour')]);
  D = { videos: v.map((x) => ({ id: x.id, chaine: x.chaine, ...x.donnees })), etat: Object.fromEntries(e.map((x) => [x.cle, x.donnees])), ordres: o, releves: r };
  try { localStorage.setItem(CLE, JSON.stringify(D)); } catch {}
}
async function rafraichir() { try { await charger(); if (!document.activeElement?.matches('input,textarea,select') && !(ouverte && $('video') && !$('video').paused) && vue !== 'photos') dessiner(); } catch (e) { if (!estConnecte()) dessiner(); else if (e.status) avis('Lecture impossible : ' + e.message); } }
const ecrireEtat = async (cle, donnees) => { await appel('/rest/v1/studio_etat', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ cle, donnees, maj: new Date().toISOString() }) }); D.etat[cle] = donnees; };
async function ordonner(type, video, donnees = {}) { await appel('/rest/v1/studio_ordres', { method: 'POST', body: JSON.stringify({ type, video, donnees }) }); await charger(); }

// À poster à la main aujourd'hui : une vidéo par compte, la plus ancienne qui attend.
function aPoster() {
  const jour = (t) => new Date(t).toLocaleDateString('sv-SE'), auj = jour(Date.now()), fait = new Set(D.videos.filter((v) => v.poster_le && postes()[v.id]?.tiktok && jour(postes()[v.id].tiktok) === auj).map((v) => v.chaine)), r = {};
  for (const v of videos().filter((x) => ['validee', 'regarder'].includes(x.etat) && x.poster_le && x.poster_le <= auj).sort((a, b) => !!b.actu - !!a.actu || a.poster_le.localeCompare(b.poster_le))) if (!fait.has(v.chaine)) r[v.chaine] ??= v;
  const l = Object.values(r); return l.length ? `<h2>À poster aujourd’hui</h2>${l.map((v) => `<button class="carte suite poster" data-v="${E(v.id)}">${img(v)}<span>${pastille(v)}<b>${E(v.titre)}</b>${v.actu ? '<span class="etat programmee">Actualité</span> ' : ''}${v.etat === 'regarder' ? '<span class="etat">À regarder avant</span>' : ''}</span></button>`).join('')}` : '';
}
// Textes à lire avant que la machine n'achète une voix
const brut = (v) => v.relire && `<div class="carte texte"><h3>${v.relire.quoi === 'accroche' ? 'Nouvelle accroche proposée' : 'Le texte à relire'}</h3>${v.relire.quoi !== 'accroche' ? v.phrases.map((p, k) => `<p${k ? '' : ' class="accroche"'}>${E(p)}</p>`).join('') : `<p class="accroche">${E(v.relire.propose)}</p><p class="doux">À la place de : « ${E(v.phrases[0])} »</p>`}<p class="doux">${E(v.relire.note || '')} Aucune voix n’est achetée avant ton accord. Réponds à Claude, ou laisse une consigne plus bas.</p></div>`;
const aRelire = () => { const l = videos().filter((v) => v.relire).sort((a, b) => (b.relire.quoi === 'texte') - (a.relire.quoi === 'texte')); return l.length ? `<h2>Textes à relire</h2>${l.map((v) => `<button class="carte suite" style="grid-template-columns:1fr;margin-top:10px" data-v="${E(v.id)}"><span>${pastille(v)}<b style="font-size:18px">${E(v.titre)}</b><span class="doux">${E(v.relire.propose || v.phrases[0])}</span></span></button>`).join('')}` : ''; };
function accueil() {
  const r = resume(), v = videos(), prog = v.filter((x) => x.etat === 'programmee').sort((a, b) => yt(a).prevue.localeCompare(yt(b).prevue)), s = prog[0], c = Object.entries(r.chaines).filter(([k]) => !chaine || k === chaine), dep = r.depenses || {}, part = Math.min(100, 100 * (dep.mois || 0) / (dep.plafond || 5));
  const jours = c.reduce((a, [, k]) => a + k.jours, 0), stock = c.reduce((a, [, k]) => a + k.stock + k.programmees, 0);
  return `<h1>${E(c.length === 1 ? c[0][1].nom : 'Toutes les chaînes')}</h1><p class="doux">${r.passage ? 'Dernier passage de la machine : ' + quand(r.passage) : 'La machine n’est pas encore passée.'}</p><button class="btn clair" id="actualiser" style="margin-top:6px">Actualiser maintenant</button>${chaines()}${aRelire()}${aPoster()}
  ${s ? `<button class="carte suite" data-v="${E(s.id)}">${img(s)}<span>${pastille(s)}<span class="doux">Prochaine vidéo, ${quand(yt(s).prevue)}</span><b>${E(s.titre)}</b></span></button>`
    : `<div class="carte" style="margin-top:16px"><h3>Aucune vidéo programmée</h3><p class="doux">${reglages().automatique ? 'La machine remplira le programme à son prochain passage.' : 'Choisis une vidéo prête pour la programmer, ou active la publication automatique.'}</p><div class="rang"><button class="btn" data-o="videos">Choisir une vidéo</button><button class="btn clair" data-o="reglages">Réglages</button></div></div>`}
  ${r.alertes.some((a) => a.type !== 'credit') ? `<h2>À regarder</h2>${r.alertes.filter((a) => a.type !== 'credit').map((a) => `<p class="alerte ${E(a.niveau)}">${E(a.texte)}</p>`).join('')}` : ''}
  <h2>Réserves</h2><div class="jauges"><div class="carte"><div class="l"><span>Vidéos d’avance</span><strong>${jours} jour${jours > 1 ? 's' : ''}</strong></div><p class="doux">${stock} vidéo${stock > 1 ? 's' : ''} prête${stock > 1 ? 's' : ''} ou programmée${stock > 1 ? 's' : ''}</p><div class="barre${jours <= (reglages().seuil_stock ?? 5) ? ' haut' : ''}"><i style="width:${Math.min(100, jours * 100 / 14)}%"></i></div></div>
  <div class="carte"><div class="l"><span>Dépensé ce mois-ci</span><strong>${usd(dep.mois)}</strong></div><p class="doux">sur ${usd(dep.plafond)} au maximum</p><div class="barre${part > 80 ? ' haut' : ''}"><i style="width:${part}%"></i></div></div></div>
  ${(() => { const r = credit(); return r != null && r / 0.2 / (reglages().par_jour || 1) <= 10 ? `<h2>À recharger bientôt</h2>${carteCredit()}` : ''; })()}
  ${ordresRecents()}`;
}
const credit = () => { const c = D.etat.credit || { solde: 0, depense: 0 }, tot = resume().depenses?.total; return tot == null ? null : Math.max(0, c.solde - (tot - c.depense)); };
function carteCredit() {
  const r = credit(); if (r == null) return ''; const n = Math.floor(r / 0.2), j = Math.floor(n / (reglages().par_jour || 1));
  return `<div class="carte" id="credit"><div class="l"><h3 style="margin:0">Crédit Google</h3><strong>environ ${usd(r)}</strong></div><p class="doux">De quoi fabriquer à peu près ${n} vidéo${n > 1 ? 's' : ''}, soit ${j} jour${j > 1 ? 's' : ''}.</p><div class="barre${j <= 10 ? ' haut' : ''}"><i style="width:${Math.min(100, j * 100 / 30)}%"></i></div>
  <div class="rang" style="margin-top:14px"><a class="btn" style="text-align:center;text-decoration:none" href="${FACTURATION}" target="_blank" rel="noopener">1. Acheter du crédit</a><button class="btn clair" data-recharge>2. J’ai rechargé</button></div>
  <form id="frecharge" hidden><label class="champ">Montant acheté, en dollars<input type="number" name="m" min="1" max="100" step="0.01" value="5" required></label><button class="btn" style="margin-top:12px;width:100%">Noter la recharge</button><button type="button" class="btn clair" style="margin-top:8px;width:100%" data-solde>Entrer plutôt le solde affiché par Google</button></form></div>`;
}
const chaines = () => { const k = Object.entries(resume().chaines); return k.length > 1 ? `<div class="puces"><button data-ch="" aria-pressed="${!chaine}">Toutes</button>${k.map(([i, c]) => `<button data-ch="${E(i)}" aria-pressed="${chaine === i}">${E(c.nom)}</button>`).join('')}</div>` : ''; };
const NOMS = { programmer: 'Programmer', publier: 'Publier', retirer: 'Ne pas publier', consigne: 'Consigne' };
function ordresRecents() {
  const o = D.ordres.slice(0, 6); if (!o.length) return '';
  return `<h2>Tes demandes</h2><div class="carte">${o.map((x) => { const v = D.videos.find((y) => y.id === x.video); return `<div style="padding:8px 0"><b>${NOMS[x.type]}</b>${v ? ' : ' + E(v.titre) : x.type === 'consigne' ? ' : ' + E(x.donnees.texte) : ''}<p class="doux" style="margin:0">${{ attente: 'En attente du prochain passage', en_cours: 'En cours', fait: E(x.retour || 'Fait'), echec: 'Échec : ' + E(x.retour) }[x.etat]}</p>${x.etat === 'attente' ? `<button class="retour" data-annuler="${x.id}">Annuler</button>` : ''}</div>`; }).join('')}</div>`;
}
function liste() {
  const f = { tout: () => true, prete: (v) => ['regarder', 'validee', 'prete', 'privee'].includes(v.etat), programmee: (v) => v.etat === 'programmee', publiee: (v) => ['publiee', 'postee'].includes(v.etat), bloquee: (v) => ['bloquee', 'retenue', 'fabrication'].includes(v.etat) }, l = videos().filter(f[filtre]);
  return `<h1>Vidéos</h1>${chaines()}<div class="puces">${[['tout', 'Toutes'], ['prete', 'Prêtes'], ['programmee', 'Programmées'], ['publiee', 'Publiées'], ['bloquee', 'À revoir']].map(([k, n]) => `<button data-f="${k}" aria-pressed="${filtre === k}">${n} (${videos().filter(f[k]).length})</button>`).join('')}</div>
  ${l.length ? `<div class="grille">${l.map((v) => `<button class="vid" data-v="${E(v.id)}">${img(v)}${pastille(v)}<b>${E(v.titre)}</b><span class="etat ${v.etat}">${ETATS[v.etat]}</span></button>`).join('')}</div>` : '<p class="carte">Aucune vidéo ici pour l’instant.</p>'}`;
}
const legende = (v) => v.legende || `${v.titre}\n\n${v.description}\n\n${v.mots_cles.map((m) => '#' + m).join(' ')}`;
const demainA = () => { const d = new Date(Date.now() + 864e5), h = reglages().heure || '17:30'; return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${h}`; };
function fiche(v) {
  const y = yt(v), a = attente(v.id), p = postes()[v.id] || {}, NOTES = { accroche: 'Accroche', accord_image_texte: 'Accord image et texte', lisibilite: 'Lisibilité', rythme: 'Rythme', voix_et_musique: 'Voix et musique' };
  const publier = a.length ? `<p>Demande envoyée : ${NOMS[a[0].type].toLowerCase()}. La machine s’en occupe à son prochain passage.</p>${a[0].etat === 'attente' ? `<button class="btn clair" data-annuler="${a[0].id}">Annuler la demande</button>` : ''}`
    : ['prete', 'privee', 'retenue'].includes(v.etat) ? (v.etat === 'retenue' ? '<p>Elle ne sortira pas toute seule. Programme-la si tu changes d’avis.</p>' : '') + `<label class="champ" style="margin-top:0">Jour et heure<input type="datetime-local" id="heure" value="${demainA()}"></label><div class="rang" style="margin-top:12px"><button class="btn" data-prog="${E(v.id)}">Programmer</button></div>` + (v.etat === 'retenue' ? '' : `<button class="btn clair" style="margin-top:12px" data-retirer="${E(v.id)}" data-doux="1">Ne pas publier</button>`)
    : ['regarder', 'validee', 'postee'].includes(v.etat) ? '<p>La publication YouTube n’est pas encore ouverte pour cette chaîne. Poste-la à la main sur TikTok et Instagram, juste en dessous.</p>'
    : v.etat === 'programmee' ? `<p>Sortie prévue ${quand(y.prevue)}.</p><button class="btn clair" data-retirer="${E(v.id)}" data-doux="1">Ne pas publier</button>`
    : v.etat === 'publiee' ? `<div class="rang"><a class="btn clair" style="text-align:center;text-decoration:none" href="${E(y.adresse)}" target="_blank" rel="noopener">Voir sur YouTube</a><button class="btn danger" data-retirer="${E(v.id)}">Repasser en privé</button></div>`
    : `<p>${v.etat === 'bloquee' ? 'Le critique bloque cette vidéo : ' + E(v.raisons.join(' ; ')) : 'La vidéo n’est pas terminée.'}</p>`;
  return `<button class="retour" data-o="videos">‹ Vidéos</button><div class="bandeau" ${teinte(compte(v))}>${compte(v).logo ? `<img src="${E(compte(v).logo)}" alt="">` : ''}<span>À poster sur le compte<b>${E(compte(v).nom)}</b></span></div><h1>${E(v.titre)}</h1><p><span class="etat ${v.etat}">${ETATS[v.etat]}</span></p>
  ${brut(v) || ''}<div class="fiche" style="margin-top:14px"><div>${v.etat === 'texte' ? '<p class="carte">La vidéo sera montée une fois le texte validé.</p>' : v.fichiers.legere ? '<video controls playsinline preload="metadata"></video>' : '<p class="carte">Pas encore de fichier à regarder.</p>'}</div><div>
  <div class="carte"><h3>YouTube</h3>${publier}</div>
  ${v.fichiers.pleine && v.etat !== 'texte' ? `<div class="carte"><h3>À la main, sur le compte ${E(compte(v).nom)}</h3><p class="doux">Avant de publier, vérifie que TikTok ou Instagram est bien ouvert sur <b>${E(compte(v).nom)}</b>. Prépare la vidéo, puis partage-la vers l’application voulue. La légende est copiée en même temps, il suffit de la coller.</p><div class="rang"><button class="btn" data-part="${E(v.id)}">Préparer pour ${E(compte(v).nom)}</button><button class="btn clair" data-copie="${E(v.id)}">Copier la légende</button></div>${v.legende ? `<details><summary style="min-height:44px;padding-top:10px">Lire la légende</summary><p style="white-space:pre-line">${E(v.legende)}</p></details>` : ''}
  ${Object.entries(RESEAUX).map(([k, n]) => `<label class="inter"><span>Postée sur ${n}, compte ${E(compte(v).pseudos?.[k] || compte(v).nom)}${p[k] ? `<br><span class="doux">${quand(p[k])}</span>` : ''}</span><input type="checkbox" data-poste="${k}" ${p[k] ? 'checked' : ''}></label>`).join('')}</div>` : ''}
  ${v.notes ? `<div class="carte"><h3>Avis du critique : ${nb(v.note)} sur 5</h3><dl class="notes">${Object.entries(NOTES).map(([k, n]) => `<dt>${n}</dt><dd>${v.notes[k]}</dd>`).join('')}</dl>${v.conseil ? `<p style="margin-top:12px">${E(v.conseil)}</p>` : ''}${v.remarques.length ? `<details><summary style="min-height:44px;padding-top:10px">Ses ${v.remarques.length} remarques</summary><ul class="rem">${v.remarques.map((r) => `<li>${E(r.quoi)}<p class="doux" style="margin:2px 0 0">Plan ${r.plan} : « ${E(r.phrase)} »</p></li>`).join('')}</ul></details>` : ''}</div>` : ''}
  <div class="carte"><h3>Une consigne sur cette vidéo ?</h3><label class="champ" style="font-weight:400;margin:0">Ce que tu veux changer, ici ou pour les suivantes<textarea id="cons"></textarea></label><button class="btn" style="margin-top:12px" data-cons="${E(v.id)}">Envoyer la consigne</button></div>
  <div class="carte"><h3>Le texte</h3><p>${E(v.texte)}</p><p class="doux">${v.duree ? v.duree + ' secondes, ' : ''}${usd(v.cout)} dépensés</p></div></div></div>`;
}
function chiffres() {
  const der = {}; for (const r of D.releves) der[r.video] = r.donnees; const l = videos().filter((v) => der[v.id]).sort((a, b) => (der[b.id].part_vue || 0) - (der[a.id].part_vue || 0) || der[b.id].vues - der[a.id].vues), s = (k) => l.reduce((a, v) => a + (der[v.id][k] || 0), 0);
  return `<h1>Chiffres</h1>${chaines()}${!l.length ? '<div class="carte" style="margin-top:16px"><h3>Rien à mesurer pour l’instant</h3><p class="doux">Les vues apparaîtront ici après la première publication. La part regardée arrive un ou deux jours plus tard.</p></div>'
    : `<div class="jauges" style="margin-top:16px">${[['Vues', nb(s('vues'))], ['J’aime', nb(s('aimes'))], ['Commentaires', nb(s('commentaires'))], ['Abonnés gagnés', nb(s('abonnes'))]].map(([n, x]) => `<div class="carte"><div class="l"><span>${n}</span><strong>${x}</strong></div></div>`).join('')}</div>
    <h2>De la mieux suivie à la moins suivie</h2><div class="carte defile"><table><thead><tr><th>Vidéo</th><th>Part regardée</th><th>Vues</th><th>J’aime</th></tr></thead><tbody>${l.map((v) => { const d = der[v.id]; return `<tr><td><button class="retour" style="text-align:left;color:inherit" data-v="${E(v.id)}">${E(v.titre)}</button></td><td>${d.part_vue != null ? nb(d.part_vue) + ' %' : 'à venir'}</td><td>${nb(d.vues)}</td><td>${nb(d.aimes)}</td></tr>`; }).join('')}</tbody></table></div>`}`;
}
function ecranReglages() {
  const r = reglages(), h = resume().depenses?.historique || {};
  return `<h1>Réglages</h1><form id="reg" class="carte" style="margin-top:14px"><label class="inter"><span><b>Publication automatique</b><br><span class="doux">La machine programme seule les vidéos validées, avec deux jours d’avance. Enregistré dès que tu touches le bouton.</span></span><input type="checkbox" name="automatique" ${r.automatique ? 'checked' : ''}></label>
  <label class="champ">Heure de sortie<input type="time" name="heure" value="${E(r.heure || '17:30')}" required></label>
  <label class="champ">Vidéos par jour<select name="par_jour">${[1, 2, 3].map((n) => `<option ${n === (r.par_jour || 1) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <label class="champ">M’alerter quand il reste ce nombre de jours<input type="number" name="seuil_stock" min="1" max="30" value="${E(r.seuil_stock ?? 5)}" required></label>
  <label class="champ">Dépense maximum par mois, en dollars<input type="number" name="plafond" min="1" max="30" step="0.5" value="${E(r.plafond ?? 5)}" required></label><p class="doux" style="margin-top:6px">Au-delà, la fabrication s’arrête jusqu’au mois suivant. Les vidéos prêtes continuent de sortir. Ce réglage ne recharge pas ton crédit chez Google.</p>
  <button class="btn" style="margin-top:16px;width:100%">Enregistrer</button></form>
  <div style="margin-top:12px">${carteCredit()}</div>
  <div class="carte" style="margin-top:12px"><label class="inter"><span><b>Notifications</b><br><span class="doux">Crédit à recharger, stock bas, vidéo sortie, panne.</span></span><input type="checkbox" id="notif"></label></div>
  <div class="carte" style="margin-top:12px"><h3>Consigne générale</h3><label class="champ" style="font-weight:400;margin:0">Pour toutes les vidéos à venir<textarea id="cons"></textarea></label><button class="btn" style="margin-top:12px" data-cons="">Envoyer la consigne</button></div>
  <div class="carte" style="margin-top:12px"><h3>Dépenses par mois</h3>${Object.entries(h).reverse().map(([m, x]) => `<div class="inter"><span>${new Date(m + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</span><b>${usd(x)}</b></div>`).join('') || '<p class="doux">Rien pour l’instant.</p>'}</div>
  <p class="doux" style="margin-top:16px">La machine passe toutes les heures, un peu après la demie. Elle relève les chiffres et traite tes demandes.</p><button class="btn clair" id="sortir" style="width:100%">Me déconnecter</button>`;
}
function entree(err = '') {
  nav.hidden = true; scene.innerHTML = `<form class="connexion" id="cx"><h1>Studio</h1><p class="doux">Connecte-toi pour continuer.</p><label class="champ">E-mail<input id="mel" type="email" autocomplete="username" required></label><label class="champ">Mot de passe<input id="mdp" type="password" autocomplete="current-password" required></label><button class="btn" style="width:100%;margin-top:20px">Se connecter</button>${err ? `<p class="err" role="alert">${E(err)}</p>` : ''}</form>`;
  $('#cx').onsubmit = async (e) => { e.preventDefault(); const b = $('#cx button'); b.disabled = true; try { await connexion($('#mel').value.trim(), $('#mdp').value); await charger(); dessiner(); } catch (x) { entree(x.message); } };
}
const I = { accueil: ['Accueil', '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>'], videos: ['Vidéos', '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="m10.500 9 4 3-4 3z"/>'], chiffres: ['Chiffres', '<path d="M5 20V11M12 20V4M19 20v-6"/>'], photos: ['Photos', '<rect x="3" y="5" width="18" height="15" rx="2"/><circle cx="12" cy="11" r="2.6"/><path d="M7 20c.6-3 2.500-4.500 5-4.500s4.400 1.500 5 4.500"/>'], reglages: ['Réglages', '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'] };
function dessiner(haut) {
  if (!estConnecte()) return entree();
  const v = ouverte && D.videos.map(sortie).find((x) => x.id === ouverte); if (ouverte && !v) ouverte = null;
  nav.hidden = false; nav.innerHTML = Object.entries(I).map(([k, [n, p]]) => `<button data-o="${k}" ${(v ? 'videos' : vue) === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>${n}</button>`).join('');
  scene.innerHTML = v ? fiche(v) : { accueil, videos: liste, chiffres, photos: () => ecranPhotos(resume().visages), reglages: ecranReglages }[vue](); affiches(); if (haut) scrollTo(0, 0);
  if ($('#notif')) abonnement().then((a) => { if ($('#notif')) $('#notif').checked = !!a && Notification.permission === 'granted'; }).catch(() => {});
  if (v?.fichiers.legere) signer([v.fichiers.legere, v.fichiers.affiche]).then(([u, a]) => { const x = $('video'); if (x && ouverte === v.id && u) { if (a) x.poster = a; x.src = u; } }).catch(() => avis('Vidéo indisponible hors connexion'));
}
const aller = (h) => { if (location.hash !== h) location.hash = h; else lire(); };
function lire() { const h = decodeURIComponent(location.hash.slice(1)); if (h.startsWith('v/')) ouverte = h.slice(2); else { ouverte = null; vue = I[h] ? h : 'accueil'; } pret = null; dessiner(true); if (vue === 'photos' && !ouverte && estConnecte()) chargerPhotos().then(() => { if (vue === 'photos' && !document.activeElement?.matches('input,select')) dessiner(); }).catch((e) => avis('Photos illisibles : ' + e.message)); }
addEventListener('hashchange', lire); brancherPhotos(() => dessiner(), avis);
const essai = async (b, f, ok) => { b.disabled = true; try { await f(); if (ok) avis(ok); dessiner(); } catch (e) { b.disabled = false; avis('Ça n’a pas marché : ' + e.message); } };
const copier = async (t) => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset, video = (i) => D.videos.find((x) => x.id === i);
  if (d.o) aller('#' + d.o); else if (d.v) aller('#v/' + encodeURIComponent(d.v)); else if (d.f) { filtre = d.f; dessiner(); } else if ('ch' in d) { chaine = d.ch; dessiner(); }
  else if ('recharge' in d) { const f = $('#frecharge'); f.hidden = !f.hidden; if (!f.hidden) f.m.focus(); }
  else if ('solde' in d) { const f = $('#frecharge'); f.dataset.mode = 'solde'; f.m.value = (credit() || 0).toFixed(2); f.m.min = 0; $('label', f).firstChild.textContent = 'Solde affiché par Google, en dollars'; b.hidden = true; }
  else if (d.annuler) essai(b, async () => { await appel(`/rest/v1/studio_ordres?id=eq.${d.annuler}&etat=eq.attente`, { method: 'DELETE' }); await charger(); }, 'Demande annulée');
  else if (d.prog) { const h = $('#heure').value; if (!h || new Date(h) < Date.now() + 18e5) return avis('Choisis une heure à venir, dans au moins trente minutes'); essai(b, () => ordonner('programmer', d.prog, { heure: h.replace('T', ' ').slice(0, 16) }), 'Demande envoyée'); }
  else if (d.retirer) { if (confirm(d.doux ? 'Cette vidéo ne sortira pas, sauf si tu la programmes toi-même. Continuer ?' : 'La vidéo ne sera plus visible du public sur YouTube. Continuer ?')) essai(b, () => ordonner('retirer', d.retirer), 'Demande envoyée'); }
  else if ('cons' in d) { const t = $('#cons').value.trim(); if (!t) return avis('Écris d’abord ta consigne'); essai(b, () => ordonner('consigne', d.cons || null, { texte: t }), 'Consigne envoyée'); }
  else if (d.copie) avis(await copier(legende(video(d.copie))) ? 'Légende copiée' : 'Copie refusée par le téléphone');
  else if (d.part) {
    const v = video(d.part);
    if (pret?.id === v.id) { await copier(legende(v)); if (navigator.canShare?.({ files: [pret.f] })) navigator.share({ files: [pret.f] }).catch(() => {}); else { const a = document.createElement('a'); a.href = URL.createObjectURL(pret.f); a.download = pret.f.name; a.click(); avis('Vidéo enregistrée, légende copiée'); } return; }
    b.disabled = true; b.textContent = 'Préparation…';
    try { const [u] = await signer([v.fichiers.pleine]), r = await fetch(u); if (!r.ok) throw new Error('fichier introuvable'); pret = { id: v.id, f: new File([await r.blob()], compte(v).nom.normalize('NFD').replace(/[^A-Za-z]+/g, '') + '-' + v.id.split('/')[1] + '.mp4', { type: 'video/mp4' }) }; if (b.isConnected) { b.textContent = 'Partager pour ' + compte(v).nom; b.disabled = false; } } catch (e) { b.textContent = 'Préparer pour ' + compte(v).nom; b.disabled = false; avis('Ça n’a pas marché : ' + e.message); }
  } else if (b.id === 'actualiser') {
    const avant = resume().passage, texte = (x) => { const y = $('#actualiser'); if (y) { y.textContent = x; y.disabled = x !== 'Actualiser maintenant'; } };
    texte('La machine passe, environ une minute…');
    try { await appel('/functions/v1/studio-reveil', { method: 'POST', body: '{}' }); let ok = false;
      for (let k = 0; k < 24 && !ok; k++) { await new Promise((f) => setTimeout(f, 8000)); await charger(); ok = resume().passage !== avant; }
      if (ok) { if (!ouverte && vue === 'accueil') dessiner(); avis('Chiffres à jour'); } else avis('La machine n’a pas encore répondu, réessaie dans quelques minutes'); } catch (e) { avis('Ça n’a pas marché : ' + e.message); }
    texte('Actualiser maintenant');
  } else if (b.id === 'sortir') { deconnexion(); localStorage.removeItem(CLE); D = { videos: [], etat: {}, ordres: [], releves: [] }; dessiner(); }
});
// L'interrupteur s'enregistre tout de suite : pas besoin d'appuyer sur « Enregistrer »
document.addEventListener('change', async (ev) => { const c = ev.target; if (c.name !== 'automatique') return; c.disabled = true; try { await charger(); await ecrireEtat('reglages', { ...reglages(), automatique: c.checked }); avis(c.checked ? 'Publication automatique activée' : 'Publication automatique arrêtée'); } catch (e) { c.checked = !c.checked; avis('Ça n’a pas marché : ' + e.message); } c.disabled = false; });
document.addEventListener('change', async (ev) => { const k = ev.target.dataset?.poste; if (!k) return; const p = structuredClone(postes()), x = p[ouverte] ??= {}; if (ev.target.checked) x[k] = new Date().toISOString(); else delete x[k]; try { await ecrireEtat('postes', p); avis('Noté'); } catch (e) { ev.target.checked = !ev.target.checked; avis('Ça n’a pas marché : ' + e.message); } });
document.addEventListener('submit', (ev) => { const f = ev.target; if (f.id !== 'frecharge') return; ev.preventDefault(); const m = +f.m.value; essai($('button', f), async () => { await charger(); await ecrireEtat('credit', { solde: +(f.dataset.mode === 'solde' ? m : (credit() || 0) + m).toFixed(3), depense: resume().depenses.total, date: new Date().toISOString() }); }, 'Crédit mis à jour'); });
document.addEventListener('submit', async (ev) => { if (ev.target.id !== 'reg') return; ev.preventDefault(); const f = ev.target; essai($('button', f), () => ecrireEtat('reglages', { ...reglages(), automatique: f.automatique.checked, heure: f.heure.value, par_jour: +f.par_jour.value, seuil_stock: +f.seuil_stock.value, plafond: +f.plafond.value }), 'Réglages enregistrés'); });
/* Notifications : la clé publique vient du serveur, l'abonnement est rangé dans Supabase */
const octets = (s) => Uint8Array.from(atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function abonnement() { const r = await navigator.serviceWorker?.getRegistration(); return r?.pushManager?.getSubscription(); }
async function notifier(oui) {
  if (!('PushManager' in window)) throw new Error('installe d’abord l’application depuis Chrome');
  const a = await abonnement();
  if (!oui) { if (a) { await appel(`/rest/v1/studio_push?endpoint=eq.${encodeURIComponent(a.endpoint)}`, { method: 'DELETE' }); await a.unsubscribe(); } return; }
  if (await Notification.requestPermission() !== 'granted') throw new Error('autorise les notifications de Studio dans les réglages du téléphone');
  const { cle } = await (await fetch(SERVEUR.url + '/functions/v1/studio-robot')).json(), r = await navigator.serviceWorker.ready;
  const s = a || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets(cle) });
  await appel('/rest/v1/studio_push', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ endpoint: s.endpoint, abonnement: s.toJSON(), maj: new Date().toISOString() }) });
  r.showNotification('Studio', { body: 'Les notifications sont activées.', icon: 'icons/icon-192.png', tag: 'essai' });
}
document.addEventListener('change', async (ev) => { const c = ev.target; if (c.id !== 'notif') return; c.disabled = true; try { await notifier(c.checked); avis(c.checked ? 'Notifications activées' : 'Notifications arrêtées'); } catch (e) { c.checked = !c.checked; avis('Ça n’a pas marché : ' + e.message); } c.disabled = false; });
document.addEventListener('visibilitychange', () => { if (!document.hidden && estConnecte()) rafraichir(); });
lire(); if (estConnecte()) rafraichir();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
