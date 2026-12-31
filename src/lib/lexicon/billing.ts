import type { Language } from "../types";

/**
 * Billing page UI labels for Stripe live mode and the customer portal.
 * Kept in a separate file so the main phrase lexicons stay unchanged.
 */
export const BILLING_UI: Record<Language, Record<string, string>> = {
  en: {
    "pri.stripeNoteLive":
      "Stripe is not set up. Add STRIPE_SECRET_KEY to the environment variables (Vercel or .env.local), then redeploy or restart. See PAYMENTS.md.",
    "pri.liveNote":
      "Secure checkout by Stripe. Prices in USD per month. You can cancel any time from Manage billing.",
    "pri.manage": "Manage or cancel subscription",
    "pri.manageProcessing": "Opening billing portal...",
    "pri.portalError":
      "Could not open the billing portal. Make sure the Stripe customer portal is activated in your Stripe dashboard. See PAYMENTS.md.",
  },
  es: {
    "pri.stripeNoteLive":
      "Stripe no está configurado. Añade STRIPE_SECRET_KEY a las variables de entorno (Vercel o .env.local) y vuelve a desplegar o reiniciar. Consulta PAYMENTS.md.",
    "pri.liveNote":
      "Pago seguro con Stripe. Precios en USD al mes. Puedes cancelar cuando quieras desde Gestionar facturación.",
    "pri.manage": "Gestionar o cancelar suscripción",
    "pri.manageProcessing": "Abriendo el portal de facturación...",
    "pri.portalError":
      "No se pudo abrir el portal de facturación. Activa el portal de clientes de Stripe en tu panel de Stripe. Consulta PAYMENTS.md.",
  },
  fr: {
    "pri.stripeNoteLive":
      "Stripe n'est pas configuré. Ajoutez STRIPE_SECRET_KEY aux variables d'environnement (Vercel ou .env.local), puis redéployez ou redémarrez. Voir PAYMENTS.md.",
    "pri.liveNote":
      "Paiement sécurisé par Stripe. Prix en USD par mois. Vous pouvez annuler à tout moment depuis Gérer la facturation.",
    "pri.manage": "Gérer ou annuler l'abonnement",
    "pri.manageProcessing": "Ouverture du portail de facturation...",
    "pri.portalError":
      "Impossible d'ouvrir le portail de facturation. Activez le portail client Stripe dans votre tableau de bord Stripe. Voir PAYMENTS.md.",
  },
  de: {
    "pri.stripeNoteLive":
      "Stripe ist nicht eingerichtet. Fügen Sie STRIPE_SECRET_KEY zu den Umgebungsvariablen (Vercel oder .env.local) hinzu und stellen Sie neu bereit oder starten Sie neu. Siehe PAYMENTS.md.",
    "pri.liveNote":
      "Sichere Bezahlung über Stripe. Preise in USD pro Monat. Sie können jederzeit über Abrechnung verwalten kündigen.",
    "pri.manage": "Abonnement verwalten oder kündigen",
    "pri.manageProcessing": "Abrechnungsportal wird geöffnet...",
    "pri.portalError":
      "Das Abrechnungsportal konnte nicht geöffnet werden. Aktivieren Sie das Stripe-Kundenportal in Ihrem Stripe-Dashboard. Siehe PAYMENTS.md.",
  },
  pt: {
    "pri.stripeNoteLive":
      "O Stripe não está configurado. Adicione STRIPE_SECRET_KEY às variáveis de ambiente (Vercel ou .env.local) e faça o deploy ou reinicie. Veja PAYMENTS.md.",
    "pri.liveNote":
      "Pagamento seguro via Stripe. Preços em USD por mês. Você pode cancelar quando quiser em Gerenciar cobrança.",
    "pri.manage": "Gerenciar ou cancelar assinatura",
    "pri.manageProcessing": "Abrindo o portal de cobrança...",
    "pri.portalError":
      "Não foi possível abrir o portal de cobrança. Ative o portal do cliente Stripe no seu painel Stripe. Veja PAYMENTS.md.",
  },
  it: {
    "pri.stripeNoteLive":
      "Stripe non è configurato. Aggiungi STRIPE_SECRET_KEY alle variabili d'ambiente (Vercel o .env.local), poi esegui di nuovo il deploy o riavvia. Vedi PAYMENTS.md.",
    "pri.liveNote":
      "Pagamento sicuro con Stripe. Prezzi in USD al mese. Puoi annullare quando vuoi in Gestisci fatturazione.",
    "pri.manage": "Gestisci o annulla l'abbonamento",
    "pri.manageProcessing": "Apertura del portale di fatturazione...",
    "pri.portalError":
      "Impossibile aprire il portale di fatturazione. Attiva il portale clienti Stripe nella dashboard Stripe. Vedi PAYMENTS.md.",
  },
};
