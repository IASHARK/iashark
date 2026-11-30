"use strict";
// Liens d'affiliation /go/<site>/<source> (09/11/2026) : netlify/edge-functions/lib/go-links.mjs.
const test = require("node:test");
const assert = require("node:assert");

test("go : 1win par source, source inconnue = site, site inconnu = accueil", async () => {
  const { resolveGo, goResponse, GO_LINKS } = await import("../netlify/edge-functions/lib/go-links.mjs");
  assert.strictEqual(resolveGo("/go/1win/site").location, GO_LINKS["1win"].site);
  assert.strictEqual(resolveGo("/go/1win/x").location, GO_LINKS["1win"].x);
  assert.strictEqual(resolveGo("/go/1win/telegram").location, GO_LINKS["1win"].telegram);
  assert.strictEqual(resolveGo("/go/1win").location, GO_LINKS["1win"].site);
  assert.strictEqual(resolveGo("/go/1WIN/inconnu").location, GO_LINKS["1win"].site);
  assert.strictEqual(resolveGo("/go/autre/site").location, "/");
  assert.strictEqual(resolveGo("/go/__proto__/site").location, "/");
  const r = goResponse("/go/1win/x");
  assert.strictEqual(r.status, 302);
  assert.match(r.headers["Cache-Control"], /no-store/);
  // 1win retire le 10/11 : ses anciens liens menent chez Lolly Bet (11/11).
  for (const s of ["site", "x", "telegram"]) assert.strictEqual(GO_LINKS["1win"][s], GO_LINKS.lolly[s]);
});

test("go : Vavada (10/11) pour le site, X et Telegram", async () => {
  const { resolveGo, GO_LINKS } = await import("../netlify/edge-functions/lib/go-links.mjs");
  for (const s of ["site", "x", "telegram"]) {
    assert.strictEqual(resolveGo("/go/vavada/" + s).location, GO_LINKS.vavada[s]);
    assert.match(GO_LINKS.vavada[s], /^https:\/\/standarttrack\.com\/\?promo=[0-9a-f-]{36}&target=register$/);
  }
});

test("go : Lolly Bet (11/11), une campagne par source", async () => {
  const { resolveGo } = await import("../netlify/edge-functions/lib/go-links.mjs");
  for (const s of ["site", "x", "telegram"]) {
    assert.strictEqual(resolveGo("/go/lolly/" + s).location, "https://www.lolly-bet888.com?faff=1258&sub=" + s);
  }
  assert.strictEqual(resolveGo("/go/lolly").location, "https://www.lolly-bet888.com?faff=1258&sub=site");
});

test("go : declaree dans netlify.toml", () => {
  const toml = require("fs").readFileSync(require("path").join(__dirname, "..", "netlify.toml"), "utf8");
  assert.match(toml, /path = "\/go\/\*"\s*\n\s*function = "go"/);
});

test("page match : bouton 1win sous l'Avis, pour tous les pays, clic suivi", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "match-page.js"), "utf8");
  assert.match(src, /querySelectorAll\('.signal-card.avis'\)/);
  assert.match(src, /href="\/go\/\$\{bk\}\/site"/);
  assert.match(src, /rel="sponsored noopener"/);
  assert.doesNotMatch(src, /BK_PAYS_FERMES/);
  assert.match(src, /remplirBoutonsParieur\(root,vm\._raw\)/);
  const ft = require("fs").readFileSync(require("path").join(__dirname, "..", "funnel-track.js"), "utf8");
  assert.match(ft, /bookmaker_1win: true/);
  assert.match(ft, /bookmaker_vavada: true, bookmaker_vavada_mur: true, bookmaker_vavada_direct: true/);
  assert.match(ft, /bookmaker_lolly: true, bookmaker_lolly_mur: true, bookmaker_lolly_direct: true/);
  assert.match(src, /const BK_ACTIF='lolly';/);
  // Logo officiel du site de paris dans le bouton quand on l'a (fichier publie avec assets/), sinon le nom.
  assert.match(src, /src="\/assets\/bk\/\$\{L\.f\}"/);
  assert.match(src, /'lolly':\{f:'lolly\.svg'/);
  assert.ok(require("fs").existsSync(require("path").join(__dirname, "..", "assets", "bk", "lolly.svg")));
  assert.match(src, /bk-cta-nom/);
  assert.ok(require("fs").existsSync(require("path").join(__dirname, "..", "assets", "bk", "1win.png")));
});

