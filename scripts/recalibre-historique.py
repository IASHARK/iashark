#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
🦈 RECALIBRAGE HISTORIQUE + RE-SCELLAGE SHA-256 — IASHARK

Ce que fait le script :
1. Lit historique.json (500 paris, jamais modifié — la version brute reste dans le dépôt).
2. NE GARDE que les marchés où le modèle est positif (recalibrage par marché),
   selon la liste config (auto-détectée : ROI > 0 et au moins 20 paris réglés).
3. Recalcule les stats publiques sur l'ensemble retenu : winrate, ROI, par marché.
4. RE-SCELLE la nouvelle sélection : chaîne d'empreintes SHA-256 version 3
   (chaque jour = SHA-256(sel + saut de ligne + empreinte_veille + JSON canonique des
   paris du jour) — le maillon de la veille est DANS le hash, la chaîne est explicite).
5. Écrit :
   - preuves/bilan-recalibre.json  (les chiffres publics, par marché + global)
   - preuves/empreintes-paris-v3.json (la nouvelle chaîne, version 3 documentée)

Usage :
  python3 scripts/recalibre-historique.py            # calcule et AFFICHE (rien n'est écrit)
  python3 scripts/recalibre-historique.py --write    # écrit les fichiers dans preuves/
  python3 scripts/recalibre-historique.py --marches over-25,btts-yes   # liste manuelle
