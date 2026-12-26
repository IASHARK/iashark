/* =========================================================================
   IASHARK — Liste des matchs de l'accueil (window.IasharkHomeList).
   Maquette v2 validee par le proprietaire (15/09/2026), integree le 16/09,
   simplifiee le 16/09 (demande du proprietaire) : trois onglets
   Aujourd'hui / Demain / Apres-demain, plus de banniere, de recherche ni de
   filtres ; etoile sur chaque competition ET sur chaque match ; competitions
   favorites en tete de la meme liste, matchs favoris en tete de leur
   competition et petite section « Mes matchs » en haut s'il y en a.
   Monte par index.html (source des 9 accueils) ; styles : assets/home-list.css.

   REGLE ABSOLUE : aucune donnee payante (lib/premium-fields.js : conf,
   pari_rec, market_id, cote_rec, probabilites...) n'est lue pour un match
   verrouille. analysisFor() sort AVANT toute lecture de ces champs quand le
   visiteur n'y a pas droit ; la ligne verrouillee n'utilise que des donnees
   publiques : equipes, heure, status, has_signal/no_signal,
   data_quality_label, derby et prob_band (niveau grossier high/good/moderate,
   calcule cote serveur, lib/public-data-split.js#probBand).
   Droit d'ouvrir une analyse : abonne Pro CONFIRME (reponse match-data) ou
   match offert du jour (lib/free-match.js, meme choix que la vitrine) AVEC un
   compte (meme regle que la page match, match-page.js#renderAuthWall) : sans
   compte, la ligne du match offert dit « Analyse offerte · Compte gratuit »
   sans lire le pari ni la note.
   ========================================================================= */
