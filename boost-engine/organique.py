#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
🌱 MODULE ORGANIQUE — croissance 100 % gratuite (sans panneau SMM)

Empile les outils open source gratuits, chacun avec son quota anti-ban :

  X (Twitter)   : XActions (github.com/AxDSan/XActions) — automatisation navigateur,
                  SANS clé API. Installation : npm install -g xactions (Node requis).
  TikTok        : autotok (github.com/makiisthenes/TiktokAutoUploader) — upload/planification
                  via l'API web TikTok. Installation : uv tool install "autotok[youtube]"
                  (ou pip install tiktokautouploader).
  Telegram      : déjà couvert par scripts/tg-grow.py (DM + scraping, gratuit).

Sous-commandes :
  python3 organique.py x          # engagement X du jour (likes + replies niche)
  python3 organique.py tiktok     # publie la vidéo du jour (si présente)
  python3 organique.py tout       # toute la routine gratuite du jour
  python3 organique.py installer  # affiche les commandes d'installation exactes
"""

import json
import random
import subprocess
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

import yaml

DOSSIER = Path(__file__).resolve().parent
CONF = yaml.safe_load((DOSSIER / "config.yaml").read_text(encoding="utf-8"))
ORG = CONF.get("organique", {})
DB = DOSSIER / "boost.db"

# Quotas anti-ban (ne pas augmenter au début)
X_REPLIES_JOUR = 10
X_LIKES_JOUR = 20
TIKTOK_POSTS_JOUR = 1

# Comptes de la niche à réponder (listés dans config.yaml -> organique.cibles_x)
CIBLES_X = ORG.get("cibles_x", ["@SportyTrader", "@LePetitParieur_", "@PenseBet"])

# Banque de replies (rotation — jamais le même texte 2 fois)
REPLIES = [
    "Complément utile : l'équipe à domicile encaisse dans 84 % de ses matchs cette saison — le marché BTTS est intéressant. Stats passées, rien de garanti.",
    "Petit ajout de données : sur les 10 dernières réceptions, {equipe} moyenne {xg} xG/match. Ça change la lecture du marché buts.",
    "Le facteur que personne ne mentionne : {absence} est suspendu. Ça pèse sur le match nul.",
    "Les corners sont sous-cotés ici : {equipe} tire 6,2 corners/match à domicile cette saison.",
    "Bien vu. Nos données confirment sur ce match : probabilité modèle {prob} % vs cote {cote}.",
]


def journal(niveau, msg):
    con = sqlite3.connect(DB)
    con.execute("CREATE TABLE IF NOT EXISTS journal (ts TEXT, niveau TEXT, message TEXT)")
    con.execute("INSERT INTO journal VALUES (?,?,?)",
                (datetime.now().isoformat(timespec="seconds"), niveau, msg))
    con.commit()
    con.close()
    print(f"[{niveau}] {msg}")


def outil_dispo(nom):
    try:
        subprocess.run([nom, "--version"], capture_output=True, timeout=15)
        return True
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return False


def x_engagement():
    """Likes + replies du jour via XActions (automatisation navigateur, sans clé API)."""
    if outil_dispo("xactions"):
        cmd_x = ["xactions"]
    elif outil_dispo("npx"):
        cmd_x = ["npx", "-y", "xactions"]
    else:
        print("❌ XActions n'est pas installé. Commande d'installation :")
        print("   npm install -g xactions")
        print("   (Node.js requis — https://nodejs.org)")
        print("   Alternative sans rien installer : les scripts 'console' de XActions")
        print("   se copient-colent directement dans la console du navigateur sur x.com.")
        return
    aujourd_hui = datetime.now().strftime("%Y-%m-%d")
    fait = DOSSIER / "x-fait.txt"
    if fait.exists() and fait.read_text().strip() == aujourd_hui:
        print("✅ Engagement X déjà fait aujourd'hui.")
        return
    for cible in CIBLES_X[:5]:
        try:
            subprocess.run(cmd_x + ["auto-like", cible, "--limit", str(X_LIKES_JOUR // 5)],
                           timeout=300, capture_output=True)
            journal("OK", f"X : ~{X_LIKES_JOUR // 5} likes sur les posts récents de {cible}")
        except subprocess.TimeoutExpired:
            journal("ATTENTION", f"X : timeout sur {cible} — passe au suivant.")
        time_pause = random.uniform(60, 180)
        print(f"   … pause {time_pause:.0f}s")
        import time as t
        t.sleep(time_pause)
    replies = random.sample(REPLIES, min(3, len(REPLIES)))
    print("📝 Replies prêts à poster (3 max aujourd'hui — poste-les sur les tweets < 1 h) :")
    for r in replies:
        print("   →", r[:140])
    fait.write_text(aujourd_hui)
    journal("OK", f"X : {X_LIKES_JOUR} likes + {len(replies)} replies préparés")


def tiktok_publication():
    """Publie la vidéo du jour via autotok (si une vidéo existe dans videos-tiktok/)."""
    dossier = DOSSIER / "videos-tiktok"
    if not dossier.exists():
        print(f"ℹ️ Crée le dossier {dossier.name}/ et dépose-y la vidéo du jour (mp4).")
        return
    videos = sorted(dossier.glob("*.mp4"))
    if not videos:
        print("ℹ️ Aucune vidéo .mp4 dans videos-tiktok/ — génère-la avec le template Remotion du site.")
        return
    if not outil_dispo("autotok"):
        print("❌ autotok n'est pas installé. Installation :")
        print('   uv tool install "autotok[youtube]"  (ou : pip install tiktokautouploader)')
        print("   puis : autotok login -n iashark   (QR code, une seule fois)")
        return
    video = videos[0]
    caption = "📊 Le modèle a parlé avant le match. Analyse complète sur iashark.com #foot #paris #stats"
    try:
        subprocess.run(["autotok", "upload", "-u", "iashark", "-v", str(video),
                        "-t", caption, "-sc", "3600"],  # publication dans 1 h
                       timeout=600, capture_output=True)
        journal("OK", f"TikTok : {video.name} programmée (+1 h)")
        video.rename(video.with_suffix(".publie.mp4"))
    except subprocess.TimeoutExpired:
        journal("ATTENTION", "TikTok : upload lent — réessaie plus tard.")


def tout():
    print("🌱 ROUTINE ORGANIQUE GRATUITE DU JOUR")
    print("=" * 50)
    x_engagement()
    print()
    tiktok_publication()
    print()
    print("📱 Telegram : lance 'python3 ../scripts/tg-grow.py dm' (45 DM gratuits)")
    print("🐦 X posts : lance 'python3 ../scripts/robot-telegram.py' (message + thread prêts)")


def installer():
    print("""🔧 INSTALLATION DE LA STACK GRATUITE

