#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
🚀 BOOST-ENGINE — iashark.com (croissance X / TikTok / Telegram)

Sous-commandes :
  python3 boost.py init                     # crée la base SQLite
  python3 boost.py palier telegram          # programme le prochain palier (drip-feed SMM)
  python3 boost.py cron                     # run quotidien : paliers + likes/vues assortis + garde-fous
  python3 boost.py statut                   # vérifie les commandes en cours chez le panneau
  python3 boost.py rapport                  # rapport HTML (croissance, coûts, alertes)
  python3 boost.py farm                     # ferme de comptes : réchauffage du jour (AdsPower)

Tout est piloté par config.yaml (dossier du script). SQLite : boost.db.
Mode SANS CLÉ API : les commandes sont simulées (dry-run) et notées "simulé" en base.
"""

import json
import random
import sqlite3
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path

try:
    import yaml
except ImportError:
    print("⚠️ pip3 install pyyaml (une seule fois)")
    sys.exit(1)

DOSSIER = Path(__file__).resolve().parent
CONF = yaml.safe_load((DOSSIER / "config.yaml").read_text(encoding="utf-8"))
DB = DOSSIER / "boost.db"

# ---------------------------------------------------------------- base
def db():
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    con.executescript("""
    CREATE TABLE IF NOT EXISTS commandes(
      id INTEGER PRIMARY KEY, ts TEXT, plateforme TEXT, type TEXT, service_id INT,
      quantite INT, lien TEXT, panneau TEXT, commande_id TEXT, statut TEXT,
      cout_eur REAL, dry INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS followers_jour(
      jour TEXT PRIMARY KEY, plateforme TEXT, total INT, achetes_cumul INT);
    CREATE TABLE IF NOT EXISTS journal(
      ts TEXT, niveau TEXT, message TEXT);
    """)
    return con


def journal(con, niveau, msg):
    con.execute("INSERT INTO journal VALUES (?,?,?)",
                (datetime.now().isoformat(timespec="seconds"), niveau, msg))
    con.commit()
    print(f"[{niveau}] {msg}")


# ---------------------------------------------------------------- panneau SMM
def appeler_panneau(nom_panneau, params):
    p = CONF["panneaux"][nom_panneau]
    if not p.get("key") or p["key"].startswith("TA_CLE"):
        return None  # pas de clé -> dry-run
    data = dict(params)
    data["key"] = p["key"]
    req = urllib.request.Request(p["url"], urllib.parse.urlencode(data).encode())
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def commander(con, cle_service, quantite, lien, note=""):
    svc = CONF["services"].get(cle_service)
    if not svc:
        print(f"⚠️ Service inconnu : {cle_service}")
        return None
    cout = round(svc["prix_max_k"] * quantite / 1000.0, 2)
    depense_mois = con.execute(
        "SELECT COALESCE(SUM(cout_eur),0) s FROM commandes WHERE ts >= date('now','-30 days')"
    ).fetchone()["s"]
    if depense_mois + cout > CONF["budget_max_mois_eur"]:
        journal(con, "STOP", f"Budget mensuel atteint ({depense_mois:.0f} €). Commande annulée : {cle_service} x{quantite}")
        return None
    resp = appeler_panneau(svc["panneau"], {"action": "add", "service": svc["service_id"],
                                            "link": lien, "quantity": quantite})
    if resp is None:
        statut, cid, dry = "simulé", "", 1
        journal(con, "DRY", f"{cle_service} x{quantite} ({cout} €) — simulé (pas de clé API)")
    elif resp.get("error"):
        journal(con, "ERREUR", f"{cle_service} : {resp['error']}")
        return None
    else:
        statut, cid, dry = resp.get("status", "nouveau"), str(resp.get("order")), 0
        journal(con, "OK", f"{cle_service} x{quantite} → commande #{cid} ({cout} €)")
    con.execute("INSERT INTO commandes (ts,plateforme,type,service_id,quantite,lien,panneau,commande_id,statut,cout_eur,dry)"
                " VALUES (datetime('now'),?,?,?,?,?,?,?,?,?,?)",
                (cle_service.split("_")[0], cle_service, svc["service_id"], quantite,
                 lien, svc["panneau"], cid, statut, cout, dry))
    con.commit()
    return {"cout": cout, "cid": cid, "dry": dry}


# ---------------------------------------------------------------- garde-fous
def engagement_ok(con):
    """Ratio likes/(followers) des commandes assorties. Simplifié : vérifie que les
    likes/vues assortis ont bien été commandés avec les followers."""
    f = con.execute("SELECT COALESCE(SUM(quantite),0) q FROM commandes WHERE type LIKE 'x_followers' OR type LIKE 'tiktok_followers'").fetchone()["q"]
    l = con.execute("SELECT COALESCE(SUM(quantite),0) q FROM commandes WHERE type LIKE '%_likes'").fetchone()["q"]
    v = con.execute("SELECT COALESCE(SUM(quantite),0) q FROM commandes WHERE type LIKE '%_vues'").fetchone()["q"]
    ratio = CONF["ratio_assortis"]["par_1000_followers"]
    besoin_l, besoin_v = f * ratio["likes"] / 1000, f * ratio["vues"] / 1000
    return l >= besoin_l * 0.8 and v >= besoin_v * 0.8, f"{l:.0f}/{besoin_l:.0f} likes · {v:.0f}/{besoin_v:.0f} vues"


def purge_detectee(con):
    """Chute > purge_alerte_pct en 48h sur les followers enregistrés."""
    lignes = con.execute(
        "SELECT jour,total FROM followers_jour WHERE plateforme='telegram' ORDER BY jour DESC LIMIT 3"
    ).fetchall()
    if len(lignes) < 2:
        return False
    seuil = CONF["purge_alerte_pct"]
    for i in range(len(lignes) - 1):
        ancien, recent = lignes[i + 1]["total"], lignes[i]["total"]
        if ancien and (ancien - recent) / ancien * 100 > seuil:
            return True
    return False


# ---------------------------------------------------------------- paliers
def cle_followers(plateforme):
    return {"telegram": "telegram_membres"}.get(plateforme, f"{plateforme}_followers")


def prochain_palier(con, plateforme):
    p = CONF["paliers"][plateforme]
    fait = con.execute("SELECT COALESCE(SUM(quantite),0) q FROM commandes WHERE plateforme=? AND type=?",
                       (plateforme, cle_followers(plateforme))).fetchone()["q"]
    for etape in p["etapes"]:
        if fait < etape:
            return etape - int(fait)
    return 0  # tous les paliers atteints


def dernier_palier_date(con, plateforme):
    r = con.execute("SELECT MAX(ts) t FROM commandes WHERE plateforme=? AND type=?",
                    (plateforme, f"{plateforme}_followers")).fetchone()["t"]
    return r


def palier(con, plateforme, liens):
    reste = prochain_palier(con, plateforme)
    if reste <= 0:
        journal(con, "FINI", f"{plateforme} : tous les paliers atteints.")
        return
    derniere = dernier_palier_date(con, plateforme)
    if derniere:
        d = datetime.fromisoformat(derniere)
        if datetime.now() - d < timedelta(days=CONF["paliers"][plateforme]["jours_entre"]):
            journal(con, "ATTENDS", f"{plateforme} : prochain palier le {d + timedelta(days=CONF['paliers'][plateforme]['jours_entre']):%d/%m}")
            return
    dose_jour = CONF["services"][cle_followers(plateforme)]["dose_jour"]
    par_jour = min(reste, dose_jour * 5)  # drip sur ~5 jours
    cle_f = cle_followers(plateforme)
    lien = liens[plateforme]
    res = commander(con, cle_f, par_jour, lien)
    if not res:
        return
    # likes + vues assortis
    ratio = CONF["ratio_assortis"]["par_1000_followers"]
    if f"{plateforme}_likes" in CONF["services"]:
        commander(con, f"{plateforme}_likes", int(par_jour / 1000 * ratio["likes"]) or 1, lien)
    if f"{plateforme}_vues" in CONF["services"]:
        commander(con, f"{plateforme}_vues", int(par_jour / 1000 * ratio["vues"]) or 1, lien)
    journal(con, "PALIER", f"{plateforme} : +{par_jour} programmés (reste {reste - par_jour} avant palier complet)")


# ---------------------------------------------------------------- cron / statut / rapport
def cron(con):
    liens = CONF["cibles"]
    ok, detail = engagement_ok(con)
    if not ok:
        journal(con, "STOP", f"Ratio de crédibilité insuffisant ({detail}) — complète les likes/vues avant de rebooster.")
    if purge_detectee(con):
        journal(con, "ALERTE", "Purge détectée (> seuil en 48h) — boost en pause 5 jours.")
        return
    for plateforme in ("telegram", "tiktok", "x"):
        if ok:
            palier(con, plateforme, liens)
        else:
            journal(con, "ATTENDS", f"{plateforme} : ratio à rééquilibrer.")


def statut(con):
    lignes = con.execute("SELECT * FROM commandes WHERE statut NOT IN ('terminé') ORDER BY id DESC LIMIT 20").fetchall()
    if not lignes:
        print("Aucune commande en cours.")
    for l in lignes:
        svc = CONF["services"].get(l["type"], {})
        resp = appeler_panneau(svc.get("panneau", "jap"), {"action": "status", "order": l["commande_id"]}) if l["commande_id"] else None
        s = resp.get("status") if isinstance(resp, dict) else l["statut"]
        print(f"#{l['id']:<4} {l['type']:<20} x{l['quantite']:<6} {l['cout_eur']:>6} €  {s}")


def rapport(con):
    tot = con.execute("SELECT COUNT(*) n, COALESCE(SUM(cout_eur),0) c FROM commandes").fetchone()
    par_plateforme = con.execute(
        "SELECT plateforme, SUM(quantite) q, SUM(cout_eur) c FROM commandes GROUP BY plateforme").fetchall()
    mois = con.execute("SELECT COALESCE(SUM(cout_eur),0) c FROM commandes WHERE ts >= date('now','-30 days')").fetchone()["c"]
    js = []
    html = ["<html><head><meta charset='utf-8'><title>Boost Engine — Rapport</title>",
            "<style>body{font-family:-apple-system,sans-serif;max-width:720px;margin:40px auto;color:#1a1d21}",
            "h1{font-size:22px} table{border-collapse:collapse;width:100%} td,th{border:1px solid #e5e7eb;padding:8px}",
            ".ok{color:#16a34a}.alerte{color:#dc2626}</style></head><body>",
            f"<h1>🚀 Boost Engine — rapport du {datetime.now():%d/%m/%Y}</h1>",
            f"<p><b>{tot['n']}</b> commandes · <b>{tot['c']:.2f} €</b> dépensés · <b>{mois:.2f} €</b> sur 30 jours (budget {CONF['budget_max_mois_eur']} €)</p>",
            "<table><tr><th>Plateforme</th><th>Unités commandées</th><th>Coût</th></tr>"]
    for p in par_plateforme:
        html.append(f"<tr><td>{p['plateforme']}</td><td>{p['q']:,}</td><td>{p['c']:.2f} €</td></tr>")
    ok, detail = engagement_ok(con)
    html.append("</table>")
    html.append(f"<p>Cohérence likes/vues : <b class='{'ok' if ok else 'alerte'}'>{detail}</b></p>")
    purge = purge_detectee(con)
    html.append(f"<p>Purge détectée : <b class='{'alerte' if purge else 'ok'}'>{'OUI — boost en pause' if purge else 'non'}</b></p>")
    events = con.execute("SELECT ts,niveau,message FROM journal ORDER BY rowid DESC LIMIT 15").fetchall()
    html.append("<h3>Journal récent</h3><ul>")
    for e in events:
        html.append(f"<li>{e['ts']} [{e['niveau']}] {e['message']}</li>")
    html.append("</ul></body></html>")
    out = DOSSIER / "rapport.html"
    out.write_text("\n".join(html), encoding="utf-8")
    print(f"📄 Rapport écrit : {out}")


# ---------------------------------------------------------------- ferme de comptes (AdsPower)
def farm(con):
    f = CONF["farm"]
    cfg = f.get("adspower_api", "")
    print("🧩 FERME — réchauffage du jour")
    if not cfg:
        print("  (AdsPower non configuré — installe AdsPower Desktop et active son API locale.)")
    try:
        import urllib.request
        with urllib.request.urlopen(f"{cfg}/status", timeout=5) as r:
            info = json.loads(r.read().decode())
        print(f"  AdsPower : {info}")
    except Exception as e:
        print(f"  ⚠️ AdsPower injoignable ({e.__class__.__name__}) — le réchauffage manuel reste possible.")
    comms = Path(DOSSIER / f["commentaires_file"])
    if comms.exists():
        liste = [x.strip() for x in comms.read_text(encoding="utf-8").splitlines() if x.strip()]
        choix = random.sample(liste, min(3, len(liste)))
        print("  Commentaires du jour (à répartir sur les comptes) :")
        for c in choix:
            print(f"   • {c}")
    posts = Path(DOSSIER / f["posts_dossier"])
    if posts.exists():
        dispo = sorted(posts.glob("*.txt"))
        print(f"  Posts pré-générés disponibles : {len(dispo)} (prochain : {dispo[0].name if dispo else '—'})")
    else:
        print(f"  Crée le dossier {f['posts_dossier']} avec des .txt (1 post = 1 fichier) pour le réchauffage.")


# ---------------------------------------------------------------- main
def services(con):
    """Liste les services du panneau et propose les service_ids à mettre dans config.yaml."""
    resp = appeler_panneau("jap", {"action": "services"})
    if resp is None:
        print("❌ Mets d'abord ta clé API dans config.yaml (panneaux.jap.key).")
        print("   La clé est sur https://justanotherpanel.com/api une fois connecté.")
        return
    if not isinstance(resp, list):
        print("❌ Réponse inattendue :", resp)
        return
    print(f"🔍 {len(resp)} services trouvés. Voici les candidats utiles :\n")
    mots = {"telegram": ["telegram"], "tiktok": ["tik tok", "tiktok"], "x": ["twitter", " x "]}
    import re
    for plateforme, variantes in mots.items():
        print(f"── {plateforme.upper()} ──")
        for s in resp:
            nom = str(s.get("name", "")).lower()
            cat = str(s.get("category", "")).lower()
            if any(v in nom or v in cat for v in variantes) and any(
                    k in nom or k in cat for k in ["follower", "member", "subscrib", "like", "view"]):
                print(f"   ID {s['service']:<6} {s['name'][:60]:<62} {s['rate']} $/1000 · min {s['min']} · max {s['max']}")
        print()


def main():
    cmds = {"init", "palier", "cron", "statut", "rapport", "farm", "services"}
    if len(sys.argv) < 2 or sys.argv[1] not in cmds:
        print(__doc__)
        sys.exit(1)
    cmd = sys.argv[1]
    con = db()
    if cmd == "init":
        print(f"✅ Base prête : {DB}")
        journal(con, "INIT", "boost-engine initialisé")
    elif cmd == "services":
        services(con)
    elif cmd == "palier":
        plateforme = sys.argv[2] if len(sys.argv) > 2 else "telegram"
        palier(con, plateforme, CONF["cibles"])
    elif cmd == "cron":
        cron(con)
    elif cmd == "statut":
        statut(con)
    elif cmd == "rapport":
        rapport(con)
    elif cmd == "farm":
        farm(con)


if __name__ == "__main__":
    main()
