"use strict";
// THEME COMMUN (refonte visuelle du 26/12/2026, mandat de Clement) : applique a TOUTES les pages publiees,
// au moment de la construction (scripts/build-public.js) et par le serveur de test. Aucune page a reecrire.
//  1. une seule police, Archivo, servie par le site : les liens Google Fonts partent ;
//  2. la feuille /assets/theme.css (source Tailwind : assets/src/theme.css) est la derniere du <head> ;
//  2 bis. les pages qui gardent un ancien haut de page (clubs, championnats, marches, methodologie, landing) chargent
//     site-header.js : meme haut de page partout. L'administration garde le sien ;
//  3. la longue liste « Championnats » du pied de page est repliee. Les liens restent dans le HTML.
const TETE = '<link rel="preload" href="/assets/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>' +
  '<link rel="stylesheet" href="/assets/theme.css">';
function appliquerTheme(html) {
  if (!/<\/head>/i.test(html) || html.indexOf("/assets/theme.css") !== -1) return html;
  html = html.replace(/[ \t]*<link\b[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>\n?/gi, "");
  html = html.replace(/<\/head>/i, TETE + "</head>");
  if (/<header class="hdr"/.test(html) && html.indexOf("site-header.js") === -1 && !/id="admin|<title>[^<]*Admin/i.test(html))
    html = html.replace(/<\/body>/i, '<script src="/site-header.js" defer></script></body>');
  // Accueil (26/12/2026, Clement) : le long texte « La methode en bref » et ses liens repetaient les trois etapes de la
  // methode et le pied de page. Le pied de page garde les championnats, clubs, articles, blog et guides.
  html = html.replace(/<!--SEO_INTRO-->[\s\S]*?<!--\/SEO_INTRO-->/, "");
  return html.replace(/(<nav class="seo-foot-nav"[^>]*>)<p style="margin:0 0 4px"><span[^>]*>([^<]*)<\/span>([\s\S]*?)<\/p>/g,
    function (m, nav, titre, liens) { return nav + "<details><summary>" + titre.replace(/\s*:\s*$/, "") + "</summary><p>" + liens.trim() + "</p></details>"; });
}
module.exports = { appliquerTheme };
