"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
const html=read("match.html"),js=read("match-page.js"),css=read("assets/match-page.css");

test("la page Match est un shell léger sans ancien rendu inline",()=>{
  assert.ok(html.split(/\r?\n/).length<40);
  assert.match(html,/id="matchRoot"/);assert.match(html,/match-page\.js/);
  assert.doesNotMatch(html,/function render\(/);assert.doesNotMatch(html,/crit_home\.att===0/);
});
test("la page expose des sections réelles, rangées en trois onglets (26/12/2026)",()=>{
  // Page match V4 (04/10/2026, demande de Clement) : l'Avis IASHARK inchange, puis
  // les sections de lib/match-sections.js. 04/10/2026, soir (Clement : « c'etait a rajouter
  // ce qu'il fallait et bien espacer, pas les enlever ») : tous les blocs de l'ancienne page
  // sont remis (fixture revue DELIBEREMENT), sauf « Confrontations directes », retire expres.
  // Les onglets HyperUI vivent DANS les sections (quarts d'heure, scenarios, familles de
  // marches). 26/12/2026 (Clement : « super mal organise ») : la page elle-meme tient en trois
  // onglets Analyse / Equipes / Buteurs ; aucun bloc retire.
  const ms=read("lib/match-sections.js");
  assert.doesNotMatch(js,/data-tab=/);assert.equal((js.match(/role="tablist"/g)||[]).length,1);assert.match(js,/const ONGLETS=\[\['analyse'/);
  for(const value of ['L’avis IASHARK','Pari recommandé'])assert.match(js,new RegExp(value));
  for(const value of ['Ce match ramené à 10 000 matchs','Le film du match','Qui ouvre le score ?','Les jumeaux du match','Les deux équipes','Buteurs probables','L’arbitre','Marchés'])assert.match(ms,new RegExp(value.replace(/[?]/g,'\\?')));
  for(const retire of ['Confrontations directes','function h2hFold','h2h_title','faq_q_h2h'])assert.ok(!js.includes(retire)&&!ms.includes(retire),retire+" reintroduit");
  // Blocs de l'ancienne page remis (version du commit c7d727c54), au format des sections V4.
  for(const remis of ['Forme récente','Classement','Compositions','Marchés joueurs','Questions fréquentes','Ce que dit le modèle','Probabilités et cotes','Comparatif des deux équipes','Scénario probable du match'])assert.ok(js.includes(remis),remis+" absent");
  assert.doesNotMatch(js,/function absencesCard|absences_title|abs-grid|formh2h_title/);
  assert.doesNotMatch(css,/\.abs-|\.mk-table|\.mk-scroll/);
  assert.doesNotMatch(js+ms,/IAShark/);
});

test("la page est responsive",()=>{
  assert.match(css,/@media\(max-width:640px\)/);
});
test("le rendu ne contient plus les valeurs métier précédemment codées en dur",()=>{
  assert.doesNotMatch(js,/10[\s.,]?000 simulations/i);assert.doesNotMatch(js,/37%/);assert.doesNotMatch(js,/33%/);assert.doesNotMatch(js,/30%/);
});
test("aucune section ne prétend avoir une donnée absente : chaque bloc a un état vide honnête",()=>{
  // L'Avis garde son etat vide honnete ; une section de lib/match-sections.js
  // sans donnee n'est PAS rendue (aucun trou, aucun « indisponible » en serie).
  assert.match(js,/Aucun marché ne franchit les seuils/);
  const MS=require("../lib/match-sections.js");
  const vm={identity:{home:{name:"A"},away:{name:"B"}},model:{},players:{}};
  const c={raw:{},vm,vuePro:true,verrouPro:false,dit:MS.registre()};
  assert.deepEqual(MS.sections(c),[],"sections rendues sans aucune donnee");
  assert.equal(MS.panneau(c),null);
});

test("le workflow alimente les blocs comparatifs sans valeur de secours",()=>{
  const workflow=read(".github/workflows/update-data.yml");
  assert.match(workflow,/markets_compared:marketsCompared/);
  assert.match(workflow,/decision_factors:\(\[pickedMarket&&pickedMarket\.why\]/);
  assert.doesNotMatch(workflow,/markets_compared:\s*\[/);
  assert.match(workflow,/lineups:lineups\?/);
  assert.match(html,/app-client\.js/);
  assert.match(js,/functions\.invoke\('match-data'[,)]/);
});

// ORDRE DE LECTURE revu le 16/09/2026 (maquette V8 validee par le proprietaire,
// fixture mise a jour deliberement) : en-tete, l'avis IASHARK, les stats du
// match (ouvertes), l'analyse IASHARK, les questions frequentes A LA FIN. Vue
// visiteur : un rappel unique entre les stats et l'analyse fermee.
const blocDe=(debut,fin)=>js.slice(js.indexOf(debut),js.indexOf(fin,js.indexOf(debut)));
function dansLOrdre(bloc,attendu,nom){
  let curseur=-1;
  for(const jalon of attendu){
    const i=bloc.indexOf(jalon);
    assert.ok(i>curseur,`${nom} : "${jalon}" n'est pas a sa place dans l'ordre de lecture`);
    curseur=i;
  }
}
test("la page match assemble les sections dans l'ordre demande",()=>{
  // Page match V4 (04/10/2026) : l'Avis IASHARK puis, dans cet ordre, la
  // simulation (10 000 matchs), le film, le premier but, les jumeaux, les deux
  // equipes, les joueurs, l'arbitre ; panneau Marches a gauche / en tiroir.
  const rendu=blocDe("function render(raw,o)","function sortieGratuite");
  dansLOrdre(rendu,["['avis',signalCard(vm)","MS.clesAvis(vm,raw,dit)","MS.sections(c)","MS.panneau(c)"],"abonne");
  const ms=read("lib/match-sections.js");
  dansLOrdre(ms.slice(ms.indexOf("function sections(c)")),['["sim", simulation(c)','["film", film(c)','["premier", premier(c)','["jumeaux", jumeaux(c)','["equipes", equipes(c)','["joueurs", joueurs(c)','["arbitre", arbitre(c)'],"sections");
  // Ordre de la page complete (04/10/2026, soir) : sections V4 et blocs remis a leur place logique,
  // questions frequentes a la fin.
  const ordre=JSON.parse(js.match(/const ORDRE_PAGE=(\[[^\]]*\]);/)[1].replace(/'/g,'"'));
  assert.deepEqual(ordre,['sim','modele','probas','film','scenario','premier','jumeaux','forme','classement','equipes','comparatif','compos','joueurs','buteurs','arbitre','questions']);
  // Sommaire : une puce par theme (blocs d'un meme theme sous la puce de leur premiere section).
  const groupes=JSON.parse(js.match(/const GROUPES_NAV=(\{[^}]*\});/)[1].replace(/'/g,'"').replace(/(\w+):/g,'"$1":'));
  assert.deepEqual(groupes,{modele:'sim',scenario:'film',forme:'equipes',classement:'equipes',comparatif:'equipes',compos:'equipes',buteurs:'joueurs'});
  dansLOrdre(rendu,["MS.sections(c)","par.modele=[modeleCarte(vm,dit)","par.buteurs=[marchesJoueursCarte(vm,dit)","par.questions=[faqCarte(vm)","ORDRE_PAGE.forEach","paint(vm,secs,{panneau,sticky:o.pariReserve?null:signalSticky(vm),pick})"],"blocs remis apres les sections (registre rempli)");
  // Match bloque : le composant de paiement juste sous l'en-tete, l'apercu flou dessous.
  // Apercu HONNETE (controle UX du 04/10, tour 2) : seulement ce que le visiteur aura (pro_sections).
  // 26/12/2026 : le meme bloc (sectionsPorte) sur le mur Pro, le match offert et les matchs payants.
  assert.match(blocDe("function renderProWall(raw,ctx)","function renderAuthWall"),/sectionsPorte\(raw,rubriques\(vm\),false,blocsPublics\(vm\)\)/,"mur Pro");
  // 30/11/2026 (haut de page, proposition B) : le pari offert (servi par match-data) est dans l'en-tete (anneau, pari, cote), puis la demande de compte.
  dansLOrdre(blocDe("function renderAuthWall(raw,appel)","function renderApercu"),["pickB({chance:donnees","sectionsPorte(raw,k=>k==='pari_montre'?!!pick:la(k),true,blocsPublics(vm))"],"match offert sans compte");
  assert.match(rendu,/sectionsPorte\(raw,k=>cles\.includes\(k\),false,pubs\)/,"match payant");
  assert.doesNotMatch(js,/duelB|duel-b/,"« Le match en chiffres » retire le 26/12/2026");
  assert.match(js,/hero\(viewModel\(raw\),\{sansStats:true\}\)/,"apercu de chargement sans stats non plus");
  // 04/10/2026, soir : la barre du pari (signalSticky) revient, dans le sommaire collant, vue complete seulement.
  for(const parti of ["rappelCta","analyseVisiteur","ctaBar","bindCtaBar"])assert.doesNotMatch(js,new RegExp("function\\s+"+parti+"\\s*\\("),parti+" reintroduit");
  assert.match(js,/function signalSticky\(vm\)/);
  assert.ok(!blocDe("function renderProWall(raw,ctx)","function renderApercu").includes("sticky"),"jamais de barre du pari sur un mur");
});

test("les blocs retires a la demande de l'utilisateur ne reviennent pas",()=>{
  for(const parti of ["reasonsCard","marketsVsMarketCard","marketsWatchCard","h2hCard","refereeCard","absencesCard","categorieAbsence","formH2HCard"]){
    assert.doesNotMatch(js,new RegExp("function\\s+"+parti+"\\s*\\("),`${parti} a ete reintroduit`);
  }
});

// Suivi (funnel-track.js) : un identifiant par bouton « Debloquer », libelle
// fixe sans donnee personnelle. Depuis le 19/09/2026, un seul bouton par vue :
// panneau Pro (match payant) ou avis « compte gratuit » (match offert). Les
// anciens emplacements (rappel, analyse, FAQ, barre mobile) ont disparu.
test("vue visiteur : un seul bouton Debloquer par vue, avec son identifiant de suivi",()=>{
  assert.match(js,/const suivi=kind=>` data-track="\$\{kind\}" data-track-kind="\$\{kind\}"`;/);
  // Bouton « compte gratuit » : match offert sans compte, et carte « compte » des autres matchs (26/12/2026).
  assert.equal((js.match(/suivi\('match_avis_unlock'\)/g)||[]).length,1);
  const carte=blocDe("function blocAcces(","function sectionsPorte");
  // La regle (26/12/2026) : match offert = compte gratuit ; tous les autres = page Tarifs.
  assert.match(carte,/offert\s*\?`<a class="btn-b" href="\$\{esc\(lien\('inscription\.html/);
  assert.match(carte,/:`<a class="btn-b" href="\$\{esc\(lien\('pro\.html\?formule=pronos&next='\+r\)\)\}"/);
  assert.equal((carte.match(/suivi\('match_gate_unlock'\)/g)||[]).length,1);
  // Match bloque : LE composant de paiement porte le suivi et le seul bouton ; le panneau
  // Marches flou de l'ordinateur n'a plus de bouton (controle UX du 04/10 : un deuxieme
  // « Passe Pro ↑ » montait vers un bloc place a droite).
  const mur=blocDe("function renderProWall(raw,ctx)","function renderAuthWall");
  assert.doesNotMatch(mur,/data-mk-scroll|boutonShimmer/);
  for(const k of ["match_recall_unlock","match_analysis_unlock","match_faq_unlock","match_bar_unlock"]){
    assert.ok(!js.includes(k),k+" : emplacement retire le 19/09/2026");
  }
});

// Les sections vides ne doivent toujours pas laisser de trou dans la page.
test("seules les sections non vides sont rendues",()=>{
  assert.match(js,/const S=sections\.filter\(x=>x&&x\[1\]\);/);
});

// Numerotation "01 02 03..." retiree a la demande de l'utilisateur : les
// titres de cartes suffisent a situer la lecture.
test("les sections ne sont plus numerotees",()=>{
  assert.doesNotMatch(js,/sec-num/);
  assert.doesNotMatch(css,/sec-num/);
  assert.doesNotMatch(js,/padStart\(2,'0'\)/);
});

// Le bandeau "Notre lecture du match" (et son doublon BTTS) a disparu le
// 14/09/2026 : le pari recommande n'apparait plus qu'une fois dans le tableau
// des marches, signale comme tel, jamais en double ligne.
test("le tableau des marches ne duplique pas le pari du signal",()=>{
  const {buildMatchViewModel}=require("../lib/match-view-model.js");
  const raw={id:1,home:{id:1,n:"PSG"},away:{id:2,n:"Monaco"},model_output_available:true,data_quality_score:70,
    p1:55,pn:25,p2:20,market_consensus_p1:52,market_consensus_pN:26,market_consensus_p2:22,c1:"1.80",cn:"3.60",c2:"4.20",
    btts:61,cbtts:"1.70",cbtts_non:"2.10",pari_rec:"BTTS Oui",model_probability:61,cote_rec:1.7,
    markets_compared:[{id:"btts-yes",market:"BTTS Oui",probability:61,consensus:55,edge:6}]};
  const rows=buildMatchViewModel(raw).model.marketTable;
  const btts=rows.filter(r=>r.family&&r.family.family==="btts");
  assert.equal(btts.length,1,"une seule ligne BTTS");
  assert.equal(btts[0].recommended,true,"la ligne BTTS est signalee comme le pari du signal");
  assert.equal(rows.filter(r=>r.recommended).length,1);
});

// L'AVIS IASHARK (abonne / match offert) : tout ce que le proprietaire a
// demande est rendu, et la mention « estimation statistique » figure DANS le
// bloc. V8 : « Nos chances face a la cote » en deux barres.
// 21/09/2026 (demande du proprietaire) : « Detail des chiffres », lien
// Methodologie et mentions 18+ / jeu responsable retires de la page match -
// outil d'analyse, pas un bookmaker. La mention 18+ reste au pied de page.
test("l'avis IASHARK montre pari, cote, deux barres, ecart, fiabilite, raisons et risques",()=>{
  // 04/10/2026 : l'Avis ne change pas d'un caractere (demande de Clement). 21/10/2026 : etape 5 du
  // plan valide par Clement (« des analyses claires, justes, sans jargon ») - la chance n'est plus
  // ecrite quatre fois (note /10 retiree), libelles simples, « Pourquoi » = faits pour le pari et
  // « A surveiller » = faits contre (lib/insights.js#faitsDuPari). Empreinte mise a jour ci-dessous.
  const bloc=js.slice(js.indexOf("function signalCard(vm)"),js.indexOf("function texteRisque("));
  for(const attendu of ["sig-market","'Cote'","duoBars(","sig2-cmp","Nos chances face à la cote","relBadge(info)","Pourquoi ce pari","À surveiller",
    "Estimation statistique, pas une garantie."]){
    assert.ok(bloc.includes(attendu),`element de l'avis manquant : ${attendu}`);
  }
  for(const absent of ["Détail des chiffres","methodLink(","18+","Jouez responsable"]){
    assert.ok(!bloc.includes(absent),`retire le 21/09/2026, toujours present : ${absent}`);
  }
  assert.match(bloc,/r\.probability>0/);
  for(const attendu of ["sig-slip","sig-odds-box","riskStat(vm.editorial.riskCode)","map(texteRaison).filter(Boolean).slice(0,3)","sig2_plain"]){
    assert.ok(bloc.includes(attendu),`element de l'avis manquant : ${attendu}`);
  }
  // La chance une seule fois : plus de note « /10 », plus de texte libre du pipeline dans « Pourquoi ».
  for(const absent of ["confMeter","decisiveFactor","Marché retenu par le modèle","Cote utilisée"]){
    assert.ok(!bloc.includes(absent),`retire le 21/10/2026, toujours present : ${absent}`);
  }
  assert.doesNotMatch(js,/function confMeter\(/);
  assert.match(bloc,/raw\.has_signal===true&&raw\.no_signal!==true/);
  // A l'octet pres : la fonction est celle de la version d'origine (29/09). 27/10/2026 : correction C3 du
  // diagnostic CONVERSION-27-10 et controle trader-de-cotes (chance tiree des cotes : aucun ecart ; chance du modele :
  // comparee au chiffre sans marge de la publication, sinon « Elle contient sa marge ») ; 2e controle : chance abaissee
  // par prudence (deux chiffres, phrase « Sur 100 matchs » sur le chiffre qu'elle nomme) ; empreinte mise a jour.
  const crypto=require("node:crypto");
  const debut=js.indexOf("function signalCard(vm){");let p=0,fin=-1;
  for(let i=js.indexOf("{",debut);i<js.length;i++){if(js[i]==="{")p++;else if(js[i]==="}"){p--;if(!p){fin=i+1;break;}}}
  assert.equal(crypto.createHash("sha256").update(js.slice(debut,fin)).digest("hex"),"c69612b39454f364fc448aad51ff875e0664e53ed4449817532fa1eb1a6473ac");
});

// REGLE DU PROPRIETAIRE (16/09/2026) : tout ce que l'IA donne est FERME pour le
// visiteur, toutes les stats brutes sont OUVERTES. Les blocs fermes (avis,
// analyse, rappel, barre mobile) et la vue visiteur ne lisent aucune sortie du
// modele ; l'en-tete commun (hero) ne montre aucune probabilite.
test("vue visiteur : blocs fermes sans aucune donnee du modele, copie publique avant tout calcul",()=>{
  const gate=js.slice(js.indexOf("function sortieGratuite(raw,list)"),js.indexOf("function renderApercu"))+blocDe("function fondFlou()","function render(raw,o)");
  assert.ok(gate.length>1500,"vue visiteur introuvable");
  for(const fn of ["function renderProWall","function renderAuthWall"])assert.ok(gate.includes(fn),fn+" hors de la tranche controlee");
  for(const interdit of ["recommendation","probabilities","marketTable","recommendedOdds","recommendedEdge","recommendedImplied","scoringProbability","signalReasons","expectedGoals","goalTiming","simulationCount","pari_rec","cote_rec","model_probability","market_id","riskCode","odds(","pct(","pts(","confMeter","signalCard(","MS.sections(","MS.panneau(","sim_15min","marches_panneau","v3_buteurs"]){
    assert.ok(!gate.includes(interdit),`la vue visiteur lit ${interdit}`);
  }
  assert.doesNotMatch(gate,/\.conf\b/);
  assert.equal((gate.match(/const vm=viewModel\(publicCopy\(raw\)\);/g)||[]).length,2,"copie publique avant tout calcul, dans les deux murs");
  // Aucun pari retenu : le bloc le dit au lieu de le vendre.
  assert.match(gate,/etatAnalyse\(publicCopy\(raw\)\)==='none'/);
  assert.match(js,/const bandeDe=m=>m&&Object\.prototype\.hasOwnProperty\.call\(BANDES,m\.prob_band\)\?m\.prob_band:null;/);
  // Copie locale de la liste premium : au moins lib/premium-fields.js, plus les
  // champs du 04/10 (panneau, simulation, jumeaux) meme avant leur ajout la-bas.
  const copie=JSON.parse(js.match(/const CHAMPS_PREMIUM=(\[[^\]]*\]);/)[1]);
  const ref=require("../lib/premium-fields.js").PREMIUM_FIELDS;
  ref.forEach(k=>assert.ok(copie.includes(k),k+" absent de la copie"));
  copie.filter(k=>!ref.includes(k)).forEach(k=>assert.ok(["marches_panneau","sim_resume","jumeaux"].includes(k),k+" : champ inconnu"));
  // Apercu flou et panneau flou : constantes seulement (aucune donnee lue).
  const MS=require("../lib/match-sections.js");
  // Un seul drapeau (match offert : titre adapte), jamais une donnee du match.
  assert.equal(MS.apercuFlou.length,1);
  assert.equal(MS.apercuFlou({offert:true,nb_marches:77,chance:63}).replace("l’analyse offerte de ce match","la page Pro de ce match").replace("Visible avec un compte","Visible avec Pro"),MS.apercuFlou(),"l'apercu ne prend aucune donnee");
  assert.equal(MS.panneauFlou(46,"").replace(/46/g,""),MS.panneauFlou(12,"").replace(/12/g,""),"panneau flou : seul le nombre public change");
  const hero=js.slice(js.indexOf("function hero(vm,o)"),js.indexOf("const REL_NIVEAUX"));
  assert.ok(!/probabilities|probBar|recommendation/.test(hero),"l'en-tete ne doit montrer aucune probabilite du modele");
  assert.doesNotMatch(js,/function probBar\(/);
});

// SEO : le resume statique des pages match n'est plus masque en CSS (texte
// cache). Revu DELIBEREMENT le 15/09/2026 (audit perf, CLS 0,7) : il n'est plus
// supprime au rendu ; il garde le seul h1 et l'en-tete de l'application passe
// en h2 sur ces pages (h1 sur match.html?id= sans resume statique).
test("le resume SEO n'est pas masque, n'est plus supprime et la page garde un seul h1",()=>{
  assert.doesNotMatch(css,/\.match-shell>div:not\(#matchRoot\)\{[^}]*display:none/);
  assert.match(js,/function resumeSeoStatique\(\)/);
  assert.doesNotMatch(js,/remplacerResumeSeo|\.remove\(\)/,"le resume statique ne doit plus etre retire du DOM");
  assert.match(js,/const enH2=demo\|\|!!resumeSeoStatique\(\)/);
  assert.equal((js.match(/<h1\b/g)||[]).length,1,"un seul h1 genere par la page");
  assert.match(js,/<h1 class="hero-teams">/);
});

// GEO/SEO (23/10/2026) : sur /match/<id>.html, le <title> statique (« X vs Y :
// pronostic et stats », scripts/seo-pages.js) n'est plus remplace au rendu ;
// seul match.html?id= (noindex, sans resume statique) prend le titre de l'application.
test("le titre statique des pages match indexables n'est pas reecrit au rendu",()=>{
  const sets=js.match(/document\.title\s*=/g)||[];
  assert.equal(sets.length,1,"une seule ecriture de document.title");
  assert.match(js,/if\(!resumeSeoStatique\(\)\)document\.title=`\$\{vm\.identity\.home\.name\} vs \$\{vm\.identity\.away\.name\} — IASHARK`;/);
});

// PERF (audit 15/09/2026) : logos de l'en-tete sans lazy, dimensionnes et
// prioritaires (element LCP) ; aucun repli sur /data.json (~25 Mo).
test("en-tete : logos dimensionnes, charges en priorite ; pas de repli data.json",()=>{
  const hero=js.slice(js.indexOf("function hero(vm,o)"),js.indexOf("const REL_NIVEAUX"));
  assert.match(hero,/img\(i\.home\.logo,'',60,60,\{eager:true,priority:true\}\)/);
  // Visiteur (19/09/2026) : ni classement ni forme dans l'en-tete.
  assert.match(hero,/\$\{o\.sansStats\?'':`<div class="hero-meta">/);
  assert.match(hero,/img\(i\.away\.logo,'',60,60,\{eager:true,priority:true\}\)/);
  assert.doesNotMatch(hero,/class="card hero reveal"/,"l'en-tete ne doit pas demarrer en opacite 0");
  assert.match(js,/fetchpriority="high"/);
  assert.doesNotMatch(js,/fetch\('\/data\.json'/);
  assert.match(js,/function renderIntrouvable\(list,id\)/);
});

// La carte buteur menait avec un tableau plat de quatre lignes, puis avec la
// probabilite de marquer en 42px cyan. Le chiffre etait juste mais criait
// plus fort que le nom du joueur. Elle est desormais lue dans l'ordre : qui,
// puis quelle probabilite, puis les chiffres de contexte.
test("la carte buteur affiche la probabilite de marquer sans ecraser le joueur",()=>{
  // 04/10/2026 : section « Les joueurs » (lib/match-sections.js), calcul buteur du
  // moteur v3 seulement ; jauge Magic UI lisible aussi par un lecteur d'ecran.
  const MS=require("../lib/match-sections.js");
  global.window=undefined;
  const vm={id:7,identity:{home:{name:"Lens"},away:{name:"Lille"}},model:{},players:{}};
  const raw={v3_buteurs:[{joueur_id:1,joueur:"A. Buteur",cote:"home",poste:"F",p_marque:0.36,chance:35},{joueur_id:2,joueur:"B. Autre",cote:"away",poste:"M",p_marque:0.2,chance:20},{joueur_id:3,joueur:"Trop Haut",cote:"home",chance:60}]};
  const h=MS.joueurs({raw,vm,vuePro:true,dit:MS.registre()});
  assert.match(h,/A\. Buteur/);assert.match(h,/titulaire probable/);
  assert.doesNotMatch(h,/Trop Haut/,"plus de 45 % : jamais affiche");
  assert.equal(MS.joueurs({raw:{},vm,vuePro:true,dit:MS.registre()}),"","sans v3_buteurs : section absente");
});

// "Un truc propre, pas trop ecrit en gros" : plus rien au-dessus de 20px
// dans cette carte, contre 42px auparavant.
test("la carte buteur ne comporte plus de tres gros caracteres",()=>{
  const bloc=css.slice(css.indexOf("==================== Buteur"),css.indexOf("==================== FAQ"));
  assert.ok(bloc.length>400,"bloc CSS de la carte buteur introuvable");
  const tailles=[...bloc.matchAll(/font(?:-size)?:[^;}]*?(\d+(?:\.\d+)?)px/g)].map(m=>Number(m[1]));
  assert.ok(tailles.length>0,"aucune taille de police trouvee");
  const maxi=Math.max(...tailles);
  assert.ok(maxi<=20,`la carte buteur contient du ${maxi}px, au-dela des 20px voulus`);
});

// Le panneau ne doit jamais reprendre un chiffre deja donne juste au-dessus.
test("la carte buteur ne repete pas la probabilite dans son panneau",()=>{
  const MS=require("../lib/match-sections.js");
  const vm={id:7,identity:{home:{name:"Lens"},away:{name:"Lille"}},model:{},players:{}};
  const raw={v3_buteurs:[{joueur_id:1,joueur:"A. Buteur",cote:"home",poste:"F",p_marque:0.36,chance:35}]};
  const h=MS.joueurs({raw,vm,vuePro:true,dit:MS.registre()});
  assert.equal((h.match(/35\s?%/g)||[]).length,1,"la chance d'un joueur n'est ecrite qu'une fois");
});

// ---------------------------------------------------------------------------
// Vocabulaire (04/09/2026) : plus de jargon de bookmaker a l'ecran
// ---------------------------------------------------------------------------

// "DC 12" ou "Over 2.5" ne veulent rien dire pour qui decouvre le site, et
// c'est la premiere chose qu'il lit.
// Fixtures revues DELIBEREMENT le 14/09/2026 : la ligne du bookmaker est
// conservee avec la virgule decimale ("1,5 but"), accents, accord et
// majuscule initiale (retour QA : "Exterieur moins de 1.5 but" sur l'accueil).
const NB=" ";
// Revues a nouveau DELIBEREMENT (regle du proprietaire, 14/09/2026) : un pari
// s'ecrit comme chez un bookmaker, court et standard - "Monaco : moins de
// 1,5 but", jamais "L'equipe a l'exterieur ne marque pas plus d'un but".
test("les libelles de marches sont ecrits dans la forme standard des bookmakers",()=>{
  const {marketLabelFr}=require("../lib/market-labels.js");
  const eq={home:"PSG",away:"Monaco"};
  const cas=[
    ["DC 12","PSG ou Monaco (double chance)"],
    ["DC 1X","PSG ou nul (double chance)"],
    ["DC X2","Nul ou Monaco (double chance)"],
    ["Victoire domicile","Victoire PSG"],
    ["Match nul","Match nul"],
    ["BTTS Oui","Les deux équipes marquent"+NB+": Oui"],
    ["BTTS Non","Les deux équipes marquent"+NB+": Non"],
    ["Over 2.5","Plus de 2,5 buts"],
    ["Under 3.5","Moins de 3,5 buts"],
    ["Over 1.5","Plus de 1,5 but"],
    ["Premiere mi-temps moins de 1.5 but","1re mi-temps"+NB+": moins de 1,5 but"],
    ["Premiere mi-temps plus de 0.5 but","1re mi-temps"+NB+": plus de 0,5 but"],
    ["Tirs du match over 22.5","Plus de 22,5 tirs"],
    ["Tirs cadres du match over 7.5","Plus de 7,5 tirs cadrés"],
    ["Domicile plus de 1.5 but","PSG"+NB+": plus de 1,5 but"],
    ["Exterieur moins de 1.5 but","Monaco"+NB+": moins de 1,5 but"],
    ["Domicile gagne + plus de 2.5 buts","Victoire PSG et plus de 2,5 buts"],
    ["Domicile clean sheet","PSG"+NB+": clean sheet"],
    ["DNB Exterieur","Monaco (remboursé si nul)"],
    ["Handicap Domicile -1","PSG -1 (handicap)"]
  ];
  for(const [brut,attendu] of cas)assert.equal(marketLabelFr(brut,eq),attendu,`traduction incorrecte pour "${brut}"`);
  // Sans noms d'equipes : "Extérieur : moins de 1,5 but".
  assert.equal(marketLabelFr("Exterieur moins de 1.5 but"),"Extérieur"+NB+": moins de 1,5 but");
  assert.equal(marketLabelFr("DC 1X"),"Domicile ou nul (double chance)");
  // Jamais une phrase a la place d'un pari.
  for(const [brut] of cas)assert.ok(!/l’équipe|dans le match|n’encaisse aucun/.test(marketLabelFr(brut)),`phrase au lieu d'un pari pour "${brut}"`);
  // Un marche non prevu doit ressortir tel quel plutot que reformule au hasard.
  assert.equal(marketLabelFr("Marché jamais vu",eq),"Marché jamais vu");
});

// Un libelle affiche ne garde jamais le point decimal ni l'orthographe du
// moteur ("Exterieur", "Premiere", "cadres") : virgule decimale en francais.
test("les libelles traduits ecrivent la ligne a la francaise",()=>{
  const {marketLabelFr,marketIdLabelFr}=require("../lib/market-labels.js");
  const bruts=["Over 1.5","Over 2.5","Over 3.5","Under 2.5","Under 3.5",
    "Premiere mi-temps plus de 1.5 but","Tirs du match under 21.5","Tirs cadres du match under 10.5",
    "Domicile gagne + plus de 2.5 buts","Exterieur plus de 1.5 but"];
  for(const b of bruts){
    const t=marketLabelFr(b,{home:"A",away:"B"});
    assert.ok(/\d,5\b/.test(t),`"${b}" traduit en "${t}" : ligne absente ou mal ecrite`);
    assert.ok(!/\d\.\d|Exterieur|Premiere|cadres\b/.test(t),`"${b}" traduit en "${t}" : point decimal ou accent manquant`);
  }
  for(const id of ["over-25","fh-under-15","home-team-over-15","away-win-under-35","total-shots-on-target-over-7_5"]){
    const t=marketIdLabelFr(id,{home:"A",away:"B"});
    assert.ok(/\d,5\b/.test(t)&&!/\d\.\d/.test(t),`"${id}" traduit en "${t}"`);
  }
});

test("la page match affiche les marches traduits, jamais le libelle brut",()=>{
  // Chaque endroit qui montre un nom de marche passe par marcheFr().
  assert.match(js,/function marcheFr\(vm,libelle\)/);
  assert.ok(!/\$\{esc\(r\.market\)\}/.test(js),"un libelle de marche brut est encore affiche");
  assert.ok(!/\$\{esc\(top\.market\)\}/.test(js),"un libelle de marche brut est encore affiche");
  assert.match(html,/lib\/market-labels\.js/);
});

// La FAQ ne doit reposer aucune question dont la reponse est deja affichee.
// V8 (16/09/2026, decision du proprietaire, fixture mise a jour deliberement) :
// « Quel est le pronostic IASHARK pour ce match ? » est posee, reponse fermee
// au visiteur.
test("la FAQ revient en fin de page, sans face-a-face, avec les chiffres de la page",()=>{
  // 04/10/2026, soir (Clement : rien de l'ancienne page ne doit manquer, sauf « Confrontations
  // directes ») : questions frequentes remises, a la fin. Pas de question sur le face-a-face ;
  // les chances de chaque equipe sont celles de « Ce match ramené à 10 000 matchs »
  // (sim_resume), jamais p1/pn/p2 a cote (une seule source).
  const faq=blocDe("function faqCarte(vm)","\n}\n");
  assert.match(faq,/faq_section_title/);
  assert.doesNotMatch(faq,/vm\.h2h|faq_q_h2h/);
  assert.match(faq,/MS\.issuesAffichees\(raw\)/);
  assert.doesNotMatch(faq,/model\.probabilities|pr\.home|raw\.p1/);
  assert.doesNotMatch(js,/FAQPage/);
});

// Questions frequentes : faits publics ouverts ; reponses du modele (pronostic,
// 15 premieres minutes, chances de chaque equipe, sur quoi repose l'analyse)
// FERMEES au visiteur, texte jamais construit.
test("FAQ : vue abonne seulement, jamais de question verrouillee",()=>{
  const ms=read("lib/match-sections.js");
  assert.doesNotMatch(js+ms,/faq-lock|faq-pro|match_faq_unlock/);
});

// Les logos d'equipe ne doivent jamais etre masques en rond : un ecusson a sa
// propre forme.
test("les logos d'equipe sont detoures, pas mis en pastille ronde",()=>{
  // 04/10/2026 : logoEquipe servait aux blocs forme / face-a-face, retires. La
  // regle CSS reste : un ecusson garde sa forme.
  assert.match(css,/\.logo-eq\{[^}]*border-radius:0/);
  assert.match(css,/\.logo-eq\{[^}]*object-fit:contain/);
  assert.match(css,/\.logo-eq\{[^}]*background:none/);
});

// ---------------------------------------------------------------------------
// MUR PRO UNIQUE (19/09/2026, donnees du proprietaire : 3 visiteurs sur 4
// n'atteignaient pas l'offre, les petits « Debloquer » disperses ne recevaient
// aucun clic). Match payant sans Pro : UN panneau la ou l'analyse commence,
// langage du verrou « Buteurs du jour » de l'accueil.
// ---------------------------------------------------------------------------
const LOCALES=["fr","en","es","es-mx","de","it","pt"];
// 04/10/2026 : le mur Pro est le composant de paiement (offre_pro.*) ; restent ici
// les textes de reprise.
const CLES_MUR=["recovery_title","recovery_text","recovery_free_cta","recovery_home_cta"];
test("mur Pro : un seul panneau, apercu factice sans aucune donnee, bouton ambre suivi, resiliation",()=>{
  // 04/10/2026 (demande de Clement) : LE composant de paiement (lib/offre-pro.js)
  // juste sous l'en-tete, un apercu flou court dessous ; bouton cyan (l'or est
  // reserve a la Selection en or) ; prix lus dans config/markets.json.
  const mur=blocDe("function renderProWall(raw,ctx)","function renderAuthWall");
  // 26/12/2026 : une carte courte vers la page Tarifs, retour sur ce match.
  assert.match(mur,/sectionsPorte\(/);

  assert.doesNotMatch(js,/\d+[,.]\d\d\s?€|€\s?\d|£|MX\$|\bR\s?\d/,"aucun prix ecrit en dur");
  const auth=blocDe("function renderAuthWall(raw)","function renderApercu");
  assert.doesNotMatch(auth,/IasharkOffrePro|proOffer|IASHARK_MARKET|price/,"le mur du match offert ne lit aucun prix lui-meme (la ligne Pro vient de ligneProB, source des prix)");
  assert.doesNotMatch(js+read("assets/offre-pro.css"),/mgate-cta|#fbbf24|--amber\)/,"bouton ambre retire");
  const MS=require("../lib/match-sections.js");
  const ap=MS.apercuFlou();
  // 30/11 : plus de faux ticket « ?,?? » ; un cadenas clair dit ce qui est ferme.
  assert.match(ap,/class="ap-verrou"/);
  assert.match(ap,/Visible avec Pro/);
  assert.match(MS.apercuFlou({offert:true}),/Visible avec un compte/);
  assert.doesNotMatch(ap,/\?,\?\?|Xxxx xxxxxxxxx/);
  assert.doesNotMatch(ap,/pari conseillé|Pari recommandé/);
});

// Plus d'impasse « Match introuvable » (19/09/2026).
test("sans identifiant : retour a l'accueil de la version ; match plus publie : bloc de reprise",()=>{
  const init=js.slice(js.indexOf("async function init()"));
  assert.match(init,/if\(!demoMode&&!id\)\{location\.replace\(lien\(''\)\);return;\}/);
  assert.ok(init.indexOf("location.replace(lien(''))")<init.indexOf("await window.I18N.init()"),"redirection avant tout chargement");
  assert.doesNotMatch(js,/throw new Error\(t\('match_page\.match_not_found'/);
  assert.match(init,/renderIntrouvable\(liste&&Array\.isArray\(liste\.matchs\)\?liste\.matchs:null,id\)/);
  const reprise=js.slice(js.indexOf("function renderIntrouvable(list,id)"),js.indexOf("function traduireShellSeo"));
  // Match gratuit du jour : meme module et meme marche que l'accueil, jamais ce match-ci.
  assert.match(reprise,/IasharkFreeMatch\.pickFreeMatchId\(list,null,\(window\.IASHARK_MARKET&&window\.IASHARK_MARKET\.code\)\|\|null\)/);
  assert.match(reprise,/String\(offert\)===String\(id\)\)\)offert=null/);
  assert.match(reprise,/lien\('match\.html\?id='\+offert\)/);
  assert.match(reprise,/lien\(''\)/);
  for(const k of ["recovery_title","recovery_text","recovery_free_cta","recovery_home_cta"])assert.ok(reprise.includes("match_page."+k),k);
  assert.doesNotMatch(reprise,/match_ended_or_missing/);
  // La page reste noindex.
  assert.match(html,/<meta name="robots" content="noindex,follow">/);
});

test("mur Pro et reprise : textes dans les 7 langues, dictionnaires et parts identiques, repli FR = dictionnaire FR",()=>{
  for(const loc of LOCALES){
    const dict=JSON.parse(read(`i18n/dict/${loc}.json`)).match_page;
    const part=JSON.parse(read(`i18n/parts/matchpage.${loc}.json`)).match_page;
    for(const k of CLES_MUR){
      assert.ok(typeof dict[k]==="string"&&dict[k].trim(),`${loc} : match_page.${k} absent du dictionnaire`);
      assert.equal(part[k],dict[k],`${loc} : match_page.${k} differe entre parts et dictionnaire`);
    }
  }
  // Textes du match offert (match_v4.free_*) et du composant de paiement : 7 langues.
  for(const loc of LOCALES){
    const d=JSON.parse(read(`i18n/dict/${loc}.json`));
    for(const k of ["free_title","free_sub","free_cta","free_login","preview_title","panel_cta"])assert.ok(String(d.match_v4[k]||"").trim(),`${loc} : match_v4.${k}`);
    for(const k of ["title_match","title_general","pay_card","pay_stripe","pay_no_commitment","pay_cancel"])assert.ok(String(d.offre_pro[k]||"").trim(),`${loc} : offre_pro.${k}`);
  }
  const fr=JSON.parse(read("i18n/dict/fr.json")).match_page;
  for(const k of CLES_MUR){
    const m=js.match(new RegExp(`(?:'match_page\\.${k}'|\\['${k}'),'([^']*)'`));
    assert.ok(m,`repli FR de ${k} introuvable dans match-page.js`);
    assert.equal(m[1],fr[k],`repli FR de ${k} different du dictionnaire`);
  }
});
