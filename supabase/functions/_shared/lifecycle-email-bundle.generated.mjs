// FICHIER GENERE par `node lib/lifecycle-email-build.js` - NE PAS MODIFIER A LA MAIN.
// Sources : lib/email-render.js, lib/lifecycle-email.js, emails/lifecycle/*, config/markets.json
// Verifie par tests/email-lifecycle.test.js (doit rester identique a la regeneration).
/* eslint-disable */
// deno-lint-ignore-file
const Render = (function () {
const module = { exports: {} };
/* IASHARK — rendu des emails transactionnels (module PUR : aucun acces reseau,
   fichier, horloge ou variable d'environnement implicite).

   Consommateurs :
   - tests/email-*.test.js (node --test, require) ;
   - supabase/functions/send-transactional-email/ via le module genere
     email-bundle.generated.mjs (node lib/email-build.js recopie ce fichier et
     les gabarits de emails/templates/ : une fonction Edge deployee ne peut pas
     lire lib/ ni emails/ a l'execution).

   Gabarits (emails/templates/<type>.<marche>.html|.txt) : syntaxe minimale
     {{variable}}               valeur (echappee en HTML)
     {{#drapeau}}...{{/drapeau}} bloc affiche si la valeur est "vraie"
     {{^drapeau}}...{{/drapeau}} bloc affiche si la valeur est "fausse"
     {{! commentaire }}          retire au rendu
   La premiere ligne du .txt est "Subject: ..." (objet de l'email).
   Toute variable absente fait ECHOUER le rendu (jamais d'email avec un {{trou}}).

   Identite du vendeur : non publiee a ce jour (legal/README.md §4 point 1 et 2).
   Rien n'est invente : chaque champ absent devient le marqueur visible
   "[BLOCKED_DECISION: COMPANY_...]" (nom du secret Supabase a renseigner) et
   est liste dans result.blockedDecisions. Memes noms de secrets que le premier
   jet supabase/functions/_shared/email/config.ts.

   STATUT DES TEXTES : REVIEW (a faire valider par un juriste), repris des CGV
   legal/fr|gb|mx/cgv.html du 13/09/2026 et des cases de consentement
   (i18n/parts/checkout.*.json). */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module && module.exports) module.exports = api;
  else root.IasharkEmail = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var SITE_URL = "https://iashark.com";
  var SUPPORT_EMAIL = "contact@iashark.com";

  // Miroir de config/markets.json (_dirs, <marche>.currency/intlLocale/helpline).
  // tests/email-templates.test.js fait echouer toute derive.
  var MARKETS = {
    fr: {
      market: "fr", dir: "fr", htmlLang: "fr", intlLocale: "fr-FR", currency: "EUR", timeZone: "Europe/Paris",
      helpline: { name: "Joueurs Info Service", phone: "09 74 75 13 13", url: "https://www.joueurs-info-service.fr", display: "joueurs-info-service.fr" }
    },
    gb: {
      market: "gb", dir: "gb", htmlLang: "en-GB", intlLocale: "en-GB", currency: "GBP", timeZone: "Europe/London",
      helpline: { name: "National Gambling Helpline", phone: "0808 8020 133", url: "https://www.begambleaware.org", display: "BeGambleAware.org" }
    },
    mx: {
      market: "mx", dir: "mx", htmlLang: "es-MX", intlLocale: "es-MX", currency: "MXN", timeZone: "America/Mexico_City",
      helpline: { name: "Línea de la Vida", phone: "800 911 2000", url: "https://www.gob.mx/conasama/articulos/linea-de-la-vida-800-911-2000", display: "gob.mx/conasama" }
    }
  };

  // Types d'email -> marches couverts par un gabarit. annual_renewal_reminder :
  // un gabarit commun ("all") rendu pour chaque repertoire de REMINDER_DIRS.
  var TEMPLATE_KINDS = {
    purchase_confirmation: ["fr", "gb"],
    renewal_reminder: ["mx"],
    annual_renewal_reminder: ["all"]
  };

  // Champs d'identite du vendeur -> secret Supabase correspondant.
  var COMPANY_FIELDS = {
    operatorName: "COMPANY_OPERATOR_NAME",   // raison sociale / nom de l'exploitant
    address: "COMPANY_ADDRESS",              // adresse geographique complete
    registration: "COMPANY_REGISTRATION",    // SIREN / SIRET
    vat: "COMPANY_VAT",                      // n° TVA ou mention de franchise
    phone: "COMPANY_PHONE",
    mediator: "COMPANY_MEDIATOR"             // mediateur de la consommation (FR)
  };

  var DEFAULT_REMINDER_DAYS = 7;
  var MIN_REMINDER_DAYS = 1;
  // 90 jours : fenetre de l'information avant reconduction annuelle (FR :
  // entre 3 mois et 1 mois avant l'echeance).
  var MAX_REMINDER_DAYS = 90;
  // En dessous, log d'avertissement (delai minimal legal MX a confirmer par
  // un juriste : le premier jet _shared/email cite 5 jours naturels, art. 76 Bis
  // LFPC reforme DOF 12/12/2025 - non verifie ici).
  var MIN_RECOMMENDED_REMINDER_DAYS = 5;

  var ACTIVE_STATUSES = ["active", "trialing"];
  var hasOwn = Object.prototype.hasOwnProperty;

  // ------------------------------------------- rappel annuel avant reconduction
  // Offre Pro unique vendue en 3 durees (decision du proprietaire du 16/09/2026).
  // Abonnement ANNUEL : information avant reconduction (FR : L215-1, entre 3 mois
  // et 1 mois avant l'echeance ; GB : bonne pratique J-30, regime DMCC a venir ;
  // MX : aviso J-30 et J-7). ZA : aucun annuel vendu au lancement, aucun gabarit.
  // Un gabarit commun (emails/templates/annual-renewal-reminder.*) et les textes
  // ci-dessous (7 langues, STATUT : REVIEW, relecture juriste + native).
  // Repertoires : miroir de config/markets.json#_dirs et _helplines, limite aux
  // versions dont le marche vend l'annuel (tests/email-templates.test.js fait
  // echouer toute derive). /en/ retire le 19/09/2026 : marche "us" (USD,
  // mensuel seul, config/markets.json#_usdSwitch applique). Un abonnement
  // annuel du marche fr dont consent_dir vaut "en" (aucun attendu : l'annuel
  // n'etait pas payable avant la bascule) recoit le rappel du repertoire
  // principal du marche (fr, reminderDirFor).
  var ANNUAL_KIND = "annual_renewal_reminder";
  var INTERNATIONAL_HELPLINE = { name: "Gambling Therapy", phone: null, url: "https://www.gamblingtherapy.org", display: "gamblingtherapy.org" };
  var REMINDER_DIRS = {
    fr: { market: "fr", locale: "fr", htmlLang: "fr", intlLocale: "fr-FR" },
    es: { market: "fr", locale: "es", htmlLang: "es", intlLocale: "es-ES", helpline: INTERNATIONAL_HELPLINE },
    de: { market: "fr", locale: "de", htmlLang: "de", intlLocale: "de-DE", helpline: INTERNATIONAL_HELPLINE },
    it: { market: "fr", locale: "it", htmlLang: "it", intlLocale: "it-IT", helpline: INTERNATIONAL_HELPLINE },
    pt: { market: "fr", locale: "pt", htmlLang: "pt", intlLocale: "pt-PT", helpline: INTERNATIONAL_HELPLINE },
    gb: { market: "gb", locale: "en", htmlLang: "en-GB", intlLocale: "en-GB" },
    mx: { market: "mx", locale: "es-mx", htmlLang: "es-MX", intlLocale: "es-MX" }
  };
  // Delai d'envoi par marche (jours avant l'echeance) : defaut et fenetre
  // recommandee (hors fenetre : avertissement dans les journaux, a confirmer
  // par un juriste). Planification : une tache pg_cron par regle.
  var ANNUAL_REMINDER_DAYS = {
    fr: { def: 45, min: 30, max: 90 },
    gb: { def: 30, min: 30, max: 90 },
    mx: { def: 30, min: 5, max: 90 }
  };
  var ANNUAL_REMINDER_COPY = {
    fr: {
      sep: " : ", subject: "Votre abonnement annuel {plan} sera reconduit le {date}", preheader: "Le {date}, {amount} seront prélevés. Vous pouvez ne pas reconduire en résiliant avant cette date.",
      title: "Votre abonnement annuel arrive à échéance", greeting: "Bonjour,",
      intro: "Votre abonnement annuel {plan} arrive à échéance le {date}. Sans action de votre part, il sera reconduit automatiquement pour un an et {amount} seront prélevés à cette date.",
      summaryTitle: "Récapitulatif", labelPlan: "Offre", labelAmount: "Montant qui sera prélevé", labelDate: "Date d’échéance et de prélèvement", labelPeriod: "Durée", labelAccount: "Compte", labelReference: "Référence",
      periodValue: "Annuelle (reconduction pour un an)", amountNote: "TTC",
      keep: "Si vous souhaitez conserver votre abonnement annuel, vous n’avez rien à faire.",
      notRenewTitle: "Vous pouvez ne pas reconduire", notRenew: "Pour ne pas reconduire votre abonnement, résiliez avant le {date} depuis Mon compte, bouton « Gérer mon abonnement ». Vous gardez l’accès Pro jusqu’à l’échéance et aucun nouveau prélèvement n’est effectué.",
      switchNote: "Vous pouvez aussi passer à la formule mensuelle ou hebdomadaire depuis le même espace, bouton « Changer de durée » : le changement prend effet à la fin de la période annuelle déjà payée.",
      ctaLabel: "Aller dans Mon compte", portalLabel: "Accès direct à l’espace de facturation :",
      legalBasis: "Cette information vous est adressée conformément à l’article L215-1 du Code de la consommation.", termsLabel: "Conditions générales de vente :",
      sellerTitle: "Vendeur", labelTradingName: "Nom commercial", labelOperator: "Raison sociale / exploitant", labelAddress: "Adresse", labelRegistration: "SIREN / SIRET", labelPhone: "Téléphone", labelEmail: "Email",
      rgTitle: "Jeu responsable · 18+", rgBody: "IASHARK publie des analyses statistiques de football. Ce n’est pas un site de paris : aucune mise n’est prise, et une probabilité n’est jamais une certitude. Les paris comportent des risques (perte d’argent, dépendance). Service réservé aux personnes de 18 ans et plus.",
      rgHelpPhone: "Besoin d’aide ? {name} : {phone}.", rgHelpNoPhone: "Besoin d’aide ? {name} :", rgMore: "Nos ressources jeu responsable",
      footer: "Email d’information envoyé à {email} avant la reconduction de votre abonnement annuel. Question : {support}.", linkCgv: "CGV", linkPrivacy: "Confidentialité", linkLegal: "Mentions légales"
    },
    en: {
      sep: ": ", subject: "Your annual {plan} subscription renews on {date}", preheader: "On {date}, {amount} will be charged. You can choose not to renew by cancelling before that date.",
      title: "Your annual subscription is coming to an end", greeting: "Hello,",
      intro: "Your annual {plan} subscription ends on {date}. If you do nothing, it will renew automatically for one year and {amount} will be charged on that date.",
      summaryTitle: "Summary", labelPlan: "Plan", labelAmount: "Amount to be charged", labelDate: "Renewal and payment date", labelPeriod: "Billing period", labelAccount: "Account", labelReference: "Reference",
      periodValue: "Annual (renews for one year)", amountNote: "(VAT included)",
      keep: "If you want to keep your annual subscription, you don’t need to do anything.",
      notRenewTitle: "You can choose not to renew", notRenew: "To stop it renewing, cancel before {date} from My account, using the “Manage my subscription” button. You keep Pro access until the end date and you will not be charged again.",
      switchNote: "You can also switch to monthly or weekly billing from the same place, using the “Change billing period” button: the change takes effect at the end of the annual period you have already paid for.",
      ctaLabel: "Go to My account", portalLabel: "Direct link to the billing area:",
      legalBasis: "This information is sent to you under Article L215-1 of the French Consumer Code.", termsLabel: "Terms and conditions:",
      sellerTitle: "Seller", labelTradingName: "Trading name", labelOperator: "Operator", labelAddress: "Address", labelRegistration: "SIREN / SIRET (France)", labelPhone: "Phone", labelEmail: "Email",
      rgTitle: "Responsible gambling · 18+", rgBody: "IASHARK publishes statistical football analysis. It is not a betting site: no bets are taken, and a probability is never a certainty. Gambling involves risks (losing money, addiction). For adults aged 18 and over only.",
      rgHelpPhone: "Need help? {name}: {phone}.", rgHelpNoPhone: "Need help? {name}:", rgMore: "Our responsible gambling resources",
      footer: "Information email sent to {email} before your annual subscription renews. Questions: {support}.", linkCgv: "Terms", linkPrivacy: "Privacy", linkLegal: "Legal notice"
    },
    es: {
      sep: ": ", subject: "Tu suscripción anual {plan} se renovará el {date}", preheader: "El {date} se cobrarán {amount}. Puedes no renovarla si la cancelas antes de esa fecha.",
      title: "Tu suscripción anual llega a su vencimiento", greeting: "Hola:",
      intro: "Tu suscripción anual {plan} vence el {date}. Si no haces nada, se renovará automáticamente por un año y se cobrarán {amount} en esa fecha.",
      summaryTitle: "Resumen", labelPlan: "Plan", labelAmount: "Importe que se cobrará", labelDate: "Fecha de vencimiento y de cobro", labelPeriod: "Duración", labelAccount: "Cuenta", labelReference: "Referencia",
      periodValue: "Anual (renovación por un año)", amountNote: "(IVA incluido)",
      keep: "Si quieres conservar tu suscripción anual, no tienes que hacer nada.",
      notRenewTitle: "Puedes no renovarla", notRenew: "Para que no se renueve, cancela antes del {date} desde Mi cuenta, con el botón «Gestionar mi suscripción». Conservas el acceso Pro hasta el vencimiento y no se realiza ningún cobro nuevo.",
      switchNote: "También puedes pasar a la modalidad mensual o semanal desde el mismo espacio, con el botón «Cambiar la duración»: el cambio se aplica al final del periodo anual ya pagado.",
      ctaLabel: "Ir a Mi cuenta", portalLabel: "Acceso directo al área de facturación:",
      legalBasis: "Esta información se te envía conforme al artículo L215-1 del Código de Consumo francés.", termsLabel: "Condiciones generales de venta:",
      sellerTitle: "Vendedor", labelTradingName: "Nombre comercial", labelOperator: "Titular", labelAddress: "Dirección", labelRegistration: "SIREN / SIRET (Francia)", labelPhone: "Teléfono", labelEmail: "Correo electrónico",
      rgTitle: "Juego responsable · 18+", rgBody: "IASHARK publica análisis estadísticos de fútbol. No es un sitio de apuestas: no se acepta ninguna apuesta y una probabilidad nunca es una certeza. Las apuestas conllevan riesgos (pérdida de dinero, adicción). Servicio reservado a mayores de 18 años.",
      rgHelpPhone: "¿Necesitas ayuda? {name}: {phone}.", rgHelpNoPhone: "¿Necesitas ayuda? {name}:", rgMore: "Nuestros recursos de juego responsable",
      footer: "Correo informativo enviado a {email} antes de la renovación de tu suscripción anual. Dudas: {support}.", linkCgv: "Condiciones", linkPrivacy: "Privacidad", linkLegal: "Aviso legal"
    },
    "es-mx": {
      sep: ": ", subject: "Tu suscripción anual {plan} se renueva el {date}", preheader: "El {date} se cobrarán {amount}. Si no quieres renovar, puedes cancelar en línea antes de esa fecha.",
      title: "Tu plan anual se renueva por un año más", greeting: "Hola:",
      intro: "Te avisamos con anticipación que tu suscripción anual {plan} se renovará automáticamente por un año más el {date} y que ese día se hará el cargo de {amount} a tu método de pago.",
      summaryTitle: "Detalle del próximo cobro", labelPlan: "Plan", labelAmount: "Monto que se cobrará", labelDate: "Fecha del cobro", labelPeriod: "Plazo", labelAccount: "Cuenta", labelReference: "Referencia",
      periodValue: "Anual (se renueva por un año)", amountNote: "(pesos mexicanos, impuestos aplicables incluidos)",
      keep: "Si quieres seguir con tu plan anual, no tienes que hacer nada.",
      notRenewTitle: "Cómo cancelar en línea", notRenew: "Si no quieres renovar, cancela antes del {date} desde Mi cuenta, con el botón «Gestionar mi suscripción». La cancelación es inmediata, sin costo y sin penalización; conservas el acceso de pago hasta el final del periodo que ya pagaste.",
      switchNote: "También puedes cambiar a un plazo mensual o semanal desde el mismo lugar, con el botón «Cambiar de plazo»: el cambio aplica al final del periodo anual que ya pagaste.",
      ctaLabel: "Ir a Mi cuenta", portalLabel: "Acceso directo al área de facturación:",
      legalBasis: "Nada de este aviso limita los derechos que te otorga la Ley Federal de Protección al Consumidor, que son irrenunciables. También puedes acudir a la PROFECO: Teléfono del Consumidor 800 468 8722.", termsLabel: "Términos y condiciones:",
      sellerTitle: "Datos del proveedor", labelTradingName: "Nombre comercial", labelOperator: "Titular", labelAddress: "Domicilio", labelRegistration: "Número de registro (SIREN / SIRET, Francia)", labelPhone: "Teléfono", labelEmail: "Correo electrónico",
      rgTitle: "Juego responsable · 18+", rgBody: "IASHARK ofrece análisis estadísticos de fútbol: no es una casa de apuestas, no recibe apuestas y una probabilidad nunca es una certeza. Las apuestas pueden generar adicción. Prohibido para menores de 18 años.",
      rgHelpPhone: "Orientación gratuita: {name}, {phone}.", rgHelpNoPhone: "Orientación gratuita: {name}.", rgMore: "Juego responsable",
      footer: "Aviso de renovación enviado automáticamente a {email} porque tienes una suscripción anual activa con cobro recurrente. Aclaraciones: {support}.", linkCgv: "Términos", linkPrivacy: "Aviso de privacidad", linkLegal: "Aviso legal"
    },
    de: {
      sep: ": ", subject: "Ihr Jahresabonnement {plan} verlängert sich am {date}", preheader: "Am {date} werden {amount} abgebucht. Wenn Sie vorher kündigen, wird nicht verlängert.",
      title: "Ihr Jahresabonnement läuft ab", greeting: "Guten Tag,",
      intro: "Ihr Jahresabonnement {plan} läuft am {date} ab. Wenn Sie nichts tun, verlängert es sich automatisch um ein Jahr und an diesem Tag werden {amount} abgebucht.",
      summaryTitle: "Übersicht", labelPlan: "Angebot", labelAmount: "Abzubuchender Betrag", labelDate: "Ablauf- und Abbuchungsdatum", labelPeriod: "Laufzeit", labelAccount: "Konto", labelReference: "Referenz",
      periodValue: "Jährlich (Verlängerung um ein Jahr)", amountNote: "(inkl. MwSt.)",
      keep: "Wenn Sie Ihr Jahresabonnement behalten möchten, müssen Sie nichts tun.",
      notRenewTitle: "Sie müssen nicht verlängern", notRenew: "Damit sich Ihr Abonnement nicht verlängert, kündigen Sie vor dem {date} in Mein Konto über die Schaltfläche „Mein Abonnement verwalten“. Sie behalten den Pro-Zugang bis zum Ablaufdatum, und es erfolgt keine weitere Abbuchung.",
      switchNote: "An derselben Stelle können Sie über „Laufzeit ändern“ auch zur monatlichen oder wöchentlichen Zahlung wechseln: Der Wechsel gilt ab dem Ende des bereits bezahlten Jahreszeitraums.",
      ctaLabel: "Zu Mein Konto", portalLabel: "Direkter Zugang zum Abrechnungsbereich:",
      legalBasis: "Diese Information erhalten Sie gemäß Artikel L215-1 des französischen Verbrauchergesetzbuchs.", termsLabel: "Allgemeine Verkaufsbedingungen:",
      sellerTitle: "Verkäufer", labelTradingName: "Handelsname", labelOperator: "Betreiber", labelAddress: "Adresse", labelRegistration: "SIREN / SIRET (Frankreich)", labelPhone: "Telefon", labelEmail: "E-Mail",
      rgTitle: "Verantwortungsvolles Spielen · 18+", rgBody: "IASHARK veröffentlicht statistische Fußballanalysen. Es ist keine Wettseite: Es werden keine Wetten angenommen, und eine Wahrscheinlichkeit ist nie eine Gewissheit. Wetten sind mit Risiken verbunden (Geldverlust, Abhängigkeit). Nur für Personen ab 18 Jahren.",
      rgHelpPhone: "Brauchen Sie Hilfe? {name}: {phone}.", rgHelpNoPhone: "Brauchen Sie Hilfe? {name}:", rgMore: "Unsere Informationen zum verantwortungsvollen Spielen",
      footer: "Informations-E-Mail an {email} vor der Verlängerung Ihres Jahresabonnements. Fragen: {support}.", linkCgv: "AGB", linkPrivacy: "Datenschutz", linkLegal: "Impressum"
    },
    it: {
      sep: ": ", subject: "Il tuo abbonamento annuale {plan} si rinnova il {date}", preheader: "Il {date} verranno addebitati {amount}. Puoi non rinnovare disdicendo prima di quella data.",
      title: "Il tuo abbonamento annuale è in scadenza", greeting: "Ciao,",
      intro: "Il tuo abbonamento annuale {plan} scade il {date}. Se non fai nulla, si rinnoverà automaticamente per un anno e in quella data verranno addebitati {amount}.",
      summaryTitle: "Riepilogo", labelPlan: "Offerta", labelAmount: "Importo che verrà addebitato", labelDate: "Data di scadenza e di addebito", labelPeriod: "Durata", labelAccount: "Account", labelReference: "Riferimento",
      periodValue: "Annuale (rinnovo per un anno)", amountNote: "(IVA inclusa)",
      keep: "Se vuoi mantenere l’abbonamento annuale, non devi fare nulla.",
      notRenewTitle: "Puoi non rinnovare", notRenew: "Per non rinnovare, disdici prima del {date} da Il mio account, con il pulsante «Gestisci il mio abbonamento». Mantieni l’accesso Pro fino alla scadenza e non verrà effettuato alcun nuovo addebito.",
      switchNote: "Dallo stesso spazio puoi anche passare alla formula mensile o settimanale, con il pulsante «Cambia durata»: il cambio ha effetto alla fine del periodo annuale già pagato.",
      ctaLabel: "Vai a Il mio account", portalLabel: "Accesso diretto all’area di fatturazione:",
      legalBasis: "Questa informazione ti viene inviata ai sensi dell’articolo L215-1 del Codice del consumo francese.", termsLabel: "Condizioni generali di vendita:",
      sellerTitle: "Venditore", labelTradingName: "Nome commerciale", labelOperator: "Titolare", labelAddress: "Indirizzo", labelRegistration: "SIREN / SIRET (Francia)", labelPhone: "Telefono", labelEmail: "Email",
      rgTitle: "Gioco responsabile · 18+", rgBody: "IASHARK pubblica analisi statistiche sul calcio. Non è un sito di scommesse: non si accettano puntate e una probabilità non è mai una certezza. Le scommesse comportano rischi (perdita di denaro, dipendenza). Servizio riservato ai maggiori di 18 anni.",
      rgHelpPhone: "Hai bisogno di aiuto? {name}: {phone}.", rgHelpNoPhone: "Hai bisogno di aiuto? {name}:", rgMore: "Le nostre risorse sul gioco responsabile",
      footer: "Email informativa inviata a {email} prima del rinnovo del tuo abbonamento annuale. Domande: {support}.", linkCgv: "Condizioni", linkPrivacy: "Privacy", linkLegal: "Note legali"
    },
    pt: {
      sep: ": ", subject: "A tua subscrição anual {plan} renova-se a {date}", preheader: "A {date} serão cobrados {amount}. Podes não renovar se cancelares antes dessa data.",
      title: "A tua subscrição anual está a chegar ao fim", greeting: "Olá,",
      intro: "A tua subscrição anual {plan} termina a {date}. Se não fizeres nada, renova-se automaticamente por um ano e nessa data serão cobrados {amount}.",
      summaryTitle: "Resumo", labelPlan: "Oferta", labelAmount: "Montante a cobrar", labelDate: "Data de vencimento e de cobrança", labelPeriod: "Duração", labelAccount: "Conta", labelReference: "Referência",
      periodValue: "Anual (renovação por um ano)", amountNote: "(IVA incluído)",
      keep: "Se quiseres manter a tua subscrição anual, não precisas de fazer nada.",
      notRenewTitle: "Podes não renovar", notRenew: "Para não renovar, cancela antes de {date} em A minha conta, no botão «Gerir a minha subscrição». Manténs o acesso Pro até ao vencimento e não é efetuada nenhuma nova cobrança.",
      switchNote: "No mesmo espaço podes também mudar para a modalidade mensal ou semanal, no botão «Mudar a duração»: a mudança produz efeito no fim do período anual já pago.",
      ctaLabel: "Ir para A minha conta", portalLabel: "Acesso direto à área de faturação:",
      legalBasis: "Esta informação é-te enviada nos termos do artigo L215-1 do Código do Consumo francês.", termsLabel: "Condições gerais de venda:",
      sellerTitle: "Vendedor", labelTradingName: "Nome comercial", labelOperator: "Titular", labelAddress: "Morada", labelRegistration: "SIREN / SIRET (França)", labelPhone: "Telefone", labelEmail: "Email",
      rgTitle: "Jogo responsável · 18+", rgBody: "A IASHARK publica análises estatísticas de futebol. Não é um site de apostas: não são aceites apostas e uma probabilidade nunca é uma certeza. As apostas comportam riscos (perda de dinheiro, dependência). Serviço reservado a maiores de 18 anos.",
      rgHelpPhone: "Precisas de ajuda? {name}: {phone}.", rgHelpNoPhone: "Precisas de ajuda? {name}:", rgMore: "Os nossos recursos de jogo responsável",
      footer: "Email informativo enviado para {email} antes da renovação da tua subscrição anual. Dúvidas: {support}.", linkCgv: "Condições", linkPrivacy: "Privacidade", linkLegal: "Aviso legal"
    }
  };
  // Variantes par repertoire (meme langue, autre marche) : GB = anglais, prix
  // en GBP avec taxes applicables, pas de reference au droit francais.
  var ANNUAL_REMINDER_DIR_OVERRIDES = {
    gb: { amountNote: "(including any applicable taxes)", legalBasis: "" }
  };


  function EmailRenderError(code, message) {
    this.name = "EmailRenderError";
    this.code = code;
    this.message = message || code;
  }
  EmailRenderError.prototype = Object.create(Error.prototype);
  EmailRenderError.prototype.constructor = EmailRenderError;

  function fail(code, message) { throw new EmailRenderError(code, message); }

  // ---------------------------------------------------------------- utilitaires

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function isValidEmail(value) {
    return typeof value === "string" && value.length <= 254 && /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(value);
  }

  function maskEmail(value) {
    if (!isValidEmail(value)) return "(aucune)";
    var at = value.indexOf("@");
    return value.slice(0, 1) + "***" + value.slice(at);
  }

  function normalizeMarket(value) {
    var key = typeof value === "string" ? value.trim().toLowerCase() : "";
    return hasOwn.call(MARKETS, key) ? key : null;
  }

  function toDate(value) {
    if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
    if (typeof value !== "string" && typeof value !== "number") return null;
    var d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }

  function unixToIso(ts) {
    return typeof ts === "number" && isFinite(ts) && ts > 0 ? new Date(ts * 1000).toISOString() : null;
  }

  function formatMoney(amountMinor, currency, intlLocale) {
    var cur = String(currency || "").toUpperCase();
    var out = new Intl.NumberFormat(intlLocale, { style: "currency", currency: cur }).format(amountMinor / 100);
    // "$199.00" seul est ambigu (pesos ou dollars) : on precise la devise.
    if (out.indexOf("$") !== -1 && cur !== "USD") out += " " + cur;
    return out;
  }

  function formatDate(date, intlLocale, timeZone) {
    return new Intl.DateTimeFormat(intlLocale, { dateStyle: "long", timeZone: timeZone }).format(date);
  }

  function formatDateTime(date, intlLocale, timeZone) {
    // dateStyle/timeStyle ne se combinent pas avec timeZoneName : champs explicites.
    return new Intl.DateTimeFormat(intlLocale, {
      year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: timeZone, timeZoneName: "short"
    }).format(date);
  }

  // Date calendaire locale {y, m, d} d'un instant dans un fuseau.
  function localParts(date, timeZone) {
    var parts = new Intl.DateTimeFormat("en-CA", { timeZone: timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
    var o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    return { y: Number(o.year), m: Number(o.month), d: Number(o.day) };
  }

  function localDateKey(date, timeZone) {
    var p = localParts(date, timeZone);
    return p.y + "-" + (p.m < 10 ? "0" : "") + p.m + "-" + (p.d < 10 ? "0" : "") + p.d;
  }

  // Decalage (ms) du fuseau a un instant donne.
  function zoneOffsetMs(date, timeZone) {
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"
    }).formatToParts(date);
    var o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    var asUtc = Date.UTC(Number(o.year), Number(o.month) - 1, Number(o.day), Number(o.hour), Number(o.minute), Number(o.second));
    return asUtc - Math.floor(date.getTime() / 1000) * 1000;
  }

  // Instant UTC de minuit local (y, m, d) dans un fuseau.
  function zonedMidnight(y, m, d, timeZone) {
    var guess = Date.UTC(y, m - 1, d);
    var t = guess - zoneOffsetMs(new Date(guess), timeZone);
    return new Date(guess - zoneOffsetMs(new Date(t), timeZone));
  }

  // Date calendaire locale + n jours, formatee (sans derive de fuseau).
  function formatLocalDatePlusDays(date, days, intlLocale, timeZone) {
    var p = localParts(date, timeZone);
    return formatDate(new Date(Date.UTC(p.y, p.m - 1, p.d + days, 12)), intlLocale, "UTC");
  }

  function stringMap(value) {
    var out = {};
    if (value && typeof value === "object") {
      Object.keys(value).forEach(function (k) { if (typeof value[k] === "string") out[k] = value[k]; });
    }
    return out;
  }

  function cleanToken(value, re) {
    return typeof value === "string" && re.test(value) ? value : null;
  }

  // Comparaison en temps constant (secret interne).
  function safeEqual(a, b) {
    var x = String(a == null ? "" : a), y = String(b == null ? "" : b);
    var len = Math.max(x.length, y.length);
    var diff = x.length ^ y.length;
    for (var i = 0; i < len; i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
    return diff === 0 && x.length > 0;
  }

  // ------------------------------------------------------------------ gabarits

  function lookup(view, name) {
    return hasOwn.call(view, name) ? view[name] : undefined;
  }

  function isTruthy(v) {
    return !(v === undefined || v === null || v === false || v === "" || v === 0);
  }

  function renderTemplate(source, view, html) {
    var out = String(source).replace(/\{\{![\s\S]*?\}\}/g, "");
    var sectionRe = /\{\{([#^])([A-Za-z][A-Za-z0-9_]*)\}\}([\s\S]*?)\{\{\/\2\}\}/g;
    var prev;
    do {
      prev = out;
      out = out.replace(sectionRe, function (_m, type, name, inner) {
        return (type === "#") === isTruthy(lookup(view, name)) ? inner : "";
      });
    } while (out !== prev);
    out = out.replace(/\{\{([A-Za-z][A-Za-z0-9_]*)\}\}/g, function (_m, name) {
      var v = lookup(view, name);
      if (v === undefined || v === null || v === false) fail("unresolved_placeholder", "Variable de gabarit manquante : " + name);
      return html ? escapeHtml(v) : String(v);
    });
    if (/\{\{|\}\}/.test(out)) fail("unresolved_placeholder", "Balise de gabarit non resolue");
    return out;
  }

  function splitSubject(text) {
    var m = /^Subject: ([^\r\n]+)\r?\n/.exec(String(text));
    if (!m) fail("template_invalid", "Le gabarit texte doit commencer par \"Subject: ...\"");
    return { subject: m[1], body: String(text).slice(m[0].length) };
  }

  function listBlocked(str) {
    var seen = {}, out = [];
    String(str).replace(/\[BLOCKED_DECISION: ([A-Z_]+)\]/g, function (_m, key) {
      if (!seen[key]) { seen[key] = true; out.push(key); }
      return _m;
    });
    return out;
  }

  // ------------------------------------------------------------------- donnees

  function companyFromEnv(getEnv) {
    var out = {};
    Object.keys(COMPANY_FIELDS).forEach(function (field) {
      var v = typeof getEnv === "function" ? getEnv(COMPANY_FIELDS[field]) : null;
      out[field] = typeof v === "string" && v.trim() ? v.trim() : null;
    });
    return out;
  }

  function blockedMarker(field) {
    return "[BLOCKED_DECISION: " + COMPANY_FIELDS[field] + "]";
  }

  var PERIOD_LABELS = {
    fr: { week: "Hebdomadaire (chaque semaine)", month: "Mensuelle (chaque mois)", year: "Annuelle (chaque année)", weeks: "Toutes les {n} semaines", months: "Tous les {n} mois", years: "Tous les {n} ans" },
    gb: { week: "Weekly (every week)", month: "Monthly", year: "Annual (every year)", weeks: "Every {n} weeks", months: "Every {n} months", years: "Every {n} years" },
    mx: { week: "Semanal (cada semana)", month: "Mensual (cada mes)", year: "Anual (cada año)", weeks: "Cada {n} semanas", months: "Cada {n} meses", years: "Cada {n} años" }
  };

  function periodLabel(market, interval, count) {
    var L = PERIOD_LABELS[market];
    var n = typeof count === "number" && count > 1 ? Math.floor(count) : 1;
    if (interval === "week") return n > 1 ? L.weeks.replace("{n}", n) : L.week;
    if (interval === "month") return n > 1 ? L.months.replace("{n}", n) : L.month;
    if (interval === "year") return n > 1 ? L.years.replace("{n}", n) : L.year;
    fail("invalid_interval", "Periodicite inconnue : " + interval);
  }

  function requireObject(d) {
    if (!d || typeof d !== "object" || Array.isArray(d)) fail("invalid_data", "data doit etre un objet");
    return d;
  }

  function requireAmount(v, name, allowZero) {
    if (typeof v !== "number" || !isFinite(v) || Math.floor(v) !== v || v < 0 || (!allowZero && v === 0)) {
      fail("invalid_amount", name + " doit etre un entier en unite mineure (centimes)");
    }
    return v;
  }

  function requireDate(v, name) {
    var d = toDate(v);
    if (!d) fail("invalid_date", name + " doit etre une date ISO valide");
    return d;
  }

  function requireCurrency(v, cfg) {
    var cur = typeof v === "string" ? v.toUpperCase() : "";
    if (cur !== cfg.currency) fail("currency_mismatch", "Devise " + (cur || "absente") + " incompatible avec le marche " + cfg.market + " (" + cfg.currency + ")");
    return cur;
  }

  function requirePlanName(v) {
    if (typeof v !== "string" || !v.trim() || v.length > 120) fail("invalid_plan", "planName obligatoire");
    return v.trim();
  }

  function optionalPortalUrl(v) {
    if (v == null || v === "") return null;
    if (typeof v !== "string" || !/^https:\/\/billing\.stripe\.com\/[A-Za-z0-9/_\-]+$/.test(v)) {
      fail("invalid_portal_url", "portalUrl doit etre un lien https://billing.stripe.com/... (lien de connexion du portail client Stripe)");
    }
    return v;
  }

  function pageUrl(cfg, page) {
    return SITE_URL + "/" + cfg.dir + "/" + page;
  }

  function commonView(cfg, options) {
    var company = options.company || {};
    var view = {
      siteUrl: SITE_URL,
      homeUrl: SITE_URL + "/" + cfg.dir + "/",
      accountUrl: pageUrl(cfg, "compte.html"),
      cgvUrl: pageUrl(cfg, "cgv.html"),
      privacyUrl: pageUrl(cfg, "confidentialite.html"),
      legalUrl: pageUrl(cfg, "mentions-legales.html"),
      responsibleUrl: pageUrl(cfg, "jeu-responsable.html"),
      supportEmail: SUPPORT_EMAIL,
      helplineName: cfg.helpline.name,
      helplinePhone: cfg.helpline.phone,
      helplineUrl: cfg.helpline.url,
      helplineDisplay: cfg.helpline.display,
      portalUrl: optionalPortalUrl(options.portalUrl)
    };
    Object.keys(COMPANY_FIELDS).forEach(function (field) {
      var key = "company" + field.charAt(0).toUpperCase() + field.slice(1);
      var v = company[field];
      view[key] = typeof v === "string" && v.trim() ? v.trim() : blockedMarker(field);
    });
    return view;
  }

  function purchaseView(cfg, d, options) {
    requireObject(d);
    var start = requireDate(d.startDate, "startDate");
    var next = d.nextBillingDate == null ? null : requireDate(d.nextBillingDate, "nextBillingDate");
    var amountMinor = requireAmount(d.amountMinor, "amountMinor", true);
    var paidMinor = d.amountPaidMinor == null ? null : requireAmount(d.amountPaidMinor, "amountPaidMinor", true);
    requireCurrency(d.currency, cfg);
    if (!isValidEmail(d.customerEmail)) fail("invalid_email", "customerEmail invalide");
    var termsVersion = cleanToken(d.termsVersion, /^\d{4}-\d{2}-\d{2}$/);
    var consentAt = d.consentRecordedAt == null ? null : toDate(d.consentRecordedAt);
    var view = commonView(cfg, options);
    view.planName = requirePlanName(d.planName);
    view.amount = formatMoney(amountMinor, cfg.currency, cfg.intlLocale);
    view.amountPaid = paidMinor != null && paidMinor !== amountMinor ? formatMoney(paidMinor, cfg.currency, cfg.intlLocale) : null;
    view.currencyCode = cfg.currency;
    view.periodicity = periodLabel(cfg.market, d.interval, d.intervalCount);
    view.startDate = formatDate(start, cfg.intlLocale, cfg.timeZone);
    view.nextBillingDate = next ? formatDate(next, cfg.intlLocale, cfg.timeZone) : null;
    // Delai de 14 jours : fin du 14e jour calendaire qui suit la souscription.
    view.withdrawalDeadline = formatLocalDatePlusDays(start, 14, cfg.intlLocale, cfg.timeZone);
    view.customerEmail = d.customerEmail;
    view.immediateStart = d.immediateStartRequested === true;
    view.termsVersion = termsVersion ? formatDate(new Date(termsVersion + "T12:00:00Z"), cfg.intlLocale, "UTC") : null;
    view.consentRecordedAt = consentAt ? formatDateTime(consentAt, cfg.intlLocale, cfg.timeZone) : null;
    view.reference = cleanToken(d.reference, /^[A-Za-z0-9_\-]{1,100}$/);
    return view;
  }

  function reminderView(cfg, d, options) {
    requireObject(d);
    var now = toDate(options.now) || fail("invalid_now", "options.now obligatoire pour le rappel (fonction pure)");
    var renewal = requireDate(d.renewalDate, "renewalDate");
    if (renewal.getTime() <= now.getTime()) fail("renewal_in_past", "renewalDate doit etre dans le futur");
    var amountMinor = requireAmount(d.amountMinor, "amountMinor", false);
    requireCurrency(d.currency, cfg);
    if (!isValidEmail(d.customerEmail)) fail("invalid_email", "customerEmail invalide");
    var days = Math.max(1, Math.round((renewal.getTime() - now.getTime()) / 86400000));
    var view = commonView(cfg, options);
    view.planName = requirePlanName(d.planName);
    view.amount = formatMoney(amountMinor, cfg.currency, cfg.intlLocale);
    view.currencyCode = cfg.currency;
    view.periodicity = periodLabel(cfg.market, d.interval, d.intervalCount);
    view.renewalDate = formatDate(renewal, cfg.intlLocale, cfg.timeZone);
    view.daysUntil = days;
    view.daysUntilLabel = days === 1 ? "1 día" : days + " días";
    view.customerEmail = d.customerEmail;
    view.reference = cleanToken(d.reference, /^[A-Za-z0-9_\-]{1,100}$/);
    return view;
  }

  // Configuration d'un repertoire du rappel annuel (devise et fuseau du marche,
  // aide jeu responsable du repertoire).
  function reminderDirConfig(dir) {
    var key = typeof dir === "string" ? dir.trim().toLowerCase() : "";
    if (!hasOwn.call(REMINDER_DIRS, key)) return null;
    var d = REMINDER_DIRS[key], m = MARKETS[d.market];
    return { market: d.market, dir: key, locale: d.locale, htmlLang: d.htmlLang, intlLocale: d.intlLocale, currency: m.currency, timeZone: m.timeZone, helpline: d.helpline || m.helpline };
  }

  function annualReminderView(cfg, d, options) {
    requireObject(d);
    var now = toDate(options.now) || fail("invalid_now", "options.now obligatoire pour le rappel (fonction pure)");
    var renewal = requireDate(d.renewalDate, "renewalDate");
    if (renewal.getTime() <= now.getTime()) fail("renewal_in_past", "renewalDate doit etre dans le futur");
    var amountMinor = requireAmount(d.amountMinor, "amountMinor", false);
    requireCurrency(d.currency, cfg);
    if (!isValidEmail(d.customerEmail)) fail("invalid_email", "customerEmail invalide");
    var C = {};
    [ANNUAL_REMINDER_COPY[cfg.locale], ANNUAL_REMINDER_DIR_OVERRIDES[cfg.dir] || {}].forEach(function (src) {
      Object.keys(src).forEach(function (k) { C[k] = src[k]; });
    });
    var view = commonView(cfg, options);
    view.htmlLang = cfg.htmlLang;
    view.planName = requirePlanName(d.planName);
    view.amount = formatMoney(amountMinor, cfg.currency, cfg.intlLocale);
    view.currencyCode = cfg.currency;
    view.renewalDate = formatDate(renewal, cfg.intlLocale, cfg.timeZone);
    view.customerEmail = d.customerEmail;
    view.reference = cleanToken(d.reference, /^[A-Za-z0-9_\-]{1,100}$/);
    view.sep = C.sep;
    var vars = { plan: view.planName, amount: view.amount, date: view.renewalDate, email: d.customerEmail, support: SUPPORT_EMAIL, name: cfg.helpline.name, phone: cfg.helpline.phone || "" };
    var fillText = function (s) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return hasOwn.call(vars, k) ? vars[k] : m; }); };
    Object.keys(C).forEach(function (k) {
      if (k === "sep" || k === "rgHelpPhone" || k === "rgHelpNoPhone") return;
      view["t" + k.charAt(0).toUpperCase() + k.slice(1)] = fillText(C[k]);
    });
    view.tRgHelp = fillText(cfg.helpline.phone ? C.rgHelpPhone : C.rgHelpNoPhone);
    return view;
  }

  // Rendu complet. templates = { <type>: { <marche>: { html, text } } } ;
  // annual_renewal_reminder : { all: { html, text } }, market = repertoire du site.
  function renderEmail(templates, kind, market, data, options) {
    options = options || {};
    if (!hasOwn.call(TEMPLATE_KINDS, kind)) fail("unknown_kind", "Type d'email inconnu : " + kind);
    var cfg, tpl, view, mk;
    if (kind === ANNUAL_KIND) {
      cfg = reminderDirConfig(market);
      if (!cfg) fail("unsupported_market", "Aucun gabarit " + kind + " pour le repertoire " + market);
      mk = cfg.dir;
      tpl = templates && templates[kind] && templates[kind].all;
      if (!tpl || typeof tpl.html !== "string" || typeof tpl.text !== "string") fail("template_missing", "Gabarit absent : " + kind);
      view = annualReminderView(cfg, data, options);
    } else {
      mk = normalizeMarket(market);
      if (!mk || TEMPLATE_KINDS[kind].indexOf(mk) === -1) fail("unsupported_market", "Aucun gabarit " + kind + " pour le marche " + market);
      tpl = templates && templates[kind] && templates[kind][mk];
      if (!tpl || typeof tpl.html !== "string" || typeof tpl.text !== "string") fail("template_missing", "Gabarit absent : " + kind + "." + mk);
      cfg = MARKETS[mk];
      view = kind === "purchase_confirmation" ? purchaseView(cfg, data, options) : reminderView(cfg, data, options);
    }
    var parts = splitSubject(tpl.text);
    var subject = renderTemplate(parts.subject, view, false).replace(/\s+/g, " ").trim();
    view.subject = subject;
    var html = renderTemplate(tpl.html, view, true);
    var text = renderTemplate(parts.body, view, false)
      .replace(/[ \t]+\r?\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim() + "\n";
    return {
      kind: kind,
      market: mk,
      locale: cfg.htmlLang,
      currency: cfg.currency,
      subject: subject,
      html: html,
      text: text,
      blockedDecisions: listBlocked(subject + html + text)
    };
  }

  // ------------------------------------------------------- Stripe -> donnees

  function firstItem(sub) {
    return (sub && sub.items && Array.isArray(sub.items.data) && sub.items.data[0]) || {};
  }

  function periodEndIso(sub) {
    // current_period_end : sur l'abonnement (anciennes API) ou sur l'item
    // (versions dahlia) - meme regle que stripe-webhook periodEndIso().
    return unixToIso(sub && sub.current_period_end) || unixToIso(firstItem(sub).current_period_end);
  }

  function planNameFromPrice(price) {
    if (price && price.product && typeof price.product === "object" && typeof price.product.name === "string" && price.product.name.trim()) return price.product.name.trim();
    if (price && typeof price.nickname === "string" && price.nickname.trim()) return price.nickname.trim();
    // Offre unique : IASHARK Pro (3 durees, meme produit Stripe).
    return "IASHARK Pro";
  }

  function customerEmailOf(sub, invoice, explicit) {
    if (isValidEmail(explicit)) return explicit;
    if (sub && sub.customer && typeof sub.customer === "object" && isValidEmail(sub.customer.email)) return sub.customer.email;
    if (invoice && isValidEmail(invoice.customer_email)) return invoice.customer_email;
    return null;
  }

  function skip(reason, extra) {
    var out = { ok: false, reason: reason };
    if (extra) Object.keys(extra).forEach(function (k) { out[k] = extra[k]; });
    return out;
  }

  // Abonnement Stripe (expand items.data.price.product, customer, latest_invoice)
  // -> charge utile de confirmation d'achat. Les metadata "market" et
  // "consent_*" sont posees par create-checkout-session (consent.ts).
  function purchaseConfirmationFromStripe(input) {
    input = input || {};
    var sub = input.subscription;
    if (!sub || typeof sub !== "object" || typeof sub.id !== "string") return skip("subscription_missing");
    var meta = stringMap(sub.metadata);
    // Flux historique sans marche = marche FR (meme regle que resolvePriceId).
    var market = normalizeMarket(meta.market || "fr");
    if (!market || TEMPLATE_KINDS.purchase_confirmation.indexOf(market) === -1) return skip("no_template_for_market", { market: meta.market || null });
    if (ACTIVE_STATUSES.indexOf(sub.status) === -1) return skip("subscription_not_active", { status: sub.status || null });
    var item = firstItem(sub);
    var price = item.price || {};
    if (typeof price.unit_amount !== "number" || typeof price.currency !== "string") return skip("price_missing");
    var qty = typeof item.quantity === "number" && item.quantity > 0 ? item.quantity : 1;
    var invoice = input.invoice && typeof input.invoice === "object" ? input.invoice
      : (sub.latest_invoice && typeof sub.latest_invoice === "object" ? sub.latest_invoice : null);
    var to = customerEmailOf(sub, invoice, input.customerEmail);
    if (!to) return skip("customer_email_missing");
    var recurring = price.recurring || {};
    return {
      ok: true,
      kind: "purchase_confirmation",
      market: market,
      to: to,
      idempotencyKey: "purchase_confirmation:" + market + ":" + sub.id,
      data: {
        planName: planNameFromPrice(price),
        amountMinor: price.unit_amount * qty,
        amountPaidMinor: invoice && typeof invoice.amount_paid === "number" ? invoice.amount_paid : null,
        currency: price.currency.toUpperCase(),
        interval: recurring.interval || null,
        intervalCount: recurring.interval_count || 1,
        startDate: unixToIso(sub.start_date) || unixToIso(sub.created),
        nextBillingDate: sub.cancel_at_period_end ? null : periodEndIso(sub),
        customerEmail: to,
        immediateStartRequested: meta.consent_waiver === "true",
        termsVersion: meta.consent_terms_version || null,
        consentRecordedAt: meta.consent_server_ts || null,
        reference: sub.id
      }
    };
  }

  // market : marche du gabarit a envoyer (defaut "mx", seul gabarit de rappel
  // existant ; fr/gb/za = MISSING, voir pricing-plan/legal/EMAILS_RAPPEL_RENOUVELLEMENT.md).
  function renewalReminderSkipReason(sub, now, market) {
    var expected = market || "mx";
    if (!sub || typeof sub !== "object" || typeof sub.id !== "string") return "subscription_missing";
    if (normalizeMarket(stringMap(sub.metadata).market || "fr") !== expected) return expected === "mx" ? "not_mx_market" : "market_mismatch";
    if (ACTIVE_STATUSES.indexOf(sub.status) === -1) return "subscription_not_active";
    if (sub.cancel_at_period_end) return "cancel_at_period_end";
    var end = periodEndIso(sub);
    if (!end) return "renewal_date_missing";
    if (new Date(end).getTime() <= requireDate(now, "now").getTime()) return "renewal_in_past";
    return null;
  }

  // Abonnement Stripe MX + apercu de la prochaine facture
  // (POST /v1/invoices/create_preview) -> charge utile du rappel.
  function renewalReminderFromStripe(input) {
    input = input || {};
    var sub = input.subscription;
    var market = input.market || "mx";
    var reason = renewalReminderSkipReason(sub, input.now, market);
    if (reason) return skip(reason);
    var tz = (MARKETS[market] && MARKETS[market].timeZone) || MARKETS.mx.timeZone;
    var preview = input.preview;
    // Montant EXACT de la prochaine facture (remises, taxes) : jamais estime.
    if (!preview || typeof preview.amount_due !== "number" || typeof preview.currency !== "string") return skip("amount_unavailable");
    if (preview.amount_due <= 0) return skip("nothing_to_charge");
    var to = customerEmailOf(sub, preview, input.customerEmail);
    if (!to) return skip("customer_email_missing");
    var price = firstItem(sub).price || {};
    var recurring = price.recurring || {};
    // La duree a pu changer dans le portail depuis la derniere synchronisation.
    if (input.interval && recurring.interval && recurring.interval !== input.interval) return skip("interval_mismatch");
    var renewal = periodEndIso(sub);
    return {
      ok: true,
      kind: "renewal_reminder",
      market: market,
      to: to,
      renewalLocalDate: localDateKey(new Date(renewal), tz),
      // daysBefore dans la cle : deux rappels (J-30 et J-7) d'une meme echeance
      // ne se dedoublonnent pas entre eux.
      idempotencyKey: "renewal_reminder:" + market + ":" + sub.id + ":" + localDateKey(new Date(renewal), tz) + (input.daysBefore ? ":J-" + input.daysBefore : ""),
      data: {
        planName: planNameFromPrice(price),
        amountMinor: preview.amount_due,
        currency: preview.currency.toUpperCase(),
        interval: recurring.interval || null,
        intervalCount: recurring.interval_count || 1,
        renewalDate: renewal,
        customerEmail: to,
        reference: sub.id
      }
    };
  }

  // Gabarit de rappel pour un marche et une duree (null = aucun gabarit : ZA,
  // hebdomadaire / mensuel hors MX, marche inconnu).
  function reminderKindFor(market, interval) {
    if (interval === "year") return hasOwn.call(ANNUAL_REMINDER_DAYS, market) ? ANNUAL_KIND : null;
    if (interval === "month" || interval === "week") return TEMPLATE_KINDS.renewal_reminder.indexOf(market) !== -1 ? "renewal_reminder" : null;
    return null;
  }

  // Langue du rappel : repertoire du site lors du paiement (metadata Stripe
  // consent_dir, posee par create-checkout-session) s'il appartient au marche,
  // sinon le repertoire principal du marche (fr, gb, mx).
  function reminderDirFor(market, sub) {
    var dir = String(stringMap(sub && sub.metadata).consent_dir || "").toLowerCase();
    return hasOwn.call(REMINDER_DIRS, dir) && REMINDER_DIRS[dir].market === market ? dir : market;
  }

  // Abonnement ANNUEL (fr, gb, mx) + apercu de la prochaine facture -> rappel
  // avant reconduction. Montant EXACT de l'apercu Stripe, jamais estime.
  function annualRenewalReminderFromStripe(input) {
    input = input || {};
    var sub = input.subscription;
    var market = input.market;
    if (!hasOwn.call(ANNUAL_REMINDER_DAYS, market)) return skip("no_template_for_market");
    var reason = renewalReminderSkipReason(sub, input.now, market);
    if (reason) return skip(reason);
    var price = firstItem(sub).price || {};
    if ((price.recurring || {}).interval !== "year") return skip("interval_mismatch");
    var preview = input.preview;
    if (!preview || typeof preview.amount_due !== "number" || typeof preview.currency !== "string") return skip("amount_unavailable");
    if (preview.amount_due <= 0) return skip("nothing_to_charge");
    var to = customerEmailOf(sub, preview, input.customerEmail);
    if (!to) return skip("customer_email_missing");
    var renewal = periodEndIso(sub);
    var local = localDateKey(new Date(renewal), MARKETS[market].timeZone);
    return {
      ok: true,
      kind: ANNUAL_KIND,
      market: reminderDirFor(market, sub),
      marketCode: market,
      to: to,
      renewalLocalDate: local,
      idempotencyKey: ANNUAL_KIND + ":" + market + ":" + sub.id + ":" + local + (input.daysBefore ? ":J-" + input.daysBefore : ""),
      data: {
        planName: planNameFromPrice(price),
        amountMinor: preview.amount_due,
        currency: preview.currency.toUpperCase(),
        renewalDate: renewal,
        customerEmail: to,
        reference: sub.id
      }
    };
  }

  // ------------------------------------------------------------ planification

  function parseReminderDays(value) {
    if (value === undefined || value === null || value === "") return DEFAULT_REMINDER_DAYS;
    var n = typeof value === "number" ? value : (/^\s*\d+\s*$/.test(String(value)) ? Number(value) : NaN);
    if (!isFinite(n) || Math.floor(n) !== n || n < MIN_REMINDER_DAYS || n > MAX_REMINDER_DAYS) {
      fail("invalid_reminder_days", "daysBefore doit etre un entier entre " + MIN_REMINDER_DAYS + " et " + MAX_REMINDER_DAYS);
    }
    return n;
  }

  // Fenetre de selection d'une execution quotidienne : renouvellements dont la
  // date LOCALE (fuseau du marche) est aujourd'hui + daysBefore. Par jour
  // calendaire et non par "24 h glissantes" : un leger decalage de l'heure
  // d'execution du cron ne fait ni doublon ni trou.
  function renewalWindow(now, daysBefore, timeZone) {
    var d = requireDate(now, "now");
    var days = parseReminderDays(daysBefore);
    var tz = timeZone || MARKETS.mx.timeZone;
    var p = localParts(d, tz);
    var target = new Date(Date.UTC(p.y, p.m - 1, p.d + days, 12));
    var y = target.getUTCFullYear(), m = target.getUTCMonth() + 1, day = target.getUTCDate();
    var next = new Date(Date.UTC(y, m - 1, day + 1, 12));
    var start = zonedMidnight(y, m, day, tz);
    var end = zonedMidnight(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), tz);
    return {
      daysBefore: days,
      timeZone: tz,
      localDate: y + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day,
      start: start.toISOString(),
      end: end.toISOString()
    };
  }

  function cleanIdempotencyKey(value) {
    return cleanToken(value, /^[A-Za-z0-9_:.\-]{1,256}$/);
  }

  return {
    SITE_URL: SITE_URL,
    SUPPORT_EMAIL: SUPPORT_EMAIL,
    MARKETS: MARKETS,
    TEMPLATE_KINDS: TEMPLATE_KINDS,
    ANNUAL_KIND: ANNUAL_KIND,
    REMINDER_DIRS: REMINDER_DIRS,
    ANNUAL_REMINDER_DAYS: ANNUAL_REMINDER_DAYS,
    ANNUAL_REMINDER_COPY: ANNUAL_REMINDER_COPY,
    COMPANY_FIELDS: COMPANY_FIELDS,
    DEFAULT_REMINDER_DAYS: DEFAULT_REMINDER_DAYS,
    MIN_RECOMMENDED_REMINDER_DAYS: MIN_RECOMMENDED_REMINDER_DAYS,
    EmailRenderError: EmailRenderError,
    escapeHtml: escapeHtml,
    isValidEmail: isValidEmail,
    maskEmail: maskEmail,
    formatMoney: formatMoney,
    renderTemplate: renderTemplate,
    renderEmail: renderEmail,
    companyFromEnv: companyFromEnv,
    purchaseConfirmationFromStripe: purchaseConfirmationFromStripe,
    renewalReminderSkipReason: renewalReminderSkipReason,
    renewalReminderFromStripe: renewalReminderFromStripe,
    reminderKindFor: reminderKindFor,
    reminderDirFor: reminderDirFor,
    annualRenewalReminderFromStripe: annualRenewalReminderFromStripe,
    parseReminderDays: parseReminderDays,
    renewalWindow: renewalWindow,
    localDateKey: localDateKey,
    cleanIdempotencyKey: cleanIdempotencyKey,
    safeEqual: safeEqual
  };
});

return module.exports;
})();
const Lifecycle = (function () {
const module = { exports: {} };
const require = function () { return Render; };
/* IASHARK — emails de relance / cycle de vie (module PUR : aucun acces reseau,
   fichier, variable d'environnement ; l'horloge est toujours passee en
   argument). Seule dependance : lib/email-render.js (moteur de gabarit,
   echappement, identite vendeur BLOCKED_DECISION).

   Consommateurs :
   - tests/email-lifecycle*.test.js (node --test, require) ;
   - supabase/functions/send-lifecycle-emails et email-unsubscribe via le
     module genere supabase/functions/_shared/lifecycle-email-bundle.generated.mjs
     (node lib/lifecycle-email-build.js).

   Sources :
   - gabarit commun emails/lifecycle/layout.html|.txt (meme charte que
     emails/templates/*) ;
   - textes par langue emails/lifecycle/copy.<locale>.json (STATUT : REVIEW) ;
   - pays/devise/prix/aide jeu responsable : config/markets.json (passe en
     argument, jamais recopie ici).

   Regles de selection : miroir EXACT de public.lifecycle_email_candidates
   (supabase/migrations/0024_email_preferences.sql). La fonction Edge n'envoie
   que si les deux sont d'accord. */
(function (root, factory) {
  "use strict";
  var render = (typeof module === "object" && module && module.exports && typeof require === "function")
    ? require("./email-render.js")
    : root.IasharkEmail;
  var api = factory(render);
  if (typeof module === "object" && module && module.exports) module.exports = api;
  else root.IasharkLifecycleEmail = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (R) {
  "use strict";

  var SITE_URL = R.SITE_URL;
  var DAY = 86400000;
  var hasOwn = Object.prototype.hasOwnProperty;

  var LOCALES = ["fr", "en", "es", "es-mx", "de", "it", "pt"];
  var DIRS = ["fr", "en", "es", "de", "it", "pt", "gb", "za", "mx"];
  // Langue du compte (public.user_preferences.language, 02/10/2026) : la SEULE
  // source de la langue des e-mails. Repertoire du rendu = celui de la version
  // du site ou il s'est inscrit (email_preferences.market) s'il parle deja
  // cette langue (gb/za : en ; mx : es), sinon celui de la langue elle-meme.
  // Langue absente ou inconnue : le repertoire d'inscription, inchange.
  // (Repris de la version en ligne depuis le 03/10, absente de main.)
  var DIR_LANGUAGE = { fr: "fr", en: "en", gb: "en", za: "en", es: "es", mx: "es", de: "de", it: "it", pt: "pt" };
  function dirForLanguage(language, market) {
    var dir = DIRS.indexOf(String(market)) !== -1 ? String(market) : "fr";
    var l = String(language == null ? "" : language).toLowerCase().split(/[-_]/)[0];
    if (["fr", "en", "es", "de", "it", "pt"].indexOf(l) === -1) return dir;
    return DIR_LANGUAGE[dir] === l ? dir : l;
  }

  // Fuseau de reference de chaque marche (heure locale du marche : jamais
  // d'email marketing la nuit). Les repertoires de langue en/es/de/it/pt
  // relevent du marche fr (config/markets.json#_dirs), /en/ du marche "us"
  // (offre USD) une fois config/markets.json#_usdSwitch applique : /en/ reste
  // la version internationale, meme fuseau qu'avant la bascule et que la
  // fenetre d'envoi SQL (migration 0024 : repertoire en -> Europe/Paris).
  var MARKET_TIMEZONES = { fr: "Europe/Paris", gb: "Europe/London", za: "Africa/Johannesburg", mx: "America/Mexico_City", us: "Europe/Paris" };

  var CAMPAIGNS = {
    welcome: { marketing: false, needs: null },
    free_match: { marketing: true, needs: "free_match" },
    pro_features: { marketing: true, needs: "pro_price" },
    inactive_7d: { marketing: true, needs: "weekend_matches" },
    inactive_30d: { marketing: true, needs: null },
    pro_weekly_summary: { marketing: true, needs: "weekend_matches" },
    // Suite courte des comptes gratuits (27/10/2026, NON activee par defaut) : le bilan
    // d'hier (gagnes ET perdus, fichier unique preuves/bilan-hier.json, aucun pourcentage) + l'essai.
    results_recap: { marketing: true, needs: "results" }
  };

  var RULES = {
    welcomeWindowDays: 3,
    quietStartHour: 21,          // marketing autorise de 09:00 a 20:59 locales
    quietEndHour: 9,
    minDaysBetweenMarketing: 3,  // 1 email marketing / 3 jours par personne
    stopAfterInactiveDays: 60,   // plus rien sans visite, ouverture ni clic
    freeMatchFromDays: 2, freeMatchUntilDays: 14,
    proFeaturesFromDays: 5, proFeaturesUntilDays: 21,
    inactive7Days: 7, inactive30Days: 30,
    weekendDows: [4, 5, 6],      // jeudi, vendredi, samedi (ISO)
    // Suite courte des comptes gratuits (options.sequence, 27/10/2026) : J+1 match offert,
    // J+3 bilan d'hier + essai, J+6 offre Pro. La frequence max ci-dessus (1 e-mail
    // marketing / 3 jours, promise par la case d'inscription du 15/09/2026) reste la regle :
    // en pratique J+1, J+4, J+7. Fenetres = age du compte en jours [debut, fin).
    sequence: { freeMatch: [1, 3], resultsRecap: [3, 8], proFeatures: [6, 12] }
  };

  var TOKEN_VERSION = "v1";
  var TOKEN_TTL_DAYS = 400;
  var MIN_SECRET_LENGTH = 32;

  // Pages absentes du depot pour certains repertoires (lien de repli vers la
  // version anglaise). tests/email-lifecycle.test.js verifie cette liste
  // contre les fichiers reels : ajouter la page oblige a mettre a jour ici.
  // 19/09/2026 : /de/ /it/ /pt/methodologie.html existent, plus aucun repli.
  var METHODOLOGY_MISSING_DIRS = [];

  // Vocabulaire interdit (aucune promesse de gain) par langue : sur, gagnant,
  // garanti, bonus et leurs equivalents.
  var FORBIDDEN_TERMS = {
    fr: ["sûr", "sûre", "sûrs", "sûres", "gagnant", "gagnante", "gagnants", "gagnantes", "garanti", "garantie", "garantis", "garanties", "garantir", "bonus"],
    en: ["sure", "surely", "winner", "winners", "winning", "guaranteed", "guarantee", "guarantees", "bonus"],
    es: ["seguro", "segura", "seguros", "seguras", "ganador", "ganadora", "ganadores", "garantizado", "garantizada", "garantizados", "garantía", "garantiza", "bono", "bonus"],
    de: ["sicher", "sichere", "sicheren", "sicherer", "gewinner", "garantiert", "garantie", "bonus"],
    it: ["sicuro", "sicura", "sicuri", "sicure", "vincente", "vincenti", "garantito", "garantita", "garantiti", "garanzia", "bonus"],
    pt: ["seguro", "segura", "seguros", "seguras", "vencedor", "vencedora", "garantido", "garantida", "garantia", "bónus", "bônus", "bonus"]
  };
  FORBIDDEN_TERMS["es-mx"] = FORBIDDEN_TERMS.es;

  var fail = function (code, message) { throw new R.EmailRenderError(code, message); };
  var pad = function (n) { return (n < 10 ? "0" : "") + n; };
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function toDate(v) {
    if (v == null || v === "") return null;
    var d = v instanceof Date ? v : new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }

  // ------------------------------------------------------------- marches

  function siteContext(marketsConfig, dir) {
    var dirs = marketsConfig && marketsConfig._dirs;
    if (!dirs || !hasOwn.call(dirs, dir) || DIRS.indexOf(dir) === -1) fail("unknown_dir", "Repertoire de site inconnu : " + dir);
    var d = dirs[dir];
    var m = marketsConfig[d.market];
    if (!m) fail("unknown_market", "Marche inconnu : " + d.market);
    var helpline = d.helpline ? (marketsConfig._helplines || {})[d.helpline] : m.helpline;
    if (!helpline || !helpline.name || !helpline.url) fail("helpline_missing", "Aide jeu responsable absente pour " + dir);
    // Offre Pro unique vendue par duree : prices.pro.<week|month|year>.amount
    // (forme historique {amount, interval:"month"} acceptee). Duree absente ou
    // null = non vendue dans ce marche (ZA : pas d'annuel au lancement) : jamais
    // inventee, jamais affichee.
    // Duree vendue mais non payable en ligne (config/markets.json#checkoutOpen,
    // ex. semaine et annee de /gb/ au 19/09/2026) : traitee comme non vendue,
    // jamais annoncee dans un email. checkoutOpen absent = toutes ouvertes.
    var open = Array.isArray(m.checkoutOpen) ? m.checkoutOpen : null;
    var proMinor = function (iv) {
      var pro = m.prices && m.prices.pro;
      if (!pro || (open && open.indexOf(iv) === -1)) return null;
      var e = typeof pro.amount === "number" ? (iv === (pro.interval || "month") ? pro : null) : pro[iv];
      return e && typeof e.amount === "number" && isFinite(e.amount) && e.amount > 0 ? Math.round(e.amount * 100) : null;
    };
    return {
      dir: dir,
      locale: d.locale,
      htmlLang: d.htmlLang,
      intlLocale: d.intlLocale,
      // Prix : locale propre au marche (USD de /en/ : en-US, "$19.99"), sinon celle du repertoire.
      priceIntlLocale: m.priceIntlLocale || d.intlLocale,
      label: d.label,
      market: d.market,
      currency: m.currency,
      timeZone: MARKET_TIMEZONES[d.market] || fail("timezone_missing", "Fuseau absent pour " + d.market),
      helpline: { name: helpline.name, phone: helpline.phone || null, url: helpline.url, display: helpline.display || helpline.url },
      proPriceMinor: proMinor("month"),
      proPricesMinor: { week: proMinor("week"), month: proMinor("month"), year: proMinor("year") }
    };
  }

  // ------------------------------------------------------------- horloge

  var DOW = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

  function localClock(date, timeZone) {
    var d = toDate(date) || fail("invalid_date", "date invalide");
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone, hourCycle: "h23", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
    }).formatToParts(d);
    var o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    var y = Number(o.year), mo = Number(o.month), da = Number(o.day), dow = DOW[o.weekday];
    // Semaine ISO (meme format que to_char(..., 'IYYY-"W"IW') de Postgres).
    var dayUtc = Date.UTC(y, mo - 1, da);
    var thursday = dayUtc + (4 - dow) * DAY;
    var isoYear = new Date(thursday).getUTCFullYear();
    var week = 1 + Math.floor((thursday - Date.UTC(isoYear, 0, 1)) / DAY / 7);
    return { date: y + "-" + pad(mo) + "-" + pad(da), hour: Number(o.hour) % 24, minute: Number(o.minute), isoDow: dow, isoWeek: isoYear + "-W" + pad(week) };
  }

  function addDays(ymd, n) {
    var p = ymd.split("-").map(Number);
    var t = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
    return t.getUTCFullYear() + "-" + pad(t.getUTCMonth() + 1) + "-" + pad(t.getUTCDate());
  }

  function offsetAt(ms, timeZone) {
    var o = {};
    new Intl.DateTimeFormat("en-US", { timeZone: timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; });
    return Date.UTC(Number(o.year), Number(o.month) - 1, Number(o.day), Number(o.hour) % 24, Number(o.minute), Number(o.second)) - Math.floor(ms / 1000) * 1000;
  }

  // "2026-09-16 21:30" (heure de Paris, format du pipeline) -> Date.
  function parisDate(str) {
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(str || ""));
    if (!m) return null;
    var guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    var first = guess - offsetAt(guess, "Europe/Paris");
    return new Date(guess - offsetAt(first, "Europe/Paris"));
  }

  // ------------------------------------------------- selection des envois

  function daysBetween(a, b) { return (a.getTime() - b.getTime()) / DAY; }

  function maxDate() {
    var best = null;
    for (var i = 0; i < arguments.length; i++) {
      var d = toDate(arguments[i]);
      if (d && (!best || d.getTime() > best.getTime())) best = d;
    }
    return best;
  }

  // Ligne SQL (lifecycle_email_candidates) -> faits.
  function factsFromRow(row) {
    row = row || {};
    return {
      userId: row.user_id,
      market: row.market || "fr",
      plan: row.plan || "free",
      role: row.role || "customer",
      marketingOptIn: row.marketing_opt_in === true,
      notifyWeeklyRecap: row.notify_weekly_recap !== false,
      hasSubscription: row.has_subscription === true,
      suppressed: row.suppressed === true,
      createdAt: row.created_at,
      lastSignInAt: row.last_sign_in_at || null,
      lastFunnelAt: row.last_funnel_at || null,
      lastEngagementAt: row.last_engagement_at || null,
      lastMarketingSentAt: row.last_marketing_sent_at || null,
      sentKeys: Array.isArray(row.sent_keys) ? row.sent_keys.slice() : []
    };
  }

  // options.sequence (27/10/2026) : suite courte des comptes gratuits (RULES.sequence) au lieu
  // de J2 match offert / J5 Pro. Miroir de lifecycle_email_candidates(p_sequence => true)
  // (supabase/migrations/0055_email_suite_gratuite.sql, NON appliquee).
  function decideCampaign(facts, now, options) {
    var n = toDate(now) || fail("invalid_now", "now obligatoire");
    var sequence = !!(options && options.sequence === true);
    var created = toDate(facts && facts.createdAt);
    if (!created) return { campaign: null, key: "", reason: "invalid_facts" };
    var sent = facts.sentKeys || [];
    var has = function (k) { return sent.indexOf(k) !== -1; };
    var out = function (campaign, key, reason) { return { campaign: campaign, key: key || "", reason: reason || null }; };

    if (facts.suppressed) return out(null, "", "suppressed");
    var age = daysBetween(n, created);
    if (age <= RULES.welcomeWindowDays && !has("welcome:")) return out("welcome", "");
    if (!facts.marketingOptIn) return out(null, "", "not_opted_in");

    var tz = MARKET_TIMEZONES[facts.market] || MARKET_TIMEZONES.fr;
    var clock = localClock(n, tz);
    if (clock.hour < RULES.quietEndHour || clock.hour >= RULES.quietStartHour) return out(null, "", "quiet_hours");
    var lastSent = toDate(facts.lastMarketingSentAt);
    if (lastSent && daysBetween(n, lastSent) < RULES.minDaysBetweenMarketing) return out(null, "", "frequency_cap");

    var activity = maxDate(created, facts.lastSignInAt, facts.lastFunnelAt);
    var engagement = maxDate(activity, facts.lastEngagementAt);
    if (daysBetween(n, engagement) > RULES.stopAfterInactiveDays) return out(null, "", "stopped_inactive_60d");

    var noSales = facts.plan === "pro" || facts.hasSubscription === true || facts.role === "admin";
    if (noSales) {
      if (facts.notifyWeeklyRecap && RULES.weekendDows.indexOf(clock.isoDow) !== -1 && !has("pro_weekly_summary:" + clock.isoWeek)) {
        return out("pro_weekly_summary", clock.isoWeek);
      }
      return out(null, "", "nothing_due");
    }
    var S = RULES.sequence;
    var within = function (w) { return age >= w[0] && age < w[1]; };
    if (sequence) {
      if (within(S.freeMatch) && !has("free_match:")) return out("free_match", "");
      if (within(S.resultsRecap) && !has("results_recap:")) return out("results_recap", "");
      if (within(S.proFeatures) && !has("pro_features:")) return out("pro_features", "");
    } else {
      if (age >= RULES.freeMatchFromDays && age < RULES.freeMatchUntilDays && !has("free_match:")) return out("free_match", "");
      if (age >= RULES.proFeaturesFromDays && age < RULES.proFeaturesUntilDays && !has("pro_features:")) return out("pro_features", "");
    }
    var inactive = daysBetween(n, activity);
    var episode = activity.toISOString().slice(0, 10);
    if (inactive >= RULES.inactive30Days && inactive < RULES.stopAfterInactiveDays && !has("inactive_30d:" + episode)) return out("inactive_30d", episode);
    if (inactive >= RULES.inactive7Days && inactive < RULES.inactive30Days && RULES.weekendDows.indexOf(clock.isoDow) !== -1 && !has("inactive_7d:" + episode)) {
      return out("inactive_7d", episode);
    }
    return out(null, "", "nothing_due");
  }

  // --------------------------------------------- matchs publics (data-home)

  // Liste blanche : seuls noms, competition, horaire et lien sortent du
  // fichier public. Jamais une cote, une probabilite ni un marche.
  function publicMatch(m, ctx) {
    if (!m || typeof m !== "object") return null;
    var id = Number(m.id);
    var home = m.home && typeof m.home.n === "string" ? m.home.n.trim() : "";
    var away = m.away && typeof m.away.n === "string" ? m.away.n.trim() : "";
    var kickoff = parisDate(m.date);
    if (!isFinite(id) || id <= 0 || Math.floor(id) !== id || !home || !away || home.length > 80 || away.length > 80 || !kickoff) return null;
    var league = typeof m.league === "string" && m.league.trim() && m.league.length <= 80 ? m.league.trim() : "";
    return {
      id: id,
      home: home,
      away: away,
      league: league,
      kickoffAt: kickoff.toISOString(),
      kickoff: new Intl.DateTimeFormat(ctx.intlLocale, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: ctx.timeZone, timeZoneName: "short" }).format(kickoff),
      url: matchUrl(m, id, ctx.dir)
    };
  }

  // Lien du match (audit SEO du 29/09/2026, action A1) : vraie page de la version
  // du destinataire (/match/<id>.html en francais, /<dir>/match/<id>.html sinon)
  // quand data-home.json dit qu'elle existe (champ public page_dirs, pose par le
  // pipeline d'apres les fichiers ecrits) ; sinon /<dir>/match.html?id= (repli).
  function matchUrl(m, id, dir) {
    var pages = m && Array.isArray(m.page_dirs) ? m.page_dirs : [];
    if (/^[a-z]{2}$/.test(String(dir)) && pages.indexOf(dir) !== -1) {
      return SITE_URL + (dir === "fr" ? "" : "/" + dir) + "/match/" + id + ".html";
    }
    return SITE_URL + "/" + dir + "/match.html?id=" + id;
  }

  function isFootball(m) { return !m.sport || m.sport === "football"; }

  // Match offert : le MEME que celui affiche par le site (lib/free-match.js,
  // branche « designation du pipeline ») pour l'heure locale du marche, et
  // seulement s'il n'a pas encore commence (un e-mail n'annonce jamais un match
  // deja joue). Regles reprises du site :
  // - seuls les matchs designes is_free comptent (jamais un match non designe) ;
  // - le match offert d'un jour le reste de 00 h a 23 h 59 (free_day quand le
  //   match a ete reporte, sinon le jour local du coup d'envoi) ;
  // - marche pays (mx, za...) : sa designation d'abord (jour meme, puis a venir) ;
  // - sinon l'offre generale (sans free_markets ou avec "default") : jour meme,
  //   puis le prochain jour designe.
  // Le match du jour deja commence = null : l'e-mail attend le match du lendemain.
  function freeDayOf(m, ctx) {
    var fd = m && typeof m.free_day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(m.free_day) ? m.free_day : null;
    if (fd && fd !== String(m.date || "").slice(0, 10)) return fd;
    return localClock(parisDate(m.date), ctx.timeZone).date;
  }
  function pickFreeMatch(list, now, ctx) {
    var n = toDate(now);
    if (!Array.isArray(list) || !n) return null;
    var today = localClock(n, ctx.timeZone).date;
    var byKickoff = function (a, b) { return parisDate(a.date) - parisDate(b.date); };
    var designated = list.filter(function (m) {
      return m && m.is_free === true && isFootball(m) && parisDate(m.date) && freeDayOf(m, ctx) >= today;
    });
    var firstOfDay = function (src) {
      var upcoming = src.filter(function (m) { return parisDate(m.date).getTime() >= n.getTime(); }).sort(byKickoff);
      return upcoming.length ? upcoming[0] : src.slice().sort(byKickoff)[src.length - 1];
    };
    var choose = function (src) {
      var ofToday = src.filter(function (m) { return freeDayOf(m, ctx) === today; });
      if (ofToday.length) return firstOfDay(ofToday);
      var later = src.filter(function (m) { return freeDayOf(m, ctx) > today; }).sort(byKickoff);
      return later.length ? later[0] : null;
    };
    var pick = null;
    if (ctx.market !== "fr") {
      pick = choose(designated.filter(function (m) { return Array.isArray(m.free_markets) && m.free_markets.indexOf(ctx.market) !== -1; }));
    }
    if (!pick) {
      var general = designated.filter(function (m) { return !Array.isArray(m.free_markets) || m.free_markets.indexOf("default") !== -1; });
      pick = choose(general.length ? general : designated);
    }
    if (!pick || parisDate(pick.date).getTime() <= n.getTime()) return null;
    return publicMatch(pick, ctx);
  }

  // Matchs du prochain week-end (samedi et dimanche, heure locale du marche).
  function weekendMatches(list, now, ctx, max) {
    var n = toDate(now);
    if (!Array.isArray(list) || !n) return [];
    var clock = localClock(n, ctx.timeZone);
    var sat = clock.isoDow === 7 ? addDays(clock.date, -1) : addDays(clock.date, 6 - clock.isoDow);
    var days = [sat, addDays(sat, 1)];
    return list.filter(function (m) {
      var k = m && isFootball(m) ? parisDate(m.date) : null;
      return k && k.getTime() > n.getTime() && days.indexOf(localClock(k, ctx.timeZone).date) !== -1;
    }).sort(function (a, b) { return parisDate(a.date) - parisDate(b.date); })
      .map(function (m) { return publicMatch(m, ctx); })
      .filter(Boolean)
      .slice(0, max || 8);
  }

  // ------------------------------------------- bilan d'hier (fichier unique)

  // Bilan d'hier = le MEME que le site (controle historique-public du 27/10/2026) : jamais
  // recalcule ici. Lu dans le fichier public preuves/bilan-hier.json, champ paris_simples,
  // ecrit une fois chaque matin par le calcul quotidien (lib/bilan-hier.js#bilanParisSimples :
  // predictions_archive, paris simples publies avant le coup d'envoi, coup d'envoi la veille
  // a l'heure de Paris ; « neutral » compte en annule). « Hier » = la veille a Paris pour
  // tous les marches. Fichier absent, illisible, d'un autre jour, ou sans aucun gagne ni
  // perdu : null (aucun bilan, donc aucun e-mail results_recap).
  function parisYesterday(now) {
    return addDays(localClock(now, "Europe/Paris").date, -1);
  }
  function entier(v) { return typeof v === "number" && isFinite(v) && v >= 0 && Math.floor(v) === v ? v : null; }
  function recapFromFile(file, now) {
    var s = file && typeof file === "object" ? file.paris_simples : null;
    if (!s || typeof s !== "object" || typeof s.jour !== "string" || s.jour !== file.jour) return null;
    if (!toDate(now) || s.jour !== parisYesterday(now)) return null;
    var won = entier(s.gagnes), lost = entier(s.perdus);
    var voided = s.annules == null ? 0 : entier(s.annules), pending = s.en_attente == null ? 0 : entier(s.en_attente);
    if (won === null || lost === null || voided === null || pending === null || won + lost < 1) return null;
    return { day: s.jour, won: won, lost: lost, voided: voided, pending: pending };
  }
  function recapValid(b) {
    return !!b && typeof b.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.day) && entier(b.won) !== null && entier(b.lost) !== null && b.won + b.lost >= 1;
  }

  // ------------------------------------------------------------ desinscription

  function bytesToB64url(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64urlToString(str) {
    if (!/^[A-Za-z0-9_-]+$/.test(str)) return null;
    try {
      var bin = atob(str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4));
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    } catch (_e) { return null; }
  }

  function subtle() {
    var c = typeof globalThis !== "undefined" ? globalThis.crypto : null;
    if (!c || !c.subtle) fail("crypto_unavailable", "WebCrypto indisponible");
    return c.subtle;
  }

  function hmac(secret, data) {
    var enc = new TextEncoder();
    return subtle().importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
      .then(function (key) { return subtle().sign("HMAC", key, enc.encode(data)); })
      .then(function (sig) { return bytesToB64url(new Uint8Array(sig)); });
  }

  function validSecret(secret) { return typeof secret === "string" && secret.length >= MIN_SECRET_LENGTH; }

  // Jeton = v1.<charge utile base64url>.<HMAC-SHA256 base64url>.
  // Charge utile : { u: user_id, d: repertoire, e: expiration (s) }. Aucun email.
  function createUnsubscribeToken(input, secret, now, ttlDays) {
    return Promise.resolve().then(function () {
      if (!validSecret(secret)) fail("secret_missing", "EMAIL_UNSUBSCRIBE_SECRET absent ou trop court (" + MIN_SECRET_LENGTH + " caracteres minimum)");
      var n = toDate(now) || fail("invalid_now", "now obligatoire");
      if (!input || !UUID_RE.test(String(input.userId))) fail("invalid_user", "userId invalide");
      if (DIRS.indexOf(input.dir) === -1) fail("unknown_dir", "Repertoire inconnu");
      var ttl = ttlDays == null ? TOKEN_TTL_DAYS : ttlDays;
      var payload = JSON.stringify({ u: String(input.userId).toLowerCase(), d: input.dir, e: Math.floor(n.getTime() / 1000) + Math.round(ttl * 86400) });
      var body = TOKEN_VERSION + "." + bytesToB64url(new TextEncoder().encode(payload));
      return hmac(secret, body).then(function (sig) { return body + "." + sig; });
    });
  }

  function verifyUnsubscribeToken(token, secret, now) {
    return Promise.resolve().then(function () {
      if (!validSecret(secret)) return { ok: false, reason: "secret_missing" };
      var n = toDate(now);
      if (!n) return { ok: false, reason: "invalid_now" };
      var parts = typeof token === "string" && token.length <= 512 ? token.split(".") : [];
      if (parts.length !== 3 || parts[0] !== TOKEN_VERSION || !parts[1] || !parts[2]) return { ok: false, reason: "malformed" };
      return hmac(secret, parts[0] + "." + parts[1]).then(function (expected) {
        if (!R.safeEqual(expected, parts[2])) return { ok: false, reason: "bad_signature" };
        var json = b64urlToString(parts[1]);
        var p = null;
        try { p = JSON.parse(json); } catch (_e) { p = null; }
        if (!p || !UUID_RE.test(String(p.u)) || DIRS.indexOf(p.d) === -1 || typeof p.e !== "number") return { ok: false, reason: "invalid_payload" };
        if (p.e * 1000 <= n.getTime()) return { ok: false, reason: "expired", dir: p.d };
        return { ok: true, userId: p.u, dir: p.d, expiresAt: new Date(p.e * 1000).toISOString() };
      });
    });
  }

  function unsubscribeLinks(token, dir, functionsBaseUrl) {
    if (DIRS.indexOf(dir) === -1) fail("unknown_dir", "Repertoire inconnu");
    if (typeof functionsBaseUrl !== "string" || !/^https:\/\/[a-z0-9.-]+(?::\d+)?\/?$/i.test(functionsBaseUrl)) fail("invalid_base_url", "URL Supabase invalide");
    var t = encodeURIComponent(token);
    return {
      // Fragment (#t=) : le jeton ne part ni dans les journaux Netlify ni dans
      // un en-tete Referer ; la page le lit en JS et le POSTe.
      page: SITE_URL + "/" + dir + "/desinscription-email.html#t=" + t,
      oneClick: functionsBaseUrl.replace(/\/$/, "") + "/functions/v1/email-unsubscribe?t=" + t
    };
  }

  // RFC 2369 + RFC 8058 (desinscription en un clic, exigee par Gmail/Yahoo).
  function listUnsubscribeHeaders(oneClickUrl) {
    return { "List-Unsubscribe": "<" + oneClickUrl + ">", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
  }

  // ---------------------------------------------------------------- rendu

  function strip(str) { return String(str).normalize("NFC").toLowerCase(); }

  function findForbiddenWords(text, locale) {
    var lists = [FORBIDDEN_TERMS[locale] || [], FORBIDDEN_TERMS.fr, FORBIDDEN_TERMS.en].reduce(function (a, b) { return a.concat(b); }, []);
    var words = strip(text).split(/[^\p{L}\p{N}]+/u);
    var found = [];
    words.forEach(function (w) { if (w && lists.indexOf(w) !== -1 && found.indexOf(w) === -1) found.push(w); });
    return found;
  }

  function listBlocked(str) {
    var out = [];
    String(str).replace(/\[BLOCKED_DECISION: ([A-Z_]+)\]/g, function (m, k) { if (out.indexOf(k) === -1) out.push(k); return m; });
    return out;
  }

  // Liens vers le site marques ?utm_source=email (27/10/2026) : funnel-track.js note la
  // source de la visite, donc chaque clic venu d'un e-mail se compte aussi cote site,
  // meme quand le pixel d'ouverture est bloque. Jamais sur les pages legales, l'aide
  // ni la desinscription.
  function withUtm(url, campaign) {
    if (!url) return url;
    var hash = "", i = url.indexOf("#");
    if (i !== -1) { hash = url.slice(i); url = url.slice(0, i); }
    return url + (url.indexOf("?") === -1 ? "?" : "&") + "utm_source=email&utm_medium=email&utm_campaign=" + encodeURIComponent("lifecycle_" + campaign) + hash;
  }
  function linkMap(ctx, data, campaign) {
    var page = function (p) { return SITE_URL + "/" + ctx.dir + "/" + p; };
    var u = function (url) { return campaign ? withUtm(url, campaign) : url; };
    return {
      home: u(SITE_URL + "/" + ctx.dir + "/"),
      account: u(page("compte.html")),
      notifications: u(page("compte.html#notifications")),
      methodology: u(METHODOLOGY_MISSING_DIRS.indexOf(ctx.dir) !== -1 ? SITE_URL + "/en/methodologie.html" : page("methodologie.html")),
      pricing: u(page("abonnement.html")),
      // Essai : page abonnement, duree Mois choisie (lib/offre-pro.js#dureeValide).
      trial: u(page("abonnement.html?duree=month")),
      tools: u(page("pro.html")),
      pro: u(page("pro.html")),
      responsible: page("jeu-responsable.html"),
      privacy: page("confidentialite.html"),
      legal: page("mentions-legales.html"),
      freeMatch: data.freeMatch ? u(data.freeMatch.url) : null
    };
  }

  // « 0 € », « $0 », « £0 » : zero dans la devise du marche, sans decimales.
  function zeroPrice(ctx) {
    var out = new Intl.NumberFormat(ctx.priceIntlLocale, { style: "currency", currency: ctx.currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(0);
    return out.indexOf("$") !== -1 && ctx.currency !== "USD" ? out + " " + ctx.currency : out;
  }

  function text(str, view) { return R.renderTemplate(str, view, false).replace(/\s+/g, " ").trim(); }

  var S = {
    p: "margin:0 0 16px;font-size:15px;line-height:24px;color:#1f2d3a;",
    lnk: "color:#0a6d8f;text-decoration:underline;"
  };

  function renderBlocks(blocks, view, links, data, common) {
    var html = [], txt = [];
    (blocks || []).forEach(function (b) {
      if (b.if && !view[b.if]) return;
      if (b.type === "p") {
        var t = text(b.text, view);
        html.push('<p class="tx" style="' + S.p + '">' + R.escapeHtml(t) + "</p>");
        txt.push(t);
      } else if (b.type === "list") {
        var items = b.items.map(function (it) { return text(it, view); });
        html.push('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:0 0 18px;">'
          + items.map(function (it, i) {
            return '<tr><td class="tx" style="width:26px;vertical-align:top;padding:4px 0;font-size:15px;line-height:23px;font-weight:bold;color:#0a6d8f;">' + (b.ordered ? (i + 1) + "." : "–") + '</td><td class="tx" style="padding:4px 0;font-size:15px;line-height:23px;color:#1f2d3a;">' + R.escapeHtml(it) + "</td></tr>";
          }).join("") + "</table>");
        txt.push(items.map(function (it, i) { return (b.ordered ? (i + 1) + ". " : "- ") + it; }).join("\n"));
      } else if (b.type === "match" || b.type === "matches") {
        var list = b.type === "match" ? (data.freeMatch ? [data.freeMatch] : []) : (data.weekendMatches || []);
        if (!list.length) fail("missing_match_data", "Bloc " + b.type + " sans donnees");
        html.push('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:0 0 20px;">'
          + list.map(function (m) {
            return '<tr><td class="bg-soft" style="padding:12px 16px;background-color:#f4f7fa;border-left:4px solid #0a6d8f;border-bottom:6px solid transparent;font-family:Arial,Helvetica,sans-serif;">'
              + '<p class="tx" style="margin:0 0 4px;font-size:16px;line-height:22px;font-weight:bold;color:#0b1a2a;">' + R.escapeHtml(m.home) + " – " + R.escapeHtml(m.away) + "</p>"
              + '<p class="tx-soft" style="margin:0 0 6px;font-size:13px;line-height:19px;color:#4b5a69;">' + (m.league ? R.escapeHtml(m.league) + " · " : "") + R.escapeHtml(common.kickoff_label + common.colon + m.kickoff) + "</p>"
              + '<a class="lnk" href="' + R.escapeHtml(m.url) + '" target="_blank" style="font-size:14px;line-height:20px;' + S.lnk + '">' + R.escapeHtml(common.match_link) + "</a>"
              + "</td></tr>";
          }).join("") + "</table>");
        txt.push(list.map(function (m) {
          return "* " + m.home + " – " + m.away + "\n  " + (m.league ? m.league + " · " : "") + common.kickoff_label + common.colon + m.kickoff + "\n  " + m.url;
        }).join("\n"));
      } else if (b.type === "cta" || b.type === "link") {
        var url = links[b.link];
        if (!url) fail("unknown_link", "Lien inconnu : " + b.link);
        var label = text(b.label, view);
        if (b.type === "cta") {
          html.push('<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;margin:4px 0 22px;"><tr><td align="center" bgcolor="#0a6d8f" style="background-color:#0a6d8f;border-radius:8px;"><a href="' + R.escapeHtml(url) + '" target="_blank" style="display:inline-block;padding:13px 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:20px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:8px;">' + R.escapeHtml(label) + "</a></td></tr></table>");
        } else {
          html.push('<p class="tx" style="' + S.p + '"><a class="lnk" href="' + R.escapeHtml(url) + '" target="_blank" style="' + S.lnk + '">' + R.escapeHtml(label) + "</a></p>");
        }
        txt.push(label + common.colon + url);
      } else {
        fail("unknown_block", "Bloc inconnu : " + b.type);
      }
    });
    return { html: html.join("\n"), text: txt.join("\n\n") };
  }

  var BLOCKS_MARKER = "<!--LIFECYCLE_BLOCKS-->";

  // bundle = { layout: {html, text}, copy: {<locale>: {...}}, markets: config/markets.json }
  // data   = { freeMatch, weekendMatches, marketingOptIn, trialDays }
  // options = { company, unsubscribeUrl, now }
  // « 5 gagnés », « 1 gagné », « 0 perdu » : accord de la langue (Intl.PluralRules, comme
  // la ligne « Hier » du site, lib/offre-pro.js#pluriel).
  function countText(counts, key, n, intlLocale) {
    if (!counts || typeof n !== "number" || !isFinite(n)) return null;
    var one;
    try { one = new Intl.PluralRules(intlLocale).select(n) === "one"; } catch (_e) { one = n === 1; }
    var tpl = counts[key + (one ? "_one" : "_many")];
    return typeof tpl === "string" ? tpl.replace("{n}", String(n)) : null;
  }
  function trialDaysOf(data, ctx) {
    var n = data && typeof data.trialDays === "number" && isFinite(data.trialDays) ? Math.round(data.trialDays) : 0;
    return n > 0 && ctx && ctx.proPriceMinor != null ? n : 0;
  }
  function renderLifecycleEmail(bundle, campaign, dir, data, options) {
    options = options || {};
    data = data || {};
    if (!hasOwn.call(CAMPAIGNS, campaign)) fail("unknown_campaign", "Campagne inconnue : " + campaign);
    var ctx = siteContext(bundle && bundle.markets, dir);
    var copy = bundle.copy && bundle.copy[ctx.locale];
    if (!copy || !copy.campaigns || !copy.campaigns[campaign]) fail("copy_missing", "Textes absents : " + ctx.locale + "/" + campaign);
    var c = copy.campaigns[campaign], common = copy.common;
    var expectedUnsub = SITE_URL + "/" + dir + "/desinscription-email.html#t=";
    if (typeof options.unsubscribeUrl !== "string" || options.unsubscribeUrl.indexOf(expectedUnsub) !== 0 || options.unsubscribeUrl.length <= expectedUnsub.length) {
      fail("invalid_unsubscribe_url", "Lien de desinscription obligatoire (" + expectedUnsub + "...)");
    }
    var need = CAMPAIGNS[campaign].needs;
    if (need === "free_match" && !data.freeMatch) fail("missing_free_match", "Aucun match offert publie");
    if (need === "weekend_matches" && !(data.weekendMatches && data.weekendMatches.length)) fail("missing_weekend_matches", "Aucun match du week-end publie");
    if (need === "results" && !recapValid(data.bilan)) fail("missing_results", "Bilan d'hier absent (preuves/bilan-hier.json)");
    // Prix Pro : le mensuel toujours ; textes prevus pour semaine + mois (+ an)
    // ou pour le mois seul (us : offre USD de /en/, config/markets.json
    // #_usdSwitch). Mois + an sans semaine : aucun texte, jamais un prix invente.
    var hasWeek = ctx.proPricesMinor.week != null, hasYear = ctx.proPricesMinor.year != null;
    if (need === "pro_price" && (ctx.proPriceMinor == null || (!hasWeek && hasYear))) fail("price_unavailable", "Prix Pro (mois, et semaine si l'annee est vendue) absent de config/markets.json pour " + ctx.market);

    var company = options.company || {};
    var view = {
      siteVersion: ctx.label,
      helplineName: ctx.helpline.name,
      helplinePhone: ctx.helpline.phone,
      helplineDisplay: ctx.helpline.display,
      hasHelplinePhone: !!ctx.helpline.phone,
      notOptedIn: data.marketingOptIn !== true,
      hasFreeMatch: !!data.freeMatch,
      // Email J5 « Ce que debloque Pro » : les durees vendues dans le marche.
      proPrice: ctx.proPriceMinor != null ? R.formatMoney(ctx.proPriceMinor, ctx.currency, ctx.priceIntlLocale) : null,
      proWeekPrice: ctx.proPricesMinor && ctx.proPricesMinor.week != null ? R.formatMoney(ctx.proPricesMinor.week, ctx.currency, ctx.priceIntlLocale) : null,
      proYearPrice: ctx.proPricesMinor && ctx.proPricesMinor.year != null ? R.formatMoney(ctx.proPricesMinor.year, ctx.currency, ctx.priceIntlLocale) : null,
      hasProYear: hasWeek && hasYear,
      hasNoProYear: hasWeek && !hasYear,
      hasOnlyProMonth: !hasWeek && !hasYear,
      // Essai Pro gratuit : ABONNEMENT MENSUEL seulement, premier abonnement
      // (create-checkout-session en ligne : 7 jours, mois seulement). Annonce
      // seulement si l'expediteur l'a confirme pour CE compte (data.trialDays > 0 :
      // TRIAL_DAYS ouvert et compte qui n'a jamais eu d'abonnement) ET si le mois
      // est payable dans ce marche. Meme texte que le site (offre_pro.trial_detail).
      trialDays: trialDaysOf(data, ctx),
      hasTrial: trialDaysOf(data, ctx) > 0,
      // Offre d'essai ecrite (« Essayer 7 jours : 0 € aujourd'hui », premier prelevement
      // 7 jours apres le debut de l'essai) : essai confirme pour ce compte ET accord de
      // recevoir nos e-mails. Jamais de date dans un e-mail (controle de l'avocat du diable du
      // 27/10/2026 : l'e-mail ne connait ni le jour ni le fuseau de lecture) ; seul Mon compte
      // calcule la vraie date, dans le fuseau du visiteur. La bienvenue n'annonce jamais l'essai.
      zeroPrice: zeroPrice(ctx),
      hasTrialOffer: campaign !== "welcome" && trialDaysOf(data, ctx) > 0 && data.marketingOptIn === true,
      noTrialOffer: !(campaign !== "welcome" && trialDaysOf(data, ctx) > 0 && data.marketingOptIn === true),
      noTickets: ctx.market !== "fr",
      // Bilan d'hier (results_recap) : nombres seulement, accordes dans la langue (copy.counts).
      recapDate: data.bilan && data.bilan.day ? new Intl.DateTimeFormat(ctx.intlLocale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(data.bilan.day + "T12:00:00Z")) : null,
      recapWonText: countText(c.counts, "won", data.bilan && data.bilan.won, ctx.intlLocale),
      recapLostText: countText(c.counts, "lost", data.bilan && data.bilan.lost, ctx.intlLocale),
      recapVoidText: countText(c.counts, "void", data.bilan && data.bilan.voided, ctx.intlLocale),
      recapPendingText: countText(c.counts, "pending", data.bilan && data.bilan.pending, ctx.intlLocale),
      hasRecapVoid: !!(data.bilan && data.bilan.voided > 0),
      noRecapVoid: !(data.bilan && data.bilan.voided > 0),
      // Le bilan suit le jour de Paris : hors fuseau de Paris (gb, za, mx), on le dit.
      recapParisTime: ctx.timeZone !== "Europe/Paris",
      hasRecapPending: !!(data.bilan && data.bilan.pending > 0),
      // Petit et Grand combine, Selection en or, buteur du jour : vendus sur le
      // marche francais seulement (lib/pro-vente.js#conditions, cotes d'operateurs
      // agrees en France).
      hasTickets: ctx.market === "fr",
      noFreeMatch: !data.freeMatch,
      freeMatchHome: data.freeMatch ? data.freeMatch.home : null,
      freeMatchAway: data.freeMatch ? data.freeMatch.away : null,
      companyOperatorName: typeof company.operatorName === "string" && company.operatorName.trim() ? company.operatorName.trim() : "[BLOCKED_DECISION: COMPANY_OPERATOR_NAME]",
      companyAddress: typeof company.address === "string" && company.address.trim() ? company.address.trim() : "[BLOCKED_DECISION: COMPANY_ADDRESS]"
    };
    var links = linkMap(ctx, data, campaign);
    var blocks = renderBlocks(c.blocks, view, links, data, common);
    var layoutView = {
      htmlLang: ctx.htmlLang,
      subject: text(c.subject, view),
      preheader: text(c.preheader, view),
      title: text(c.title, view),
      greeting: common.greeting,
      sep: common.colon,
      rgTitle: common.rg_title,
      rgBody: text(common.rg_body, view),
      rgHelp: text(view.hasHelplinePhone ? common.rg_help_phone : common.rg_help_nophone, view),
      rgMore: common.rg_more,
      helplineUrl: ctx.helpline.url,
      responsibleUrl: links.responsible,
      footerReason: text(CAMPAIGNS[campaign].marketing ? common.footer_reason_marketing : common.footer_reason_welcome, view),
      unsubscribeLabel: common.unsubscribe,
      unsubscribeUrl: options.unsubscribeUrl,
      manageLabel: common.manage,
      manageUrl: links.notifications,
      privacyLabel: common.privacy,
      privacyUrl: links.privacy,
      legalLabel: common.legal,
      legalUrl: links.legal,
      homeUrl: links.home,
      senderLabel: common.sender,
      companyOperatorName: view.companyOperatorName,
      companyAddress: view.companyAddress
    };
    var parts = /^Subject: ([^\r\n]+)\r?\n/.exec(bundle.layout.text);
    if (!parts) fail("template_invalid", "layout.txt doit commencer par Subject:");
    var html = R.renderTemplate(bundle.layout.html, layoutView, true);
    var txt = R.renderTemplate(bundle.layout.text.slice(parts[0].length), layoutView, false);
    if (html.split(BLOCKS_MARKER).length !== 2 || txt.split(BLOCKS_MARKER).length !== 2) fail("template_invalid", "Marqueur de blocs absent ou multiple");
    html = html.replace(BLOCKS_MARKER, function () { return blocks.html; });
    txt = txt.replace(BLOCKS_MARKER, function () { return blocks.text; })
      .replace(/[ \t]+\r?\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
    var subject = R.renderTemplate(parts[1], layoutView, false).replace(/\s+/g, " ").trim();
    return {
      campaign: campaign,
      marketing: CAMPAIGNS[campaign].marketing,
      dir: dir,
      locale: ctx.locale,
      htmlLang: ctx.htmlLang,
      subject: subject,
      html: html,
      text: txt,
      blockedDecisions: listBlocked(subject + html + txt)
    };
  }

  return {
    SITE_URL: SITE_URL,
    LOCALES: LOCALES,
    DIRS: DIRS,
    CAMPAIGNS: CAMPAIGNS,
    RULES: RULES,
    MARKET_TIMEZONES: MARKET_TIMEZONES,
    METHODOLOGY_MISSING_DIRS: METHODOLOGY_MISSING_DIRS,
    FORBIDDEN_TERMS: FORBIDDEN_TERMS,
    TOKEN_TTL_DAYS: TOKEN_TTL_DAYS,
    MIN_SECRET_LENGTH: MIN_SECRET_LENGTH,
    BLOCKS_MARKER: BLOCKS_MARKER,
    siteContext: siteContext,
    dirForLanguage: dirForLanguage,
    localClock: localClock,
    parisDate: parisDate,
    factsFromRow: factsFromRow,
    decideCampaign: decideCampaign,
    publicMatch: publicMatch,
    pickFreeMatch: pickFreeMatch,
    weekendMatches: weekendMatches,
    createUnsubscribeToken: createUnsubscribeToken,
    verifyUnsubscribeToken: verifyUnsubscribeToken,
    unsubscribeLinks: unsubscribeLinks,
    listUnsubscribeHeaders: listUnsubscribeHeaders,
    findForbiddenWords: findForbiddenWords,
    renderLifecycleEmail: renderLifecycleEmail,
    withUtm: withUtm,
    parisYesterday: parisYesterday,
    recapFromFile: recapFromFile,
    zeroPrice: zeroPrice
  };
});

return module.exports;
})();
export const BUNDLE = {
  "layout": {
    "html": "{{! Gabarit commun des emails de relance (lib/lifecycle-email.js). Meme charte que emails/templates/* : CSS inline, bloc <style> reserve au mode sombre et au mobile. Le marqueur LIFECYCLE_BLOCKS recoit le corps (textes emails/lifecycle/copy.<locale>.json). Lien de desinscription en 1 clic, mention 18+ et aide du pays dans CHAQUE email. STATUT : REVIEW. }}<!DOCTYPE html>\n<html lang=\"{{htmlLang}}\" xmlns=\"http://www.w3.org/1999/xhtml\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<meta name=\"x-apple-disable-message-reformatting\">\n<meta name=\"format-detection\" content=\"telephone=no, date=no, address=no, email=no\">\n<meta name=\"color-scheme\" content=\"light dark\">\n<meta name=\"supported-color-schemes\" content=\"light dark\">\n<title>{{subject}}</title>\n<style>\n:root { color-scheme: light dark; supported-color-schemes: light dark; }\n@media (prefers-color-scheme: dark) {\n  .bg-page { background-color: #0b1118 !important; }\n  .bg-card { background-color: #131c27 !important; border-color: #263444 !important; }\n  .bg-soft { background-color: #18232f !important; border-color: #2f6f86 !important; }\n  .bg-warn { background-color: #2a2213 !important; border-color: #6b5320 !important; }\n  .tx { color: #e9eef4 !important; }\n  .tx-soft { color: #a9b6c4 !important; }\n  .bd { border-color: #263444 !important; }\n  .lnk { color: #62d6ec !important; }\n}\n[data-ogsc] .bg-page { background-color: #0b1118 !important; }\n[data-ogsc] .bg-card { background-color: #131c27 !important; }\n[data-ogsc] .bg-soft { background-color: #18232f !important; }\n[data-ogsc] .bg-warn { background-color: #2a2213 !important; }\n[data-ogsc] .tx { color: #e9eef4 !important; }\n[data-ogsc] .tx-soft { color: #a9b6c4 !important; }\n[data-ogsc] .lnk { color: #62d6ec !important; }\n@media only screen and (max-width: 620px) {\n  .container { width: 100% !important; }\n  .pad { padding: 20px !important; }\n}\n</style>\n</head>\n<body class=\"bg-page\" style=\"margin:0;padding:0;background-color:#f2f4f7;-webkit-text-size-adjust:100%;\">\n<div style=\"display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:#f2f4f7;\">{{preheader}}</div>\n<table role=\"presentation\" class=\"bg-page\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"width:100%;background-color:#f2f4f7;border-collapse:collapse;\">\n<tr>\n<td align=\"center\" style=\"padding:24px 12px;\">\n<table role=\"presentation\" class=\"container\" width=\"600\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"width:600px;max-width:600px;border-collapse:collapse;\">\n<tr>\n<td class=\"tx\" style=\"padding:4px 4px 16px;font-family:Arial,Helvetica,sans-serif;font-size:20px;line-height:24px;font-weight:bold;letter-spacing:3px;color:#0b1a2a;\">IASHARK</td>\n</tr>\n<tr>\n<td class=\"bg-card pad\" style=\"padding:32px;background-color:#ffffff;border:1px solid #dfe4ea;border-radius:12px;font-family:Arial,Helvetica,sans-serif;\">\n\n<h1 class=\"tx\" style=\"margin:0 0 14px;font-family:Arial,Helvetica,sans-serif;font-size:24px;line-height:31px;font-weight:bold;color:#0b1a2a;\">{{title}}</h1>\n<p class=\"tx\" style=\"margin:0 0 14px;font-size:15px;line-height:24px;color:#1f2d3a;\">{{greeting}}</p>\n<!--LIFECYCLE_BLOCKS-->\n\n<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"width:100%;border-collapse:collapse;margin:10px 0 0;\">\n<tr><td class=\"bg-warn\" style=\"padding:16px 18px;background-color:#fff8eb;border:1px solid #f0d49c;border-radius:8px;font-family:Arial,Helvetica,sans-serif;\">\n<p class=\"tx\" style=\"margin:0 0 8px;font-size:14px;line-height:21px;font-weight:bold;color:#3a2a0c;\">{{rgTitle}}</p>\n<p class=\"tx\" style=\"margin:0 0 8px;font-size:14px;line-height:21px;color:#3a2a0c;\">{{rgBody}}</p>\n<p class=\"tx\" style=\"margin:0;font-size:14px;line-height:21px;color:#3a2a0c;\">{{rgHelp}} <a class=\"lnk\" href=\"{{helplineUrl}}\" target=\"_blank\" style=\"color:#0a6d8f;text-decoration:underline;\">{{helplineUrl}}</a> · <a class=\"lnk\" href=\"{{responsibleUrl}}\" target=\"_blank\" style=\"color:#0a6d8f;text-decoration:underline;\">{{rgMore}}</a></p>\n</td></tr>\n</table>\n\n</td>\n</tr>\n<tr>\n<td class=\"tx-soft\" style=\"padding:18px 8px 6px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:#5d6b79;\">\n{{footerReason}}<br>\n<a class=\"lnk\" href=\"{{unsubscribeUrl}}\" target=\"_blank\" style=\"color:#0a6d8f;text-decoration:underline;font-weight:bold;\">{{unsubscribeLabel}}</a> · <a class=\"lnk\" href=\"{{manageUrl}}\" target=\"_blank\" style=\"color:#0a6d8f;text-decoration:underline;\">{{manageLabel}}</a><br>\n{{senderLabel}}{{sep}}{{companyOperatorName}} · {{companyAddress}}<br>\n<a class=\"lnk\" href=\"{{privacyUrl}}\" target=\"_blank\" style=\"color:#0a6d8f;text-decoration:underline;\">{{privacyLabel}}</a> · <a class=\"lnk\" href=\"{{legalUrl}}\" target=\"_blank\" style=\"color:#0a6d8f;text-decoration:underline;\">{{legalLabel}}</a> · <a class=\"lnk\" href=\"{{homeUrl}}\" target=\"_blank\" style=\"color:#0a6d8f;text-decoration:underline;\">iashark.com</a>\n</td>\n</tr>\n</table>\n</td>\n</tr>\n</table>\n</body>\n</html>\n",
    "text": "Subject: {{subject}}\n{{! Version texte du gabarit commun (emails/lifecycle/layout.html) : meme contenu, rien en moins. sep = separateur \"libelle : valeur\" de la langue. }}IASHARK\n\n{{title}}\n\n{{greeting}}\n\n<!--LIFECYCLE_BLOCKS-->\n\n{{rgTitle}}\n{{rgBody}}\n{{rgHelp}} {{helplineUrl}}\n{{rgMore}}{{sep}}{{responsibleUrl}}\n\n--\n{{footerReason}}\n{{unsubscribeLabel}}{{sep}}{{unsubscribeUrl}}\n{{manageLabel}}{{sep}}{{manageUrl}}\n{{senderLabel}}{{sep}}{{companyOperatorName}} · {{companyAddress}}\n{{privacyLabel}}{{sep}}{{privacyUrl}}\n{{legalLabel}}{{sep}}{{legalUrl}}\n"
  },
  "copy": {
    "fr": {
      "_status": "REVIEW - textes revus le 25/10/2026 (tutoiement comme le site, prix et contenus Pro actuels, pari offert avec le compte gratuit). Aucune promesse de gain, aucune mise, aucun emoji. 27/10/2026 : bienvenue reecrite (ce que le compte donne, match offert, essai avec la date du premier prelevement pour les comptes qui ont accepte nos e-mails), phrase de risque retiree du bloc 18+.",
      "locale": "fr",
      "common": {
        "greeting": "Bonjour,",
        "colon": " : ",
        "kickoff_label": "Coup d'envoi",
        "match_link": "Voir le match",
        "rg_title": "Jeu responsable · 18+",
        "rg_body": "IASHARK publie des analyses de football et ne prend aucun pari. Une chance calculée n'est jamais une certitude. Réservé aux personnes de 18 ans et plus.",
        "rg_help_phone": "Besoin d'aide ? {{helplineName}} : {{helplinePhone}}.",
        "rg_help_nophone": "Besoin d'aide ? {{helplineName}} :",
        "rg_more": "Nos conseils de jeu responsable",
        "footer_reason_marketing": "Tu reçois cet e-mail parce que tu as accepté de recevoir les e-mails d'IASHARK.",
        "footer_reason_welcome": "E-mail envoyé après la création de ton compte IASHARK.",
        "unsubscribe": "Se désinscrire en 1 clic",
        "manage": "Gérer mes e-mails dans Mon compte",
        "privacy": "Confidentialité",
        "legal": "Mentions légales",
        "sender": "Expéditeur"
      },
      "campaigns": {
        "welcome": {
          "subject": "{{#hasFreeMatch}}Bienvenue : ton match offert, {{freeMatchHome}} – {{freeMatchAway}}{{/hasFreeMatch}}{{^hasFreeMatch}}Bienvenue : ton compte IASHARK est prêt{{/hasFreeMatch}}",
          "preheader": "Chaque jour, l'analyse complète d'un match t'est offerte avec ton compte gratuit.",
          "title": "Ton compte gratuit est prêt",
          "blocks": [
            {
              "type": "p",
              "text": "Chaque jour, ton compte gratuit t'ouvre :"
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "l'analyse complète du match offert : le pari retenu, sa chance calculée et pourquoi ;",
                "le Petit combiné du jour, quand nos règles en trouvent un."
              ]
            },
            {
              "type": "list",
              "if": "noTickets",
              "items": [
                "l'analyse complète du match offert : le pari retenu, sa chance calculée et pourquoi."
              ]
            },
            {
              "type": "p",
              "if": "hasFreeMatch",
              "text": "Le match offert :"
            },
            {
              "type": "match",
              "if": "hasFreeMatch"
            },
            {
              "type": "cta",
              "if": "hasFreeMatch",
              "label": "Voir l'analyse offerte",
              "link": "freeMatch"
            },
            {
              "type": "cta",
              "if": "noFreeMatch",
              "label": "Voir les matchs du jour",
              "link": "home"
            },
            {
              "type": "p",
              "if": "noTrialOffer",
              "text": "Les autres matchs du jour s'ouvrent avec Pro : tout est détaillé dans ton compte."
            },
            {
              "type": "link",
              "if": "noTrialOffer",
              "label": "Ouvrir mon compte",
              "link": "account"
            },
            {
              "type": "p",
              "if": "notOptedIn",
              "text": "Tu n'as pas demandé à recevoir nos e-mails : tu ne recevras de notre part que les e-mails liés à ton compte. Tu peux changer d'avis à tout moment dans Mon compte, rubrique Notifications."
            }
          ]
        },
        "free_match": {
          "subject": "Ton match offert : {{freeMatchHome}} – {{freeMatchAway}}",
          "preheader": "Le pari de ce match s'ouvre avec ton compte gratuit.",
          "title": "Ton match offert",
          "blocks": [
            {
              "type": "p",
              "text": "Chaque jour, IASHARK offre le pari d'un match à tous les comptes gratuits. Le voici :"
            },
            {
              "type": "match"
            },
            {
              "type": "p",
              "text": "Connecte-toi sur la page du match : tu vois le pari retenu, sa chance calculée et pourquoi. Tu compares avec la cote de ton opérateur agréé, puis tu décides."
            },
            {
              "type": "cta",
              "label": "Voir le pari offert",
              "link": "freeMatch"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Pour ouvrir tous les autres matchs du jour : Pro, avec {{trialDays}} jours d'essai. Premier prélèvement : {{proPrice}} {{trialDays}} jours après le début de l'essai, puis {{proPrice}} chaque mois, seulement si tu ne résilies pas avant. Carte demandée ; résiliation en ligne depuis Mon compte."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Essayer {{trialDays}} jours : {{zeroPrice}} aujourd'hui",
              "link": "trial"
            }
          ]
        },
        "pro_features": {
          "subject": "Ce que débloque IASHARK Pro",
          "preheader": "Tous les matchs du jour ouverts, et les prix exacts.",
          "title": "Ce que Pro ajoute à ton compte gratuit",
          "blocks": [
            {
              "type": "p",
              "text": "Avec ton compte gratuit, tu as chaque jour le pari d'un match offert. Pro ouvre tous les autres :"
            },
            {
              "type": "list",
              "items": [
                "Tous les matchs du jour : l'analyse, et le pari quand le modèle en retient un, avec sa chance et pourquoi",
                "Le film du match : six quarts d'heure, et les deux équipes comparées",
                "Les scores les plus probables, sur les championnats les mieux mesurés"
              ]
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "Le Grand combiné du jour, la Sélection en or et le buteur du jour"
              ]
            },
            {
              "type": "p",
              "if": "hasProYear",
              "text": "Prix sur la version {{siteVersion}} du site : {{proWeekPrice}} pour 7 jours (paiement unique, sans renouvellement) ou {{proPrice}} par mois, mois résiliable à tout moment depuis Mon compte. Même accès Pro dans les deux cas."
            },
            {
              "type": "p",
              "if": "hasNoProYear",
              "text": "Prix sur la version {{siteVersion}} du site : {{proWeekPrice}} pour 7 jours (paiement unique, sans renouvellement) ou {{proPrice}} par mois, mois résiliable à tout moment depuis Mon compte. Même accès Pro dans les deux cas."
            },
            {
              "type": "p",
              "if": "hasOnlyProMonth",
              "text": "Prix sur la version {{siteVersion}} du site : {{proPrice}} par mois, résiliable à tout moment depuis Mon compte."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Essai de {{trialDays}} jours sur l'abonnement au mois (premier abonnement) : {{zeroPrice}} aujourd'hui. Premier prélèvement : {{proPrice}} {{trialDays}} jours après le début de l'essai, puis {{proPrice}} chaque mois, seulement si tu ne résilies pas avant. Carte demandée ; résiliation en ligne depuis Mon compte."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "Essayer {{trialDays}} jours : {{zeroPrice}} aujourd'hui",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "Voir l'offre Pro",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "Si le compte gratuit te suffit, tu n'as rien à faire."
            }
          ]
        },
        "inactive_7d": {
          "subject": "Les matchs de ce week-end sur IASHARK",
          "preheader": "Les affiches du week-end, et ton match offert chaque jour.",
          "title": "Les matchs de ce week-end",
          "blocks": [
            {
              "type": "p",
              "text": "Voici des affiches de ce week-end sur IASHARK :"
            },
            {
              "type": "matches"
            },
            {
              "type": "p",
              "text": "Chaque jour, le pari d'un match reste offert avec ton compte gratuit."
            },
            {
              "type": "cta",
              "label": "Voir tous les matchs",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Pour ouvrir tous les autres matchs du jour : Pro, avec {{trialDays}} jours d'essai. Premier prélèvement : {{proPrice}} {{trialDays}} jours après le début de l'essai, puis {{proPrice}} chaque mois, seulement si tu ne résilies pas avant. Carte demandée ; résiliation en ligne depuis Mon compte."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Essayer {{trialDays}} jours : {{zeroPrice}} aujourd'hui",
              "link": "trial"
            }
          ]
        },
        "inactive_30d": {
          "subject": "Ton compte IASHARK est toujours actif",
          "preheader": "Chaque jour, le pari d'un match reste offert avec ton compte gratuit.",
          "title": "Ton compte est toujours là",
          "blocks": [
            {
              "type": "p",
              "text": "Tu n'es pas revenu sur IASHARK depuis un moment. Ton compte gratuit est toujours actif, et chaque jour le pari d'un match reste offert."
            },
            {
              "type": "cta",
              "label": "Revenir sur IASHARK",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Pour ouvrir tous les autres matchs du jour : Pro, avec {{trialDays}} jours d'essai. Premier prélèvement : {{proPrice}} {{trialDays}} jours après le début de l'essai, puis {{proPrice}} chaque mois, seulement si tu ne résilies pas avant. Carte demandée ; résiliation en ligne depuis Mon compte."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Essayer {{trialDays}} jours : {{zeroPrice}} aujourd'hui",
              "link": "trial"
            },
            {
              "type": "p",
              "text": "Si ces e-mails ne te servent plus, désinscris-toi en un clic avec le lien en bas de ce message. Sans visite ni ouverture de nos e-mails pendant 60 jours, nous arrêtons de toute façon de t'écrire."
            }
          ]
        },
        "pro_weekly_summary": {
          "subject": "Ton résumé IASHARK : les matchs du week-end",
          "preheader": "Les affiches du week-end, à ouvrir dans ton espace Pro.",
          "title": "Les matchs du week-end",
          "blocks": [
            {
              "type": "p",
              "text": "Voici des affiches de ce week-end. Le pari de chaque match est publié avant le coup d'envoi dans ton espace Pro."
            },
            {
              "type": "matches"
            },
            {
              "type": "cta",
              "label": "Ouvrir mon espace Pro",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "Tu peux désactiver ce résumé dans Mon compte, rubrique Notifications."
            }
          ]
        },
        "results_recap": {
          "subject": "Le bilan d'hier : {{recapWonText}}, {{recapLostText}}",
          "preheader": "Les paris publiés avant les matchs d'hier, gagnés et perdus.",
          "title": "Le bilan d'hier",
          "counts": {
            "won_one": "{n} gagné",
            "won_many": "{n} gagnés",
            "lost_one": "{n} perdu",
            "lost_many": "{n} perdus",
            "void_one": "{n} annulé",
            "void_many": "{n} annulés",
            "pending_one": "{n} en attente de résultat",
            "pending_many": "{n} en attente de résultat"
          },
          "blocks": [
            {
              "type": "p",
              "text": "Hier, {{recapDate}}{{#recapParisTime}} (heure de Paris){{/recapParisTime}}, voici le résultat des paris simples publiés par IASHARK avant le coup d'envoi :"
            },
            {
              "type": "list",
              "if": "noRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}"
              ]
            },
            {
              "type": "list",
              "if": "hasRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}",
                "{{recapVoidText}}"
              ]
            },
            {
              "type": "p",
              "if": "hasRecapPending",
              "text": "Au moment de cet e-mail : {{recapPendingText}}."
            },
            {
              "type": "p",
              "text": "Ton compte gratuit t'ouvre chaque jour le match offert. Les paris de tous les autres matchs du jour s'ouvrent avec Pro."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Essai de {{trialDays}} jours sur l'abonnement au mois : {{zeroPrice}} aujourd'hui. Premier prélèvement : {{proPrice}} {{trialDays}} jours après le début de l'essai, puis {{proPrice}} chaque mois, seulement si tu ne résilies pas avant. Carte demandée ; résiliation en ligne depuis Mon compte."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "Essayer {{trialDays}} jours : {{zeroPrice}} aujourd'hui",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "Voir les matchs du jour",
              "link": "home"
            }
          ]
        }
      }
    },
    "en": {
      "_status": "REVIEW - copy reviewed on 25/10/2026 (current Pro content and prices, free pick with the free account). Used by /en/ (international), /gb/ and /za/. No promise of winnings, no stakes, no emoji. 27/10/2026 : bienvenue reecrite (ce que le compte donne, match offert, essai avec la date du premier prelevement pour les comptes qui ont accepte nos e-mails), phrase de risque retiree du bloc 18+.",
      "locale": "en",
      "common": {
        "greeting": "Hello,",
        "colon": ": ",
        "kickoff_label": "Kick-off",
        "match_link": "View the match",
        "rg_title": "Safer gambling · 18+",
        "rg_body": "IASHARK publishes football analysis and does not take bets. A calculated chance is never a certainty. For people aged 18 and over.",
        "rg_help_phone": "Need help? {{helplineName}}: {{helplinePhone}}.",
        "rg_help_nophone": "Need help? {{helplineName}}:",
        "rg_more": "Our safer gambling advice",
        "footer_reason_marketing": "You are receiving this email because you agreed to receive emails from IASHARK.",
        "footer_reason_welcome": "Sent after you created your IASHARK account.",
        "unsubscribe": "Unsubscribe in one click",
        "manage": "Manage my emails in My account",
        "privacy": "Privacy",
        "legal": "Legal notice",
        "sender": "Sender"
      },
      "campaigns": {
        "welcome": {
          "subject": "{{#hasFreeMatch}}Welcome: your free match, {{freeMatchHome}} – {{freeMatchAway}}{{/hasFreeMatch}}{{^hasFreeMatch}}Welcome: your IASHARK account is ready{{/hasFreeMatch}}",
          "preheader": "Every day, the full analysis of one match is free with your account.",
          "title": "Your free account is ready",
          "blocks": [
            {
              "type": "p",
              "text": "Every day, your free account opens:"
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "the full analysis of the free match: the pick, its calculated chance and why;",
                "the day's Small combo, when our rules find one."
              ]
            },
            {
              "type": "list",
              "if": "noTickets",
              "items": [
                "the full analysis of the free match: the pick, its calculated chance and why."
              ]
            },
            {
              "type": "p",
              "if": "hasFreeMatch",
              "text": "The free match:"
            },
            {
              "type": "match",
              "if": "hasFreeMatch"
            },
            {
              "type": "cta",
              "if": "hasFreeMatch",
              "label": "See the free analysis",
              "link": "freeMatch"
            },
            {
              "type": "cta",
              "if": "noFreeMatch",
              "label": "See today's matches",
              "link": "home"
            },
            {
              "type": "p",
              "if": "noTrialOffer",
              "text": "Every other match of the day opens with Pro: it's all explained in your account."
            },
            {
              "type": "link",
              "if": "noTrialOffer",
              "label": "Open my account",
              "link": "account"
            },
            {
              "type": "p",
              "if": "notOptedIn",
              "text": "You did not ask to receive our emails, so we will only send you emails about your account. You can change your mind at any time in My account, under Notifications."
            }
          ]
        },
        "free_match": {
          "subject": "Your free match: {{freeMatchHome}} – {{freeMatchAway}}",
          "preheader": "The pick for this match opens with your free account.",
          "title": "Your free match",
          "blocks": [
            {
              "type": "p",
              "text": "Every day, IASHARK gives every free account the pick for one match. Here it is:"
            },
            {
              "type": "match"
            },
            {
              "type": "p",
              "text": "Sign in on the match page to see the pick, its calculated chance and why. Compare it with the odds at your licensed bookmaker, then you decide."
            },
            {
              "type": "cta",
              "label": "See the free pick",
              "link": "freeMatch"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "To open every other match of the day: Pro, with a {{trialDays}}-day trial. First charge: {{proPrice}} {{trialDays}} days after the trial starts, then {{proPrice}} every month, only if you don't cancel before then. Card required; cancel online from your account."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Try {{trialDays}} days: {{zeroPrice}} today",
              "link": "trial"
            }
          ]
        },
        "pro_features": {
          "subject": "What IASHARK Pro unlocks",
          "preheader": "Every match of the day open, and the exact prices.",
          "title": "What Pro adds to your free account",
          "blocks": [
            {
              "type": "p",
              "text": "Your free account gives you the pick for one free match every day. Pro opens all the others:"
            },
            {
              "type": "list",
              "items": [
                "Every match of the day: the analysis, and the pick when the model keeps one, with its chance and why",
                "The match timeline: six 15-minute periods, and both teams compared",
                "The most likely scorelines, in the best-measured leagues"
              ]
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "The day's Big combo, the Gold Selection and the scorer of the day"
              ]
            },
            {
              "type": "p",
              "if": "hasProYear",
              "text": "Prices on the {{siteVersion}} version of the site: {{proWeekPrice}} for 7 days (one-time payment, no renewal) or {{proPrice}} per month, the monthly plan can be cancelled at any time from My account. Same Pro access either way."
            },
            {
              "type": "p",
              "if": "hasNoProYear",
              "text": "Prices on the {{siteVersion}} version of the site: {{proWeekPrice}} for 7 days (one-time payment, no renewal) or {{proPrice}} per month, the monthly plan can be cancelled at any time from My account. Same Pro access either way."
            },
            {
              "type": "p",
              "if": "hasOnlyProMonth",
              "text": "Price on the {{siteVersion}} version of the site: {{proPrice}} per month, cancel at any time from My account."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "{{trialDays}}-day trial on the monthly subscription (first subscription): {{zeroPrice}} today. First charge: {{proPrice}} {{trialDays}} days after the trial starts, then {{proPrice}} every month, only if you don't cancel before then. Card required; cancel online from your account."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "Try {{trialDays}} days: {{zeroPrice}} today",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "See the Pro offer",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "If the free account is enough for you, there is nothing to do."
            }
          ]
        },
        "inactive_7d": {
          "subject": "This weekend's matches on IASHARK",
          "preheader": "The weekend's big games, and your free match every day.",
          "title": "This weekend's matches",
          "blocks": [
            {
              "type": "p",
              "text": "Here are some of this weekend's games on IASHARK:"
            },
            {
              "type": "matches"
            },
            {
              "type": "p",
              "text": "Every day, the pick for one match is still free with your free account."
            },
            {
              "type": "cta",
              "label": "See all matches",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "To open every other match of the day: Pro, with a {{trialDays}}-day trial. First charge: {{proPrice}} {{trialDays}} days after the trial starts, then {{proPrice}} every month, only if you don't cancel before then. Card required; cancel online from your account."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Try {{trialDays}} days: {{zeroPrice}} today",
              "link": "trial"
            }
          ]
        },
        "inactive_30d": {
          "subject": "Your IASHARK account is still active",
          "preheader": "Every day, the pick for one match is still free with your free account.",
          "title": "Your account is still here",
          "blocks": [
            {
              "type": "p",
              "text": "You have not been back to IASHARK for a while. Your free account is still active, and every day the pick for one match is still free."
            },
            {
              "type": "cta",
              "label": "Back to IASHARK",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "To open every other match of the day: Pro, with a {{trialDays}}-day trial. First charge: {{proPrice}} {{trialDays}} days after the trial starts, then {{proPrice}} every month, only if you don't cancel before then. Card required; cancel online from your account."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Try {{trialDays}} days: {{zeroPrice}} today",
              "link": "trial"
            },
            {
              "type": "p",
              "text": "If these emails are no longer useful to you, unsubscribe in one click with the link at the bottom of this message. If you neither visit nor open our emails for 60 days, we stop writing to you anyway."
            }
          ]
        },
        "pro_weekly_summary": {
          "subject": "Your IASHARK summary: this weekend's matches",
          "preheader": "The weekend's big games, ready in your Pro space.",
          "title": "This weekend's matches",
          "blocks": [
            {
              "type": "p",
              "text": "Here are some of this weekend's games. The pick for every match is published before kick-off in your Pro space."
            },
            {
              "type": "matches"
            },
            {
              "type": "cta",
              "label": "Open my Pro space",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "You can turn off this summary in My account, under Notifications."
            }
          ]
        },
        "results_recap": {
          "subject": "Yesterday's results: {{recapWonText}}, {{recapLostText}}",
          "preheader": "The picks published before yesterday's matches, won and lost.",
          "title": "Yesterday's results",
          "counts": {
            "won_one": "{n} won",
            "won_many": "{n} won",
            "lost_one": "{n} lost",
            "lost_many": "{n} lost",
            "void_one": "{n} void",
            "void_many": "{n} void",
            "pending_one": "{n} awaiting result",
            "pending_many": "{n} awaiting results"
          },
          "blocks": [
            {
              "type": "p",
              "text": "Yesterday, {{recapDate}}{{#recapParisTime}} (Paris time){{/recapParisTime}}, here is how the single picks IASHARK published before kick-off ended:"
            },
            {
              "type": "list",
              "if": "noRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}"
              ]
            },
            {
              "type": "list",
              "if": "hasRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}",
                "{{recapVoidText}}"
              ]
            },
            {
              "type": "p",
              "if": "hasRecapPending",
              "text": "At the time of this email: {{recapPendingText}}."
            },
            {
              "type": "p",
              "text": "Your free account opens the free match every day. The picks for every other match of the day open with Pro."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "{{trialDays}}-day trial on the monthly subscription: {{zeroPrice}} today. First charge: {{proPrice}} {{trialDays}} days after the trial starts, then {{proPrice}} every month, only if you don't cancel before then. Card required; cancel online from your account."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "Try {{trialDays}} days: {{zeroPrice}} today",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "See today's matches",
              "link": "home"
            }
          ]
        }
      }
    },
    "es": {
      "_status": "REVIEW - textos revisados el 25/10/2026 (contenido Pro y precios actuales, pronóstico gratis con la cuenta gratuita). Sin promesa de ganancias, sin importes de apuesta, sin emoji. 27/10/2026 : bienvenue reecrite (ce que le compte donne, match offert, essai avec la date du premier prelevement pour les comptes qui ont accepte nos e-mails), phrase de risque retiree du bloc 18+.",
      "locale": "es",
      "common": {
        "greeting": "Hola:",
        "colon": ": ",
        "kickoff_label": "Inicio",
        "match_link": "Ver el partido",
        "rg_title": "Juego responsable · 18+",
        "rg_body": "IASHARK publica análisis de fútbol y no acepta apuestas. Una probabilidad calculada nunca es una certeza. Solo para mayores de 18 años.",
        "rg_help_phone": "¿Necesitas ayuda? {{helplineName}}: {{helplinePhone}}.",
        "rg_help_nophone": "¿Necesitas ayuda? {{helplineName}}:",
        "rg_more": "Nuestros consejos de juego responsable",
        "footer_reason_marketing": "Recibes este correo porque aceptaste recibir los correos de IASHARK.",
        "footer_reason_welcome": "Correo enviado tras la creación de tu cuenta IASHARK.",
        "unsubscribe": "Darse de baja con un clic",
        "manage": "Gestionar mis correos en Mi cuenta",
        "privacy": "Privacidad",
        "legal": "Aviso legal",
        "sender": "Remitente"
      },
      "campaigns": {
        "welcome": {
          "subject": "{{#hasFreeMatch}}Bienvenido: tu partido gratis, {{freeMatchHome}} – {{freeMatchAway}}{{/hasFreeMatch}}{{^hasFreeMatch}}Bienvenido: tu cuenta de IASHARK está lista{{/hasFreeMatch}}",
          "preheader": "Cada día, el análisis completo de un partido es gratis con tu cuenta.",
          "title": "Tu cuenta gratuita está lista",
          "blocks": [
            {
              "type": "p",
              "text": "Cada día, tu cuenta gratuita te abre:"
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "el análisis completo del partido gratis: el pronóstico elegido, su probabilidad calculada y el porqué;",
                "la combinada pequeña del día, cuando nuestras reglas encuentran una."
              ]
            },
            {
              "type": "list",
              "if": "noTickets",
              "items": [
                "el análisis completo del partido gratis: el pronóstico elegido, su probabilidad calculada y el porqué."
              ]
            },
            {
              "type": "p",
              "if": "hasFreeMatch",
              "text": "El partido gratis:"
            },
            {
              "type": "match",
              "if": "hasFreeMatch"
            },
            {
              "type": "cta",
              "if": "hasFreeMatch",
              "label": "Ver el análisis gratis",
              "link": "freeMatch"
            },
            {
              "type": "cta",
              "if": "noFreeMatch",
              "label": "Ver los partidos del día",
              "link": "home"
            },
            {
              "type": "p",
              "if": "noTrialOffer",
              "text": "Los demás partidos del día se abren con Pro: lo encontrarás explicado en tu cuenta."
            },
            {
              "type": "link",
              "if": "noTrialOffer",
              "label": "Abrir mi cuenta",
              "link": "account"
            },
            {
              "type": "p",
              "if": "notOptedIn",
              "text": "No pediste recibir nuestros correos: solo te enviaremos los correos relacionados con tu cuenta. Puedes cambiar de opinión en cualquier momento en Mi cuenta, apartado Notificaciones."
            }
          ]
        },
        "free_match": {
          "subject": "Tu partido gratis: {{freeMatchHome}} – {{freeMatchAway}}",
          "preheader": "El pronóstico de este partido se abre con tu cuenta gratuita.",
          "title": "Tu partido gratis",
          "blocks": [
            {
              "type": "p",
              "text": "Cada día, IASHARK regala el pronóstico de un partido a todas las cuentas gratuitas. Aquí lo tienes:"
            },
            {
              "type": "match"
            },
            {
              "type": "p",
              "text": "Inicia sesión en la página del partido: verás el pronóstico elegido, su probabilidad calculada y el porqué. Lo comparas con la cuota de tu operador autorizado y decides."
            },
            {
              "type": "cta",
              "label": "Ver el pronóstico gratis",
              "link": "freeMatch"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Para abrir todos los demás partidos del día: Pro, con {{trialDays}} días de prueba. Primer cobro: {{proPrice}} {{trialDays}} días después del inicio de la prueba, luego {{proPrice}} cada mes, solo si no cancelas antes. Se pide tu tarjeta; cancelación en línea desde tu cuenta."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Prueba {{trialDays}} días: {{zeroPrice}} hoy",
              "link": "trial"
            }
          ]
        },
        "pro_features": {
          "subject": "Lo que desbloquea IASHARK Pro",
          "preheader": "Todos los partidos del día abiertos, y los precios exactos.",
          "title": "Lo que Pro añade a tu cuenta gratuita",
          "blocks": [
            {
              "type": "p",
              "text": "Con tu cuenta gratuita tienes cada día el pronóstico de un partido gratis. Pro abre todos los demás:"
            },
            {
              "type": "list",
              "items": [
                "Todos los partidos del día: el análisis y, cuando el modelo elige una apuesta, la apuesta con su probabilidad y el porqué",
                "La película del partido: seis cuartos de hora, y los dos equipos comparados",
                "Los marcadores más probables, en las ligas mejor medidas"
              ]
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "La combinada grande del día, la Selección de oro y el goleador del día"
              ]
            },
            {
              "type": "p",
              "if": "hasProYear",
              "text": "Precios en la versión {{siteVersion}} del sitio: {{proWeekPrice}} por 7 días (pago único, sin renovación) o {{proPrice}} al mes; el mes se puede cancelar cuando quieras desde Mi cuenta. El mismo acceso Pro en ambos casos."
            },
            {
              "type": "p",
              "if": "hasNoProYear",
              "text": "Precios en la versión {{siteVersion}} del sitio: {{proWeekPrice}} por 7 días (pago único, sin renovación) o {{proPrice}} al mes; el mes se puede cancelar cuando quieras desde Mi cuenta. El mismo acceso Pro en ambos casos."
            },
            {
              "type": "p",
              "if": "hasOnlyProMonth",
              "text": "Precio en la versión {{siteVersion}} del sitio: {{proPrice}} al mes, cancelable en cualquier momento desde Mi cuenta."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Prueba de {{trialDays}} días en la suscripción mensual (primera suscripción): {{zeroPrice}} hoy. Primer cobro: {{proPrice}} {{trialDays}} días después del inicio de la prueba, luego {{proPrice}} cada mes, solo si no cancelas antes. Se pide tu tarjeta; cancelación en línea desde tu cuenta."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "Prueba {{trialDays}} días: {{zeroPrice}} hoy",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "Ver la oferta Pro",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "Si la cuenta gratuita te basta, no tienes que hacer nada."
            }
          ]
        },
        "inactive_7d": {
          "subject": "Los partidos de este fin de semana en IASHARK",
          "preheader": "Los partidos del fin de semana, y tu partido gratis cada día.",
          "title": "Los partidos de este fin de semana",
          "blocks": [
            {
              "type": "p",
              "text": "Estos son algunos partidos de este fin de semana en IASHARK:"
            },
            {
              "type": "matches"
            },
            {
              "type": "p",
              "text": "Cada día, el pronóstico de un partido sigue siendo gratis con tu cuenta gratuita."
            },
            {
              "type": "cta",
              "label": "Ver todos los partidos",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Para abrir todos los demás partidos del día: Pro, con {{trialDays}} días de prueba. Primer cobro: {{proPrice}} {{trialDays}} días después del inicio de la prueba, luego {{proPrice}} cada mes, solo si no cancelas antes. Se pide tu tarjeta; cancelación en línea desde tu cuenta."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Prueba {{trialDays}} días: {{zeroPrice}} hoy",
              "link": "trial"
            }
          ]
        },
        "inactive_30d": {
          "subject": "Tu cuenta IASHARK sigue activa",
          "preheader": "Cada día, el pronóstico de un partido sigue siendo gratis con tu cuenta gratuita.",
          "title": "Tu cuenta sigue aquí",
          "blocks": [
            {
              "type": "p",
              "text": "Hace tiempo que no vuelves a IASHARK. Tu cuenta gratuita sigue activa, y cada día el pronóstico de un partido sigue siendo gratis."
            },
            {
              "type": "cta",
              "label": "Volver a IASHARK",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Para abrir todos los demás partidos del día: Pro, con {{trialDays}} días de prueba. Primer cobro: {{proPrice}} {{trialDays}} días después del inicio de la prueba, luego {{proPrice}} cada mes, solo si no cancelas antes. Se pide tu tarjeta; cancelación en línea desde tu cuenta."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Prueba {{trialDays}} días: {{zeroPrice}} hoy",
              "link": "trial"
            },
            {
              "type": "p",
              "text": "Si estos correos ya no te sirven, date de baja con un clic con el enlace al final de este mensaje. Sin visitas ni aperturas de nuestros correos durante 60 días, dejamos de escribirte de todos modos."
            }
          ]
        },
        "pro_weekly_summary": {
          "subject": "Tu resumen IASHARK: los partidos del fin de semana",
          "preheader": "Los partidos del fin de semana, listos en tu espacio Pro.",
          "title": "Los partidos del fin de semana",
          "blocks": [
            {
              "type": "p",
              "text": "Estos son algunos partidos de este fin de semana. El pronóstico de cada partido se publica antes del inicio en tu espacio Pro."
            },
            {
              "type": "matches"
            },
            {
              "type": "cta",
              "label": "Abrir mi espacio Pro",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "Puedes desactivar este resumen en Mi cuenta, apartado Notificaciones."
            }
          ]
        },
        "results_recap": {
          "subject": "El balance de ayer: {{recapWonText}}, {{recapLostText}}",
          "preheader": "Los pronósticos publicados antes de los partidos de ayer, ganados y perdidos.",
          "title": "El balance de ayer",
          "counts": {
            "won_one": "{n} ganada",
            "won_many": "{n} ganadas",
            "lost_one": "{n} perdida",
            "lost_many": "{n} perdidas",
            "void_one": "{n} anulada",
            "void_many": "{n} anuladas",
            "pending_one": "{n} pendiente de resultado",
            "pending_many": "{n} pendientes de resultado"
          },
          "blocks": [
            {
              "type": "p",
              "text": "Ayer, {{recapDate}}{{#recapParisTime}} (hora de París){{/recapParisTime}}, este es el resultado de los pronósticos simples publicados por IASHARK antes del inicio:"
            },
            {
              "type": "list",
              "if": "noRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}"
              ]
            },
            {
              "type": "list",
              "if": "hasRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}",
                "{{recapVoidText}}"
              ]
            },
            {
              "type": "p",
              "if": "hasRecapPending",
              "text": "En el momento de este correo: {{recapPendingText}}."
            },
            {
              "type": "p",
              "text": "Tu cuenta gratuita te abre cada día el partido gratis. Los pronósticos de todos los demás partidos del día se abren con Pro."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Prueba de {{trialDays}} días en la suscripción mensual: {{zeroPrice}} hoy. Primer cobro: {{proPrice}} {{trialDays}} días después del inicio de la prueba, luego {{proPrice}} cada mes, solo si no cancelas antes. Se pide tu tarjeta; cancelación en línea desde tu cuenta."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "Prueba {{trialDays}} días: {{zeroPrice}} hoy",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "Ver los partidos del día",
              "link": "home"
            }
          ]
        }
      }
    },
    "es-mx": {
      "_status": "REVIEW - textos revisados el 25/10/2026 (contenido Pro y precios actuales, pronóstico gratis con la cuenta gratuita). Versión México. Sin promesa de ganancias, sin montos de apuesta, sin emoji. 27/10/2026 : bienvenue reecrite (ce que le compte donne, match offert, essai avec la date du premier prelevement pour les comptes qui ont accepte nos e-mails), phrase de risque retiree du bloc 18+.",
      "locale": "es-mx",
      "common": {
        "greeting": "Hola:",
        "colon": ": ",
        "kickoff_label": "Inicio",
        "match_link": "Ver el partido",
        "rg_title": "Juego responsable · 18+",
        "rg_body": "IASHARK publica análisis de futbol y no recibe apuestas. Una probabilidad calculada nunca es una certeza. Prohibido para menores de 18 años.",
        "rg_help_phone": "¿Necesitas orientación? {{helplineName}}: {{helplinePhone}}.",
        "rg_help_nophone": "¿Necesitas orientación? {{helplineName}}:",
        "rg_more": "Nuestros consejos de juego responsable",
        "footer_reason_marketing": "Recibes este correo porque aceptaste recibir los correos de IASHARK.",
        "footer_reason_welcome": "Correo enviado después de crear tu cuenta IASHARK.",
        "unsubscribe": "Darte de baja con un clic",
        "manage": "Administrar mis correos en Mi cuenta",
        "privacy": "Aviso de privacidad",
        "legal": "Aviso legal",
        "sender": "Remitente"
      },
      "campaigns": {
        "welcome": {
          "subject": "{{#hasFreeMatch}}Bienvenido: tu partido gratis, {{freeMatchHome}} – {{freeMatchAway}}{{/hasFreeMatch}}{{^hasFreeMatch}}Bienvenido: tu cuenta de IASHARK está lista{{/hasFreeMatch}}",
          "preheader": "Cada día, el análisis completo de un partido es gratis con tu cuenta.",
          "title": "Tu cuenta gratis está lista",
          "blocks": [
            {
              "type": "p",
              "text": "Cada día, tu cuenta gratis te abre:"
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "el análisis completo del partido gratis: el pronóstico elegido, su probabilidad calculada y el porqué;",
                "el parlay chico del día, cuando nuestras reglas encuentran uno."
              ]
            },
            {
              "type": "list",
              "if": "noTickets",
              "items": [
                "el análisis completo del partido gratis: el pronóstico elegido, su probabilidad calculada y el porqué."
              ]
            },
            {
              "type": "p",
              "if": "hasFreeMatch",
              "text": "El partido gratis:"
            },
            {
              "type": "match",
              "if": "hasFreeMatch"
            },
            {
              "type": "cta",
              "if": "hasFreeMatch",
              "label": "Ver el análisis gratis",
              "link": "freeMatch"
            },
            {
              "type": "cta",
              "if": "noFreeMatch",
              "label": "Ver los partidos del día",
              "link": "home"
            },
            {
              "type": "p",
              "if": "noTrialOffer",
              "text": "Los demás partidos del día se abren con Pro: lo encontrarás explicado en tu cuenta."
            },
            {
              "type": "link",
              "if": "noTrialOffer",
              "label": "Abrir mi cuenta",
              "link": "account"
            },
            {
              "type": "p",
              "if": "notOptedIn",
              "text": "No pediste recibir nuestros correos: solo te enviaremos los correos relacionados con tu cuenta. Puedes cambiar de opinión cuando quieras en Mi cuenta, sección Notificaciones."
            }
          ]
        },
        "free_match": {
          "subject": "Tu partido gratis: {{freeMatchHome}} – {{freeMatchAway}}",
          "preheader": "El pronóstico de este partido se abre con tu cuenta gratuita.",
          "title": "Tu partido gratis",
          "blocks": [
            {
              "type": "p",
              "text": "Cada día, IASHARK regala el pronóstico de un partido a todas las cuentas gratuitas. Aquí lo tienes:"
            },
            {
              "type": "match"
            },
            {
              "type": "p",
              "text": "Inicia sesión en la página del partido: verás el pronóstico elegido, su probabilidad calculada y el porqué. Lo comparas con el momio de tu operador autorizado y decides."
            },
            {
              "type": "cta",
              "label": "Ver el pronóstico gratis",
              "link": "freeMatch"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Para abrir todos los demás partidos del día: Pro, con {{trialDays}} días de prueba. Primer cobro: {{proPrice}} {{trialDays}} días después del inicio de la prueba, luego {{proPrice}} cada mes, solo si no cancelas antes. Se pide tu tarjeta; cancelación en línea desde tu cuenta."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Prueba {{trialDays}} días: {{zeroPrice}} hoy",
              "link": "trial"
            }
          ]
        },
        "pro_features": {
          "subject": "Lo que desbloquea IASHARK Pro",
          "preheader": "Todos los partidos del día abiertos, y los precios exactos.",
          "title": "Lo que Pro añade a tu cuenta gratuita",
          "blocks": [
            {
              "type": "p",
              "text": "Con tu cuenta gratuita tienes cada día el pronóstico de un partido gratis. Pro abre todos los demás:"
            },
            {
              "type": "list",
              "items": [
                "Todos los partidos del día: el análisis y, cuando el modelo elige una apuesta, la apuesta con su probabilidad y el porqué",
                "La película del partido: seis cuartos de hora, y los dos equipos comparados",
                "Los marcadores más probables, en las ligas mejor medidas"
              ]
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "El parlay grande del día, la Selección de oro y el goleador del día"
              ]
            },
            {
              "type": "p",
              "if": "hasProYear",
              "text": "Precios en la versión {{siteVersion}} del sitio: {{proWeekPrice}} por 7 días (pago único, sin renovación) o {{proPrice}} al mes; el mes se puede cancelar cuando quieras desde Mi cuenta. El mismo acceso Pro en ambos casos."
            },
            {
              "type": "p",
              "if": "hasNoProYear",
              "text": "Precios en la versión {{siteVersion}} del sitio: {{proWeekPrice}} por 7 días (pago único, sin renovación) o {{proPrice}} al mes; el mes se puede cancelar cuando quieras desde Mi cuenta. El mismo acceso Pro en ambos casos."
            },
            {
              "type": "p",
              "if": "hasOnlyProMonth",
              "text": "Precio en la versión {{siteVersion}} del sitio: {{proPrice}} al mes; puedes cancelar cuando quieras desde Mi cuenta."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Prueba de {{trialDays}} días en la suscripción mensual (primera suscripción): {{zeroPrice}} hoy. Primer cobro: {{proPrice}} {{trialDays}} días después del inicio de la prueba, luego {{proPrice}} cada mes, solo si no cancelas antes. Se pide tu tarjeta; cancelación en línea desde tu cuenta."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "Prueba {{trialDays}} días: {{zeroPrice}} hoy",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "Ver la oferta Pro",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "Si la cuenta gratuita te basta, no tienes que hacer nada."
            }
          ]
        },
        "inactive_7d": {
          "subject": "Los partidos de este fin de semana en IASHARK",
          "preheader": "Los partidos del fin de semana, y tu partido gratis cada día.",
          "title": "Los partidos de este fin de semana",
          "blocks": [
            {
              "type": "p",
              "text": "Estos son algunos partidos de este fin de semana en IASHARK:"
            },
            {
              "type": "matches"
            },
            {
              "type": "p",
              "text": "Cada día, el pronóstico de un partido sigue siendo gratis con tu cuenta gratuita."
            },
            {
              "type": "cta",
              "label": "Ver todos los partidos",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Para abrir todos los demás partidos del día: Pro, con {{trialDays}} días de prueba. Primer cobro: {{proPrice}} {{trialDays}} días después del inicio de la prueba, luego {{proPrice}} cada mes, solo si no cancelas antes. Se pide tu tarjeta; cancelación en línea desde tu cuenta."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Prueba {{trialDays}} días: {{zeroPrice}} hoy",
              "link": "trial"
            }
          ]
        },
        "inactive_30d": {
          "subject": "Tu cuenta IASHARK sigue activa",
          "preheader": "Cada día, el pronóstico de un partido sigue siendo gratis con tu cuenta gratuita.",
          "title": "Tu cuenta sigue aquí",
          "blocks": [
            {
              "type": "p",
              "text": "Hace tiempo que no vuelves a IASHARK. Tu cuenta gratuita sigue activa, y cada día el pronóstico de un partido sigue siendo gratis."
            },
            {
              "type": "cta",
              "label": "Volver a IASHARK",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Para abrir todos los demás partidos del día: Pro, con {{trialDays}} días de prueba. Primer cobro: {{proPrice}} {{trialDays}} días después del inicio de la prueba, luego {{proPrice}} cada mes, solo si no cancelas antes. Se pide tu tarjeta; cancelación en línea desde tu cuenta."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Prueba {{trialDays}} días: {{zeroPrice}} hoy",
              "link": "trial"
            },
            {
              "type": "p",
              "text": "Si estos correos ya no te sirven, date de baja con un clic con el enlace al final de este mensaje. Sin visitas ni aperturas de nuestros correos durante 60 días, dejamos de escribirte de todas formas."
            }
          ]
        },
        "pro_weekly_summary": {
          "subject": "Tu resumen IASHARK: los partidos del fin de semana",
          "preheader": "Los partidos del fin de semana, listos en tu espacio Pro.",
          "title": "Los partidos del fin de semana",
          "blocks": [
            {
              "type": "p",
              "text": "Estos son algunos partidos de este fin de semana. El pronóstico de cada partido se publica antes del inicio en tu espacio Pro."
            },
            {
              "type": "matches"
            },
            {
              "type": "cta",
              "label": "Abrir mi espacio Pro",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "Puedes desactivar este resumen en Mi cuenta, sección Notificaciones."
            }
          ]
        },
        "results_recap": {
          "subject": "El balance de ayer: {{recapWonText}}, {{recapLostText}}",
          "preheader": "Los pronósticos publicados antes de los partidos de ayer, ganados y perdidos.",
          "title": "El balance de ayer",
          "counts": {
            "won_one": "{n} ganada",
            "won_many": "{n} ganadas",
            "lost_one": "{n} perdida",
            "lost_many": "{n} perdidas",
            "void_one": "{n} anulada",
            "void_many": "{n} anuladas",
            "pending_one": "{n} pendiente de resultado",
            "pending_many": "{n} pendientes de resultado"
          },
          "blocks": [
            {
              "type": "p",
              "text": "Ayer, {{recapDate}}{{#recapParisTime}} (hora de París){{/recapParisTime}}, este es el resultado de los pronósticos simples publicados por IASHARK antes del silbatazo inicial:"
            },
            {
              "type": "list",
              "if": "noRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}"
              ]
            },
            {
              "type": "list",
              "if": "hasRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}",
                "{{recapVoidText}}"
              ]
            },
            {
              "type": "p",
              "if": "hasRecapPending",
              "text": "Al momento de este correo: {{recapPendingText}}."
            },
            {
              "type": "p",
              "text": "Tu cuenta gratis te abre cada día el partido gratis. Los pronósticos de todos los demás partidos del día se abren con Pro."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Prueba de {{trialDays}} días en la suscripción mensual: {{zeroPrice}} hoy. Primer cobro: {{proPrice}} {{trialDays}} días después del inicio de la prueba, luego {{proPrice}} cada mes, solo si no cancelas antes. Se pide tu tarjeta; cancelación en línea desde tu cuenta."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "Prueba {{trialDays}} días: {{zeroPrice}} hoy",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "Ver los partidos del día",
              "link": "home"
            }
          ]
        }
      }
    },
    "de": {
      "_status": "REVIEW - Texte überarbeitet am 25/10/2026 (aktuelle Pro-Inhalte und Preise, Gratis-Tipp mit kostenlosem Konto). Kein Gewinnversprechen, keine Einsätze, keine Emojis. 27/10/2026 : bienvenue reecrite (ce que le compte donne, match offert, essai avec la date du premier prelevement pour les comptes qui ont accepte nos e-mails), phrase de risque retiree du bloc 18+.",
      "locale": "de",
      "common": {
        "greeting": "Hallo,",
        "colon": ": ",
        "kickoff_label": "Anstoß",
        "match_link": "Zum Spiel",
        "rg_title": "Verantwortungsvolles Spielen · 18+",
        "rg_body": "IASHARK veröffentlicht Fußballanalysen und nimmt keine Wetten an. Eine berechnete Chance ist nie eine Gewissheit. Nur für Personen ab 18 Jahren.",
        "rg_help_phone": "Brauchst du Hilfe? {{helplineName}}: {{helplinePhone}}.",
        "rg_help_nophone": "Brauchst du Hilfe? {{helplineName}}:",
        "rg_more": "Unsere Hinweise zum verantwortungsvollen Spielen",
        "footer_reason_marketing": "Du erhältst diese E-Mail, weil du zugestimmt hast, E-Mails von IASHARK zu erhalten.",
        "footer_reason_welcome": "Gesendet nach der Erstellung deines IASHARK-Kontos.",
        "unsubscribe": "Mit einem Klick abmelden",
        "manage": "E-Mails in Mein Konto verwalten",
        "privacy": "Datenschutz",
        "legal": "Impressum",
        "sender": "Absender"
      },
      "campaigns": {
        "welcome": {
          "subject": "{{#hasFreeMatch}}Willkommen: dein Gratisspiel, {{freeMatchHome}} – {{freeMatchAway}}{{/hasFreeMatch}}{{^hasFreeMatch}}Willkommen: dein IASHARK-Konto ist bereit{{/hasFreeMatch}}",
          "preheader": "Jeden Tag ist die vollständige Analyse eines Spiels mit deinem Konto gratis.",
          "title": "Dein kostenloses Konto ist bereit",
          "blocks": [
            {
              "type": "p",
              "text": "Jeden Tag öffnet dir dein kostenloses Konto:"
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "die vollständige Analyse des Gratisspiels: der gewählte Tipp, seine berechnete Chance und die Begründung;",
                "die kleine Kombi des Tages, wenn unsere Regeln eine finden."
              ]
            },
            {
              "type": "list",
              "if": "noTickets",
              "items": [
                "die vollständige Analyse des Gratisspiels: der gewählte Tipp, seine berechnete Chance und die Begründung."
              ]
            },
            {
              "type": "p",
              "if": "hasFreeMatch",
              "text": "Das Gratisspiel:"
            },
            {
              "type": "match",
              "if": "hasFreeMatch"
            },
            {
              "type": "cta",
              "if": "hasFreeMatch",
              "label": "Gratis-Analyse ansehen",
              "link": "freeMatch"
            },
            {
              "type": "cta",
              "if": "noFreeMatch",
              "label": "Spiele des Tages ansehen",
              "link": "home"
            },
            {
              "type": "p",
              "if": "noTrialOffer",
              "text": "Alle anderen Spiele des Tages öffnen sich mit Pro: Alles steht in deinem Konto."
            },
            {
              "type": "link",
              "if": "noTrialOffer",
              "label": "Mein Konto öffnen",
              "link": "account"
            },
            {
              "type": "p",
              "if": "notOptedIn",
              "text": "Du hast keine E-Mails von uns angefordert: Wir senden dir nur E-Mails zu deinem Konto. Du kannst deine Wahl jederzeit in Mein Konto unter Benachrichtigungen ändern."
            }
          ]
        },
        "free_match": {
          "subject": "Dein Gratis-Spiel: {{freeMatchHome}} – {{freeMatchAway}}",
          "preheader": "Der Tipp zu diesem Spiel öffnet sich mit deinem kostenlosen Konto.",
          "title": "Dein Gratis-Spiel",
          "blocks": [
            {
              "type": "p",
              "text": "Jeden Tag schenkt IASHARK allen kostenlosen Konten den Tipp zu einem Spiel. Hier ist er:"
            },
            {
              "type": "match"
            },
            {
              "type": "p",
              "text": "Melde dich auf der Spielseite an: Du siehst den gewählten Tipp, seine berechnete Chance und die Begründung. Du vergleichst mit der Quote deines zugelassenen Anbieters und entscheidest."
            },
            {
              "type": "cta",
              "label": "Zum Gratis-Tipp",
              "link": "freeMatch"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Alle anderen Spiele des Tages öffnen sich mit Pro, mit {{trialDays}} Tagen Testphase. Erste Abbuchung: {{proPrice}} {{trialDays}} Tage nach Beginn der Testphase, danach {{proPrice}} jeden Monat, nur wenn du nicht vorher kündigst. Karte erforderlich; online in deinem Konto kündbar."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "{{trialDays}} Tage testen: heute {{zeroPrice}}",
              "link": "trial"
            }
          ]
        },
        "pro_features": {
          "subject": "Was IASHARK Pro freischaltet",
          "preheader": "Alle Spiele des Tages offen, und die genauen Preise.",
          "title": "Was Pro deinem kostenlosen Konto hinzufügt",
          "blocks": [
            {
              "type": "p",
              "text": "Mit deinem kostenlosen Konto hast du jeden Tag den Tipp zu einem Gratis-Spiel. Pro öffnet alle anderen:"
            },
            {
              "type": "list",
              "items": [
                "Alle Spiele des Tages: die Analyse und, wenn das Modell einen Tipp wählt, der Tipp mit Chance und Begründung",
                "Der Spielfilm: sechs Viertelstunden, und beide Mannschaften im Vergleich",
                "Die wahrscheinlichsten Ergebnisse, in den am besten gemessenen Ligen"
              ]
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "Die große Kombi des Tages, die Gold-Auswahl und der Torschütze des Tages"
              ]
            },
            {
              "type": "p",
              "if": "hasProYear",
              "text": "Preise auf der Version {{siteVersion}} der Website: {{proWeekPrice}} für 7 Tage (Einmalzahlung, keine Verlängerung) oder {{proPrice}} pro Monat; der Monat ist jederzeit in Mein Konto kündbar. In beiden Fällen derselbe Pro-Zugang."
            },
            {
              "type": "p",
              "if": "hasNoProYear",
              "text": "Preise auf der Version {{siteVersion}} der Website: {{proWeekPrice}} für 7 Tage (Einmalzahlung, keine Verlängerung) oder {{proPrice}} pro Monat; der Monat ist jederzeit in Mein Konto kündbar. In beiden Fällen derselbe Pro-Zugang."
            },
            {
              "type": "p",
              "if": "hasOnlyProMonth",
              "text": "Preis auf der Version {{siteVersion}} der Website: {{proPrice}} pro Monat, jederzeit in Mein Konto kündbar."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "{{trialDays}} Tage Testphase beim Monatsabo (erstes Abo): heute {{zeroPrice}}. Erste Abbuchung: {{proPrice}} {{trialDays}} Tage nach Beginn der Testphase, danach {{proPrice}} jeden Monat, nur wenn du nicht vorher kündigst. Karte erforderlich; online in deinem Konto kündbar."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "{{trialDays}} Tage testen: heute {{zeroPrice}}",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "Pro-Angebot ansehen",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "Wenn dir das kostenlose Konto reicht, musst du nichts tun."
            }
          ]
        },
        "inactive_7d": {
          "subject": "Die Spiele dieses Wochenendes auf IASHARK",
          "preheader": "Die Spiele des Wochenendes, und jeden Tag dein Gratis-Spiel.",
          "title": "Die Spiele dieses Wochenendes",
          "blocks": [
            {
              "type": "p",
              "text": "Hier einige Spiele dieses Wochenendes auf IASHARK:"
            },
            {
              "type": "matches"
            },
            {
              "type": "p",
              "text": "Jeden Tag bleibt der Tipp zu einem Spiel mit deinem kostenlosen Konto gratis."
            },
            {
              "type": "cta",
              "label": "Alle Spiele ansehen",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Alle anderen Spiele des Tages öffnen sich mit Pro, mit {{trialDays}} Tagen Testphase. Erste Abbuchung: {{proPrice}} {{trialDays}} Tage nach Beginn der Testphase, danach {{proPrice}} jeden Monat, nur wenn du nicht vorher kündigst. Karte erforderlich; online in deinem Konto kündbar."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "{{trialDays}} Tage testen: heute {{zeroPrice}}",
              "link": "trial"
            }
          ]
        },
        "inactive_30d": {
          "subject": "Dein IASHARK-Konto ist weiterhin aktiv",
          "preheader": "Jeden Tag bleibt der Tipp zu einem Spiel mit deinem kostenlosen Konto gratis.",
          "title": "Dein Konto ist noch da",
          "blocks": [
            {
              "type": "p",
              "text": "Du warst eine Weile nicht mehr auf IASHARK. Dein kostenloses Konto ist weiterhin aktiv, und jeden Tag bleibt der Tipp zu einem Spiel gratis."
            },
            {
              "type": "cta",
              "label": "Zurück zu IASHARK",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Alle anderen Spiele des Tages öffnen sich mit Pro, mit {{trialDays}} Tagen Testphase. Erste Abbuchung: {{proPrice}} {{trialDays}} Tage nach Beginn der Testphase, danach {{proPrice}} jeden Monat, nur wenn du nicht vorher kündigst. Karte erforderlich; online in deinem Konto kündbar."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "{{trialDays}} Tage testen: heute {{zeroPrice}}",
              "link": "trial"
            },
            {
              "type": "p",
              "text": "Wenn dir diese E-Mails nichts mehr bringen, melde dich mit dem Link unten in dieser Nachricht mit einem Klick ab. Ohne Besuch und ohne Öffnen unserer E-Mails während 60 Tagen schreiben wir dir ohnehin nicht mehr."
            }
          ]
        },
        "pro_weekly_summary": {
          "subject": "Deine IASHARK-Übersicht: die Spiele des Wochenendes",
          "preheader": "Die Spiele des Wochenendes, bereit in deinem Pro-Bereich.",
          "title": "Die Spiele des Wochenendes",
          "blocks": [
            {
              "type": "p",
              "text": "Hier einige Spiele dieses Wochenendes. Der Tipp zu jedem Spiel wird vor dem Anstoß in deinem Pro-Bereich veröffentlicht."
            },
            {
              "type": "matches"
            },
            {
              "type": "cta",
              "label": "Meinen Pro-Bereich öffnen",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "Du kannst diese Übersicht in Mein Konto unter Benachrichtigungen abschalten."
            }
          ]
        },
        "results_recap": {
          "subject": "Die Bilanz von gestern: {{recapWonText}}, {{recapLostText}}",
          "preheader": "Die vor den Spielen von gestern veröffentlichten Tipps, gewonnen und verloren.",
          "title": "Die Bilanz von gestern",
          "counts": {
            "won_one": "{n} gewonnen",
            "won_many": "{n} gewonnen",
            "lost_one": "{n} verloren",
            "lost_many": "{n} verloren",
            "void_one": "{n} annulliert",
            "void_many": "{n} annulliert",
            "pending_one": "{n} noch ohne Ergebnis",
            "pending_many": "{n} noch ohne Ergebnis"
          },
          "blocks": [
            {
              "type": "p",
              "text": "Gestern, {{recapDate}}{{#recapParisTime}} (Pariser Zeit){{/recapParisTime}}, so sind die Einzeltipps ausgegangen, die IASHARK vor dem Anpfiff veröffentlicht hat:"
            },
            {
              "type": "list",
              "if": "noRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}"
              ]
            },
            {
              "type": "list",
              "if": "hasRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}",
                "{{recapVoidText}}"
              ]
            },
            {
              "type": "p",
              "if": "hasRecapPending",
              "text": "Zum Zeitpunkt dieser E-Mail: {{recapPendingText}}."
            },
            {
              "type": "p",
              "text": "Dein kostenloses Konto öffnet dir jeden Tag das Gratisspiel. Die Tipps zu allen anderen Spielen des Tages öffnen sich mit Pro."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "{{trialDays}} Tage Testphase beim Monatsabo: heute {{zeroPrice}}. Erste Abbuchung: {{proPrice}} {{trialDays}} Tage nach Beginn der Testphase, danach {{proPrice}} jeden Monat, nur wenn du nicht vorher kündigst. Karte erforderlich; online in deinem Konto kündbar."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "{{trialDays}} Tage testen: heute {{zeroPrice}}",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "Spiele des Tages ansehen",
              "link": "home"
            }
          ]
        }
      }
    },
    "it": {
      "_status": "REVIEW - testi rivisti il 25/10/2026 (contenuti Pro e prezzi attuali, pronostico gratuito con l'account gratuito). Nessuna promessa di vincita, nessuna puntata, nessuna emoji. 27/10/2026 : bienvenue reecrite (ce que le compte donne, match offert, essai avec la date du premier prelevement pour les comptes qui ont accepte nos e-mails), phrase de risque retiree du bloc 18+.",
      "locale": "it",
      "common": {
        "greeting": "Ciao,",
        "colon": ": ",
        "kickoff_label": "Calcio d'inizio",
        "match_link": "Vedi la partita",
        "rg_title": "Gioco responsabile · 18+",
        "rg_body": "IASHARK pubblica analisi di calcio e non accetta scommesse. Una probabilità calcolata non è mai una certezza. Riservato ai maggiori di 18 anni.",
        "rg_help_phone": "Hai bisogno di aiuto? {{helplineName}}: {{helplinePhone}}.",
        "rg_help_nophone": "Hai bisogno di aiuto? {{helplineName}}:",
        "rg_more": "I nostri consigli sul gioco responsabile",
        "footer_reason_marketing": "Ricevi questa email perché hai accettato di ricevere le email di IASHARK.",
        "footer_reason_welcome": "Email inviata dopo la creazione del tuo account IASHARK.",
        "unsubscribe": "Annulla l'iscrizione con un clic",
        "manage": "Gestisci le email in Il mio account",
        "privacy": "Privacy",
        "legal": "Note legali",
        "sender": "Mittente"
      },
      "campaigns": {
        "welcome": {
          "subject": "{{#hasFreeMatch}}Benvenuto: la tua partita gratuita, {{freeMatchHome}} – {{freeMatchAway}}{{/hasFreeMatch}}{{^hasFreeMatch}}Benvenuto: il tuo account IASHARK è pronto{{/hasFreeMatch}}",
          "preheader": "Ogni giorno, l'analisi completa di una partita è gratuita con il tuo account.",
          "title": "Il tuo account gratuito è pronto",
          "blocks": [
            {
              "type": "p",
              "text": "Ogni giorno, il tuo account gratuito ti apre:"
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "l'analisi completa della partita gratuita: il pronostico scelto, la sua probabilità calcolata e il perché;",
                "la multipla piccola del giorno, quando le nostre regole ne trovano una."
              ]
            },
            {
              "type": "list",
              "if": "noTickets",
              "items": [
                "l'analisi completa della partita gratuita: il pronostico scelto, la sua probabilità calcolata e il perché."
              ]
            },
            {
              "type": "p",
              "if": "hasFreeMatch",
              "text": "La partita gratuita:"
            },
            {
              "type": "match",
              "if": "hasFreeMatch"
            },
            {
              "type": "cta",
              "if": "hasFreeMatch",
              "label": "Vedi l'analisi gratuita",
              "link": "freeMatch"
            },
            {
              "type": "cta",
              "if": "noFreeMatch",
              "label": "Vedi le partite del giorno",
              "link": "home"
            },
            {
              "type": "p",
              "if": "noTrialOffer",
              "text": "Le altre partite del giorno si aprono con Pro: è tutto spiegato nel tuo account."
            },
            {
              "type": "link",
              "if": "noTrialOffer",
              "label": "Apri il mio account",
              "link": "account"
            },
            {
              "type": "p",
              "if": "notOptedIn",
              "text": "Non hai chiesto di ricevere le nostre email: ti invieremo solo le email relative al tuo account. Puoi cambiare idea in qualsiasi momento in Il mio account, sezione Notifiche."
            }
          ]
        },
        "free_match": {
          "subject": "La tua partita gratuita: {{freeMatchHome}} – {{freeMatchAway}}",
          "preheader": "Il pronostico di questa partita si apre con il tuo account gratuito.",
          "title": "La tua partita gratuita",
          "blocks": [
            {
              "type": "p",
              "text": "Ogni giorno, IASHARK regala il pronostico di una partita a tutti gli account gratuiti. Eccolo:"
            },
            {
              "type": "match"
            },
            {
              "type": "p",
              "text": "Accedi dalla pagina della partita: vedi il pronostico scelto, la sua probabilità calcolata e il perché. Lo confronti con la quota del tuo operatore autorizzato e decidi."
            },
            {
              "type": "cta",
              "label": "Vedi il pronostico gratuito",
              "link": "freeMatch"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Per aprire tutte le altre partite del giorno: Pro, con {{trialDays}} giorni di prova. Primo addebito: {{proPrice}} {{trialDays}} giorni dopo l'inizio della prova, poi {{proPrice}} ogni mese, solo se non disdici prima. Carta richiesta; disdetta online dal tuo account."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Prova {{trialDays}} giorni: {{zeroPrice}} oggi",
              "link": "trial"
            }
          ]
        },
        "pro_features": {
          "subject": "Cosa sblocca IASHARK Pro",
          "preheader": "Tutte le partite del giorno aperte, e i prezzi esatti.",
          "title": "Cosa aggiunge Pro al tuo account gratuito",
          "blocks": [
            {
              "type": "p",
              "text": "Con il tuo account gratuito hai ogni giorno il pronostico di una partita gratis. Pro apre tutte le altre:"
            },
            {
              "type": "list",
              "items": [
                "Tutte le partite del giorno: l'analisi e, quando il modello sceglie una scommessa, la scommessa con probabilità e motivo",
                "Il film della partita: sei quarti d'ora, e le due squadre a confronto",
                "I risultati più probabili, nei campionati misurati meglio"
              ]
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "La multipla grande del giorno, la Selezione d'oro e il marcatore del giorno"
              ]
            },
            {
              "type": "p",
              "if": "hasProYear",
              "text": "Prezzi sulla versione {{siteVersion}} del sito: {{proWeekPrice}} per 7 giorni (pagamento unico, senza rinnovo) o {{proPrice}} al mese; il mese è disdicibile in qualsiasi momento da Il mio account. Lo stesso accesso Pro in entrambi i casi."
            },
            {
              "type": "p",
              "if": "hasNoProYear",
              "text": "Prezzi sulla versione {{siteVersion}} del sito: {{proWeekPrice}} per 7 giorni (pagamento unico, senza rinnovo) o {{proPrice}} al mese; il mese è disdicibile in qualsiasi momento da Il mio account. Lo stesso accesso Pro in entrambi i casi."
            },
            {
              "type": "p",
              "if": "hasOnlyProMonth",
              "text": "Prezzo sulla versione {{siteVersion}} del sito: {{proPrice}} al mese, disdicibile in qualsiasi momento da Il mio account."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Prova di {{trialDays}} giorni sull'abbonamento mensile (primo abbonamento): {{zeroPrice}} oggi. Primo addebito: {{proPrice}} {{trialDays}} giorni dopo l'inizio della prova, poi {{proPrice}} ogni mese, solo se non disdici prima. Carta richiesta; disdetta online dal tuo account."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "Prova {{trialDays}} giorni: {{zeroPrice}} oggi",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "Vedi l'offerta Pro",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "Se l'account gratuito ti basta, non devi fare nulla."
            }
          ]
        },
        "inactive_7d": {
          "subject": "Le partite di questo weekend su IASHARK",
          "preheader": "Le partite del weekend, e la tua partita gratuita ogni giorno.",
          "title": "Le partite di questo weekend",
          "blocks": [
            {
              "type": "p",
              "text": "Ecco alcune partite di questo weekend su IASHARK:"
            },
            {
              "type": "matches"
            },
            {
              "type": "p",
              "text": "Ogni giorno, il pronostico di una partita resta gratuito con il tuo account gratuito."
            },
            {
              "type": "cta",
              "label": "Vedi tutte le partite",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Per aprire tutte le altre partite del giorno: Pro, con {{trialDays}} giorni di prova. Primo addebito: {{proPrice}} {{trialDays}} giorni dopo l'inizio della prova, poi {{proPrice}} ogni mese, solo se non disdici prima. Carta richiesta; disdetta online dal tuo account."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Prova {{trialDays}} giorni: {{zeroPrice}} oggi",
              "link": "trial"
            }
          ]
        },
        "inactive_30d": {
          "subject": "Il tuo account IASHARK è ancora attivo",
          "preheader": "Ogni giorno, il pronostico di una partita resta gratuito con il tuo account gratuito.",
          "title": "Il tuo account è ancora qui",
          "blocks": [
            {
              "type": "p",
              "text": "Non torni su IASHARK da un po'. Il tuo account gratuito è ancora attivo, e ogni giorno il pronostico di una partita resta gratuito."
            },
            {
              "type": "cta",
              "label": "Torna su IASHARK",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Per aprire tutte le altre partite del giorno: Pro, con {{trialDays}} giorni di prova. Primo addebito: {{proPrice}} {{trialDays}} giorni dopo l'inizio della prova, poi {{proPrice}} ogni mese, solo se non disdici prima. Carta richiesta; disdetta online dal tuo account."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Prova {{trialDays}} giorni: {{zeroPrice}} oggi",
              "link": "trial"
            },
            {
              "type": "p",
              "text": "Se queste email non ti servono più, annulla l'iscrizione con un clic dal link in fondo a questo messaggio. Senza visite né aperture delle nostre email per 60 giorni, smettiamo comunque di scriverti."
            }
          ]
        },
        "pro_weekly_summary": {
          "subject": "Il tuo riepilogo IASHARK: le partite del weekend",
          "preheader": "Le partite del weekend, pronte nel tuo spazio Pro.",
          "title": "Le partite del weekend",
          "blocks": [
            {
              "type": "p",
              "text": "Ecco alcune partite di questo weekend. Il pronostico di ogni partita è pubblicato prima del calcio d'inizio nel tuo spazio Pro."
            },
            {
              "type": "matches"
            },
            {
              "type": "cta",
              "label": "Apri il mio spazio Pro",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "Puoi disattivare questo riepilogo in Il mio account, sezione Notifiche."
            }
          ]
        },
        "results_recap": {
          "subject": "Il bilancio di ieri: {{recapWonText}}, {{recapLostText}}",
          "preheader": "I pronostici pubblicati prima delle partite di ieri, vinti e persi.",
          "title": "Il bilancio di ieri",
          "counts": {
            "won_one": "{n} vinta",
            "won_many": "{n} vinte",
            "lost_one": "{n} persa",
            "lost_many": "{n} perse",
            "void_one": "{n} annullata",
            "void_many": "{n} annullate",
            "pending_one": "{n} in attesa di risultato",
            "pending_many": "{n} in attesa di risultato"
          },
          "blocks": [
            {
              "type": "p",
              "text": "Ieri, {{recapDate}}{{#recapParisTime}} (ora di Parigi){{/recapParisTime}}, ecco come sono andati i pronostici singoli pubblicati da IASHARK prima del calcio d'inizio:"
            },
            {
              "type": "list",
              "if": "noRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}"
              ]
            },
            {
              "type": "list",
              "if": "hasRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}",
                "{{recapVoidText}}"
              ]
            },
            {
              "type": "p",
              "if": "hasRecapPending",
              "text": "Al momento di questa email: {{recapPendingText}}."
            },
            {
              "type": "p",
              "text": "Il tuo account gratuito ti apre ogni giorno la partita gratuita. I pronostici di tutte le altre partite del giorno si aprono con Pro."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Prova di {{trialDays}} giorni sull'abbonamento mensile: {{zeroPrice}} oggi. Primo addebito: {{proPrice}} {{trialDays}} giorni dopo l'inizio della prova, poi {{proPrice}} ogni mese, solo se non disdici prima. Carta richiesta; disdetta online dal tuo account."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "Prova {{trialDays}} giorni: {{zeroPrice}} oggi",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "Vedi le partite del giorno",
              "link": "home"
            }
          ]
        }
      }
    },
    "pt": {
      "_status": "REVIEW - textos revistos a 25/10/2026 (conteúdos Pro e preços atuais, palpite grátis com a conta gratuita). Sem promessa de ganhos, sem montantes de aposta, sem emoji. 27/10/2026 : bienvenue reecrite (ce que le compte donne, match offert, essai avec la date du premier prelevement pour les comptes qui ont accepte nos e-mails), phrase de risque retiree du bloc 18+.",
      "locale": "pt",
      "common": {
        "greeting": "Olá,",
        "colon": ": ",
        "kickoff_label": "Início do jogo",
        "match_link": "Ver o jogo",
        "rg_title": "Jogo responsável · 18+",
        "rg_body": "O IASHARK publica análises de futebol e não aceita apostas. Uma probabilidade calculada nunca é uma certeza. Reservado a maiores de 18 anos.",
        "rg_help_phone": "Precisas de ajuda? {{helplineName}}: {{helplinePhone}}.",
        "rg_help_nophone": "Precisas de ajuda? {{helplineName}}:",
        "rg_more": "Os nossos conselhos de jogo responsável",
        "footer_reason_marketing": "Recebes este email porque aceitaste receber os emails do IASHARK.",
        "footer_reason_welcome": "Email enviado após a criação da tua conta IASHARK.",
        "unsubscribe": "Cancelar a subscrição com um clique",
        "manage": "Gerir os meus emails em A minha conta",
        "privacy": "Privacidade",
        "legal": "Aviso legal",
        "sender": "Remetente"
      },
      "campaigns": {
        "welcome": {
          "subject": "{{#hasFreeMatch}}Bem-vindo: o teu jogo oferecido, {{freeMatchHome}} – {{freeMatchAway}}{{/hasFreeMatch}}{{^hasFreeMatch}}Bem-vindo: a tua conta IASHARK está pronta{{/hasFreeMatch}}",
          "preheader": "Todos os dias, a análise completa de um jogo é oferecida com a tua conta.",
          "title": "A tua conta gratuita está pronta",
          "blocks": [
            {
              "type": "p",
              "text": "Todos os dias, a tua conta gratuita abre-te:"
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "a análise completa do jogo oferecido: o palpite escolhido, a sua probabilidade calculada e o porquê;",
                "a múltipla pequena do dia, quando as nossas regras encontram uma."
              ]
            },
            {
              "type": "list",
              "if": "noTickets",
              "items": [
                "a análise completa do jogo oferecido: o palpite escolhido, a sua probabilidade calculada e o porquê."
              ]
            },
            {
              "type": "p",
              "if": "hasFreeMatch",
              "text": "O jogo oferecido:"
            },
            {
              "type": "match",
              "if": "hasFreeMatch"
            },
            {
              "type": "cta",
              "if": "hasFreeMatch",
              "label": "Ver a análise oferecida",
              "link": "freeMatch"
            },
            {
              "type": "cta",
              "if": "noFreeMatch",
              "label": "Ver os jogos do dia",
              "link": "home"
            },
            {
              "type": "p",
              "if": "noTrialOffer",
              "text": "Os outros jogos do dia abrem-se com o Pro: está tudo explicado na tua conta."
            },
            {
              "type": "link",
              "if": "noTrialOffer",
              "label": "Abrir a minha conta",
              "link": "account"
            },
            {
              "type": "p",
              "if": "notOptedIn",
              "text": "Não pediste para receber os nossos emails: só te enviaremos emails relacionados com a tua conta. Podes mudar de ideias a qualquer momento em A minha conta, secção Notificações."
            }
          ]
        },
        "free_match": {
          "subject": "O teu jogo grátis: {{freeMatchHome}} – {{freeMatchAway}}",
          "preheader": "O palpite deste jogo abre com a tua conta gratuita.",
          "title": "O teu jogo grátis",
          "blocks": [
            {
              "type": "p",
              "text": "Todos os dias, o IASHARK oferece o palpite de um jogo a todas as contas gratuitas. Aqui está:"
            },
            {
              "type": "match"
            },
            {
              "type": "p",
              "text": "Inicia sessão na página do jogo: vês o palpite escolhido, a sua probabilidade calculada e o porquê. Comparas com a odd do teu operador licenciado e decides."
            },
            {
              "type": "cta",
              "label": "Ver o palpite grátis",
              "link": "freeMatch"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Para abrir todos os outros jogos do dia: Pro, com {{trialDays}} dias de teste. Primeira cobrança: {{proPrice}} {{trialDays}} dias após o início do teste, depois {{proPrice}} todos os meses, só se não cancelares antes. Cartão pedido; cancelamento online na tua conta."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Experimentar {{trialDays}} dias: {{zeroPrice}} hoje",
              "link": "trial"
            }
          ]
        },
        "pro_features": {
          "subject": "O que o IASHARK Pro desbloqueia",
          "preheader": "Todos os jogos do dia abertos, e os preços exatos.",
          "title": "O que o Pro acrescenta à tua conta gratuita",
          "blocks": [
            {
              "type": "p",
              "text": "Com a tua conta gratuita tens todos os dias o palpite de um jogo grátis. O Pro abre todos os outros:"
            },
            {
              "type": "list",
              "items": [
                "Todos os jogos do dia: a análise e, quando o modelo escolhe uma aposta, a aposta com a sua probabilidade e o porquê",
                "O filme do jogo: seis quartos de hora, e as duas equipas comparadas",
                "Os resultados mais prováveis, nos campeonatos melhor medidos"
              ]
            },
            {
              "type": "list",
              "if": "hasTickets",
              "items": [
                "A múltipla grande do dia, a Seleção de ouro e o marcador do dia"
              ]
            },
            {
              "type": "p",
              "if": "hasProYear",
              "text": "Preços na versão {{siteVersion}} do site: {{proWeekPrice}} por 7 dias (pagamento único, sem renovação) ou {{proPrice}} por mês; o mês é cancelável a qualquer momento em A minha conta. O mesmo acesso Pro nos dois casos."
            },
            {
              "type": "p",
              "if": "hasNoProYear",
              "text": "Preços na versão {{siteVersion}} do site: {{proWeekPrice}} por 7 dias (pagamento único, sem renovação) ou {{proPrice}} por mês; o mês é cancelável a qualquer momento em A minha conta. O mesmo acesso Pro nos dois casos."
            },
            {
              "type": "p",
              "if": "hasOnlyProMonth",
              "text": "Preço na versão {{siteVersion}} do site: {{proPrice}} por mês, cancelável a qualquer momento em A minha conta."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Teste de {{trialDays}} dias na subscrição mensal (primeira subscrição): {{zeroPrice}} hoje. Primeira cobrança: {{proPrice}} {{trialDays}} dias após o início do teste, depois {{proPrice}} todos os meses, só se não cancelares antes. Cartão pedido; cancelamento online na tua conta."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "Experimentar {{trialDays}} dias: {{zeroPrice}} hoje",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "Ver a oferta Pro",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "Se a conta gratuita te basta, não tens nada a fazer."
            }
          ]
        },
        "inactive_7d": {
          "subject": "Os jogos deste fim de semana no IASHARK",
          "preheader": "Os jogos do fim de semana, e o teu jogo grátis todos os dias.",
          "title": "Os jogos deste fim de semana",
          "blocks": [
            {
              "type": "p",
              "text": "Eis alguns jogos deste fim de semana no IASHARK:"
            },
            {
              "type": "matches"
            },
            {
              "type": "p",
              "text": "Todos os dias, o palpite de um jogo continua grátis com a tua conta gratuita."
            },
            {
              "type": "cta",
              "label": "Ver todos os jogos",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Para abrir todos os outros jogos do dia: Pro, com {{trialDays}} dias de teste. Primeira cobrança: {{proPrice}} {{trialDays}} dias após o início do teste, depois {{proPrice}} todos os meses, só se não cancelares antes. Cartão pedido; cancelamento online na tua conta."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Experimentar {{trialDays}} dias: {{zeroPrice}} hoje",
              "link": "trial"
            }
          ]
        },
        "inactive_30d": {
          "subject": "A tua conta IASHARK continua ativa",
          "preheader": "Todos os dias, o palpite de um jogo continua grátis com a tua conta gratuita.",
          "title": "A tua conta continua aqui",
          "blocks": [
            {
              "type": "p",
              "text": "Há algum tempo que não voltas ao IASHARK. A tua conta gratuita continua ativa, e todos os dias o palpite de um jogo continua grátis."
            },
            {
              "type": "cta",
              "label": "Voltar ao IASHARK",
              "link": "home"
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Para abrir todos os outros jogos do dia: Pro, com {{trialDays}} dias de teste. Primeira cobrança: {{proPrice}} {{trialDays}} dias após o início do teste, depois {{proPrice}} todos os meses, só se não cancelares antes. Cartão pedido; cancelamento online na tua conta."
            },
            {
              "type": "link",
              "if": "hasTrialOffer",
              "label": "Experimentar {{trialDays}} dias: {{zeroPrice}} hoje",
              "link": "trial"
            },
            {
              "type": "p",
              "text": "Se estes emails já não te servem, cancela a subscrição com um clique no link no fim desta mensagem. Sem visitas nem aberturas dos nossos emails durante 60 dias, deixamos de te escrever de qualquer forma."
            }
          ]
        },
        "pro_weekly_summary": {
          "subject": "O teu resumo IASHARK: os jogos do fim de semana",
          "preheader": "Os jogos do fim de semana, prontos no teu espaço Pro.",
          "title": "Os jogos do fim de semana",
          "blocks": [
            {
              "type": "p",
              "text": "Eis alguns jogos deste fim de semana. O palpite de cada jogo é publicado antes do início no teu espaço Pro."
            },
            {
              "type": "matches"
            },
            {
              "type": "cta",
              "label": "Abrir o meu espaço Pro",
              "link": "pro"
            },
            {
              "type": "p",
              "text": "Podes desativar este resumo em A minha conta, secção Notificações."
            }
          ]
        },
        "results_recap": {
          "subject": "O balanço de ontem: {{recapWonText}}, {{recapLostText}}",
          "preheader": "Os palpites publicados antes dos jogos de ontem, ganhos e perdidos.",
          "title": "O balanço de ontem",
          "counts": {
            "won_one": "{n} ganha",
            "won_many": "{n} ganhas",
            "lost_one": "{n} perdida",
            "lost_many": "{n} perdidas",
            "void_one": "{n} anulada",
            "void_many": "{n} anuladas",
            "pending_one": "{n} à espera de resultado",
            "pending_many": "{n} à espera de resultado"
          },
          "blocks": [
            {
              "type": "p",
              "text": "Ontem, {{recapDate}}{{#recapParisTime}} (hora de Paris){{/recapParisTime}}, eis o resultado dos palpites simples publicados pelo IASHARK antes do pontapé de saída:"
            },
            {
              "type": "list",
              "if": "noRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}"
              ]
            },
            {
              "type": "list",
              "if": "hasRecapVoid",
              "items": [
                "{{recapWonText}}",
                "{{recapLostText}}",
                "{{recapVoidText}}"
              ]
            },
            {
              "type": "p",
              "if": "hasRecapPending",
              "text": "No momento deste email: {{recapPendingText}}."
            },
            {
              "type": "p",
              "text": "A tua conta gratuita abre-te todos os dias o jogo oferecido. Os palpites de todos os outros jogos do dia abrem-se com o Pro."
            },
            {
              "type": "p",
              "if": "hasTrialOffer",
              "text": "Teste de {{trialDays}} dias na subscrição mensal: {{zeroPrice}} hoje. Primeira cobrança: {{proPrice}} {{trialDays}} dias após o início do teste, depois {{proPrice}} todos os meses, só se não cancelares antes. Cartão pedido; cancelamento online na tua conta."
            },
            {
              "type": "cta",
              "if": "hasTrialOffer",
              "label": "Experimentar {{trialDays}} dias: {{zeroPrice}} hoje",
              "link": "trial"
            },
            {
              "type": "cta",
              "if": "noTrialOffer",
              "label": "Ver os jogos do dia",
              "link": "home"
            }
          ]
        }
      }
    }
  },
  "markets": {
    "_dirs": {
      "fr": {
        "market": "fr",
        "locale": "fr",
        "htmlLang": "fr",
        "intlLocale": "fr-FR",
        "label": "Français"
      },
      "gb": {
        "market": "gb",
        "locale": "en",
        "htmlLang": "en-GB",
        "intlLocale": "en-GB",
        "label": "English (UK)"
      },
      "za": {
        "market": "za",
        "locale": "en",
        "htmlLang": "en-ZA",
        "intlLocale": "en-ZA",
        "label": "English (South Africa)"
      },
      "en": {
        "market": "us",
        "locale": "en",
        "htmlLang": "en",
        "intlLocale": "en-GB",
        "label": "English (International)",
        "helpline": "international"
      },
      "mx": {
        "market": "mx",
        "locale": "es-mx",
        "htmlLang": "es-MX",
        "intlLocale": "es-MX",
        "label": "Español (México)"
      },
      "es": {
        "market": "fr",
        "locale": "es",
        "htmlLang": "es",
        "intlLocale": "es-ES",
        "label": "Español",
        "helpline": "international"
      },
      "de": {
        "market": "fr",
        "locale": "de",
        "htmlLang": "de",
        "intlLocale": "de-DE",
        "label": "Deutsch",
        "helpline": "international"
      },
      "it": {
        "market": "fr",
        "locale": "it",
        "htmlLang": "it",
        "intlLocale": "it-IT",
        "label": "Italiano",
        "helpline": "international"
      },
      "pt": {
        "market": "fr",
        "locale": "pt",
        "htmlLang": "pt",
        "intlLocale": "pt-PT",
        "label": "Português",
        "helpline": "international"
      }
    },
    "_helplines": {
      "international": {
        "name": "Gambling Therapy",
        "phone": null,
        "tel": null,
        "url": "https://www.gamblingtherapy.org",
        "display": "gamblingtherapy.org",
        "hours": "free, international (chat, forum)"
      }
    },
    "fr": {
      "currency": "EUR",
      "intlLocale": "fr-FR",
      "priceIntlLocale": null,
      "helpline": {
        "name": "Joueurs Info Service",
        "phone": "09 74 75 13 13",
        "tel": "0974751313",
        "url": "https://www.joueurs-info-service.fr",
        "display": "joueurs-info-service.fr"
      },
      "prices": {
        "pro": {
          "week": {
            "amount": 4.99
          },
          "month": {
            "amount": 14.99
          },
          "year": {
            "amount": 99
          }
        }
      },
      "checkoutOpen": [
        "week",
        "month"
      ]
    },
    "gb": {
      "currency": "GBP",
      "intlLocale": "en-GB",
      "priceIntlLocale": null,
      "helpline": {
        "name": "National Gambling Helpline (GamCare / BeGambleAware)",
        "phone": "0808 8020 133",
        "tel": "08088020133",
        "url": "https://www.begambleaware.org",
        "display": "begambleaware.org"
      },
      "prices": {
        "pro": {
          "week": {
            "amount": 4.99
          },
          "month": {
            "amount": 14.99
          },
          "year": {
            "amount": 149
          }
        }
      },
      "checkoutOpen": [
        "month"
      ]
    },
    "za": {
      "currency": "ZAR",
      "intlLocale": "en-ZA",
      "priceIntlLocale": null,
      "helpline": {
        "name": "National Responsible Gambling Programme (NRGP)",
        "phone": "0800 006 008",
        "tel": "0800006008",
        "url": "https://www.responsiblegambling.org.za",
        "display": "responsiblegambling.org.za"
      },
      "prices": {
        "pro": {
          "week": {
            "amount": 69
          },
          "month": {
            "amount": 199
          },
          "year": null
        }
      },
      "checkoutOpen": [
        "week",
        "month"
      ]
    },
    "us": {
      "currency": "USD",
      "intlLocale": "en-US",
      "priceIntlLocale": "en-US",
      "helpline": null,
      "prices": {
        "pro": {
          "week": {
            "amount": 4.99
          },
          "month": {
            "amount": 19.99
          },
          "year": null
        }
      },
      "checkoutOpen": [
        "week",
        "month"
      ]
    },
    "mx": {
      "currency": "MXN",
      "intlLocale": "es-MX",
      "priceIntlLocale": null,
      "helpline": {
        "name": "Línea de la Vida (CONASAMA)",
        "phone": "800 911 2000",
        "tel": "8009112000",
        "url": "https://www.gob.mx/conasama/articulos/linea-de-la-vida-800-911-2000",
        "display": "gob.mx/conasama",
        "hours": "gratuita, 24/7"
      },
      "prices": {
        "pro": {
          "week": {
            "amount": 69
          },
          "month": {
            "amount": 199
          },
          "year": {
            "amount": 1990
          }
        }
      },
      "checkoutOpen": [
        "week",
        "month"
      ]
    }
  }
};
export { Render, Lifecycle };
export default Lifecycle;
