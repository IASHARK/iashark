#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
🦈 ROBOT PIRATE IASHARK — poste les pronos du jour sur Telegram (et prépare les posts X).

Usage :
  python3 robot-telegram.py --dry-run            # affiche les messages (rien n'est envoyé)
  python3 robot-telegram.py --send               # envoie vraiment sur Telegram
  TELEGRAM_BOT_TOKEN=xxx TELEGRAM_CHAT_ID=@moncanal python3 robot-telegram.py --send

Configuration (en haut du fichier) :
  LOLLYBET_URL  : ton lien d'affiliation Lollybet tracké
  MAX_POSTS     : nombre de pronos par message (3 par défaut)
"""

import json
import os
import sys
import argparse
from pathlib import Path

# ------- CONFIG À REMPLIR -------
LOLLYBET_URL = "https://iashark.com/go/lolly/telegram"  # lien tracké : compte le clic dans funnel_events, puis redirige vers Lollybet (sub=telegram)
MAX_POSTS = 3
MIN_COTE, MAX_COTE = 1.40, 3.50   # fenêtre "value" du site
LIEN_SITE = "https://iashark.com"
CANAL_TELEGRAM = "https://t.me/iasharkdata"  # à vérifier : le canal référencé dans les données du site
DISCLAIMER_FR = "18+ | Jouer comporte des risques : endettement, dépendance… 09 74 75 13 13 (appel non surtaxé)."
DISCLAIMER_EN = "18+ | Betting involves risks. Gamble responsibly."
# --------------------------------

RACINE = Path(__file__).resolve().parent.parent  # dossier IASHARK


def charger_matchs():
    f = RACINE / "data.json"
    data = json.loads(f.read_text(encoding="utf-8"))
    return data.get("matchs", [])


def meilleur_marche(m):
    """Retourne (nom, proba %, cote) du marché le plus 'value' du match."""
    marches = [
        ("1 (victoire dom.)", m.get("p1"), m.get("c1")),
        ("X (nul)", m.get("pn"), m.get("cn")),
        ("2 (victoire ext.)", m.get("p2"), m.get("c2")),
        ("Over 2,5 buts", m.get("po25"), m.get("co25")),
        ("BTTS (les 2 marquent)", m.get("btts"), m.get("cbtts")),
    ]
    best = None
    for nom, proba, cote in marches:
        if proba is None or cote is None or m.get("no_signal"):
            continue
        try:
            cote_f = float(str(cote).replace(",", "."))
        except (TypeError, ValueError):
            continue
        if not (MIN_COTE <= cote_f <= MAX_COTE):
            continue
        edge = (proba / 100.0) * cote_f - 1.0  # valeur espérée nette
        if best is None or edge > best[3]:
            best = (nom, proba, cote_f, edge)
    return best


def selectionner(matchs, n):
    """Top n matchs par edge, avec qualité de données correcte."""
    candidats = []
    for m in matchs:
        if m.get("status") not in ("NS", None, ""):
            continue
        if m.get("reliability", {}).get("data_quality") == "Faible":
            continue
        bm = meilleur_marche(m)
        if not bm:
            continue
        candidats.append((bm[3], m, bm))
    candidats.sort(key=lambda x: -x[0])
    return candidats[:n]


def bilan_hier():
    f = RACINE / "preuves" / "bilan-hier.json"
    if not f.exists():
        return None
    try:
        d = json.loads(f.read_text(encoding="utf-8"))
        ps = d.get("paris_simples", {})
        return ps.get("gagnes"), ps.get("perdus"), ps.get("jour")
    except Exception:
        return None


def formater_telegram(selections):
    lignes = ["🦈 **IASHARK — Les signaux du jour** 📊", ""]
    for edge, m, (nom, proba, cote, _) in selections:
        home, away = m["home"]["n"], m["away"]["n"]
        ligue = m.get("league", "")
        lignes.append(f"⚽ **{home} – {away}**  ({ligue})")
        lignes.append(f"🎯 Marché : **{nom}** — modèle : **{proba:.0f} %** · cote : **{cote:.2f}**")
        lignes.append(f"💰 Voir la cote : {LOLLYBET_URL}")
        lignes.append("")
    bilan = bilan_hier()
    if bilan and bilan[0] is not None:
        g, p, jour = bilan
        lignes.append(f"✅ Hier ({jour}) : {g} gagnés · {p} perdus — tout est public et horodaté sur le site.")
        lignes.append("")
    lignes.append(f"📊 Analyses complètes + track record vérifié : {LIEN_SITE}")
    lignes.append(f"👥 Partage le canal : {CANAL_TELEGRAM}")
    lignes.append("")
    lignes.append(DISCLAIMER_FR)
    return "\n".join(lignes)


def formater_x(selections):
    """Thread X prêt à copier (3 tweets)."""
    if not selections:
        return ""
    edge, m, (nom, proba, cote, _) = selections[0]
    t1 = (f"Le modèle IASHARK repère un écart de cote aujourd'hui.\n\n"
          f"{m['home']['n']} – {m['away']['n']}\n"
          f"Marché : {nom}\n"
          f"Notre probabilité : {proba:.0f}%\nCote du marché : {cote:.2f}")
    t2 = ("Ce que le modèle regarde : forme récente, xG, absences, historique face-à-face.\n"
          "Chaque signal est publié AVANT le coup d'envoi et scellé par une empreinte SHA-256.\n"
          "On ne réécrit pas l'histoire.")
    t3 = (f"Analyse complète gratuite du jour : {LIEN_SITE}\n"
          f"Track record public, défaites incluses.\n\n{DISCLAIMER_EN}")
    return "\n\n---\n\n".join([t1, t2, t3])


def envoyer_telegram(texte):
    token = os.environ.get("TELEGRAM_BOT_TOKEN")
    chat = os.environ.get("TELEGRAM_CHAT_ID")
    if not token or not chat:
        print("❌ TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID manquants (variables d'environnement).")
        sys.exit(1)
    import urllib.request
    import urllib.parse
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = urllib.parse.urlencode({
        "chat_id": chat,
        "text": texte,
        "parse_mode": "Markdown",
        "disable_web_page_preview": "false",
    }).encode()
    req = urllib.request.Request(url, data=payload)
    with urllib.request.urlopen(req, timeout=30) as rep:
        result = json.loads(rep.read().decode())
    if result.get("ok"):
        print("✅ Message Telegram envoyé.")
    else:
        print("❌ Erreur Telegram :", result)
        sys.exit(1)


def main():
    parser = argparse.ArgumentParser(description="Robot pirate IASHARK")
    parser.add_argument("--send", action="store_true", help="envoie réellement sur Telegram")
    parser.add_argument("--max", type=int, default=MAX_POSTS, help="nombre de pronos")
    args = parser.parse_args()

    matchs = charger_matchs()
    print(f"📂 {len(matchs)} matchs chargés depuis data.json")
    selections = selectionner(matchs, args.max)
    if not selections:
        print("⚠️ Aucune sélection aujourd'hui (aucun marché dans la fenêtre de cote).")
        return

    msg_tg = formater_telegram(selections)
    thread_x = formater_x(selections)

    print("\n" + "=" * 60)
    print("📱 MESSAGE TELEGRAM (prêt à poster)")
    print("=" * 60)
    print(msg_tg)
    print()
    print("=" * 60)
    print("🐦 THREAD X (prêt à copier)")
    print("=" * 60)
    print(thread_x)

    # sauvegarde pour copier-coller facile
    out = RACINE / "preuves" / "posts-du-jour"
    out.mkdir(exist_ok=True)
    from datetime import date
    (out / f"telegram-{date.today()}.txt").write_text(msg_tg, encoding="utf-8")
    (out / f"x-{date.today()}.txt").write_text(thread_x, encoding="utf-8")
    print(f"\n💾 Sauvegardé dans preuves/posts-du-jour/")

    if args.send:
        envoyer_telegram(msg_tg)
    else:
        print("\n(mode dry-run : pour envoyer vraiment, relance avec --send et les variables TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID)")


if __name__ == "__main__":
    main()