test("page match : bouton 1win aussi sur les matchs fermes et en direct, rien apres le match", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "match-page.js"), "utf8");
  const mur = src.slice(src.indexOf("function renderProWall(raw,ctx)"), src.indexOf("function renderAuthWall"));
  // 12/11/2026 (Clement) : plus de bouton bookmaker sous le cadenas. 25/11/2026 : l'essai Pro d'abord, le Pro offert (Lolly Bet) juste dessous.
  assert.ok(mur.indexOf("boutonParieurHtml(") === -1);
  assert.ok(mur.indexOf("['offre',") < mur.indexOf("['prooffert',"));
  assert.match(src, /remplirBoutonsParieur\(root,vm\._raw\)/);
  assert.match(src, /if\(moment==='fini'\)return;/);
  const ft = require("fs").readFileSync(require("path").join(__dirname, "..", "funnel-track.js"), "utf8");
  assert.match(ft, /bookmaker_1win_mur: true, bookmaker_1win_direct: true/);
  for (const l of ["fr", "en", "de", "it", "es", "es-mx", "pt"]) {
    const d = require("../i18n/dict/" + l + ".json").match_page;
    assert.match(d.bk_cta_live, /\{match\}.*\{book\}|\{book\}.*\{match\}/, l + " bk_cta_live");
    assert.match(d.bk_cta_mur, /\{book\}/, l + " bk_cta_mur");
    assert.doesNotMatch(d.bk_cta_mur, /\{match\}/, l + " bk_cta_mur sans match (une ligne)");
  }
});

test("page match : moment du bouton (avant, direct, fini)", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "match-page.js"), "utf8");
  const bloc = src.slice(src.indexOf("var STATUTS_FINIS"), src.indexOf("function matchTermine")) +
    src.slice(src.indexOf("function matchTermine"), src.indexOf("// Lien vers la page Methodologie") > src.indexOf("function matchTermine") ? src.indexOf("// Lien vers la page Methodologie") : src.indexOf("const BK_NOMS")) +
    src.slice(src.indexOf("function momentParieur"), src.indexOf("function boutonParieurHtml"));
  const now = Date.now();
  const fn = new Function("window", "Date", bloc + ";return momentParieur;");
  const MT = { matchTimestamp: m => m.ts };
  const D = { now: () => now };
  const moment = fn({ IasharkMatchTime: MT }, D);
  assert.strictEqual(moment({ ts: now + 3600e3, status: "NS" }), "avant");
  assert.strictEqual(moment({ ts: now - 1800e3, status: "1H" }), "direct");
  assert.strictEqual(moment({ ts: now - 1800e3, status: "PST" }), "avant");
  assert.strictEqual(moment({ ts: now - 1800e3, status: "FT" }), "fini");
  assert.strictEqual(moment({ ts: now - 5 * 3600e3, status: "" }), "fini");
  assert.strictEqual(moment({ ts: Infinity }), "avant");
});

