// Paiement direct sans compte (26/12/2026) : regles pures du compte cree par stripe-webhook.
// Le paiement n'ouvre JAMAIS de session : l'adresse tapee chez Stripe n'est pas verifiee. Le client
// recoit un e-mail pour choisir son mot de passe, seule entree possible.

// Mot de passe de depart au hasard, jamais garde : personne ne le connait.
export function motDePasseHasard(): string {
  return "Aa1!" + Array.from(crypto.getRandomValues(new Uint8Array(30))).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Creer un compte seulement pour un abonnement paye et recent : un ancien evenement
// Stripe ne doit jamais recreer un compte que son proprietaire a supprime.
export function peutCreerCompte(sub: { status?: string; created?: number; metadata?: Record<string, string> | null }, supprime: boolean, maintenant: number): boolean {
  if (supprime || sub.metadata?.invite !== "1") return false;
  if (sub.status !== "active" && sub.status !== "trialing") return false;
  return typeof sub.created === "number" && maintenant - sub.created * 1000 < 3 * 86400000;
}

type Ligne = { stripe_subscription_id: string; status: string; current_period_end?: string | null };

// Un autre abonnement qui donne deja l'acces (un jour de marge apres la fin de periode).
export function autreActif(lignes: Ligne[], subId: string, maintenant: number): boolean {
  return lignes.some((l) => l.stripe_subscription_id !== subId && (l.status === "active" || l.status === "trialing") &&
    (!l.current_period_end || Date.parse(l.current_period_end) + 86400000 > maintenant));
}

// Paye deux fois : un abonne a paye sans se connecter. Jamais vrai pour un abonnement deja enregistre.
export function estDoublon(sub: { id: string; metadata?: Record<string, string> | null }, lignes: Ligne[], maintenant: number): boolean {
  return sub.metadata?.invite === "1" && !lignes.some((l) => l.stripe_subscription_id === sub.id) && autreActif(lignes, sub.id, maintenant);
}