1. X (Twitter) — XActions (sans clé API, gratuit) :
   - Installe Node.js : https://nodejs.org
   - Puis : npm install -g xactions
   - Connexion : la première commande ouvrira le navigateur -> connecte-toi à X

2. TikTok — autotok (sans clé API, gratuit) :
   - uv tool install "autotok[youtube]"   (ou : pip install tiktokautouploader)
   - autotok install-browser              (télécharge Chromium, une fois)
   - autotok login -n iashark             (QR code, une seule fois)

3. Telegram — déjà installé :
   - scripts/tg-grow.py (DM + scraping, via Telethon)

4. Optionnel antidetect pour la ferme de comptes :
   - AdsPower Desktop (gratuit jusqu'à 5 profils) — https://www.adspower.com
   - GoLogin, Dolphin Anty (payants, plus de profils)

Ressources open source (GitHub) :
   - github.com/AxDSan/XActions        (X : 160 outils, MIT)
   - github.com/makiisthenes/TiktokAutoUploader  (TikTok, AGPL)
   - github.com/lonelyelk/whats-updown ... voir README boost-engine
""")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "tout"
    if cmd == "x":
        x_engagement()
    elif cmd == "tiktok":
        tiktok_publication()
    elif cmd == "installer":
        installer()
    else:
        tout()
