export type AccessRole = 'SUPER_ADMIN' | 'USER' | 'DEPOT';

export type FormPermissionKey =
  | 'orders'
  | 'invoices'
  | 'payments'
  | 'stock'
  | 'bon_entree'
  | 'scanner'
  | 'reports'
  | 'statistics';

export type ActionPermissionKey =
  // Commandes Clients
  | 'orders.create'
  | 'orders.edit'
  | 'orders.change_price'
  | 'orders.apply_discount'
  | 'orders.change_status'
  | 'orders.cancel'
  | 'orders.convert_to_invoice'
  | 'orders.manage_client'
  | 'orders.print'
  // Facturation Clients
  | 'invoices.create'
  | 'invoices.edit'
  | 'invoices.change_price'
  | 'invoices.apply_discount'
  | 'invoices.toggle_deduct_stock'
  | 'invoices.cancel'
  | 'invoices.print'
  // Règlements & Encaissements
  | 'payments.create'
  | 'payments.create_client'
  | 'payments.cancel'
  | 'payments.print_receipt'
  | 'payments.print_journal'
  // Stock & Articles
  | 'stock.create_product'
  | 'stock.edit_product'
  | 'stock.edit_prices'
  | 'stock.view_purchase_price'
  | 'stock.adjust_qty'
  | 'stock.toggle_active'
  | 'stock.print'
  // Bons d'Entrée
  | 'bon_entree.create'
  | 'bon_entree.edit_price'
  | 'bon_entree.print'
  // Scanner Code-Barres
  | 'scanner.camera'
  | 'scanner.quick_adjust'
  // États & Rapports (tous les états)
  | 'reports.view_stock_consultation'
  | 'reports.view_today_invoices'
  | 'reports.view_stock_report'
  | 'reports.view_bon_sortie'
  | 'reports.view_inactive_products'
  | 'reports.view_detailed_invoices'
  | 'reports.view_credits'
  | 'reports.view_credit_flow'
  | 'reports.view_margin_report'
  | 'reports.view_treasury'
  | 'reports.edit_client_balance'
  | 'reports.export_print'
  // Statistiques & Graphiques
  | 'statistics.stock_kpi'
  | 'statistics.sales_chart'
  | 'statistics.invoices_kpi'
  | 'statistics.payments_kpi';

export interface AppUser {
  id: string;
  name: string;
  password: string;
  depotId: string;
  allowedForms: FormPermissionKey[];
  allowedActions?: ActionPermissionKey[]; // Autorisations détaillées par formulaire ; undefined = tous les détails autorisés (compatibilité)
  active: boolean;
  notes?: string;
  createdAt: string;
}

export interface Depot {
  id: string;
  code: string; // e.g. 'DEP-CENTRAL', 'DEP-CAMION-1'
  name: string; // e.g. 'Dépôt Central Sfax'
  orderPrefix: string; // e.g. 'CMD-SFAX', 'CMD-CAM1' -> préfixe commande qui apparaît dans la facture
  address?: string;
  driverName?: string; // Nom du chauffeur affecté au dépôt / véhicule
  vehiclePlate?: string; // Matricule du véhicule affecté au dépôt
  password?: string; // Mot de passe propre à ce dépôt paramétré par le Super Admin
  allowedForms?: FormPermissionKey[]; // Formulaires autorisés si connexion par mot de passe dépôt
  allowedActions?: ActionPermissionKey[]; // Détails autorisés si connexion par mot de passe dépôt
  isDefault?: boolean;
}

export interface Product {
  id: string;
  code: string;
  barcode: string;
  name: string;
  category: string;
  purchasePrice: number;
  sellPriceHT: number;
  vatRate: number; // e.g. 19 for 19%
  stockQty: number; // Total stock physique tous dépôts confondus
  depotStock?: Record<string, number>; // Répartition du stock par dépôt { [depotId]: quantity }
  minStockAlert: number;
  unit: string; // 'U' | 'KG' | 'L' | 'M' | 'CARTON'
  hasColisage?: boolean; // Si coché, l'article gère la vente en Pièce ou en Carton
  piecesPerCarton?: number; // Nombre de pièces par carton (ex: 12, 24)
  pieceSellPriceHT?: number; // Prix de vente unitaire HT de la pièce (>= sellPriceHT / piecesPerCarton)
  categoryPricesTTC?: Record<string, number>; // Prix de vente TTC par catégorie tarifaire (ex: Gros, Gros1)
  pieceCategoryPricesTTC?: Record<string, number>; // Prix de vente Pièce TTC par catégorie (si colisage)
  aisleLocation: string; // e.g. 'A-02-B'
  description?: string;
  active?: boolean; // true par défaut ; si false, article désactivé (masqué des commandes, factures et bons d'entrée)
  updatedAt: string;
}