test("page match : bloc partenaire sous le pari (12/11/2026) : un cadre, la banniere cliquable en francais, une phrase d'appel douce, Pro offert hors abonnes", () => {
  const fs = require("fs"), path = require("path");
  const ROOT = path.join(__dirname, "..");
  const src = fs.readFileSync(path.join(ROOT, "match-page.js"), "utf8");
  const bloc = src.slice(src.indexOf("const BK_NOMS="), src.indexOf("// « Pro offert 1 mois » (11/11/2026, decision de Clement)"));
  const dict = (l) => require("../i18n/dict/" + l + ".json");
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // La vraie fonction de la page, avec les textes de la langue demandee.
  const rendu = (langue) => {
    const d = dict(langue);
    const t = (k, fb) => k.split(".").reduce((o, x) => (o ? o[x] : undefined), d) || fb;
    const tf = (k, fb, v) => String(t(k, fb)).replace(/\{(\w+)\}/g, (m, x) => (v && v[x] != null ? v[x] : m));
    return new Function("esc", "t", "tf", "suivi", "lien", "estFr", "matchTermine", "STATUTS_BLOQUANTS", bloc + "; return boutonParieurHtml;")(
      esc, t, tf, (k) => ' data-track="' + k + '" data-track-kind="' + k + '"', (p) => "/" + (langue === "fr" ? "fr" : "en") + "/" + p, () => langue === "fr", () => false, []);
  };
  const fr = rendu("fr");
  const gratuit = fr("Lens – Lille", "avant", false);
  // Un seul cadre, dans l'ordre : partenaire et 18+, banniere, phrase d'appel, Pro offert.
  assert.match(gratuit, /^<div class="bk-cta bk-offre po-carte"/);
  const ordre = ['class="bk-offre-tete"', "notre partenaire", ">18+<", 'class="bk-offre-img" href="/go/lolly/site"', 'src="/assets/bk/lolly-bienvenue-fr.webp"', 'class="bk-offre-btn bk-offre-btn--doux" href="/go/lolly/site"', "Parier ce match chez Lolly Bet", 'href="/fr/lolly.html#pro-offert"', "1 mois de Pro offert : voir comment"];
  let avant = -1;
  for (const r of ordre) { const i = gratuit.indexOf(r); assert.ok(i > avant, "ordre ou partie manquante : " + r); avant = i; }
  // La banniere : cliquable avec notre lien, mesuree, sans saut de mise en page ; l'offre n'est plus ecrite en gros.
  assert.match(gratuit, /<a class="bk-offre-img" href="\/go\/lolly\/site" target="_blank" rel="sponsored noopener" data-track="bookmaker_lolly_banniere"/);
  assert.match(gratuit, /alt="Lolly Bet : 1er pari remboursé jusqu’à 100 €" width="1428" height="428" loading="lazy"/);
  assert.doesNotMatch(gratuit, /po-titre|class="po-btn/, "avec la banniere : ni titre en gros ni aplat cyan");
  assert.equal((gratuit.match(/bk-offre-btn/g) || []).length, 2, "une seule phrase d'appel (bk-offre-btn + sa variante douce)");
  assert.match(gratuit, /data-track="bookmaker_lolly"/);
  assert.match(gratuit, /data-track="lolly_pro_offert_avis"/);
  assert.match(gratuit, /<img class="po-logo" src="\/assets\/bk\/lolly\.svg" alt="Lolly Bet"/);
  assert.ok(fs.existsSync(path.join(ROOT, "assets/bk/lolly-bienvenue-fr.webp")));
  // Abonne Pro : pas de « Pro offert ». En direct : la phrase le dit, et le clic est suivi a part.
  const pro = fr("Lens – Lille", "avant", true);
  assert.doesNotMatch(pro, /pro-offert|bk-offre-pro/);
  assert.match(pro, /bk-offre-img/);
  const direct = fr("Lens – Lille", "direct", true);
  assert.match(direct, /Parier en direct chez Lolly Bet/);
  assert.match(direct, /data-track="bookmaker_lolly_direct"/);
  // Autre langue : la banniere dans cette langue (fournie par le partenaire le 12/11), jamais la francaise.
  const en = rendu("en")("Lens – Lille", "avant", false);
  assert.match(en, /class="bk-offre-img" href="\/go\/lolly\/site"/);
  assert.match(en, /src="\/assets\/bk\/lolly-bienvenue-en\.jpg"[^>]* width="1280" height="384"/);
  assert.doesNotMatch(en, /lolly-bienvenue-fr/);
  assert.match(en, /<a class="bk-offre-btn bk-offre-btn--doux" href="\/go\/lolly\/site"/);
  for (const l of ["en", "es", "de", "it", "pt"]) assert.ok(fs.existsSync(path.join(ROOT, "assets/bk/lolly-bienvenue-" + l + ".jpg")), l);
  assert.match(src, /\{gb:'en',za:'en',mx:'es','es-mx':'es'\}/);
  assert.match(en, /Bet on this match at Lolly Bet/);
  assert.match(en, /our partner/);
  assert.match(en, /href="\/en\/lolly\.html#pro-offert"/);
  // Aucune phrase sur « la meilleure cote » (aucune cote du partenaire n'est relevee), aucune urgence.
  assert.doesNotMatch(bloc, /bk_cta_mur/);
  for (const h of [gratuit, pro, direct, en]) {
    assert.doesNotMatch(h, /100 € offerts|meilleure cote|best odds|gagn|garanti|sans risque|plus que|expire|dépos/i);
    assert.doesNotMatch(h, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
  }
  // Abonne Pro connu avant le rendu ; clics suivis ; textes dans les 7 langues ; style sans majuscules espacees.
  assert.match(src, /visiteurPro=!!ctx\.isPro;/);
  assert.match(src, /boutonParieurHtml\(m,moment,visiteurPro\)/);
  const ft = fs.readFileSync(path.join(ROOT, "funnel-track.js"), "utf8");
  for (const k of ["bookmaker_lolly_banniere", "lolly_pro_offert_avis"]) assert.match(ft, new RegExp(k + ": true"));
  for (const l of ["fr", "en", "de", "it", "es", "es-mx", "pt"]) {
    const d = dict(l).match_page, part = require("../i18n/parts/lolly." + l + ".json").match_page;
    for (const k of ["bk_partner", "bk_offer", "bk_btn", "bk_btn_live", "bk_pro_link"]) {
      assert.ok(typeof d[k] === "string" && d[k].trim(), l + " match_page." + k);
      assert.equal(part[k], d[k], l + " match_page." + k);
    }
    assert.match(d.bk_btn, /\{book\}/, l);
    assert.match(d.bk_btn_live, /\{book\}/, l);
  }
  assert.equal(dict("fr").match_page.bk_offer, "1er pari remboursé jusqu’à 100 €");
  const css = fs.readFileSync(path.join(ROOT, "assets/match-page.css"), "utf8");
  const regles = css.split("\n").filter((x) => /^\.bk-offre/.test(x)).join("\n");
  assert.match(regles, /\.bk-offre-img\{[^}]*aspect-ratio:1428\/428/);
  assert.doesNotMatch(regles, /uppercase|monospace|#(22c55e|ef4444)/i);
});

test("go : chaque clic est compte, par origine, robots marques (17/11)", async () => {
  const { evenementClic } = await import("../netlify/edge-functions/lib/go-links.mjs");
  const tel = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1";
  for (const s of ["site", "x", "telegram", "email"]) {
    const e = evenementClic("/go/lolly/" + s, tel);
    assert.strictEqual(e.event_type, "click");
    assert.strictEqual(e.page, "/go/lolly/" + s);
    assert.deepStrictEqual(e.metadata, { kind: "go_lolly", label: "go_lolly", source: s });
  }
  assert.strictEqual(evenementClic("/go/lolly", tel).metadata.source, "site");
  assert.strictEqual(evenementClic("/go/LOLLY/inconnu", tel).metadata.source, "site");
  assert.strictEqual(evenementClic("/go/autre/site", tel), null);
  assert.strictEqual(evenementClic("/go/__proto__/site", tel), null);
  for (const ua of ["Twitterbot/1.0", "TelegramBot (like TwitterBot)", "curl/8.4.0", "", null]) {
    assert.strictEqual(evenementClic("/go/lolly/x", ua).metadata.bot, true, String(ua));
  }
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "netlify", "edge-functions", "go.ts"), "utf8");
  assert.match(src, /evenementClic\(u\.pathname, h\.get\("user-agent"\), \{/);
  assert.match(src, /context\.waitUntil\(p\)/);
});

// ---------- Comptage propre des clics Lolly (30/11/2026) ----------
const CHROME_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const NAV = { method: "GET", accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" };

test("go : filtre robots, un apercu Twitterbot est un robot, un vrai navigateur est un humain", async () => {
  const { raisonRobot, evenementClic } = await import("../netlify/edge-functions/lib/go-links.mjs");
  // Vrai navigateur qui ouvre la page : humain, aucune marque.
  assert.strictEqual(raisonRobot(CHROME_IPHONE, NAV), null);
  const humain = evenementClic("/go/lolly/x", CHROME_IPHONE, NAV);
  assert.strictEqual(humain.metadata.bot, undefined);
  assert.strictEqual(humain.metadata.bot_raison, undefined);
  // Apercu de lien Twitterbot : robot, meme avec un Accept de navigateur.
  const tw = evenementClic("/go/lolly/x", "Twitterbot/1.0", NAV);
  assert.strictEqual(tw.metadata.bot, true);
  assert.strictEqual(tw.metadata.bot_raison, "ua");
  // Les autres apercus et robots de la mission.
  for (const ua of [
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "TelegramBot (like TwitterBot)",
    "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
    "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
    "WhatsApp/2.23.20.0 A",
    "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    "Google-InspectionTool/1.0",
    "Mozilla/5.0 (compatible; AhrefsBot/7.0)",
  ]) assert.strictEqual(raisonRobot(ua, NAV), "ua", ua);
  assert.strictEqual(raisonRobot("", NAV), "ua_vide");
  // Requete HEAD : robot, meme avec un user-agent de navigateur.
  assert.strictEqual(raisonRobot(CHROME_IPHONE, { method: "HEAD", accept: "text/html" }), "head");
  assert.strictEqual(evenementClic("/go/lolly/site", CHROME_IPHONE, { method: "HEAD", accept: "text/html" }).metadata.bot_raison, "head");
  // Sans Accept HTML (absent, */*, json) : robot.
  for (const accept of [null, "", "*/*", "application/json"]) {
    assert.strictEqual(raisonRobot(CHROME_IPHONE, { method: "GET", accept }), "accept", String(accept));
  }
  // Appel sans options (ancien appelant) : seul le user-agent compte.
  assert.strictEqual(raisonRobot(CHROME_IPHONE), null);
  // Le navigateur integre d'une appli (LinkedIn, Instagram, X) n'est PAS un robot.
  assert.strictEqual(raisonRobot("Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 [LinkedInApp]/9.30", NAV), null);
  assert.strictEqual(raisonRobot("Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 Instagram 300.0", NAV), null);
});

test("go : clic rattache a la visite et a l'emplacement, sans changer le lien envoye a Lolly", async () => {
  const { evenementClic, resolveGo } = await import("../netlify/edge-functions/lib/go-links.mjs");
  const e = evenementClic("/go/lolly/site", CHROME_IPHONE, {
    ...NAV, e: "match_banniere", v: "v_mi3k2l_ab12cd34", referer: "https://iashark.com/fr/match?id=7",
    acceptLanguage: "fr-FR,fr;q=0.9,en;q=0.8", secFetchMode: "navigate", secFetchDest: "document",
  });
  assert.strictEqual(e.session_id, "v_mi3k2l_ab12cd34");
  assert.strictEqual(e.page, "/go/lolly/site");
  assert.deepStrictEqual(e.metadata, {
    kind: "go_lolly", label: "go_lolly", source: "site", emplacement: "match_banniere",
    lang: "fr-fr", ref: "iashark.com", sec_fetch: "navigate/document",
  });
  // Visite invalide ou injectee : ignoree. Emplacement inconnu : « autre ».
  assert.strictEqual(evenementClic("/go/lolly/site", CHROME_IPHONE, { ...NAV, v: "'; drop table" }).session_id, undefined);
  assert.strictEqual(evenementClic("/go/lolly/site", CHROME_IPHONE, { ...NAV, e: "<script>" }).metadata.emplacement, "autre");
  // Sans ?e= : la source sert d'emplacement (X, Telegram, e-mail) ; une source inconnue retombe sur site.
  for (const s of ["x", "telegram", "email", "site"]) assert.strictEqual(evenementClic("/go/lolly/" + s, CHROME_IPHONE, NAV).metadata.emplacement, s);
  assert.strictEqual(evenementClic("/go/lolly/telegram", CHROME_IPHONE, { ...NAV, e: "telegram_soir" }).metadata.emplacement, "telegram_soir");
  // Les 3 campagnes Lolly existantes ne bougent pas, e et v sont ignores par la redirection.
  for (const s of ["site", "x", "telegram"]) assert.strictEqual(resolveGo("/go/lolly/" + s).location, "https://www.lolly-bet888.com?faff=1258&sub=" + s);
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "netlify", "edge-functions", "go.ts"), "utf8");
  assert.match(src, /method: request\.method/);
  assert.match(src, /u\.searchParams\.get\("e"\)/);
  assert.match(src, /u\.searchParams\.get\("v"\)/);
});

test("funnel-track : le clic vers /go/ recoit l'emplacement et la visite, au moment du clic", () => {
  const vm = require("node:vm"), fs = require("fs"), path = require("path");
  const code = fs.readFileSync(path.join(__dirname, "..", "funnel-track.js"), "utf8");
  const mk = (hostname) => {
    const st = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
    const listeners = {};
    const ctx = {
      location: { hostname, pathname: "/fr/match", search: "", origin: "https://" + hostname, href: "https://" + hostname + "/fr/match" },
      navigator: { userAgent: CHROME_IPHONE, language: "fr-FR", maxTouchPoints: 5 }, screen: { width: 390 }, innerHeight: 800,
      document: { referrer: "", visibilityState: "visible", documentElement: { scrollHeight: 2000, clientHeight: 800 }, body: { scrollHeight: 2000 },
        addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); } },
      sessionStorage: st(), localStorage: st(), URL, URLSearchParams, Intl, setTimeout: () => 0, clearTimeout() {}, Date, Math, JSON, String, parseInt,
      fetch: () => Promise.resolve({ ok: true, json: () => ({}) }), addEventListener() {},
    };
    ctx.window = ctx;
    vm.runInNewContext(code, ctx);
    return { ctx, listeners };
  };
  const lien = (href, attrs) => ({ getAttribute: (n) => (n === "href" ? href : attrs[n] == null ? null : attrs[n]), setAttribute(n, v) { if (n === "href") href = v; }, closest: (s) => (s === "a[href]" ? this_ : null), get href() { return href; } });
  let this_;
  const clic = (l, listeners) => { this_ = l; for (const f of listeners.click) f({ target: { closest: (s) => (s === "a[href]" ? l : null) } }); return l.getAttribute("href"); };
  // Site de production : emplacement + visite.
  const prod = mk("iashark.com");
  assert.strictEqual(typeof prod.ctx.IasharkGoSuivi.lien, "function");
  const a = lien("/go/lolly/site", { "data-track-kind": "bookmaker_lolly_banniere" });
  const h = clic(a, prod.listeners);
  assert.match(h, /^\/go\/lolly\/site\?e=match_banniere&v=v_[a-z0-9_]+$/);
  assert.strictEqual(clic(a, prod.listeners), h, "deuxieme clic : rien n'est ajoute une deuxieme fois");
  // Panneau, chat, page Lolly, visiteur sans compte.
  assert.match(clic(lien("/go/lolly/site", { "data-lp-clic": "lolly" }), prod.listeners), /e=panneau/);
  assert.match(clic(lien("/go/lolly/site", { "data-track": "assistant_lolly" }), prod.listeners), /e=chat/);
  assert.match(clic(lien("/go/lolly/site", { "data-track": "lolly_page_inscription" }), prod.listeners), /e=page_lolly/);
  assert.match(clic(lien("/go/lolly/site", { "data-go-e": "match_visiteur" }), prod.listeners), /e=match_visiteur/);
  // Le jeton « Pro offert » est conserve.
  const J = "0a1b2c3d-0a1b-0a1b-0a1b-0a1b2c3d4e5f";
  const jt = clic(lien("/go/lolly/site?c=" + J, { "data-track": "lolly_page_inscription" }), prod.listeners);
  assert.match(jt, new RegExp("c=" + J));
  assert.match(jt, /e=page_lolly/);
  // Les autres liens ne sont pas touches.
  assert.strictEqual(clic(lien("/fr/lolly.html", {}), prod.listeners), "/fr/lolly.html");
  // Hors production (tests locaux) : emplacement oui, visite non (aucun identifiant n'est cree).
  const local = mk("localhost");
  const hl = clic(lien("/go/lolly/site", { "data-track-kind": "bookmaker_lolly" }), local.listeners);
  assert.strictEqual(hl, "/go/lolly/site?e=match_bouton");
});

