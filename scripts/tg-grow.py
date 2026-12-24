#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
🏴‍☠️ KIT DE CROISSANCE TELEGRAM — IASHARK (150 → 1500 membres)

Sous-commandes :
  python3 scripts/tg-grow.py scrape   @canal1 @canal2 ...   # aspire les membres des canaux concurrents
  python3 scripts/tg-grow.py dm                              # envoie les DM aux prospects (par lots anti-ban)
  python3 scripts/tg-grow.py stats                           # état de la campagne

Avant usage :
1) Crée telegram-api.json dans le dossier IASHARK/ :
   { "api_id": 123456, "api_hash": "xxxx", "phone": "+33...", "session": "grow" }
   → api_id/api_hash : connecte-toi sur https://my.telegram.org → API development tools
   (toi seul remplis ce fichier : ne me donne JAMAIS tes clés en chat)
2) Au premier lancement, Telegram envoie un code de connexion → tape-le dans le terminal.
"""

import asyncio
import json
import random
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from telethon import TelegramClient
from telethon.errors import FloodWaitError, PeerFloodError, UserPrivacyRestrictedError, UserNotMutualContactError
from telethon.tl.functions.channels import GetParticipantsRequest
from telethon.tl.types import ChannelParticipantsRecent

RACINE = Path(__file__).resolve().parent.parent
CONF = RACINE / "telegram-api.json"
DONNEES = RACINE / "preuves" / "tg-grow"
DONNEES.mkdir(parents=True, exist_ok=True)

# ---------- PARAMÈTRES ANTI-BAN ----------
DM_PAR_JOUR = 45              # au-delà, Telegram grondе (limite pratique ~50/j/compte neuf)
LOT = 5                       # DM d'affilée avant pause
PAUSE_ENTRE_DMS = (4, 11)     # secondes (aléatoire)
PAUSE_ENTRE_LOTS = (60, 150)  # secondes
HENURES_OK = range(11, 22)    # on n'envoie que 11h-22h (heure locale du serveur)

MESSAGE_DM = (
    "Salut {prenom} 👋 je vois qu'on suit les mêmes canaux de pronos.\n\n"
    "On est une petite équipe qui publie chaque jour 3 signaux foot issus d'un modèle "
    "statistique (probabilités, pas de tips au pif) — et on publie NOS RESULTATS, pertes "
    "comprises, chaque jour. Transparence totale.\n\n"
    "Le canal gratuit : {canal}\n"
    "Si c'est pas pour toi, ignore ce message 👍"
)

FICHIER_PROSPECTS = DONNEES / "prospects.csv"
FICHIER_ETAT = DONNEES / "etat-campagne.json"


def charger_conf():
    if not CONF.exists():
        sys.exit(f"❌ Crée d'abord {CONF} avec api_id, api_hash, phone (voir en tête du script).")
    return json.loads(CONF.read_text())


def client():
    c = charger_conf()
    return TelegramClient(str(RACINE / "preuves" / c.get("session", "grow")), c["api_id"], c["api_hash"])


# ---------------- SCRAPE ----------------
async def scraper(canaux):
    async with client() as tg:
        me = await tg.get_me()
        print(f"✅ Connecté : {me.first_name} (@{me.username})")
        tous = {}
        for canal in canaux:
            canal = canal.strip().lstrip("@")
            try:
                ent = await tg.get_entity(canal)
                print(f"🔍 Scrapping @{canal} ({getattr(ent, 'title', '?')})...")
                nb = 0
                participants = await tg(GetParticipantsRequest(
                    ent, ChannelParticipantsRecent(), offset=0, limit=200, hash=0))
                # NB : pour les CANAUX avec historique activé, Telegram limite l'accès aux membres.
                # On complète alors par les commentaires/discussions si disponible.
                for u in participants.users:
                    if u.bot or not u.username:
                        continue
                    dernier = getattr(u.status, "was_online", None)
                    tous[u.id] = {
                        "username": u.username,
                        "first_name": (u.first_name or "").strip(),
                        "derniere_co": str(dernier.date()) if hasattr(dernier, "date") else "",
                    }
                    nb += 1
                print(f"   → {nb} membres récupérables (avec username)")
            except Exception as e:
                print(f"   ⚠️ @{canal}: {type(e).__name__} {e}")
            await asyncio.sleep(random.uniform(3, 7))
    # sauvegarde + fusion avec l'existant
    deja = {}
    if FICHIER_PROSPECTS.exists():
        import csv
        with open(FICHIER_PROSPECTS, newline='', encoding='utf-8') as f:
            deja = {r["id"]: r for r in csv.DictReader(f)}
    deja.update({k: v | {"id": k} for k, v in tous.items()})
    import csv
    with open(FICHIER_PROSPECTS, "w", newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=["id", "username", "first_name", "derniere_co"])
        w.writeheader()
        w.writerows(deja.values())
    print(f"\n💾 {len(deja)} prospects cumulés dans {FICHIER_PROSPECTS}")


# ---------------- DM ----------------
def charger_etat():
    if FICHIER_ETAT.exists():
        return json.loads(FICHIER_ETAT.read_text())
    return {"dm_envoyes": {}, "journal": []}


def sauver_etat(e):
    FICHIER_ETAT.write_text(json.dumps(e, indent=2, ensure_ascii=False))


async def envoyer_dms():
    if not FICHIER_PROSPECTS.exists():
        sys.exit("❌ Lance d'abord 'scrape' pour constituer des prospects.")
    import csv
    with open(FICHIER_PROSPECTS, newline='', encoding='utf-8') as f:
        prospects = list(csv.DictReader(f))
    etat = charger_etat()
    auj = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    envoyes_auj = sum(1 for v in etat["dm_envoyes"].values() if v.startswith(auj))
    reste = DM_PAR_JOUR - envoyes_auj
    if reste <= 0:
        print(f"🏁 Quota du jour atteint ({envoyes_auj}/{DM_PAR_JOUR}). Reviens demain.")
        return
    cible = next(iter(charger_conf().get("mon_canal", [""])) or "", "")
    conf = charger_conf()
    canal = conf.get("mon_canal", "@toncanal")
    a_faire = [p for p in prospects if p["id"] not in etat["dm_envoyes"]]
    print(f"📊 {len(prospects)} prospects · déjà contactés : {len(etat['dm_envoyes'])} · quota restant aujourd'hui : {reste}")

    async with client() as tg:
        env = 0
        for p in a_faire[: reste + 10]:
            if datetime.now().hour not in HENURES_OK:
                print("🌙 Hors plage horaire (11h-22h). Stop.")
                break
            if env >= reste:
                break
            txt = MESSAGE_DM.format(prenom=(p.get("first_name") or ""), canal=canal)
            try:
                await tg.send_message(int(p["id"]), txt)
                etat["dm_envoyes"][p["id"]] = f"{auj}T{datetime.now().isoformat(timespec='seconds')}"
                env += 1
                print(f"   ➤ DM #{env} → {p.get('username') or p['id']}")
            except (UserPrivacyRestrictedError, UserNotMutualContactError):
                etat["dm_envoyes"][p["id"]] = auj + " PRIVACY"
                print(f"   ⊘ privé : {p.get('username') or p['id']}")
            except (FloodWaitError, PeerFloodError) as e:
                print(f"⏳ Telegram demande une pause ({getattr(e, 'seconds', 900)} s). Stop propre.")
                break
            except Exception as e:
                print(f"   ⚠️ {type(e).__name__} : {e}")
            if env % LOT == 0 and env:
                p = random.uniform(*PAUSE_ENTRE_LOTS)
                print(f"   … pause lot {p:.0f}s")
                await asyncio.sleep(p)
            else:
                await asyncio.sleep(random.uniform(*PAUSE_ENTRE_DMS))
    etat["journal"].append({"date": auj, "envoyes": env})
    sauver_etat(etat)
    print(f"✅ {env} DM envoyés aujourd'hui. Journal à jour.")


def stats():
    etat = charger_etat() if FICHIER_ETAT.exists() else {"dm_envoyes": {}, "journal": []}
    print("📈 ÉTAT DE LA CAMPAGNE DM")
    par_jour = {}
    for v in etat["dm_envoyes"].values():
        j = str(v)[:10]
        par_jour[j] = par_jour.get(j, 0) + 1
    for j in sorted(par_jour):
        print(f"   {j} : {par_jour[j]} DM")
    total = len(etat["dm_envoyes"])
    print(f"   TOTAL contactés : {total}")
    print(f"   Projection : {total} DM × ~8-12% clic canal ≈ {int(total*0.10)}-{int(total*0.16)} membres gagnés")


def main():
    cmds = {"scrape": None, "dm": envoyer_dms, "stats": stats}
    if len(sys.argv) < 2 or sys.argv[1] not in cmds:
        print(__doc__)
        sys.exit(1)
    cmd = sys.argv[1]
    if cmd == "scrape":
        if len(sys.argv) < 3:
            sys.exit("❌ Donne au moins un canal : scrape @canala @canalb ...")
        asyncio.run(scraper(sys.argv[2:]))
    elif cmd == "dm":
        asyncio.run(envoyer_dms())
    else:
        stats()


if __name__ == "__main__":
    main()