export interface StockEntryItem {
  productId: string;
  productCode: string;
  productName: string;
  quantity: number;
  saleUnit?: SaleUnitType;
  packCount?: number;
  piecesPerCarton?: number;
  unitPriceHT?: number;
  totalHT?: number;
  notes?: string;
}

export interface StockEntry {
  id: string;
  entryNumber: string; // Séquence chronologique ex: 'BE-2026-0001'
  date: string;
  supplierName?: string; // Fournisseur
  supplierBL?: string; // N° BL ou Facture Fournisseur
  depotId: string;
  depotName: string;
  items: StockEntryItem[];
  totalQty: number;
  totalValueHT?: number;
  notes?: string;
  operator: string;
}

export type MovementType = 'IN' | 'OUT' | 'ADJUST' | 'ORDER_DEDUCT';

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  productCode: string;
  date: string;
  type: MovementType;
  qty: number;
  previousQty: number;
  newQty: number;
  reason: string;
  referenceDoc?: string;
  depotId?: string;
  depotName?: string;
  stockEntryId?: string;
  operator: string;
}

export interface Client {
  id: string;
  code: string;
  name: string;
  company?: string;
  matriculeFiscal?: string;
  phone: string;
  email?: string;
  address: string;
  city: string;
  initialBalance?: number; // Solde de départ / créance antérieure initiale en DT
  balance: number; // outstanding owed amount (crédit total restant dû)
  creditLimit: number;
  priceCategory?: string; // Catégorie de prix client (ex: Gros, Gros1, ou personnalisée)
}

export type SaleUnitType = 'PIECE' | 'CARTON';

export interface OrderItem {
  productId: string;
  productCode: string;
  productName: string;
  quantity: number; // Toujours en nombre total de pièces (pour contrôle et déduction exacte du stock)
  saleUnit?: SaleUnitType; // 'PIECE' ou 'CARTON' choisi en commande / facture
  packCount?: number; // Nombre de cartons saisis si saleUnit === 'CARTON'
  piecesPerCarton?: number; // Colisage appliqué sur la ligne (nb de pièces par carton)
  unitPriceHT: number; // Prix unitaire HT d'une pièce
  vatRate: number;
  discountPercent: number;
  discountAmount?: number;
  totalHT: number;
  totalTTC: number;
  catalogPriceHT?: number;
  catalogUnitPriceTTC?: number;
  catalogCartonPriceHT?: number;
  catalogCartonUnitPriceTTC?: number;
  purchasePriceHT?: number; // Prix d'achat catalogue HT figé au moment de la vente
  purchaseCostHT?: number; // Coût d'achat total HT figé de la ligne
  purchaseHasColisage?: boolean; // État colisage figé au moment de la vente
  purchasePiecesPerCarton?: number; // Pièces par carton figées au moment de la vente
}

export type OrderStatus = 'DRAFT' | 'CONFIRMED' | 'PREPARING' | 'DELIVERED' | 'INVOICED' | 'CANCELLED';

export interface Order {
  id: string;
  orderNumber: string; // e.g. 'CMD-SFAX-2026-0042'
  date: string;
  clientId: string;
  clientName: string;
  clientPhone?: string;
  items: OrderItem[];
  totalBrutHT?: number;
  totalBrutTTC?: number;
  discountAmount?: number; // Total remise déduite en DT
  globalDiscountAmount?: number; // Remise globale additionnelle
  totalHT: number;
  totalVAT: number;
  totalTTC: number;
  status: OrderStatus;
  deductStock?: boolean; // Indique si le stock a été déduit ou conservé tel quel
  depotId?: string;
  depotName?: string;
  depotOrderPrefix?: string;
  notes?: string;
  invoiceId?: string;
  operator: string;
}

export type InvoiceStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'CANCELLED';