test("page match : ligne partenaire pour les visiteurs sans compte (30/11/2026)", () => {
  const fs = require("fs"), path = require("path");
  const src = fs.readFileSync(path.join(__dirname, "..", "match-page.js"), "utf8");
  const css = fs.readFileSync(path.join(__dirname, "..", "assets", "match-page.css"), "utf8");
  const fn = src.slice(src.indexOf("function ajouterLigneLollyVisiteur"), src.indexOf("// « Pro offert 1 mois » (11/11/2026, decision de Clement)"));
  // « notre partenaire Lolly Bet » ecrit en entier, 18+, lien /go/lolly/site mesure, emplacement dedie.
  assert.match(fn, /t\('match_page\.bk_partner','notre partenaire'\)\+' '\+nom/);
  assert.match(fn, /href="\/go\/\$\{BK_ACTIF\}\/site"/);
  assert.match(fn, /rel="sponsored noopener"/);
  assert.match(fn, /data-go-e="match_visiteur"/);
  assert.match(fn, /bookmaker_'\+BK_ACTIF\+'_mur'/);
  assert.match(fn, />18\+</);
  // Pas de doublon avec le bloc complet, rien sur un match fini.
  assert.match(fn, /querySelector\('\.bk-cta,\.bk-ligne'\)/);
  assert.match(fn, /momentParieur\(raw\)==='fini'/);
  // Posee APRES le cadenas : appelee apres paint() dans les deux murs, sans toucher a leur contenu.
  const auth = src.slice(src.indexOf("function renderAuthWall"), src.indexOf("function renderApercu"));
  assert.ok(auth.indexOf("paint(vm,secs") < auth.indexOf("ajouterLigneLollyVisiteur(raw,'offre')"));
  assert.match(auth, /match_avis_unlock/);
  // Mur Pro : aucun lien bookmaker (decision du 12/11/2026), la ligne n'y est PAS appelee.
  const pro = src.slice(src.indexOf("function renderProWall"), src.indexOf("function renderAuthWall"));
  assert.doesNotMatch(pro, /ajouterLigneLollyVisiteur/);
  assert.ok(pro.indexOf("['offre',") < pro.indexOf("['prooffert',"));
  // Aucun texte d'offre ni promesse dans la ligne ; style discret (une ligne, cible tactile 44 px).
  assert.doesNotMatch(fn, /rembours|offert|bonus|gagn|100 €|meilleure cote/i);
  assert.match(css, /\.bk-ligne a\{[^}]*min-height:44px/);
  // Le ticket du pari passe aussi par le suivi de visite.
  assert.match(src, /window\.IasharkGoSuivi\?window\.IasharkGoSuivi\.lien\(url,slip\):url/);
});

test("go : vrais navigateurs integres d'applis et telephone CUBOT = humains (30/11)", async () => {
  const { raisonRobot } = await import("../netlify/edge-functions/lib/go-links.mjs");
  const UAS = {
    telegram_android: "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 Telegram-Android/10.6.0",
    tiktok: "Mozilla/5.0 (Linux; Android 12; SM-A525F Build/SP1A.210812.016; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 musical_ly_30.5.0 JsSdk/2.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/30.5.0 BytedanceWebview/d8a21c6",
    twitter_android: "Mozilla/5.0 (Linux; Android 13; SM-S908B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 TwitterAndroid",
    facebook_ios: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/440.0.0.0.0;FBBV/1;FBDV/iPhone14,2;FBMD/iPhone;FBSN/iOS;FBSV/17.1;FBSS/3;FBID/phone;FBLC/fr_FR;FBOP/5]",
    instagram: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 320.0.0.12.108 (iPhone14,2; iOS 17_1; fr_FR; fr; scale=3.00; 1170x2532; 123456789)",
    duckduckgo: "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 DuckDuckGo/5",
    cubot: "Mozilla/5.0 (Linux; Android 12; CUBOT P50 Build/SP1A.210812.016) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
    cubot_x: "Mozilla/5.0 (Linux; Android 11; CUBOT_X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36",
  };
  for (const [nom, ua] of Object.entries(UAS)) assert.strictEqual(raisonRobot(ua, NAV), null, nom);
  // Leurs robots restent attrapes.
  for (const ua of ["Mozilla/5.0 (compatible; YandexBot/3.0)", "Baiduspider/2.0", "DuckDuckBot/1.1", "Mozilla/5.0 (Linux; Android 6.0.1; CUBOT P50) Googlebot/2.1"]) {
    assert.strictEqual(raisonRobot(ua, NAV), "ua", ua);
  }
});
