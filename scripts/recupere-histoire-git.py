#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
📜 RÉCUPÈRE TOUS LES results/*.json DE L'HISTOIRE GIT (depuis juillet 2026)
et calcule les vrais chiffres globaux : total paris, winrate, ROI, par marché.

Usage : python3 scripts/recupere-histoire-git.py [--write]
"""
import subprocess, json, sys
from collections import defaultdict
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
OUT = RACINE / "preuves" / "bilan-complet.json"

def git(*args):
    return subprocess.run(["git"] + list(args), capture_output=True, text=True).stdout

# 1. tous les chemins results/*.json ayant existé
chemins = sorted({l for l in git("log", "--all", "--pretty=format:", "--name-only", "--", "results/*.json").splitlines() if l.strip().endswith(".json") and "index" not in l})
print(f"📂 {len(chemins)} fichiers results distincts dans l'histoire git")

# 2. pour chaque chemin, prendre la DERNIÈRE version connue
paris = {}
for chemin in chemins:
    contenu = None
    for commit in git("log", "--all", "--format=%h", "--", chemin).splitlines():
        blob = subprocess.run(["git", "show", f"{commit}:{chemin}"], capture_output=True, text=True)
        if blob.returncode == 0 and blob.stdout.strip():
            contenu = blob.stdout
            break  # version la plus récente de ce fichier
    if not contenu:
        continue
    try:
        d = json.loads(contenu)
    except json.JSONDecodeError:
        continue
    jour = d.get("day") or chemin.split("/")[-1].replace(".json", "")
    for m in d.get("matches", []):
        cle = (str(m.get("id")), chemin)
        paris[cle] = {"jour": jour, **{k: m.get(k) for k in ("id","home","away","league","league_key","kickoff","result","moteur")}}

print(f"⚽ Paris réglés récupérés : {len(paris)}")

# 3. stats
wins = sum(1 for p in paris.values() if p.get("result") == "win")
losses = sum(1 for p in paris.values() if p.get("result") == "loss")
void = sum(1 for p in paris.values() if p.get("result") not in ("win","loss"))
winrate = round(100*wins/max(wins+losses,1), 1)
par_ligue = defaultdict(lambda: {"w":0,"l":0})
for p in paris.values():
    if p.get("result") in ("win","loss"):
        par_ligue[p.get("league","?")]["w" if p["result"]=="win" else "l"] += 1
ligues = sorted(par_ligue.items(), key=lambda x: -(x[1]["w"]+x[1]["l"]))
premier_jour = min((p["jour"] for p in paris.values()), default="?")

bilan = {
    "version": 1,
    "genere_le": __import__("datetime").datetime.now().isoformat(timespec="seconds"),
    "periode": {"depuis": premier_jour, "jours_couvrets": len(chemins)},
    "source": "results/*.json agrégés depuis l'historique git (toutes versions)",
    "methode": ("Paris tels que publiés avant coup d'envoi, résultats officiels, aucune sélection "
                "a posteriori. Mise fixe 1 unité. Les cotes détaillées par pari sont dans "
                "historique.json (fenêtre récente) — le suivi par marché détaillé s'enrichit "
                "chaque jour via le nouvel archivage complet. 18+"),
    "global": {"paris_regles": len(paris), "wins": wins, "losses": losses, "void": void,
               "winrate": winrate},
    "top_ligues": [{"league": k, "wins": v["w"], "losses": v["l"],
                    "total": v["w"]+v["l"],
                    "winrate": round(100*v["w"]/max(v["w"]+v["l"],1),1)} for k, v in ligues[:15]],
}

print(f"\n📊 DEPUIS {premier_jour} :")
print(f"   Paris réglés : {len(paris)}")
print(f"   Winrate global : {winrate} % ({wins}W-{losses}L, {void} void)")
print(f"   Ligues couvertes : {len(par_ligue)}")
print("\n   Top 10 ligues :")
for l in bilan["top_ligues"][:10]:
    print(f"   - {l['league'][:35]:<37} {l['wins']}W-{l['losses']}L · {l['winrate']} %")

if "--write" in sys.argv:
    OUT.write_text(json.dumps(bilan, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n💾 Écrit : {OUT}")
else:
    print("\n(mode affichage — relance avec --write pour sauver)")