export interface CancelledInvoiceLine {
  productId: string;
  productCode: string;
  productName: string;
  quantity: number;
  unitPriceHT: number;
  totalTTC: number;
  cancelledAt: string;
  reason?: string;
  stockRestored: boolean;
}

export interface Invoice {
  id: string;
  invoiceNumber: string; // e.g. 'FACT-2026-0018'
  orderId?: string;
  orderNumber?: string; // e.g. 'CMD-SFAX-2026-0042'
  date: string;
  dueDate: string;
  clientId: string;
  clientName: string;
  clientMF?: string;
  clientAddress?: string;
  clientPhone?: string;
  items: OrderItem[];
  totalBrutHT?: number;
  totalBrutTTC?: number;
  discountAmount?: number; // Total remise déduite en DT
  globalDiscountAmount?: number; // Remise globale additionnelle
  totalHT: number;
  totalVAT: number;
  timbreFiscal?: number; // Timbre fiscal tunisien (1.000 DT par défaut)
  totalTTC: number;
  paidAmount: number;
  remainingAmount: number;
  status: InvoiceStatus;
  deductStock?: boolean; // Indique si le stock est déduit ou conservé tel quel lors de la facturation
  depotId?: string;
  depotName?: string;
  depotOrderPrefix?: string;
  driverName?: string;
  vehiclePlate?: string;
  notes?: string;
  operator: string;
  cancelledAt?: string;
  cancelReason?: string;
  cancelledBy?: string;
  cancelledLines?: CancelledInvoiceLine[];
}

export type PaymentMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'CHECK';

export interface Payment {
  id: string;
  paymentNumber: string; // e.g. 'REG-2026-0031'
  invoiceId: string;
  invoiceNumber: string;
  clientId: string;
  clientName: string;
  depotId?: string;
  date: string;
  amount: number;
  method: PaymentMethod;
  referenceNote?: string;
  receivedCash?: number;
  receivedBilletsAmount?: number; // Billets remis par le client (multiple de 5 DT)
  receivedMonnaieAmount?: number; // Monnaie remise par le client
  returnedChange?: number;
  returnedChangeBillets?: number; // Montant rendu en billets (multiple de 5 DT)
  returnedChangeMonnaie?: number; // Montant rendu en monnaie / pièces
  cashBilletsAmount?: number; // Impact net en caisse billets (toujours multiple de 5 DT)
  cashMonnaieAmount?: number; // Impact net en caisse monnaie (peut être négatif si rendu en pièces)
  balanceBefore?: number;
  balanceAfter?: number;
  settlementScope?: 'CLIENT_GLOBAL' | 'INVOICE' | 'INITIAL_BALANCE';
  isPartial?: boolean;
  invoiceRemainingBefore?: number;
  invoiceRemainingAfter?: number;
  operator: string;
}

export interface CaisseFloat {
  billets: number; // Fond de caisse billets (toujours multiple de 5 DT)
  monnaie: number; // Fond de caisse monnaie
  updatedAt?: string;
}

export interface PDAConfig {
  deviceSerial: string;
  operatorName: string;
  warehouseName: string;
  companyName: string;
  companyMF: string;
  companyPhone: string;
  companyAddress?: string;
  companyEmail?: string;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  currency: string;
  taxRateDefault: number;
  invoiceDeductStock?: boolean; // Par défaut false: le stock reste tel quel à la facturation
  orderDeductStock?: boolean; // Par défaut true: déstockage sur commande
  activeDepotId?: string; // Dépôt actif sélectionné
  bePrefix?: string; // Préfixe chronologique des Bons d'Entrée (ex: 'BE-2026')
  invoicePrefix?: string; // Préfixe chronologique des Factures (ex: 'FACT-2026')
  defaultTimbreFiscal?: number; // Timbre fiscal par défaut en DT (ex: 1.000)
  superAdminPassword?: string; // Mot de passe Super Admin (accès à tous les dépôts et paramètres)
  priceCategories?: string[]; // Catégories de prix de vente TTC (Gros, Gros1, etc.)
}

export interface DeviceSession {
  id: string;
  deviceSerial: string;
  deviceLabel?: string;
  depotId: string;
  depotName: string;
  operatorName: string;
  accessRole: string;
  userEmail: string;
  platform?: string;
  isOnline: boolean;
  lastSeenAt: string;
}

export type CloudSyncStatus = 'disconnected' | 'connecting' | 'synced' | 'offline' | 'error';

