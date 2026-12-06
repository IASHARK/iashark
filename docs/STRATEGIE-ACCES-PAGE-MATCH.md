# Accès à la page match : une seule chose verrouillée (06/12/2026)

## Constat (chiffres réels, audit du 30/11 et dernières 24 h)
- 50 à 60 vraies personnes par jour, 2 inscriptions gratuites, 0 paiement.
- 82 % des visiteurs d'une page match partent après une seule page ; 51 % voient un cadenas mais seulement 2,8 % cliquent dessus (audit parcours-visiteur, 30/11).
- Avant : sur le match offert, le visiteur sans compte voyait une page presque vide (cadenas, « aperçu » flou qui ne montrait que le film). Sur les autres matchs, le titre « Passe Pro pour ouvrir ce match » laissait croire que le match était fermé alors qu'il est ouvert. Le parcours visiteur, puis gratuit, puis payant n'avait pas de logique : le visiteur d'un match payant n'était jamais invité à créer un compte.

## Règle
Tout le modèle est ouvert à tout le monde : probabilités, scores, simulation 10 000, analyses, buteurs probables, film, jumeaux, forme, classement. **Un seul bloc est verrouillé : le pari conseillé** (marché, choix, cote, chance). Il est mis en valeur dans l'en-tête, avec son bloc d'achat juste dessous, et repris une seule fois en bas de page.

## Les quatre niveaux

| Niveau | Ce qu'il voit | Où est le bouton pour passer au suivant | Événement qui mesure le passage |
|---|---|---|---|
| 1. Visiteur sans compte, match **offert du jour** | Toute la page ouverte. Le pari est verrouillé (cadenas « Visible avec un compte »). | Bouton cyan « Débloquer mon pari gratuit » dans l'en-tête (ouvre l'inscription sur la page), le même dans le bloc sous l'en-tête, et en bas de page. Ligne discrète « Pro : dès 6,95 € » sous le bouton. | `match_avis_unlock` (clic), `gate_view` match_account (bloc vu 1 s), puis `signup_started`, `signup_completed` |
| 1 bis. Visiteur sans compte, **autre match** | Toute la page ouverte. Le pari est verrouillé (« Visible avec Pro »). | Bouton « Voir les formules » dans l'en-tête qui descend au bloc des deux formules (6,95 € Pronos, 9,95 € Pronos + Combinés, boutons de paiement). Sous le bloc : « Pas maintenant : le match offert du jour est gratuit avec un compte » (renvoie au niveau 1). Reprise en bas de page. | `match_gate_unlock` (clic), `gate_view` match_pro, puis `checkout_started` |
| 2. Compte gratuit | Sur le match offert : le pari, sa cote, sa chance et toute l'analyse. Seul le panneau « Marchés » reste réservé. Sur un autre match : comme 1 bis (bloc des formules, sans invitation à s'inscrire). En bas : « Le pari de chaque match, pas seulement celui-ci ». | Ligne « Pro : les N marchés du match, dès 6,95 € » dans l'en-tête, bloc de bas de page, panneau Marchés. | `match_appel_pro` (clic), puis `checkout_started` |
| 3. Pronos 6,95 €/mois | Le pari conseillé de chaque match, avec sa cote et sa chance. | (Combinés) lien vers la page Combinés. Pas de bloc d'achat sur la page match. | `checkout_started` puis page de succès (Stripe) |
| 4. Pronos + Combinés 9,95 €/mois | Tout ce qui précède, plus les combinés. | Sans objet. | Facture Stripe |

À noter : la formule exacte de l'abonné (6,95 ou 9,95) n'est pas lisible côté page aujourd'hui (le plan vaut « pro » dans les deux cas). L'invitation à passer de 6,95 à 9,95 depuis la page match n'est donc pas posée ; elle l'est dans l'offre de paiement et la page Combinés. À brancher quand la formule sera exposée dans le compte.

## Pourquoi ce choix (cro, paywalls, signup, copywriting)
- Montrer la valeur avant de demander : le visiteur lit des chiffres utiles (buts attendus, simulation, buteurs) puis comprend ce qui manque, au lieu de tomber sur un mur (paywalls : « le payeur doit avoir vu la valeur »).
- Un seul verrou, un seul message : « Tout le reste du match est ouvert. Seul le pari conseillé est réservé. » Plus de faux aperçu flou.
- Une marche à la fois : le gratuit est proposé là où il ouvre vraiment quelque chose (le match offert) ; le payant est proposé là où il est la seule porte (les autres matchs). Les deux chemins se renvoient l'un à l'autre.
- Le bouton principal est visible sans défiler (en-tête), l'offre complète est juste sous l'en-tête, le rappel final est en bas : trois endroits, un seul verrou (landing-page-conversion-audit).
- Textes sans promesse de gain, sans mise, sans emoji. Prix et « résiliable à tout moment » lus dans la configuration, jamais écrits en dur.

## Ce qui mesure le succès (funnel_events)
Entonnoir par niveau, sur les vraies personnes (robots exclus par `admin_internal_reason`) :
1. Page match vue, puis `gate_view` (bloc vu) : part des visiteurs qui voient le bloc verrouillé.
2. Clic sur un bouton de déblocage (`match_avis_unlock`, `match_gate_unlock`, `match_appel_pro`) : objectif de départ 2,8 % (avant), à dépasser.
3. `signup_completed` par jour : point de départ 2 par jour.
4. `checkout_started`, puis succès Stripe : point de départ 0.
Lecture à 7 jours pleins, comparée aux 7 jours précédant la mise en ligne ; on ne conclut rien sous une centaine de vraies personnes par niveau.