(function(root,factory){
  var api=factory(root||{});
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.IasharkHomeList=api;
})(typeof window!=='undefined'?window:null,function(root){
'use strict';

var DEFAULTS={lockedHref:'match',liveWindowMin:115,staleLiveMin:150,
  collapsedKey:'iashark.hlCollapsed.v1'};
var PROB_BANDS=['high','good','moderate'];

/* ---------- i18n (memes helpers qu'index.html) ---------- */
function t(key,fb){return (root.I18N&&root.I18N.t)?root.I18N.t(key,fb):fb;}
function tf(key,fb,vars){var s=String(t(key,fb));return vars?s.replace(/\{(\w+)\}/g,function(m,k){return vars[k]!=null?vars[k]:m;}):s;}
function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
function localeTag(){return (root.I18N&&root.I18N.localeTag)?root.I18N.localeTag():'fr-FR';}
function lien(p){return (root.I18N&&root.I18N.href)?root.I18N.href(p):'/'+p;}
// Vraie page d'un match (audit SEO du 29/09/2026, action A1 ; remise le
// 23/10/2026, chantier GEO : perdue au retour du site au 29/09, l'accueil liait
// de nouveau match.html?id=, en noindex) : /match/<id>.html (francais) ou
// /<version>/match/<id>.html, SEULEMENT si le pipeline l'a ecrite pour la
// version du visiteur (champ public page_dirs de data-home.json, pose d'apres
// les fichiers reellement presents : scripts/match-lifecycle.js
// #annotateHomePages). Sinon null : l'appelant garde match.html?id=, jamais un
// lien vers la page d'une autre version.
function versionDir(){var I=root.I18N;try{return I?(I.linkDir?I.linkDir():I.dir)||null:null;}catch(e){return null;}}
function staticMatchPath(m,dir){
  if(dir===undefined)dir=versionDir();
  if(!m||m.id==null||!/^\d{1,12}$/.test(String(m.id))||!dir||!/^[a-z]{2}$/.test(dir))return null;
  if(!Array.isArray(m.page_dirs)||m.page_dirs.indexOf(dir)===-1)return null;
  return dir==='fr'?'/match/'+m.id+'.html':'/'+dir+'/match/'+m.id+'.html';
}
// Lien d'une carte match : vraie page si elle existe, sinon match.html?id= de la version.
function matchHref(m,H){
  var dir=(H&&typeof H.versionDir==='function')?H.versionDir():undefined;
  return staticMatchPath(m,dir)||((H&&H.lien)||lien)('match.html?id='+encodeURIComponent(m.id));
}
function reducedMotion(){return !!(root.matchMedia&&root.matchMedia('(prefers-reduced-motion: reduce)').matches);}

/* ---------- Icones : jeu LUCIDE (lib/icones.js, ISC), trace d'origine, jamais
   dessine a la main (controle UX du 04/10/2026, exigence de Clement : de vrais
   composants). lib/icones.js est charge par la page avant le premier rendu. ---------- */
function icones(){
  if(root&&root.IasharkIcones)return root.IasharkIcones;
  // Node (tests) : le meme module, charge directement.
  try{return (typeof module==='object'&&module.exports&&typeof require==='function')?require('./lib/icones.js'):null;}catch(e){return null;}
}
function ico(nom,cls){var I=icones();return I?I.svg(nom,cls||''):'';}
var ICON={get loupe(){return ico('search','hl-ico');},
  get star(){return ico('star','hl-ico');},
  get chev(){return ico('chevron-down','hl-chev');},
  get lock(){return ico('lock','hl-lock-ico');},
  get cal(){return ico('calendar','hl-ico');},
  get alert(){return ico('triangle-alert','hl-ico');}
};

/* ---------- Helpers injectables (index.html) ; replis = libs du depot ---------- */
function addDays(day,n){var d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function defaultHelpers(){
  var MT=root.IasharkMatchTime,LN=root.IasharkLeagueNames,ML=root.IasharkMarketLabels,DD=root.IasharkDisplayData,FM=root.IasharkFreeMatch;
  function key(m){return String(m&&m.league_key||'').toLowerCase();}
  return {
    localClock:function(){if(MT)return MT.localClock();var d=new Date().toISOString();return{day:d.slice(0,10),tomorrow:addDays(d.slice(0,10),1),now:d.slice(0,16).replace('T',' ')};},
    matchDay:function(m){return MT?MT.matchDay(m):String(m&&m.date||'').slice(0,10);},
    matchTimestamp:function(m){return MT?MT.matchTimestamp(m):Date.parse(String(m&&m.date||'').replace(' ','T'));},
    compareMatches:function(a,b){if(MT)return MT.compareMatches(a,b);return String(a.date)<String(b.date)?-1:String(a.date)>String(b.date)?1:0;},
    heure:function(m){var h=MT?MT.formatTime(m,localeTag()):'';return h||(String(m&&m.date||'').split(' ')[1]||'');},
    leagueKey:key,
    leagueName:function(m){var k=key(m);return (LN&&LN.displayName(k))||m.league||k;},
    leagueCountry:function(){return '';},
    leagueFlag:function(){return '';},
    leagueLogoUrl:function(m){var id=m.league_id||(LN?LN.apiFootballId(key(m)):null);return id?'https://media.api-sports.io/football/leagues/'+id+'.png':'';},
    teamLogoUrl:function(tm){return tm&&(tm.photo||tm.logo||(tm.id?'https://media.api-sports.io/football/teams/'+tm.id+'.png':''))||'';},
    translateMarket:function(r){return (r&&ML&&ML.marketLabel)?ML.marketLabel(r):r;},
    marketIdLabel:function(m){return (m&&m.market_id&&ML)?(ML.marketIdLabel||ML.marketIdLabelFr)(m.market_id,{home:m.home&&m.home.n,away:m.away&&m.away.n}):null;},
    hasReliableModelOutput:function(m){return DD?DD.hasReliableModelOutput(m):true;},
    pickFreeMatch:function(list){return FM?FM.pickFreeMatch(list,null,(root.IASHARK_MARKET&&root.IASHARK_MARKET.code)||null):null;},
    lien:lien,
    versionDir:versionDir
  };
}
// Store vide (tests, ou lib/fav-leagues.js absent) : aucune etoile allumee.
var NO_FAVS={has:function(){return false;},list:function(){return [];},toggle:function(){return false;},prune:function(){return false;},subscribe:function(){return function(){};}};

/* ---------- Dates : Aujourd'hui / Demain / Apres-demain ---------- */
// Onglets : AUJOURD'HUI et DEMAIN seulement (21/09/2026, demande du
// proprietaire). L'onglet « Hier », ajoute la veille, est retire : il montrait
// une journee passee alors que le site est un outil de decision sur les matchs
// a venir. Rien n'est supprime par ailleurs - les fichiers results/<jour>.json
// continuent d'etre ecrits par le pipeline, et la machinerie de la veille
// (veilleListe, veilleAppel, lignes `past`) reste en place : remettre l'onglet
// ne demande que de rajouter le jour ici.
var DAY_NAMES=[['home_list.day_today','Aujourd’hui'],['home_list.day_tomorrow','Demain']];
function buildDays(matches,H,clock){
  var ds=[clock.day,clock.tomorrow||addDays(clock.day,1)],counts={};
  (matches||[]).forEach(function(m){var d=H.matchDay(m);if(ds.indexOf(d)!==-1)counts[d]=(counts[d]||0)+1;});
  return ds.map(function(d,i){return {day:d,count:counts[d]||0,rel:i,yesterday:false};});
}
function dayName(d){return t(DAY_NAMES[d.rel][0],DAY_NAMES[d.rel][1]);}
function fullDate(day){
  try{return new Intl.DateTimeFormat(localeTag(),{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));}catch(e){return day;}
}
function countLabel(n){return n===1?t('home_list.match_one','1 match'):tf('home_list.match_many','{n} matchs',{n:n});}

// Onglets de largeur egale (aujourd'hui, demain). Un jour sans match : onglet desactive « aucun match ».
function renderDateStrip(days,activeDay){
  return '<div class="hl-days" role="tablist" aria-label="'+esc(t('home_list.days_label','Choisir le jour'))+'">'+days.map(function(d){
    var on=d.day===activeDay,empty=!d.count,date=fullDate(d.day);
    var sub=empty?t('home_list.day_none','aucun match'):countLabel(d.count);
    return '<button type="button" role="tab" class="hl-day'+(on?' is-active':'')+(empty?' is-empty':'')+'" id="hl-day-'+d.day+'" data-hl-day="'+d.day+'"'
      +' aria-selected="'+on+'" tabindex="'+(on&&!empty?0:-1)+'" aria-controls="hl-body"'+(empty?' disabled aria-disabled="true"':'')+' title="'+esc(date)+'">'
      +'<span class="hl-day-name">'+esc(dayName(d))+'</span><span class="hl-day-sub">'+esc(sub)+'</span>'
      +'<span class="sr-only">, '+esc(date)+'</span></button>';
  }).join('')+'</div>';
}

/* ---------- Donnees match (publiques sauf analysisFor ouvert) ---------- */
// has_signal (public) d'abord : pour un match verrouille, pari_rec n'est jamais lu.
// Ligne d'une journee passee (onglet « Hier ») : elle n'a pas de champ
// d'analyse et on n'en lit aucun, meme pour un abonne (tests/home-list-yesterday).
// MATCH SANS PARI (17/11/2026, remplace la regle du 13/11 qui retirait ces matchs de la liste : 26 des 35 matchs du
// jour disparaissaient) : un match pour lequel le moteur n'a sorti aucun pari (no_signal_reason AUCUN_SCENARIO, ou
// AUCUN_MARCHE_AVEC_COTE_REELLE : c'est aussi la raison que portent les fichiers calcules avant le 17/11) reste dans
// la liste avec sa ligne normale (heure, equipes, competition, score, lien vers la page du match), SANS zone de pari :
// ni etiquette, ni cadenas « Débloquer avec Pro » (il n'y a rien a debloquer), ni texte d'explication.
var RAISONS_SANS_PARI={AUCUN_SCENARIO:1,AUCUN_MARCHE_AVEC_COTE_REELLE:1};
function sansPari(m){
  return !!(m&&m.past!==true&&m.no_signal===true&&RAISONS_SANS_PARI[String(m.no_signal_reason||'')]===1);
}
function hasSignal(m){
  if(m&&m.past===true)return false;
  return !!(m&&(m.has_signal||m.pari_rec||m.market_id||m.no_signal===false))&&!m.no_signal;
}
function isFree(m,ctx){return ctx.freeMatchId!=null&&String(m.id)===String(ctx.freeMatchId);}
function fmtProb(v){v=Math.min(Math.max(v,0),10);return (Math.round(v*10)/10).toLocaleString(localeTag(),{minimumFractionDigits:1,maximumFractionDigits:1});}
function normConf(c){c=parseFloat(c);if(isNaN(c)||c<0)return null;return c<=1?c*10:c;}
function probBandOf(m){return m&&PROB_BANDS.indexOf(m.prob_band)!==-1?m.prob_band:null;}
// Nom du derby : champ public m.derby ({key,name}, lib/public-data-split.js).
function derbyName(m){var d=m&&m.derby;if(!d)return null;return typeof d==='string'?d:(d.name||d.key||null);}

// Statut : champ public m.status (fixture.status.short d'API-Football au moment
// du run). Termine / reporte : definitifs. En cours : seulement dans la fenetre
// du match (un statut vieux de plusieurs heures n'est plus cru). Sinon
// estimation par l'heure du coup d'envoi, signalee comme telle.
function matchStatus(m,H,nowTs){
  var s=String(m&&m.status||'').toUpperCase(),ts=H.matchTimestamp(m),since=isFinite(ts)?(nowTs-ts)/60000:NaN;
  if(/^(FT|AET|PEN)$/.test(s))return {kind:'finished',estimated:false};
  if(/^(PST|CANC|ABD|SUSP|AWD|WO)$/.test(s))return {kind:'postponed',estimated:false};
  if(/^(1H|HT|2H|ET|BT|P|LIVE|INT)$/.test(s)&&!(since>DEFAULTS.staleLiveMin))return {kind:'live',estimated:false};
  if(!isFinite(ts)||nowTs<ts)return null;
  return {kind:since<=DEFAULTS.liveWindowMin?'live':'finished',estimated:true};
}
var STATUS_LABEL={live:['home_list.status_live','En cours'],finished:['home_list.status_finished','Terminé'],postponed:['home_list.status_postponed','Reporté']};
// Compte a rebours honnete : rien au-dela de 24 h (la date est dans l'onglet).
function countdown(m,H,nowTs){
  var st=matchStatus(m,H,nowTs);
  if(st)return {kind:st.kind,text:t(STATUS_LABEL[st.kind][0],STATUS_LABEL[st.kind][1]),estimated:st.estimated};
  var ts=H.matchTimestamp(m);
  if(!isFinite(ts))return null;
  var min=Math.ceil((ts-nowTs)/60000);
  if(min<=30)return {kind:'soon',text:t('home_list.cd_soon','Commence bientôt')};
  if(min<60)return {kind:'in',text:tf('home_list.cd_min','dans {m} min',{m:min})};
  if(min<1440){var h=Math.floor(min/60),mm=min%60;
    return {kind:'in',text:mm?tf('home_list.cd_hm','dans {h} h {m}',{h:h,m:(mm<10?'0':'')+mm}):tf('home_list.cd_h','dans {h} h',{h:h})};}
  return null;
}
var QUALITY={'élevée':['high','home_list.q_high','Données élevées'],'moyenne':['mid','home_list.q_mid','Données moyennes'],'faible':['low','home_list.q_low','Données limitées']};
function qualityFor(m){
  var q=QUALITY[String(m&&m.data_quality_label||'').toLowerCase()];
  return q?{level:q[0],text:t(q[1],q[2])}:null;
}
var BAND_LABEL={high:['home_list.band_high','Probabilité élevée'],good:['home_list.band_good','Bonne probabilité'],moderate:['home_list.band_moderate','Probabilité modérée']};
var BAND_SHORT={high:'Proba. élevée',good:'Bonne proba.',moderate:'Proba. modérée'};
function bandLabel(b){return t(BAND_LABEL[b][0],BAND_LABEL[b][1]);}
function bandNote(){return t('home_list.band_note','Estimation du modèle, pas une garantie. Le match offert s’ouvre avec un compte gratuit ; les autres matchs avec Pro.');}

function analysisFor(m,ctx,H){
  // Journee passee (onglet « Hier ») : la ligne ne porte aucune analyse, juste
  // son liseré. Aucun champ payant n'est lu, meme pour un abonne.
  if(m&&m.past===true)return {state:'past',free:false};
  var free=isFree(m,ctx);
  // Match ferme au coup d'envoi SANS pari publie avant (garde
  // lib/kickoff-guard.js) : jamais « Pas de signal clair », qui laisserait
  // croire que le modele avait choisi de ne pas parier (20/09/2026). Un match
  // ferme AVEC pari publie garde son analyse (lib/pick-freeze.js
  // FROZEN_CLOSED) et ne passe pas par cet etat.
  // Match reporte (lib/pick-freeze.js POSTPONED_CLOSED) : « Match reporté », jamais
  // « apres le coup d'envoi » pour un match qui ne s'est pas encore joue (libelle de
  // 9d61c28fb, perdu au retour du 03/10, remis le 21/10/2026 : Levante - Athletic
  // affichait « Pronostic fermé » avec « dans 12 h 33 »).
  if(!hasSignal(m)&&String(m.no_signal_reason||'')==='KICKOFF_POSTPONED')return {state:'closed',postponed:true,free:false};
  if(!hasSignal(m)&&/^(KICKOFF_|FIXTURE_NOT_UPCOMING)/.test(String(m.no_signal_reason||'')))return {state:'closed',free:false};
  if(!hasSignal(m)&&sansPari(m))return {state:'bare',free:false};
  if(!hasSignal(m))return {state:'none',free:free,label:m.no_signal_label||t('home_app.no_signal_label','Aucun signal clair sur ce match')};
  // Match offert sans compte : la page match exige un compte gratuit ; ici non
  // plus, aucun champ payant n'est lu.
  if(free&&!ctx.isPro&&!ctx.hasAccount)return {state:'gated',free:true};
  // Verrou : on sort ICI, avant de lire conf / pari_rec / market_id. Seul le
  // niveau public prob_band est repris.
  if(!ctx.isPro&&!free&&estFini(m,H,ctx.nowTs))return {state:'bare',free:false};
  if(!ctx.isPro&&!free)return {state:'locked',band:probBandOf(m)};
  // Autre marche des bookmakers (code « F… », 06/10/2026) : libelle construit depuis le code, jamais relu.
  var market=(/^F\d+:/.test(String(m.market_id||''))?H.marketIdLabel(m):null)||(m.pari_rec?H.translateMarket(m.pari_rec):(H.marketIdLabel(m)||null));
  var c=(H.hasReliableModelOutput(m)&&m.conf!=null&&m.conf!=='')?normConf(m.conf):null;
  var pn=c==null?null:Math.min(c,10);
  if(!market)return {state:'pending',free:free,prob:pn!=null?fmtProb(pn):null};
  return {state:'open',free:free,probNum:pn,prob:pn!=null?fmtProb(pn):null,market:market};
}

// Ordre des competitions (26/12/2026, demande de Clement : « les grosses ligues en premier, puis
// l'ordre alphabetique, et la premiere division toujours avant la deuxieme ») :
//   1. competitions favorites ; 2. GRANDES, dans l'ordre de cette liste ;
//   3. les autres par pays de A a Z et, dans un pays, par division, les coupes en dernier.
// Dans chaque competition : matchs favoris d'abord, puis heure de coup d'envoi.
var GRANDES=['wc','ldc','premier','ligue1','laliga','seriea','bundesliga','el','ecl',
  'euro','copa_america','africa_cup','club_world_cup','nations_league'];
// Cles de config/leagues.json. Absente d'ici : premiere division (1). 9 : coupe nationale.
var DIVISIONS={championship:2,league_one:3,league_two:4,bundesliga2:2,germany_liga3:3,spain_segunda:2,
  italy_serieb:2,ligue2:2,eerste_divisie:2,portugal_segunda:2,belgium_challenger:2,austria_2liga:2,
  brazil_serieb:2,mexico_expansion:2,argentina_federal_a:3,sweden_superettan:2,turkey_1lig:2,russia_first:2,
  dfb_pokal:9,coppa_italia:9,copa_del_rey:9,fa_cup:9,efl_cup:9,efl_trophy:9,coupe_de_france:9,copa_do_brasil:9,russia_cup:9};
function rangGrande(k){var i=GRANDES.indexOf(k);return i===-1?GRANDES.length:i;}
function compareLeagues(a,b,lt){
  var az=function(x,y){return String(x||'').localeCompare(String(y||''),lt,{sensitivity:'base'});};
  var intl=t('home_list.country_intl','International');
  return ((a.fav?0:1)-(b.fav?0:1))||(rangGrande(a.key)-rangGrande(b.key))
    ||az(a.country||intl,b.country||intl)||((DIVISIONS[a.key]||1)-(DIVISIONS[b.key]||1))||az(a.name,b.name);
}
// Competitions ouvertes au depart : favorites et grandes ligues. Les autres n'affichent que leur
// en-tete (pays, ligue, nombre de matchs) : la journee entiere se parcourt sans tout faire defiler.
// Peu de competitions ce jour-la, ou aucune grande : on ouvre pour ne jamais montrer une liste vide.
function ouvrirParDefaut(groups){
  var peu=groups.length<=4;
  groups.forEach(function(g){g.open=peu||(!g.fini&&(g.fav||rangGrande(g.key)<GRANDES.length));});
  if(groups.length&&!groups.some(function(g){return g.open;}))groups[0].open=true;
  return groups;
}
// Match termine (26/12/2026) : range en bas et sans bouton Pro, on ne vend pas un match deja joue.
function estFini(m,H,nowTs){var st=matchStatus(m,H,nowTs==null?Date.now():nowTs);return !!(st&&st.kind==='finished');}
function groupByLeague(list,H,favLeagues,favMatches,nowTs){
  var map={},order=[],fl=favLeagues||NO_FAVS,fm=favMatches||NO_FAVS;
  list.forEach(function(m){
    var k=H.leagueKey(m)||'autres';
    if(!map[k]){map[k]={key:k,name:H.leagueName(m),country:H.leagueCountry(m),flag:H.leagueFlag(k),logo:H.leagueLogoUrl(m),matches:[]};order.push(k);}
    map[k].matches.push(m);
  });
  var lt=localeTag();
  return order.map(function(k){
    var g=map[k];
    g.fav=!!fl.has(k);
    g.matches.sort(function(a,b){return (estFini(a,H,nowTs)-estFini(b,H,nowTs))||((fm.has(a.id)?0:1)-(fm.has(b.id)?0:1))||H.compareMatches(a,b);});
    g.fini=g.matches.every(function(m){return estFini(m,H,nowTs);});
    g.ready=g.matches.filter(hasSignal).length;
    return g;
  }).sort(function(a,b){return (a.fini-b.fini)||compareLeagues(a,b,lt);});
}

/* ---------- Resultats de la veille : la couleur, rien d'autre ----------
   Source : /results/<jour>.json, ecrit chaque jour par le calcul quotidien
   (lib/match-results.js). On n'en lit QUE le verdict et de quoi afficher la
   ligne comme les autres jours : equipes, ecussons, competition, heure.
   Aucun pari, aucune cote, aucun score : la ligne d'hier ressemble a celle
   d'aujourd'hui, avec un liseré vert ou rouge en plus.
   Match non regle : aucune couleur, jamais une couleur au hasard. */
function rtxt(v){return typeof v==='string'&&v.trim()?v.trim():null;}
function rid(v){return v!=null&&/^\d{1,12}$/.test(String(v))?Number(v):null;}
function veilleEntree(e){
  if(!e||typeof e!=='object')return null;
  var id=rid(e.id!=null?e.id:e.fixture_id);
  if(id==null)return null;
  var verdict=String(e.result||'').toLowerCase();
  return {
    id:String(id),
    home:{n:rtxt(e.home)||'',id:rid(e.home_id)},
    away:{n:rtxt(e.away)||'',id:rid(e.away_id)},
    league:rtxt(e.league)||'',league_key:String(e.league_key||'').toLowerCase(),
    date:rtxt(e.kickoff)||'',status:'FT',
    // Le verdict n'existe que s'il a vraiment ete etabli.
    verdict:verdict==='win'||verdict==='loss'?verdict:null,
    past:true
  };
}
function veilleListe(fichier){
  var out=[];
  ((fichier&&fichier.matches)||[]).forEach(function(e){var c=veilleEntree(e);if(c&&c.home.n&&c.away.n)out.push(c);});
  return out;
}

// Petit appel a aller voir la preuve (20/09/2026) : une pastille sous les
// onglets, visible seulement quand on n'est PAS deja sur « Hier ». Elle dit le
// compte du jour ecoule, rien de cumule.
function veilleAppel(liste,actif,jourHier){
  if(!liste||!liste.length||actif===jourHier)return '';
  var passees=0,reglees=0;
  liste.forEach(function(m){ if(m.verdict==='win'){passees++;reglees++;} else if(m.verdict==='loss')reglees++; });
  if(!reglees)return '';
  return '<button type="button" class="hl-proof" data-hl-proof>'
    +'<span class="hl-proof-dot" aria-hidden="true"></span>'
    +'<span class="hl-proof-t">'+esc(tf('home_list.proof_cta','Hier : {won} recommandations passées sur {total}',{won:passees,total:reglees}))+'</span>'
    +'<span class="hl-proof-go" aria-hidden="true">→</span></button>';
}

/* ---------- Rendu ligne ---------- */
function initials(n){return String(n||'?').replace(/[^A-Za-zÀ-ÿ0-9 ]/g,'').split(' ').filter(Boolean).slice(0,2).map(function(w){return w[0];}).join('').toUpperCase()||'?';}
// cote : 'h' ou 'a' -> emplacement vide des buts en direct (lib/scores-direct.js), rempli seulement par un vrai score.
function teamHtml(tm,H,cote){
  var url=H.teamLogoUrl(tm),ini=esc(initials(tm&&tm.n));
  var logo=url?'<img class="hl-logo" src="'+esc(url)+'" width="18" height="18" alt="" loading="lazy" decoding="async" data-ini="'+ini+'">'
    :'<span class="hl-logo hl-logo-ph" aria-hidden="true">'+ini+'</span>';
  return '<span class="hl-team">'+logo+'<span class="hl-tname">'+esc(tm&&tm.n||'')+'</span>'+(cote?'<b class="sd-g" data-sd-g="'+cote+'" hidden></b>':'')+'</span>';
}
function fmtInt(n){return Number(n).toLocaleString(localeTag());}
// Pastille de niveau (ligne verrouillee) : HyperUI « Badges » n° 2 (assets/composants.css,
// .hu-badge) avec les icones Lucide « signal » et « info » ; libelle court sur mobile,
// complet sur desktop.
var BAND_ICON={high:'signal-high',good:'signal-medium',moderate:'signal-low'};
// 26/10/2026 : l'icone du niveau est posee sur la jauge complete en sourdine (meme icone
// Lucide « signal-high »). Seule, « signal-low » se lisait comme deux points (« ., »).
function bandHtml(b){
  return '<span class="hu-badge hl-band is-'+b+'" title="'+esc(bandNote())+'">'
    +'<span class="hl-sig">'+ico('signal-high','hl-ico hl-sig-piste')+ico(BAND_ICON[b],'hl-ico hl-sig-niv')+'</span>'
    +'<span class="hl-band-txt"><span class="hl-m">'+esc(t(BAND_LABEL[b][0]+'_short',BAND_SHORT[b]))+'</span><span class="hl-d">'+esc(bandLabel(b))+'</span></span>'
    +ico('info','hl-ico hl-band-i')+'</span>';
}
function matchTitle(m){return (m&&m.home&&m.home.n||'')+' – '+(m&&m.away&&m.away.n||'');}
// Etoile du match : bouton frere du lien (jamais un bouton dans un <a>).
function matchStarHtml(m,ctx){
  var fm=ctx.favMatches;
  if(!fm||m==null||m.id==null)return '';
  var on=!!fm.has(m.id);
  var lbl=tf(on?'home_list.mfav_remove':'home_list.mfav_add',on?'Retirer {match} de mes matchs':'Ajouter {match} à mes matchs',{match:matchTitle(m)});
  return '<button type="button" class="hl-mstar'+(on?' is-on':'')+'" data-hl-mfav="'+esc(m.id)+'" aria-pressed="'+on+'" aria-label="'+esc(lbl)+'" title="'+esc(lbl)+'">'+ICON.star+'</button>';
}

// Ligne fermee : « Pronostic fermé » apres le coup d'envoi, « Match reporté » pour un match reporte.
function closedShort(a){return a.postponed?t('home_list.postponed_short','Match reporté'):t('home_list.closed_short','Pronostic fermé');}
function closedSub(a){return a.postponed?t('home_list.postponed_sub','Aucun pronostic sur ce match'):t('home_list.closed_sub','L’analyse n’est plus proposée après le coup d’envoi');}
function renderMatchRow(m,ctx,H,index){
  var a=analysisFor(m,ctx,H),ts=H.matchTimestamp(m),cd=countdown(m,H,ctx.nowTs);
  var home=m.home||{},away=m.away||{},heure=H.heure(m),derby=derbyName(m),q=qualityFor(m),sig=hasSignal(m);
  // Liseré de verdict : vert si la recommandation est passee, rouge sinon.
  // Rien si le match n'a pas encore ete regle.
  var verdict=m&&m.verdict==='win'?' hl-win':m&&m.verdict==='loss'?' hl-loss':'';
  var cls='hl-row hl-grid is-'+a.state+(a.free?' is-free':'')+(cd?' cd-'+cd.kind:'')+verdict;
  var href=(a.state==='locked'&&ctx.lockedHref==='abonnement')?H.lien('pro.html'):H.lien('match.html?id='+encodeURIComponent(m.id));

  // Indicateurs PUBLICS reels uniquement.
  var tags=[];
  if(a.free)tags.push('<span class="hl-tag hl-tag-free">'+esc(t('home_list.free_chip','Offert'))+'</span>');
  if(derby)tags.push('<span class="hl-tag hl-tag-derby" title="'+esc(derby)+'">'+esc(t('home_list.derby_chip','Derby'))+'</span>');
  if(cd)tags.push('<span class="hl-tag hl-tag-time is-'+cd.kind+'" data-hl-ts="'+(isFinite(ts)?ts:'')+'"'+(cd.estimated?' title="'+esc(t('home_list.status_estimated','Statut estimé d’après l’heure du coup d’envoi'))+'"':'')+'>'+esc(cd.text)+'</span>');
  if(q)tags.push('<span class="hl-tag hl-tag-q is-'+q.level+'"><i aria-hidden="true"></i>'+esc(q.text)+'</span>');
  // 04/10/2026 : plus de pastille « N simulations ». L'ancien « 5 000 simulations »
  // ecrit en dur etait faux (le moteur v3 ne tire aucune simulation), et le
  // mathematicien interdit d'annoncer des tirages (verdicts du 04/10, d1). Le
  // champ simulation_count est premium : la ligne ne le lit jamais.

  var zone;
  if(a.state==='past'||a.state==='bare'){
    zone='';
  }else if(a.state==='locked'){
    // Aucune donnee de pari : niveau public et une pastille HyperUI « Badges » n° 2, CYAN
    // (cadenas Lucide + « Débloquer avec Pro ») : plus de pilule ambree ni de fausses barres
    // dessinees (controle UX du 04/10 : l'or est reserve a la Selection en or).
    zone='<span class="hl-zone">'
      +(a.band?'<span class="hl-zone-top">'+bandHtml(a.band)+'</span>':'')
      +'<span class="hu-badge hl-probadge" aria-hidden="true">'+ICON.lock
      +'<span>'+esc(t('home_list.unlock','Débloquer avec Pro'))+'</span></span></span>';
  }else if(a.state==='open'){
    zone='<span class="hl-zone">'
      +(a.prob!=null
        ?'<span class="hl-prob-row">'
          +'<span class="hl-prob-lbl"><span class="hl-m">'+esc(t('home_list.prob_short','Proba.'))+'</span><span class="hl-d">'+esc(t('home_list.prob_long','Probabilité estimée'))+'</span></span>'
          +'<span class="hl-prob"><b>'+a.prob+'</b><small>/10</small></span></span>'
        :'<span class="hl-prelim">'+esc(t('home_list.preliminary','Analyse préliminaire'))+'</span>')
      +'</span>';
  }else if(a.state==='gated'){
    zone='<span class="hl-zone"><span class="hl-ready">'+ico('circle-check','hl-ico')+esc(t('home_list.free_gated','Analyse offerte'))+'</span>'
      +'<span class="hl-freepill">'+esc(t('home_list.free_gated_cta','Compte gratuit'))+'</span></span>';
  }else if(a.state==='pending'){
    zone='<span class="hl-zone hl-zone-none"><span class="hl-none-t">'+esc(t('home_app.analysis_in_progress','Analyse en cours'))+'</span></span>';
  }else if(a.state==='closed'){
    zone='<span class="hl-zone hl-zone-none"><span class="hl-none-t">'+esc(closedShort(a))+'</span>'
      +'<span class="hl-none-s">'+esc(closedSub(a))+'</span></span>';
  }else{
    zone='<span class="hl-zone hl-zone-none"><span class="hl-none-t">'+esc(t('home_list.no_signal_short','Pas de signal clair'))+'</span>'
      +'<span class="hl-none-s">'+esc(t('home_list.no_signal_sub','Aucun pari forcé'))+'</span></span>';
  }

  var anaAria=a.state==='past'?(m.verdict==='win'?t('home_list.aria_won','Recommandation passée.')
      :m.verdict==='loss'?t('home_list.aria_lost','Recommandation non passée.'):t('home_list.aria_pending','Résultat non encore établi.'))
    :a.state==='locked'?t('home_list.aria_locked','Analyse prête, réservée aux abonnés Pro.')+(a.band?' '+bandLabel(a.band)+'. '+bandNote():'')
    :a.state==='open'?(a.prob!=null?tf('home_list.aria_prob','Probabilité estimée {p} sur 10.',{p:a.prob}):t('home_list.aria_open','Analyse disponible.'))
      +(a.free?' '+t('home_list.aria_free','Analyse offerte.'):'')
    :a.state==='gated'?t('home_list.aria_free_gated','Analyse offerte avec un compte gratuit.')
    :a.state==='pending'?t('home_app.analysis_in_progress','Analyse en cours')+'.'
    :a.state==='closed'?closedShort(a)+'. '+closedSub(a)+'.':a.state==='bare'?'':a.label+'.';
  var extra=[derby?tf('home_list.aria_derby','Derby : {name}',{name:derby}):'',cd?cd.text+(cd.estimated?' ('+t('home_list.estimated','estimé')+')':''):'',q?q.text:''].filter(Boolean).join(', ');
  var aria=tf('home_list.row_aria','{home} contre {away}, {time}. {extra}. {analysis}',{home:home.n||'',away:away.n||'',time:heure,extra:extra,analysis:anaAria}).replace(/\.\s\./g,'.').replace(/\s+$/,'');
  // Suivi du tunnel (funnel-track.js) : ligne verrouillee = kind dedie, sans donnee personnelle.
  var track=a.state==='locked'?' data-track="home_row_lock" data-track-kind="home_row_lock"':'';
  var star=matchStarHtml(m,ctx);

  // Journee passee : la ligne EST cliquable. L'analyse d'un match termine est
  // ouverte a tout le monde (20/09/2026) : c'est tout l'interet de la preuve,
  // on doit pouvoir regarder ce qu'il y avait dedans.
  // Score en direct (lib/scores-direct.js, 06/11/2026) : public pour tous, un score n'est pas un pari.
  var direct=/^\d{1,12}$/.test(String(m&&m.id))&&isFinite(ts)?' data-sd-fid="'+esc(m.id)+'" data-sd-ts="'+ts+'"':'';
  var ouvrante='<a class="'+cls+'" href="'+esc(href)+'" aria-label="'+esc(aria)+'"'+track+direct+' style="--i:'+Math.min(index||0,14)+'">';
  var fermante='</a>';
  return '<li class="hl-item'+(star?' has-star':'')+'">'+ouvrante
    +'<span class="hl-time"><span class="hl-kick">'+esc(heure)+'</span><span class="sd-t" data-sd-t hidden></span></span>'
    +'<span class="hl-teams">'+teamHtml(home,H,direct?'h':'')+teamHtml(away,H,direct?'a':'')+'</span>'
    +'<span class="hl-meta">'+tags.join('')+'</span>'
    +zone+fermante+star+'</li>';
}

/* ---------- Rendu competition ---------- */
function renderLeagueBlock(g,ctx,H,startIndex){
  var favs=ctx.favorites||NO_FAVS;
  // Choix du visiteur (1 : replie, 0 : ouvert) ; sinon l'etat de depart (ouvrirParDefaut).
  var choix=(ctx.collapsed||{})[g.key];
  var fav=!!favs.has(g.key),open=choix==null?g.open!==false:!choix,k=esc(g.key);
  var hid='hl-h-'+k,pid='hl-p-'+k;
  var favLbl=tf(fav?'home_list.fav_remove':'home_list.fav_add',fav?'Retirer {league} de mes compétitions':'Ajouter {league} à mes compétitions',{league:g.name});
  var stats=esc(countLabel(g.matches.length));
  // Ajout aux favoris : kind dedie (cle de competition seulement).
  var track=fav?'':' data-track="'+k+'" data-track-kind="home_fav_add"';
  return '<section class="hl-league'+(fav?' is-fav':'')+(open?'':' is-collapsed')+'" data-league="'+k+'">'
    +'<div class="hl-league-head">'
    +'<button type="button" class="hl-star'+(fav?' is-on':'')+'" data-hl-fav="'+k+'" aria-pressed="'+fav+'" aria-label="'+esc(favLbl)+'" title="'+esc(favLbl)+'"'+track+'>'+ICON.star+'</button>'
    +'<h4 class="hl-league-h"><button type="button" class="hl-league-toggle" id="'+hid+'" data-hl-toggle="'+k+'" aria-expanded="'+open+'" aria-controls="'+pid+'">'
    +(g.logo?'<span class="hl-league-logo"><img src="'+esc(g.logo)+'" width="19" height="19" alt="" loading="lazy" decoding="async"></span>':'')
    +'<span class="hl-league-text"><span class="hl-league-l1"><span class="hl-league-country">'+(g.flag?'<span aria-hidden="true">'+g.flag+'</span> ':'')+esc(g.country||t('home_list.country_intl','International'))+'</span>'
    +'<span class="hl-league-name">'+esc(g.name)+'</span></span>'
    +'<span class="hl-league-stats">'+stats+'</span></span>'
    +ICON.chev+'</button></h4></div>'
    +'<div class="hl-league-panel" id="'+pid+'" role="region" aria-labelledby="'+hid+'"'+(open?'':' inert aria-hidden="true"')+'><div class="hl-league-inner">'
    +'<ul class="hl-rows">'+g.matches.map(function(m,i){return renderMatchRow(m,ctx,H,(startIndex||0)+i);}).join('')+'</ul>'
    +'</div></div></section>';
}

// « Mes matchs » : section compacte en haut, seulement s'il y a des matchs favoris ce jour.
function renderMine(list,ctx,H,startIndex){
  if(!list||!list.length)return '';
  return '<section class="hl-mine" aria-labelledby="hl-mine-h">'
    +'<h3 class="hl-block-title" id="hl-mine-h">'+ICON.star+'<span>'+esc(t('home_list.mine_title','Mes matchs'))+'</span> <span class="hl-mine-n">'+list.length+'</span></h3>'
    +'<ul class="hl-rows hl-mine-rows">'+list.map(function(m,i){return renderMatchRow(m,ctx,H,(startIndex||0)+i);}).join('')+'</ul></section>';
}

// Match offert du jour, epingle en tete de la liste tant que le visiteur n'est
// pas Pro (demande du proprietaire, 26/09/2026 : remplace la grande carte de
// l'accueil). Meme ligne que dans sa competition : memes droits (compte gratuit
// exige pour l'ouvrir), aucune donnee payante en plus.
function renderOffer(list,ctx,H,startIndex){
  if(!list||!list.length)return '';
  return '<section class="hl-offer" aria-labelledby="hl-offer-h">'
    +'<h3 class="hl-block-title" id="hl-offer-h">'+ICON.star+'<span>'+esc(t('home_list.free_gated','Analyse offerte'))+'</span></h3>'
    +'<ul class="hl-rows hl-offer-rows">'+list.map(function(m,i){return renderMatchRow(m,ctx,H,(startIndex||0)+i);}).join('')+'</ul></section>';
}

// 04/10/2026 (controle UX) : plus de bloc de vente « Débloque toutes les analyses » au
// milieu de la liste. La page n'a qu'UN composant de paiement (lib/offre-pro.js, #acces).

function renderSkeleton(){
  function row(){return '<div class="hl-skel-row"><span class="hl-sk" style="width:34px;height:14px"></span><span style="flex:1;display:grid;gap:7px"><span class="hl-sk" style="width:62%;height:13px"></span><span class="hl-sk" style="width:48%;height:13px"></span></span><span style="display:grid;gap:5px;justify-items:end"><span class="hl-sk" style="width:74px;height:11px"></span><span class="hl-sk" style="width:110px;height:22px;border-radius:11px"></span></span></div>';}
  function league(){return '<div class="hl-skel-league"><div class="hl-skel-head"><span class="hl-sk" style="width:26px;height:26px;border-radius:7px"></span><span class="hl-sk" style="width:40%;height:14px"></span></div>'+row()+row()+row()+'</div>';}
  return '<div class="hl-skel" aria-hidden="true">'+league()+league()+'</div>';
}

// Corps du jour affiche (fonction pure, testee en Node) :
// « Mes matchs » (s'il y en a), note du niveau public, competitions, un seul rappel Pro.
function renderDayBody(all,ctx,H){
  var favs=ctx.favorites||NO_FAVS,fm=ctx.favMatches||NO_FAVS;
  var lockedAll=ctx.isPro?[]:all.filter(function(m){return hasSignal(m)&&!isFree(m,ctx)&&!estFini(m,H,ctx.nowTs);});
  var html='',idx=0;
  var offer=ctx.isPro?[]:all.filter(function(m){return isFree(m,ctx);});
  if(offer.length){html+=renderOffer(offer,ctx,H,idx);idx+=offer.length;}
  var mine=all.filter(function(m){return fm.has(m.id);}).sort(H.compareMatches);
  if(mine.length){html+=renderMine(mine,ctx,H,idx);idx+=mine.length;}
  if(lockedAll.some(probBandOf))html+='<p class="hl-band-note">'+ico('info','hl-ico')+esc(bandNote())+'</p>';
  var groups=ouvrirParDefaut(groupByLeague(all,H,favs,fm,ctx.nowTs));
  html+='<div class="hl-leagues">';
  groups.forEach(function(g){
    html+=renderLeagueBlock(g,ctx,H,idx);idx+=g.matches.length;
  });
  return html+'</div>';
}

/* ---------- Recherche ---------- */
// Sans accents ni majuscules : « besiktas » trouve « Beşiktaş ».
function normal(s){return String(s==null?'':s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ı/g,'i').replace(/ø/g,'o').replace(/ł/g,'l').replace(/\s+/g,' ').trim();}
function correspond(m,q){
  var foin=normal([m.home&&m.home.n,m.away&&m.away.n,m.league,m.country].filter(Boolean).join(' '));
  return q.split(' ').every(function(mot){return foin.indexOf(mot)!==-1;});
}
function renderSearch(matches,days,q,ctx,H){
  var html='',idx=0;
  (days||[]).forEach(function(d){
    if(d.yesterday)return;
    var l=(matches||[]).filter(function(m){return H.matchDay(m)===d.day&&correspond(m,q);}).sort(H.compareMatches);
    if(!l.length)return;
    html+='<section class="hl-trouve"><h3 class="hl-block-title"><span>'+esc(dayName(d))+'</span> <span class="hl-mine-n">'+l.length+'</span></h3><ul class="hl-rows">'
      +l.map(function(m){return renderMatchRow(m,ctx,H,idx++);}).join('')+'</ul></section>';
  });
  return html||'<div class="hl-empty">'+ICON.cal+'<h3>'+esc(t('home_list.search_none','Aucun match trouvé'))+'</h3><p>'+esc(t('home_list.search_none_text','Essaie un autre nom d’équipe ou de championnat.'))+'</p></div>';
}

/* ---------- Composant ---------- */
function mount(rootEl,options){
  options=options||{};
  var H=Object.assign(defaultHelpers(),options.helpers||{});
  var FL=root.IasharkFavLeagues;
  var favorites=options.favorites||(FL?FL.createStore():null)||NO_FAVS;
  var favMatches=options.favMatches||(FL?FL.createStore({kind:'matches'}):null)||NO_FAVS;
  var collapsed={};
  try{collapsed=JSON.parse(root.sessionStorage.getItem(DEFAULTS.collapsedKey)||'{}')||{};}catch(e){collapsed={};}
  var ctx={isPro:!!options.isPro,hasAccount:!!options.hasAccount,freeMatchId:null,lockedHref:options.lockedHref||DEFAULTS.lockedHref,
    favorites:favorites,favMatches:favMatches,collapsed:collapsed,nowTs:Date.now()};
  var state={q:'',status:'loading',matches:[],days:[],day:null,clock:H.localClock(),onRetry:null,veille:[],veilleJour:null};

  rootEl.classList.add('hl');
  rootEl.innerHTML='<div class="hl-head"><h2 class="hl-title" id="hlTitle">'+esc(t('home_list.title','Matchs du jour'))+'</h2>'
    +'<p class="hl-sub">'+esc(t('home_list.subtitle','Heures dans ton fuseau · touche l’étoile pour suivre une compétition ou un match'))+'</p></div>'
    +'<div class="hl-dates" data-hl-dates></div>'
    +'<div class="hl-cherche" role="search">'+ICON.loupe+'<input type="search" data-hl-q autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="'+esc(t('home_list.search','Chercher une équipe ou un championnat'))+'" placeholder="'+esc(t('home_list.search','Chercher une équipe ou un championnat'))+'"></div>'
    +'<p class="sr-only" role="status" aria-live="polite" data-hl-live></p>'
    +'<div id="hl-body" class="hl-body" role="tabpanel" data-hl-body></div>';
  var $dates=rootEl.querySelector('[data-hl-dates]'),$body=rootEl.querySelector('[data-hl-body]'),$live=rootEl.querySelector('[data-hl-live]'),$q=rootEl.querySelector('[data-hl-q]');

  function announce(msg){$live.textContent='';setTimeout(function(){$live.textContent=msg;},30);}
  function hierJour(){return addDays(state.clock.day,-1);}
  function dayMatches(){
    if(state.day===hierJour())return state.veille;
    return state.matches.filter(function(m){return H.matchDay(m)===state.day;});
  }
  // Fichier de la veille : une seule requete, au chargement et a chaque
  // changement de jour. Absent (404, reseau) : l'onglet reste vide, rien ne
  // casse et aucun autre jour n'est affecte.
  function chargerVeille(){
    // Onglet « Hier » retire (21/09/2026) : plus aucune requete vers
    // results/<jour>.json depuis l'accueil. La fonction reste en place, prete
    // a resservir si l'onglet revient un jour.
    if(!DAY_NAMES.some(function(n){ return n[0]==='home_list.day_yesterday'; }))return;
    var jour=hierJour();
    if(state.veilleJour===jour||typeof root.fetch!=='function')return;
    state.veilleJour=jour;
    root.fetch('/results/'+jour+'.json',{cache:'no-cache'}).then(function(r){
      return r&&r.ok?r.json():null;
    }).then(function(f){
      if(!f||state.veilleJour!==jour)return;
      state.veille=veilleListe(f);
      if(state.status==='ready'){
        state.days=buildDays(state.matches,H,state.clock);
        // La bande d'onglets doit TOUJOURS etre redessinee : sans cela elle
        // gardait « aucun match » sur Hier alors que les lignes etaient la
        // (constate en production le 20/09/2026).
        renderDates();
        if(state.jourDemande===jour&&state.veille.length&&state.day!==jour){
          state.jourDemande=null;
          selectDay(jour,true);
          return;
        }
        if(state.day===jour)renderBody(false);
      }
    }).catch(function(){});
  }
  function findMatch(id){var f=null;state.matches.some(function(x){if(x&&String(x.id)===String(id)){f=x;return true;}return false;});return f;}

  function renderDates(){
    $dates.innerHTML=state.status==='ready'&&state.days.length
      ?renderDateStrip(state.days,state.day)+veilleAppel(state.veille,state.day,hierJour()):'';
  }

  function renderBody(animate){
    // Onglet « Hier » : aucune etoile de favori (demande du proprietaire,
    // 20/09/2026). Une journee passee se constate, elle ne se suit pas.
    ctx.isResultsDay=state.day===hierJour();
    if(state.status==='loading'){$body.setAttribute('aria-busy','true');$body.innerHTML=renderSkeleton()+'<p class="sr-only">'+esc(t('home_list.loading','Chargement des matchs…'))+'</p>';return;}
    $body.removeAttribute('aria-busy');
    if(state.status==='error'){
      $body.innerHTML='<div class="hl-empty hl-error" role="alert">'+ICON.alert+'<h3>'+esc(t('home_list.error_title','Impossible de charger les matchs'))+'</h3>'
        +'<p>'+esc(t('home_list.error_text','Vérifie ta connexion internet, puis réessaie.'))+'</p>'
        +'<button type="button" class="hl-btn" data-hl-retry>'+esc(t('home_list.retry','Réessayer'))+'</button></div>';
      return;
    }
    ctx.nowTs=Date.now();
    if(state.q){
      // Recherche (26/12/2026, demande de Clement) : dans TOUS les jours affiches, meme ligne et memes droits que la liste.
      $body.classList.remove('hl-enter');
      $body.innerHTML=renderSearch(state.matches,state.days,state.q,ctx,H);
      return;
    }
    var all=dayMatches();
    if(!all.length){
      $body.innerHTML='<div class="hl-empty">'+ICON.cal+'<h3>'+esc(t('home_list.empty_title','Aucun match analysé ce jour'))+'</h3>'
        +'<p>'+esc(t('home_list.empty_text','Les analyses sont publiées avant le coup d’envoi. Reviens plus tard ou choisis un autre jour.'))+'</p></div>';
      return;
    }
    $body.classList.toggle('hl-enter',!!animate&&!reducedMotion());
    $body.innerHTML=renderDayBody(all,ctx,H);
    if(animate){clearTimeout(renderBody._t);renderBody._t=setTimeout(function(){$body.classList.remove('hl-enter');},1400);}
  }

  function renderAll(animate){renderDates();renderBody(animate);}

  function selectDay(day,focus){
    if(!day||(day===state.day&&!state.q))return;
    var d=state.days.filter(function(x){return x.day===day;})[0];
    if(!d||!d.count)return;
    if(state.q){state.q='';$q.value='';}
    state.day=day;
    $dates.querySelectorAll('.hl-day').forEach(function(b){
      var on=b.getAttribute('data-hl-day')===day;
      b.classList.toggle('is-active',on);b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1;
      if(on&&focus)b.focus({preventScroll:true});
    });
    renderBody(true);
    announce(dayName(d)+', '+fullDate(day)+' : '+countLabel(d.count));
  }
  function toggleLeague(btn){
    var sec=btn.closest('.hl-league'),k=sec.getAttribute('data-league'),panel=sec.querySelector('.hl-league-panel');
    var open=btn.getAttribute('aria-expanded')!=='true';
    btn.setAttribute('aria-expanded',open);sec.classList.toggle('is-collapsed',!open);
    if(open){panel.removeAttribute('inert');panel.removeAttribute('aria-hidden');collapsed[k]=0;}
    else{panel.setAttribute('inert','');panel.setAttribute('aria-hidden','true');collapsed[k]=1;}
    try{root.sessionStorage.setItem(DEFAULTS.collapsedKey,JSON.stringify(collapsed));}catch(e){}
  }
  function pop(el,added){if(el){el.focus({preventScroll:false});if(added&&!reducedMotion())el.classList.add('is-pop');}}

  $q.addEventListener('input',function(){
    var q=normal($q.value);
    if(q===state.q)return;
    state.q=q;
    renderBody(false);
    if(q&&state.status==='ready')announce(countLabel($body.querySelectorAll('.hl-item').length));
  });
  rootEl.addEventListener('click',function(e){
    var el=e.target.closest('button');
    if(!el||!rootEl.contains(el))return;
    if(el.hasAttribute('data-hl-day'))return selectDay(el.getAttribute('data-hl-day'));
    if(el.hasAttribute('data-hl-proof'))return selectDay(hierJour(),true);
    if(el.hasAttribute('data-hl-toggle'))return toggleLeague(el);
    if(el.hasAttribute('data-hl-fav')){
      var k=el.getAttribute('data-hl-fav'),name=(el.closest('.hl-league').querySelector('.hl-league-name')||{}).textContent||k;
      var added=favorites.toggle(k);
      renderBody(false);
      pop(rootEl.querySelector('[data-hl-fav="'+k+'"]'),added);
      announce(tf(added?'home_list.fav_added':'home_list.fav_removed',added?'{league} ajoutée à mes compétitions':'{league} retirée de mes compétitions',{league:name}));
      return;
    }
    if(el.hasAttribute('data-hl-mfav')){
      var id=el.getAttribute('data-hl-mfav'),m=findMatch(id),ts=m?H.matchTimestamp(m):null;
      var addedM=favMatches.toggle(id,isFinite(ts)?ts:null);
      renderBody(false);
      var sel='[data-hl-mfav="'+String(id).replace(/"/g,'')+'"]';
      pop(rootEl.querySelector('.hl-leagues '+sel)||rootEl.querySelector(sel),addedM);
      announce(tf(addedM?'home_list.mfav_added':'home_list.mfav_removed',addedM?'{match} ajouté à mes matchs':'{match} retiré de mes matchs',{match:matchTitle(m)}));
      return;
    }
    if(el.hasAttribute('data-hl-retry')&&state.onRetry)state.onRetry();
  });
  rootEl.addEventListener('keydown',function(e){
    var el=e.target;
    if(el.classList&&el.classList.contains('hl-day')){
      var tabs=[].slice.call($dates.querySelectorAll('.hl-day:not([disabled])')),i=tabs.indexOf(el),n=null;
      if(e.key==='ArrowRight')n=Math.min(i+1,tabs.length-1);else if(e.key==='ArrowLeft')n=Math.max(i-1,0);
      else if(e.key==='Home')n=0;else if(e.key==='End')n=tabs.length-1;
      if(n!=null&&tabs[n]){e.preventDefault();selectDay(tabs[n].getAttribute('data-hl-day'),true);tabs[n].focus();}
      return;
    }
    if(el.classList&&el.classList.contains('hl-league-toggle')){
      var heads=[].slice.call(rootEl.querySelectorAll('.hl-league-toggle')),j=heads.indexOf(el),to=null;
      if(e.key==='ArrowDown')to=(j+1)%heads.length;else if(e.key==='ArrowUp')to=(j-1+heads.length)%heads.length;
      else if(e.key==='Home')to=0;else if(e.key==='End')to=heads.length-1;
      if(to!=null){e.preventDefault();heads[to].focus();}
    }
  });
  rootEl.addEventListener('animationend',function(e){if(e.target.classList&&e.target.classList.contains('is-pop'))e.target.classList.remove('is-pop');},true);
  rootEl.addEventListener('error',function(e){
    var img=e.target;
    if(!img||img.tagName!=='IMG')return;
    if(img.classList.contains('hl-logo')){var s=document.createElement('span');s.className='hl-logo hl-logo-ph';s.setAttribute('aria-hidden','true');s.textContent=img.getAttribute('data-ini')||'?';img.replaceWith(s);}
    else{var box=img.closest('.hl-league-logo');if(box)box.remove();else img.remove();}
  },true);
  // Comptes a rebours : mise a jour du texte seul (pas de re-rendu, pas de perte de focus).
  var tick=setInterval(function(){
    if(state.status!=='ready')return;
    ctx.nowTs=Date.now();
    $body.querySelectorAll('[data-hl-ts]').forEach(function(el){
      var row=el.closest('.hl-row'),href=row&&row.getAttribute('href')||'',id=(href.match(/[?&]id=(\d+)/)||[])[1];
      var m=id?findMatch(id):null,cd=m&&countdown(m,H,ctx.nowTs);
      if(cd){el.textContent=cd.text;el.className='hl-tag hl-tag-time is-'+cd.kind;}
    });
  },60000);
  var onFavs=function(){if(state.status==='ready')renderBody(false);};
  var unsub=favorites.subscribe(onFavs),unsubM=favMatches.subscribe(onFavs);

  function pickDay(preferred){
    var ok=function(d){return state.days.some(function(x){return x.day===d&&x.count>0;});};
    if(preferred&&ok(preferred))return preferred;
    if(state.day&&ok(state.day))return state.day;
    // Toujours ouvrir sur AUJOURD'HUI, puis demain. « Hier » ne s'ouvre jamais
    // tout seul : c'est une preuve qu'on consulte, pas le jour a jouer.
    var ordre=state.days.filter(function(x){return !x.yesterday&&x.count>0;});
    if(ordre.length)return ordre[0].day;
    var veille=state.days.filter(function(x){return x.count>0;})[0];
    return veille?veille.day:state.days[1]?state.days[1].day:state.days[0].day;
  }
  // Matchs favoris termines (statut public ou heure du coup d'envoi) : retires de la liste.
  function pruneFavMatches(matches,now){
    var byId={};
    matches.forEach(function(m){if(m&&m.id!=null)byId[String(m.id)]=m;});
    favMatches.prune(function(e){var m=byId[e.id],st=m?matchStatus(m,H,now):null;return !!(st&&st.kind==='finished');});
  }

  renderAll(false);

  return {
    setLoading:function(){state.status='loading';renderAll();},
    setError:function(onRetry){state.status='error';state.onRetry=onRetry||null;renderAll();},
    setData:function(matches,opts){
      opts=opts||{};
      if(opts.isPro!==undefined)ctx.isPro=!!opts.isPro;
      if(opts.hasAccount!==undefined)ctx.hasAccount=!!opts.hasAccount;
      matches=Array.isArray(matches)?matches.slice():[];
      pruneFavMatches(matches,Date.now());
      state.status='ready';state.matches=matches;state.clock=H.localClock();
      state.days=buildDays(state.matches,H,state.clock);
      ctx.freeMatchId=opts.freeMatchId!==undefined?opts.freeMatchId:(function(){var f=H.pickFreeMatch(state.matches);return f?f.id:null;})();
      // Jour demande (lien /fr/?jour=hier d'un email) : l'onglet « Hier » n'a
      // pas encore son fichier quand setData tourne ; on garde la demande et on
      // l'applique des que le fichier arrive.
      state.jourDemande=opts.day||null;
      state.day=pickDay(opts.day);
      renderAll(true);
      chargerVeille();
    },
    setContext:function(patch){Object.assign(ctx,patch||{});if(state.status==='ready')renderBody(false);},
    getState:function(){return {day:state.day,days:state.days.slice(),freeMatchId:ctx.freeMatchId,isPro:ctx.isPro,hasAccount:ctx.hasAccount};},
    destroy:function(){unsub();unsubM();clearInterval(tick);rootEl.innerHTML='';}
  };
}

return {mount:mount,veilleListe:veilleListe,veilleAppel:veilleAppel,renderDateStrip:renderDateStrip,groupByLeague:groupByLeague,renderLeagueBlock:renderLeagueBlock,renderMatchRow:renderMatchRow,
  renderMine:renderMine,renderSearch:renderSearch,renderDayBody:renderDayBody,matchStarHtml:matchStarHtml,
  analysisFor:analysisFor,hasSignal:hasSignal,sansPari:sansPari,buildDays:buildDays,countdown:countdown,matchStatus:matchStatus,derbyName:derbyName,
  probBandOf:probBandOf,PROB_BANDS:PROB_BANDS,defaultHelpers:defaultHelpers,
  staticMatchPath:staticMatchPath,matchHref:matchHref};
});
