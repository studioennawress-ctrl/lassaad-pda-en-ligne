import { Product, Client, Order, Invoice, Payment, StockMovement, PDAConfig, Depot, StockEntry } from '../types';

export const initialDepots: Depot[] = [
  {
    id: 'depot-1',
    code: 'DEP-CENTRAL',
    name: 'Dépôt Central Sfax',
    orderPrefix: 'CMD-SFAX',
    address: 'Route de Gabès Km 3, Sfax',
    password: '1001',
    isDefault: true,
  },
  {
    id: 'depot-2',
    code: 'DEP-CAMION-1',
    name: 'Dépôt Mobile Camion 1',
    orderPrefix: 'CMD-CAM1',
    address: 'Tournée Commerciale Régionale',
    password: '1002',
    isDefault: false,
  },
  {
    id: 'depot-3',
    code: 'DEP-MAGASIN',
    name: 'Dépôt Magasin Vente Directe',
    orderPrefix: 'CMD-MAG',
    address: 'Magasin Central Sfax',
    password: '1003',
    isDefault: false,
  },
];

export const initialConfig: PDAConfig = {
  deviceSerial: 'PDA-PRO-9842',
  operatorName: 'Opérateur',
  warehouseName: 'Ste Zitouni Frères de commerce',
  companyName: 'Ste Zitouni Frères de commerce',
  companyMF: '1854487SPM000',
  companyPhone: '98405183 / 98231795',
  companyAddress: 'Sfax, Tunisie',
  companyEmail: 'contact@zitounicommerce.tn',
  soundEnabled: true,
  vibrationEnabled: true,
  currency: 'TND',
  taxRateDefault: 19,
  invoiceDeductStock: false, // Par défaut: le stock reste tel quel à la facturation (aucune sortie)
  orderDeductStock: true,
  activeDepotId: 'depot-1',
  bePrefix: 'BE-2026',
  invoicePrefix: 'FACT-2026',
  defaultTimbreFiscal: 1,
  superAdminPassword: 'admin',
  priceCategories: ['Gros', 'Gros1'],
};

// Base vierge prête pour saisie
export const initialProducts: Product[] = [];
export const initialClients: Client[] = [];
export const initialOrders: Order[] = [];
export const initialInvoices: Invoice[] = [];
export const initialPayments: Payment[] = [];
export const initialStockMovements: StockMovement[] = [];
export const initialStockEntries: StockEntry[] = [];

// Jeu de données de démonstration optionnel (disponible si souhaité)
export const demoProducts: Product[] = [
  {
    id: 'prod-1',
    code: 'PERF-BOSCH-18V',
    barcode: '3165140889214',
    name: 'Perceuse Visseuse Sans Fil 18V 4Ah',
    category: 'Outillage Électroportatif',
    purchasePrice: 94.5,
    sellPriceHT: 149.9,
    vatRate: 20,
    stockQty: 18,
    minStockAlert: 5,
    unit: 'U',
    aisleLocation: 'Allée A-03',
    description: 'Mandrin 13mm tout métal, couple 63Nm, livrée en coffret L-Boxx avec 2 batteries.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'prod-2',
    code: 'DISQ-125-DEWALT',
    barcode: '5035048534129',
    name: 'Meuleuse d\'Angle 125mm 1400W',
    category: 'Outillage Électroportatif',
    purchasePrice: 62.0,
    sellPriceHT: 98.0,
    vatRate: 20,
    stockQty: 4,
    minStockAlert: 6,
    unit: 'U',
    aisleLocation: 'Allée A-05',
    description: 'Système d\'éjection des poussières, démarrage progressif, poignée anti-vibration.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'prod-3',
    code: 'BOB-CABLE-RO2V',
    barcode: '3456789012345',
    name: 'Câble Électrique U1000 R2V 3G2.5 (100m)',
    category: 'Électricité & Câblage',
    purchasePrice: 72.0,
    sellPriceHT: 115.0,
    vatRate: 20,
    stockQty: 24,
    minStockAlert: 8,
    unit: 'CARTON',
    aisleLocation: 'Allée B-01',
    description: 'Couronne de 100m certifiée NF, âme cuivre massif classe 1.',
    updatedAt: new Date().toISOString(),
  },
];

export const demoClients: Client[] = [
  {
    id: 'client-1',
    code: 'CLI-001',
    name: 'Client Comptoir Standard',
    company: 'Vente Directe Comptoir',
    phone: '01 00 00 00 00',
    address: 'Au magasin',
    city: 'Magasin',
    balance: 0,
    creditLimit: 1000,
  },
];
