import { FormPermissionKey, ActionPermissionKey } from '../types';

export interface ActionPermissionDefinition {
  key: ActionPermissionKey;
  form: FormPermissionKey;
  label: string;
  description: string;
  sensitive?: boolean;
  cancelAction?: boolean;
}

export interface FormPermissionDefinition {
  key: FormPermissionKey;
  label: string;
  shortLabel: string;
  description: string;
  badgeColor: string;
}

export const ALL_FORM_PERMISSIONS: FormPermissionDefinition[] = [
  {
    key: 'orders',
    label: 'Commandes Clients',
    shortLabel: 'Commandes',
    description: 'Saisie, modification, suivi, annulation et validation des bons de commande',
    badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
  },
  {
    key: 'invoices',
    label: 'Facturation Clients',
    shortLabel: 'Factures',
    description: 'Création directe, conversion de commande, modification et annulation de facture',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  {
    key: 'payments',
    label: 'Règlements & Encaissements',
    shortLabel: 'Règlements',
    description: 'Encaissement des factures, règlement du solde client et annulation de règlement',
    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  {
    key: 'stock',
    label: 'Stock & Articles',
    shortLabel: 'Stock',
    description: 'Consultation des quantités, fiches articles et ajustements du dépôt',
    badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  },
  {
    key: 'bon_entree',
    label: "Bons d'Entrée (Réception)",
    shortLabel: "Bons d'Entrée",
    description: 'Saisie des bons d’entrée fournisseur et réception de stock',
    badgeColor: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
  },
  {
    key: 'scanner',
    label: 'Scanner Code-Barres',
    shortLabel: 'Scanner',
    description: 'Lecture caméra / laser pour recherche et ajout rapide d’articles',
    badgeColor: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  },
  {
    key: 'reports',
    label: 'Tous les États & Rapports',
    shortLabel: 'États & Rapports',
    description:
      'Stock, Factures/Date, État Stock, Bon Sortie, Inactifs, Fact. Détaillé, Crédits, E/S Crédit, Marge et Trésorerie',
    badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  },
  {
    key: 'statistics',
    label: 'Statistiques & Graphiques',
    shortLabel: 'Statistiques',
    description:
      'Indicateurs KPI Stock, Graphique Ventes 7 Jours, Totaux Facturation et Totaux Caisse',
    badgeColor: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  },
];

export const ALL_ACTION_PERMISSIONS: ActionPermissionDefinition[] = [
  // 1. Commandes
  {
    key: 'orders.create',
    form: 'orders',
    label: 'Créer une commande',
    description: 'Saisir et enregistrer de nouveaux bons de commande',
  },
  {
    key: 'orders.edit',
    form: 'orders',
    label: 'Modifier une commande',
    description: 'Modifier les articles, quantités et notes d’une commande existante',
  },
  {
    key: 'orders.change_price',
    form: 'orders',
    label: 'Modifier les prix de vente',
    description: 'Changer manuellement le P.U TTC ou le total ligne sur les commandes',
    sensitive: true,
  },
  {
    key: 'orders.apply_discount',
    form: 'orders',
    label: 'Accorder des remises',
    description: 'Saisir une remise % par ligne ou une remise globale sur commande',
    sensitive: true,
  },
  {
    key: 'orders.change_status',
    form: 'orders',
    label: 'Changer le statut commande',
    description: 'Passer en Validée, Préparation ou Livrée (hors annulation)',
  },
  {
    key: 'orders.cancel',
    form: 'orders',
    label: 'Annuler / réactiver une commande',
    description: 'Passer une commande au statut Annulée (avec restitution stock) ou la réactiver',
    sensitive: true,
    cancelAction: true,
  },
  {
    key: 'orders.convert_to_invoice',
    form: 'orders',
    label: 'Convertir en facture',
    description: 'Transformer une commande en facture client',
  },
  {
    key: 'orders.manage_client',
    form: 'orders',
    label: 'Créer / modifier fiche client',
    description: 'Ajouter un client rapide ou éditer ses informations depuis Commande',
  },
  {
    key: 'orders.print',
    form: 'orders',
    label: 'Imprimer bon de commande',
    description: 'Imprimer les commandes (80mm / A4 / Bluetooth)',
  },

  // 2. Factures
  {
    key: 'invoices.create',
    form: 'invoices',
    label: 'Créer facture directe',
    description: 'Émettre une nouvelle facture directe comptoir',
  },
  {
    key: 'invoices.edit',
    form: 'invoices',
    label: 'Modifier une facture',
    description: 'Modifier les articles ou quantités d’une facture existante',
    sensitive: true,
  },
  {
    key: 'invoices.change_price',
    form: 'invoices',
    label: 'Modifier les prix sur facture',
    description: 'Changer le P.U TTC ou le montant ligne sur les factures',
    sensitive: true,
  },
  {
    key: 'invoices.apply_discount',
    form: 'invoices',
    label: 'Accorder des remises facture',
    description: 'Appliquer une remise % par article ou une remise globale',
    sensitive: true,
  },
  {
    key: 'invoices.toggle_deduct_stock',
    form: 'invoices',
    label: 'Gérer déstockage & timbre fiscal',
    description: 'Activer/désactiver le déstockage direct et le timbre fiscal',
  },
  {
    key: 'invoices.cancel',
    form: 'invoices',
    label: 'Annuler facture ou ligne',
    description: 'Annuler une facture complète ou retirer une ligne facturée avec restitution stock',
    sensitive: true,
    cancelAction: true,
  },
  {
    key: 'invoices.print',
    form: 'invoices',
    label: 'Imprimer une facture',
    description: 'Imprimer les factures (Avec TVA / TTC, 80mm / A4 / Bluetooth)',
  },

  // 3. Règlements
  {
    key: 'payments.create',
    form: 'payments',
    label: 'Encaisser un règlement',
    description: 'Enregistrer un paiement espèces, carte, chèque ou virement',
  },
  {
    key: 'payments.create_client',
    form: 'payments',
    label: 'Créer client & solde départ',
    description: 'Créer un nouveau client avec solde initial depuis Règlements',
    sensitive: true,
  },
  {
    key: 'payments.cancel',
    form: 'payments',
    label: 'Annuler / supprimer un règlement',
    description: 'Supprimer un règlement saisi par erreur et recalculer le solde client & factures',
    sensitive: true,
    cancelAction: true,
  },
  {
    key: 'payments.print_receipt',
    form: 'payments',
    label: "Imprimer reçu d'encaissement",
    description: 'Imprimer un ticket de règlement individuel',
  },
  {
    key: 'payments.print_journal',
    form: 'payments',
    label: 'Imprimer règlements du jour',
    description: 'Imprimer le journal récapitulatif des encaissements du jour',
  },

  // 4. Stock & Articles
  {
    key: 'stock.create_product',
    form: 'stock',
    label: 'Créer un article',
    description: 'Ajouter de nouveaux articles au catalogue',
  },
  {
    key: 'stock.edit_product',
    form: 'stock',
    label: 'Modifier fiche article',
    description: 'Modifier désignation, code, catégorie, colisage et seuil alerte',
  },
  {
    key: 'stock.edit_prices',
    form: 'stock',
    label: 'Modifier les prix article',
    description: "Modifier le prix d'achat, prix de vente HT/TTC, prix pièce et TVA",
    sensitive: true,
  },
  {
    key: 'stock.view_purchase_price',
    form: 'stock',
    label: "Voir les prix d'achat & marge",
    description: "Afficher le PA HT, la valeur d'achat et la marge bénéficiaire",
    sensitive: true,
  },
  {
    key: 'stock.adjust_qty',
    form: 'stock',
    label: 'Ajuster quantités en stock',
    description: 'Effectuer des entrées, sorties ou inventaires manuels',
    sensitive: true,
  },
  {
    key: 'stock.toggle_active',
    form: 'stock',
    label: 'Activer / désactiver articles',
    description: 'Désactiver des articles ou les réactiver depuis Articles Inactifs',
  },
  {
    key: 'stock.print',
    form: 'stock',
    label: 'Imprimer fiches stock',
    description: 'Imprimer une fiche article ou la liste du stock',
  },

  // 5. Bons d'Entrée
  {
    key: 'bon_entree.create',
    form: 'bon_entree',
    label: "Créer un bon d'entrée",
    description: 'Enregistrer une réception fournisseur et augmenter le stock',
  },
  {
    key: 'bon_entree.edit_price',
    form: 'bon_entree',
    label: "Modifier prix d'achat réception",
    description: "Saisir ou ajuster le prix d'achat HT lors d'une réception",
    sensitive: true,
  },
  {
    key: 'bon_entree.print',
    form: 'bon_entree',
    label: "Imprimer bon d'entrée",
    description: "Imprimer les bons d'entrée (80mm / A4 / Bluetooth)",
  },

  // 6. Scanner
  {
    key: 'scanner.camera',
    form: 'scanner',
    label: 'Scanner code-barres',
    description: 'Utiliser la caméra ou saisie code pour rechercher un article',
  },
  {
    key: 'scanner.quick_adjust',
    form: 'scanner',
    label: 'Sortie / entrée rapide scanner',
    description: 'Modifier le stock (-1 / +1) directement depuis le scanner',
    sensitive: true,
  },

  // 7. Tous les États & Rapports
  {
    key: 'reports.view_stock_consultation',
    form: 'reports',
    label: 'Consulter Stock en direct',
    description: "Accéder à l'état rapide de consultation du stock (barre d'états)",
  },
  {
    key: 'reports.view_today_invoices',
    form: 'reports',
    label: 'Consulter Factures / Date',
    description: "Accéder à l'état des factures émises par date (Aujourd'hui, Hier, Date choisie)",
  },
  {
    key: 'reports.view_stock_report',
    form: 'reports',
    label: 'Consulter État Global du Stock',
    description: 'Accéder à la valorisation et l’état officiel du stock',
  },
  {
    key: 'reports.view_bon_sortie',
    form: 'reports',
    label: 'Consulter État Bon de Sortie',
    description: 'Accéder à l’état Bon de Sortie (Stock J-1 + Bons d’entrée du jour)',
  },
  {
    key: 'reports.view_inactive_products',
    form: 'reports',
    label: 'Consulter Articles Inactifs',
    description: 'Accéder à l’état des articles désactivés / inactifs',
  },
  {
    key: 'reports.view_detailed_invoices',
    form: 'reports',
    label: 'Consulter État Détaillé Factures',
    description: 'Consulter le détail article par article de toutes les factures',
  },
  {
    key: 'reports.view_credits',
    form: 'reports',
    label: 'Consulter Crédits Clients',
    description: 'Voir les soldes dus, créances et grands livres clients',
  },
  {
    key: 'reports.view_credit_flow',
    form: 'reports',
    label: 'Consulter Entrée & Sortie Crédit',
    description: 'Accéder à l’état journalier & global des encaissements anciens soldes et factures non réglées',
  },
  {
    key: 'reports.view_margin_report',
    form: 'reports',
    label: 'Consulter État de Marge',
    description: 'Consulter et imprimer les marges bénéficiaires par date et par mois',
    sensitive: true,
  },
  {
    key: 'reports.view_treasury',
    form: 'reports',
    label: 'Consulter État Caisse & Trésorerie',
    description: 'Accéder à l’état Caisse & Trésorerie (Total Facture + Global - Non Réglée - Caisse)',
    sensitive: true,
  },
  {
    key: 'reports.edit_client_balance',
    form: 'reports',
    label: 'Créer client dans Crédits Clients',
    description: "Créer un client dans Crédits Clients (la saisie de l'ancien solde reste réservée au Super Admin)",
    sensitive: true,
  },
  {
    key: 'reports.export_print',
    form: 'reports',
    label: 'Imprimer & exporter CSV les états',
    description: 'Imprimer 80mm / A4 ou exporter en CSV depuis tous les états',
  },

  // 8. Statistiques & Graphiques
  {
    key: 'statistics.stock_kpi',
    form: 'statistics',
    label: 'Statistiques & KPIs Stock',
    description: 'Afficher les totaux Stock (Articles, Alertes, Ruptures, Valeur HT/TTC, Journal)',
  },
  {
    key: 'statistics.sales_chart',
    form: 'statistics',
    label: 'Graphique Ventes 7 Jours',
    description: 'Afficher le graphique et statistiques des ventes et encaissements sur 7 jours',
    sensitive: true,
  },
  {
    key: 'statistics.invoices_kpi',
    form: 'statistics',
    label: 'Statistiques Facturation',
    description: 'Afficher la barre des totaux Factures (Facturé TTC, CA HT, Encaissé, Reste dû)',
    sensitive: true,
  },
  {
    key: 'statistics.payments_kpi',
    form: 'statistics',
    label: 'Statistiques Caisse & Règlements',
    description: 'Afficher la barre des totaux Caisse (Billets, Monnaie, Chèques, CB/Vir., Solde Caisse)',
    sensitive: true,
  },
];

export const ALL_FORM_KEYS: FormPermissionKey[] = ALL_FORM_PERMISSIONS.map((f) => f.key);
export const ALL_ACTION_KEYS: ActionPermissionKey[] = ALL_ACTION_PERMISSIONS.map((a) => a.key);

export const getActionsForForm = (form: FormPermissionKey): ActionPermissionDefinition[] =>
  ALL_ACTION_PERMISSIONS.filter((a) => a.form === form);

export const getActionKeysForForms = (forms: FormPermissionKey[]): ActionPermissionKey[] =>
  ALL_ACTION_PERMISSIONS.filter((a) => forms.includes(a.form)).map((a) => a.key);

export const getParentFormForAction = (action: ActionPermissionKey): FormPermissionKey =>
  action.split('.')[0] as FormPermissionKey;

export const FORM_PERMISSION_PRESETS: {
  id: string;
  label: string;
  forms: FormPermissionKey[];
  actions?: ActionPermissionKey[];
}[] = [
  {
    id: 'commercial',
    label: 'Commercial (Cmd + Fact + Règl)',
    forms: ['orders', 'invoices', 'payments'],
  },
  {
    id: 'commercial_strict_prices',
    label: 'Vendeur PDA (Prix, Remises, Annul. & Stats bloqués)',
    forms: ['orders', 'invoices', 'payments', 'scanner'],
    actions: ALL_ACTION_PERMISSIONS.filter(
      (a) =>
        ['orders', 'invoices', 'payments', 'scanner'].includes(a.form) &&
        ![
          'orders.change_price',
          'orders.apply_discount',
          'orders.cancel',
          'invoices.change_price',
          'invoices.apply_discount',
          'invoices.cancel',
          'invoices.edit',
          'payments.create_client',
          'payments.cancel',
          'scanner.quick_adjust',
        ].includes(a.key)
    ).map((a) => a.key),
  },
  {
    id: 'commercial_scan',
    label: 'Vendeur PDA Complet (Cmd + Fact + Règl + Scan)',
    forms: ['orders', 'invoices', 'payments', 'scanner'],
  },
  {
    id: 'caissier',
    label: 'Caissier (Fact + Règl)',
    forms: ['invoices', 'payments'],
  },
  {
    id: 'magasinier',
    label: 'Magasinier (Stock + BE + Scan, sans prix achat)',
    forms: ['stock', 'bon_entree', 'scanner'],
    actions: ALL_ACTION_PERMISSIONS.filter(
      (a) =>
        ['stock', 'bon_entree', 'scanner'].includes(a.form) &&
        !['stock.view_purchase_price', 'stock.edit_prices', 'bon_entree.edit_price'].includes(a.key)
    ).map((a) => a.key),
  },
  {
    id: 'all',
    label: 'Tous les formulaires, états, stats & annulations',
    forms: [...ALL_FORM_KEYS],
    actions: [...ALL_ACTION_KEYS],
  },
];

export const getFirstPermittedTab = (
  hasAccess: (form: FormPermissionKey) => boolean
): 'stock' | 'orders' | 'invoices' | 'payments' | 'scanner' => {
  if (hasAccess('orders')) return 'orders';
  if (hasAccess('invoices')) return 'invoices';
  if (hasAccess('payments')) return 'payments';
  if (hasAccess('stock')) return 'stock';
  return 'orders';
};