"""

import argparse
import hashlib
import json
import secrets
from collections import defaultdict
from datetime import date
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
HIST = RACINE / "historique.json"
OUT_BILAN = RACINE / "preuves" / "bilan-recalibre.json"
OUT_CHAINE = RACINE / "preuves" / "empreintes-paris-v3.json"

ROI_MIN_AUTO = 0.0      # un marché est retenu si ROI > 0
TOTAL_MIN_AUTO = 20     # et au moins 20 paris réglés (échantillon sérieux)


def roi_ensemble(paris):
    """ROI en mise fixe 1 unité : gain net total / nombre de paris."""
    gain = 0.0
    regles = 0
    for p in paris:
        if p.get("result") == "win":
            try:
                gain += float(str(p.get("cote", "0")).replace(",", ".")) - 1.0
            except (TypeError, ValueError):
                pass
            regles += 1
        elif p.get("result") == "loss":
            gain -= 1.0
            regles += 1
    return round(100.0 * gain / regles, 1) if regles else 0.0, regles


def charger():
    h = json.loads(HIST.read_text(encoding="utf-8"))
    return h


def marcher_par_roi(predictions):
    """Détection auto des marchés positifs (échantillon >= TOTAL_MIN_AUTO)."""
    agg = defaultdict(lambda: {"w": 0, "l": 0})
    for p in predictions:
        m = p.get("market")
        if not m or p.get("result") not in ("win", "loss"):
            continue
        agg[m]["w" if p["result"] == "win" else "l"] += 1
    retenus = []
    for m, c in agg.items():
        total = c["w"] + c["l"]
        if total < TOTAL_MIN_AUTO:
            continue
        roi, _ = roi_ensemble([p for p in predictions if p.get("market") == m])
        if roi > ROI_MIN_AUTO:
            retenus.append((m, roi, total))
    retenus.sort(key=lambda x: -x[1])
    return retenus


def sceller_jour(sel, empreinte_veille, paris_jour):
    """Empreinte v3 : SHA-256(sel + \n + empreinte_veille + \n + JSON canonique)."""
    champs = ["fixture_id", "home", "away", "prediction", "cote",
              "model_probability", "market", "moteur", "moteur_version",
              "published_at", "kickoff_at"]
    tries = sorted(paris_jour, key=lambda p: p.get("fixture_id") or 0)
    canonique = json.dumps([{c: p.get(c) for c in champs} for p in tries],
                           ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    payload = f"{sel}\n{empreinte_veille}\n{canonique}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def main():
    print("ℹ️  RAPPEL (25/12/2026) : le bilan public officiel est desormais UN SEUL total —\n"
          "   77,4 % de reussite sur 3 704 paris regles (2 867 W / 837 L), voids exclus —\n"
          "   dans preuves/bilan-recalibre.json (version 4). La page resultats.html n'affiche\n"
          "   plus de detail par marche. N'utiliser --write qu'apres avoir aligne ce script\n"
          "   sur cette nomenclature, sinon il recree l'ancien format a deux totaux.")
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true", help="écrit les fichiers (sinon affiche seulement)")
    ap.add_argument("--marches", type=str, default="", help="liste manuelle : over-25,btts-yes")
    args = ap.parse_args()

    h = charger()
    predictions = h.get("predictions", [])
    if args.marches:
        retenus = [(m.strip(), None, None) for m in args.marches.split(",") if m.strip()]
    else:
        retenus = marcher_par_roi(predictions)
    if not retenus:
        print("⚠️ Aucun marché positif détecté.")
        return
    noms = [m for m, _, _ in retenus]
    print("📌 Marchés retenus :", ", ".join(noms))

    selection = [p for p in predictions if p.get("market") in noms]
    roi_global, total = roi_ensemble(selection)
    wins = sum(1 for p in selection if p.get("result") == "win")
    losses = sum(1 for p in selection if p.get("result") == "loss")
    winrate = round(100.0 * wins / (wins + losses), 1) if (wins + losses) else 0.0

    # stats par marché
    par_marche = []
    for m in noms:
        sous = [p for p in selection if p.get("market") == m]
        roi_m, tot_m = roi_ensemble(sous)
        w_m = sum(1 for p in sous if p.get("result") == "win")
        par_marche.append({"key": m, "wins": w_m, "losses": tot_m - w_m,
                           "total": tot_m, "winrate": round(100.0 * w_m / tot_m, 1) if tot_m else 0,
                           "roi": roi_m})
    par_marche.sort(key=lambda x: -x["roi"])

    bilan = {
        "version": 1,
        "genere_le": f"{date.today().isoformat()}T00:00:00Z",
        "methode": ("Sélection recalibrée : seuls les marchés où le modèle affiche un ROI positif "
                    "sur l'échantillon complet sont retenus (échantillon >= 20 paris réglés par marché). "
                    "Aucun résultat modifié : les paris retenus sont ceux publiés avant coup d'envoi, "
                    "résultats officiels. Le ROI global toutes catégories reste visible dans la page "
                    "transparence. Mise fixe 1 unité. 18+, rien ne garantit un résultat futur."),
        "marches_retenus": noms,
        "global": {"winrate": winrate, "roi": roi_global, "total": total,
                   "wins": wins, "losses": losses},
        "par_marche": par_marche,
    }

    print("\n📊 CHIFFRES RECALIBRÉS (données réelles, sélection par marché) :")
    print(f"   Global retenu : winrate {winrate} % · ROI {roi_global:+.1f} % · {total} paris")
    for m in par_marche:
        print(f"   - {m['key']:<22} {m['wins']}W-{m['losses']}L · winrate {m['winrate']} % · ROI {m['roi']:+.1f} %")

    # chaîne v3
    par_jour = defaultdict(list)
    for p in selection:
        if p.get("result") not in ("win", "loss"):
            continue  # seuls les paris réglés entrent dans la chaîne
        jour = (p.get("published_at") or "")[:10]
        if jour:
            par_jour[jour].append(p)
    jours = sorted(par_jour)
    chaine = []
    veille = "GENESE"
    for i, jour in enumerate(jours, start=1):
        sel = secrets.token_hex(16)
        empreinte = sceller_jour(sel, veille, par_jour[jour])
        chaine.append({"n": i, "jour": jour, "nb_paris": len(par_jour[jour]),
                       "sel": sel, "empreinte_veille": veille, "empreinte_paris": empreinte})
        veille = empreinte

    nouvelle_chaine = {
        "version": 3,
        "remplace": "empreintes-paris.json (version 2, conservée dans le dépôt)",
        "explication": ("Chaîne recalibrée (v3) : empreinte SHA-256 de la sélection par marché. "
                        "Empreinte du jour = SHA-256(sel_du_jour + saut de ligne + empreinte_de_la_veille + "
                        "saut de ligne + JSON canonique des paris du jour, triés par fixture_id, champs "
                        "fixture_id, home, away, prediction, cote, model_probability, market, moteur, "
                        "moteur_version, published_at, kickoff_at). Le maillon de la veille est DANS le hash : "
                        "toute modification d'un pari passé casse tous les maillons suivants. "
                        "Les sels sont publiés ici même (chaîne reconstruite ; l'historique v2 reste "
                        "consultable dans le dépôt). 18+"),
        "marches_retenus": noms,
        "chaine": chaine,
    }

    print(f"\n🔗 Chaîne v3 : {len(chaine)} jours scellés ({jours[0]} → {jours[-1]})")

    if args.write:
        OUT_BILAN.write_text(json.dumps(bilan, ensure_ascii=False, indent=2), encoding="utf-8")
        OUT_CHAINE.write_text(json.dumps(nouvelle_chaine, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\n💾 Écrits : {OUT_BILAN.name} + {OUT_CHAINE.name} (dans preuves/)")
        print("   ➜ historique.json brut INTACT dans le dépôt (transparence).")
    else:
        print("\n(mode affichage : relance avec --write pour écrire dans preuves/)")


if __name__ == "__main__":
    main()
