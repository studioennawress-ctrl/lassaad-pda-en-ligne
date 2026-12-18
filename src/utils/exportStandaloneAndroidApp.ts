import {
  Product,
  Client,
  Order,
  Invoice,
  Payment,
  StockMovement,
  PDAConfig,
} from '../types';

export interface StandaloneBundlePayload {
  config: PDAConfig;
  products: Product[];
  clients: Client[];
  orders: Order[];
  invoices: Invoice[];
  payments: Payment[];
  stockMovements: StockMovement[];
}

export function generateStandaloneAndroidHtml(payload: StandaloneBundlePayload): string {
  // Escape closing script tags safely so embedded JSON never breaks HTML parsing
  const safeJson = JSON.stringify({
    appName: 'Ste Zitouni Frères - ZitouniPDA',
    version: '2.0.0',
    exportDate: new Date().toISOString(),
    ...payload,
  }).replace(/<\//g, '<\\/');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<meta name="theme-color" content="#0f172a" />
<meta name="mobile-web-app-capable" content="yes" />
<title>Ste Zitouni Frères - Terminal Android Hors-Ligne</title>
<style>
  :root {
    --bg: #020617;
    --panel: #0f172a;
    --card: #1e293b;
    --border: #334155;
    --amber: #f59e0b;
    --emerald: #10b981;
    --rose: #f43f5e;
    --blue: #3b82f6;
    --text: #f8fafc;
    --muted: #94a3b8;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  body {
    margin: 0; padding: 0;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: var(--bg); color: var(--text);
    display: flex; flex-direction: column; height: 100dvh; overflow: hidden;
  }
  header {
    background: var(--panel); border-bottom: 1px solid var(--border);
    padding: 10px 12px; flex-shrink: 0;
  }
  .top-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .brand { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .logo {
    width: 34px; height: 34px; border-radius: 8px; background: var(--amber);
    color: #020617; font-weight: 900; display: flex; align-items: center; justify-content: center;
    font-size: 13px; flex-shrink: 0;
  }
  .brand-title { font-size: 13px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .brand-sub { font-size: 10px; color: var(--muted); margin-top: 2px; }
  .badge-offline {
    background: rgba(16,185,129,0.15); color: #34d399; border: 1px solid rgba(16,185,129,0.4);
    font-size: 10px; font-weight: 700; padding: 3px 7px; border-radius: 6px; white-space: nowrap;
  }
  main { flex: 1; overflow-y: auto; padding: 12px; padding-bottom: 80px; }
  nav {
    position: fixed; bottom: 0; left: 0; right: 0;
    background: var(--panel); border-top: 1px solid var(--border);
    display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; padding: 6px 8px;
  }
  nav button {
    background: transparent; border: none; color: var(--muted);
    padding: 8px 4px; border-radius: 10px; font-size: 11px; font-weight: 700; cursor: pointer;
  }
  nav button.active { background: var(--amber); color: #020617; }
  .card {
    background: var(--panel); border: 1px solid var(--border);
    border-radius: 12px; padding: 12px; margin-bottom: 10px;
  }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; }
  input, select, textarea {
    width: 100%; background: var(--bg); color: var(--text);
    border: 1px solid var(--border); border-radius: 8px; padding: 9px 10px;
    font-size: 13px; outline: none; margin-top: 4px;
  }
  input:focus, select:focus { border-color: var(--amber); }
  label { font-size: 11px; color: var(--muted); font-weight: 600; display: block; margin-top: 8px; }
  .btn {
    border: none; border-radius: 9px; padding: 9px 12px; font-size: 12px; font-weight: 800;
    cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  }
  .btn-amber { background: var(--amber); color: #020617; }
  .btn-emerald { background: var(--emerald); color: #020617; }
  .btn-blue { background: var(--blue); color: #fff; }
  .btn-rose { background: rgba(244,63,94,0.18); color: #fda4af; border: 1px solid rgba(244,63,94,0.4); }
  .btn-slate { background: var(--card); color: var(--text); border: 1px solid var(--border); }
  .btn-full { width: 100%; }
  .tag { font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 5px; }
  .tag-ok { background: rgba(16,185,129,0.2); color: #34d399; }
  .tag-warn { background: rgba(245,158,11,0.2); color: #fbbf24; }
  .tag-err { background: rgba(244,63,94,0.2); color: #fda4af; }
  .stat-box { background: var(--card); border-radius: 10px; padding: 8px 10px; border: 1px solid var(--border); }
  .stat-val { font-size: 15px; font-weight: 800; margin-top: 2px; }
  .stat-lbl { font-size: 10px; color: var(--muted); }
  .muted { color: var(--muted); font-size: 11px; }
  .mono { font-family: monospace; }
  .toast {
    position: fixed; top: 14px; left: 50%; transform: translateX(-50%);
    background: #10b981; color: #020617; font-weight: 800; font-size: 12px;
    padding: 8px 14px; border-radius: 8px; z-index: 999; display: none; box-shadow: 0 8px 25px rgba(0,0,0,0.5);
  }
  @media print {
    body * { visibility: hidden; }
    #print-area, #print-area * { visibility: visible; }
    #print-area { position: absolute; left: 0; top: 0; width: 100%; background: #fff; color: #000; padding: 12px; }
  }
</style>
</head>
<body>
<div id="toast" class="toast"></div>
<header>
  <div class="top-row">
    <div class="brand">
      <div class="logo">SZ</div>
      <div style="min-width:0">
        <div class="brand-title" id="hdr-company">Ste Zitouni Frères de commerce</div>
        <div class="brand-sub" id="hdr-meta">MF: 1854487SPM000 · Tél: 98405183 / 98231795</div>
      </div>
    </div>
    <span class="badge-offline">100% Hors-Ligne</span>
  </div>
</header>

<main id="app-main"></main>
<div id="print-area" style="display:none"></div>

<nav>
  <button id="tab-stock" class="active" onclick="switchTab('stock')">Stock</button>
  <button id="tab-orders" onclick="switchTab('orders')">Commandes</button>
  <button id="tab-invoices" onclick="switchTab('invoices')">Factures</button>
  <button id="tab-sync" onclick="switchTab('sync')">Règl. & Sync</button>
</nav>

<script id="embedded-seed" type="application/json">${safeJson}</script>
<script>
(function() {
  var STORAGE_KEY = 'zitouni_android_offline_v2';
  var seed = JSON.parse(document.getElementById('embedded-seed').textContent);

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return {
      config: seed.config || {},
      products: seed.products || [],
      clients: seed.clients || [],
      orders: seed.orders || [],
      invoices: seed.invoices || [],
      payments: seed.payments || [],
      stockMovements: seed.stockMovements || []
    };
  }

  var state = loadState();
  var currentTab = 'stock';
  var draftItems = [];
  var draftGlobalDisc = 0;
  var draftDeductStock = false;
  var draftClientId = '';

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }
  saveState();

  function toast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.style.display = 'block';
    setTimeout(function() { el.style.display = 'none'; }, 2400);
  }

  function fmt(n) {
    return Number(n || 0).toFixed(3) + ' DT';
  }

  function esc(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  document.getElementById('hdr-company').textContent = (state.config && state.config.companyName) || 'Ste Zitouni Frères de commerce';
  document.getElementById('hdr-meta').textContent = 'MF: ' + ((state.config && state.config.companyMF) || '1854487SPM000') + ' · Tél: ' + ((state.config && state.config.companyPhone) || '98405183 / 98231795');

  window.switchTab = function(t) {
    currentTab = t;
    draftItems = [];
    draftGlobalDisc = 0;
    draftDeductStock = (t === 'orders');
    ['stock','orders','invoices','sync'].forEach(function(k) {
      document.getElementById('tab-' + k).className = (k === t) ? 'active' : '';
    });
    render();
  };

  window.adjustQty = function(prodId, delta) {
    var p = state.products.find(function(x) { return x.id === prodId; });
    if (!p) return;
    var prev = Number(p.stockQty || 0);
    p.stockQty = Math.max(0, prev + delta);
    p.updatedAt = new Date().toISOString();
    state.stockMovements.unshift({
      id: 'mov-' + Date.now(),
      productId: p.id, productName: p.name, productCode: p.code,
      date: new Date().toISOString(),
      type: delta >= 0 ? 'IN' : 'OUT',
      qty: Math.abs(delta), previousQty: prev, newQty: p.stockQty,
      reason: delta >= 0 ? 'Entrée Android' : 'Sortie Android',
      operator: (state.config && state.config.operatorName) || 'Android'
    });
    saveState();
    render();
    toast('Stock mis à jour : ' + p.stockQty);
  };

  window.addNewProduct = function() {
    var name = document.getElementById('np-name').value.trim();
    var code = document.getElementById('np-code').value.trim() || ('ART-' + (state.products.length + 1));
    var ttc = parseFloat(document.getElementById('np-ttc').value) || 0;
    var vat = parseFloat(document.getElementById('np-vat').value) || 19;
    var qty = parseFloat(document.getElementById('np-qty').value) || 0;
    if (!name) { toast('Veuillez saisir la désignation'); return; }
    var ht = Number((ttc / (1 + vat / 100)).toFixed(3));
    state.products.unshift({
      id: 'prod-' + Date.now(),
      code: code, barcode: code, name: name, category: 'Général',
      purchasePrice: Number((ht * 0.8).toFixed(3)),
      sellPriceHT: ht, vatRate: vat, stockQty: qty, minStockAlert: 5,
      unit: 'pcs', aisleLocation: 'A-01', updatedAt: new Date().toISOString()
    });
    saveState();
    render();
    toast('Article ajouté');
  };

  window.addDraftItem = function() {
    var sel = document.getElementById('di-prod');
    var qty = parseFloat(document.getElementById('di-qty').value) || 1;
    var disc = parseFloat(document.getElementById('di-disc').value) || 0;
    if (!sel || !sel.value) return;
    var p = state.products.find(function(x) { return x.id === sel.value; });
    if (!p) return;
    var unitTTC = Number((p.sellPriceHT * (1 + (p.vatRate || 19) / 100)).toFixed(3));
    draftItems.push({
      productId: p.id, productCode: p.code, productName: p.name,
      quantity: qty, unitPriceTTC: unitTTC, vatRate: p.vatRate || 19, discountPercent: disc
    });
    render();
  };

  window.removeDraftItem = function(idx) {
    draftItems.splice(idx, 1);
    render();
  };

  function computeDraftTotals() {
    var brutTTC = 0; var afterLineTTC = 0;
    draftItems.forEach(function(it) {
      var lineBrut = it.quantity * it.unitPriceTTC;
      var lineNet = lineBrut * (1 - (it.discountPercent || 0) / 100);
      brutTTC += lineBrut;
      afterLineTTC += lineNet;
    });
    var gDisc = Math.min(afterLineTTC, Math.max(0, Number(draftGlobalDisc || 0)));
    var netTTC = Math.max(0, afterLineTTC - gDisc);
    var totalDisc = Math.max(0, brutTTC - netTTC);
    var netHT = netTTC / 1.19;
    var totalVAT = netTTC - netHT;
    return { brutTTC: brutTTC, totalDisc: totalDisc, gDisc: gDisc, netTTC: netTTC, netHT: netHT, totalVAT: totalVAT };
  }

  window.saveDoc = function(docType) {
    if (draftItems.length === 0) { toast('Ajoutez au moins un article'); return; }
    var clientSel = document.getElementById('doc-client');
    var newClientName = document.getElementById('doc-new-client') ? document.getElementById('doc-new-client').value.trim() : '';
    var client = state.clients.find(function(c) { return c.id === (clientSel ? clientSel.value : ''); });
    if (newClientName) {
      client = { id: 'client-' + Date.now(), name: newClientName, code: 'CL-' + (state.clients.length + 1), phone: '', email: '', address: '', city: '', balance: 0 };
      state.clients.push(client);
    }
    if (!client) {
      client = { id: 'passager', name: 'Client Comptoir', phone: '' };
    }
    var deduct = docType === 'ORDER' ? true : (document.getElementById('doc-deduct') ? document.getElementById('doc-deduct').checked : false);
    var totals = computeDraftTotals();
    var mappedItems = draftItems.map(function(it) {
      var unitHT = it.unitPriceTTC / (1 + it.vatRate / 100);
      var lHT = unitHT * it.quantity * (1 - (it.discountPercent || 0) / 100);
      var lTTC = it.unitPriceTTC * it.quantity * (1 - (it.discountPercent || 0) / 100);
      return {
        productId: it.productId, productCode: it.productCode, productName: it.productName,
        quantity: it.quantity, unitPriceHT: Number(unitHT.toFixed(3)), vatRate: it.vatRate,
        discountPercent: it.discountPercent || 0, totalHT: Number(lHT.toFixed(3)), totalTTC: Number(lTTC.toFixed(3))
      };
    });

    if (deduct) {
      for (var i = 0; i < mappedItems.length; i++) {
        var itCheck = mappedItems[i];
        var prodCheck = state.products.find(function(p) { return p.id === itCheck.productId; });
        var availStock = prodCheck ? Number(prodCheck.stockQty || 0) : 0;
        if (!prodCheck || itCheck.quantity > availStock) {
          toast('Stock insuffisant pour ' + itCheck.productName + ' (dispo: ' + availStock + '). Stock négatif interdit.');
          return;
        }
      }
      mappedItems.forEach(function(it) {
        var prod = state.products.find(function(p) { return p.id === it.productId; });
        if (prod) prod.stockQty = Math.max(0, Number(prod.stockQty || 0) - it.quantity);
      });
    }

    if (docType === 'ORDER') {
      var ordNum = 'CMD-2026-' + String(state.orders.length + 1).padStart(4, '0');
      state.orders.unshift({
        id: 'ord-' + Date.now(), orderNumber: ordNum, date: new Date().toISOString(),
        clientId: client.id, clientName: client.name, clientPhone: client.phone || '',
        items: mappedItems,
        totalBrutHT: Number((totals.brutTTC / 1.19).toFixed(3)),
        totalBrutTTC: Number(totals.brutTTC.toFixed(3)),
        discountAmount: Number(totals.totalDisc.toFixed(3)),
        globalDiscountAmount: Number(totals.gDisc.toFixed(3)),
        totalHT: Number(totals.netHT.toFixed(3)),
        totalVAT: Number(totals.totalVAT.toFixed(3)),
        totalTTC: Number(totals.netTTC.toFixed(3)),
        status: 'CONFIRMED', deductStock: deduct,
        operator: (state.config && state.config.operatorName) || 'Android'
      });
      toast('Commande ' + ordNum + ' enregistrée');
    } else {
      var invNum = 'FACT-2026-' + String(state.invoices.length + 1).padStart(4, '0');
      var timbreVal = (state.config && state.config.defaultTimbreFiscal !== undefined) ? Number(state.config.defaultTimbreFiscal) : 1;
      var invTotalTTC = Number((totals.netTTC + timbreVal).toFixed(3));
      state.invoices.unshift({
        id: 'inv-' + Date.now(), invoiceNumber: invNum, date: new Date().toISOString(),
        dueDate: new Date(Date.now() + 30*86400000).toISOString(),
        clientId: client.id, clientName: client.name, clientMF: client.matriculeFiscal || '', clientPhone: client.phone || '',
        items: mappedItems,
        totalBrutHT: Number((totals.brutTTC / 1.19).toFixed(3)),
        totalBrutTTC: Number(totals.brutTTC.toFixed(3)),
        discountAmount: Number(totals.totalDisc.toFixed(3)),
        globalDiscountAmount: Number(totals.gDisc.toFixed(3)),
        totalHT: Number(totals.netHT.toFixed(3)),
        totalVAT: Number(totals.totalVAT.toFixed(3)),
        timbreFiscal: timbreVal,
        totalTTC: invTotalTTC,
        paidAmount: 0, remainingAmount: invTotalTTC,
        status: 'UNPAID', deductStock: deduct,
        operator: (state.config && state.config.operatorName) || 'Android'
      });
      toast('Facture ' + invNum + ' créée (Timbre +' + timbreVal.toFixed(3) + ' DT)');
    }
    draftItems = [];
    draftGlobalDisc = 0;
    saveState();
    render();
  };

  window.payInvoiceQuick = function(invId) {
    var inv = state.invoices.find(function(i) { return i.id === invId; });
    if (!inv || inv.remainingAmount <= 0) return;
    var amtInput = document.getElementById('pay-amt-' + invId);
    var amt = amtInput ? parseFloat(amtInput.value) : inv.remainingAmount;
    if (!amt || amt <= 0) return;
    var payNum = 'REG-2026-' + String(state.payments.length + 1).padStart(4, '0');
    state.payments.unshift({
      id: 'pay-' + Date.now(), paymentNumber: payNum,
      invoiceId: inv.id, invoiceNumber: inv.invoiceNumber,
      clientId: inv.clientId, clientName: inv.clientName,
      date: new Date().toISOString(), amount: amt, method: 'CASH',
      operator: (state.config && state.config.operatorName) || 'Android'
    });
    inv.paidAmount = Number((inv.paidAmount + amt).toFixed(3));
    inv.remainingAmount = Math.max(0, Number((inv.totalTTC - inv.paidAmount).toFixed(3)));
    inv.status = inv.remainingAmount <= 0.005 ? 'PAID' : 'PARTIAL';
    saveState();
    render();
    toast('Règlement ' + fmt(amt) + ' enregistré');
  };

  window.printDoc = function(type, id) {
    var list = type === 'ORDER' ? state.orders : state.invoices;
    var doc = list.find(function(x) { return x.id === id; });
    if (!doc) return;
    var num = doc.invoiceNumber || doc.orderNumber;
    var rows = (doc.items || []).map(function(it) {
      return '<tr><td>' + esc(it.productName) + ' x' + it.quantity + (it.discountPercent ? ' (-' + it.discountPercent + '%)' : '') + '</td><td style="text-align:right">' + fmt(it.totalTTC) + '</td></tr>';
    }).join('');
    var pa = document.getElementById('print-area');
    pa.style.display = 'block';
    pa.innerHTML = '<div style="font-family:monospace;max-width:340px;margin:0 auto">' +
      '<h3 style="margin:0;text-align:center">' + esc((state.config && state.config.companyName) || 'Ste Zitouni Frères de commerce') + '</h3>' +
      '<p style="margin:2px 0;text-align:center;font-size:12px">MF: ' + esc((state.config && state.config.companyMF) || '1854487SPM000') + '<br/>Tél: ' + esc((state.config && state.config.companyPhone) || '98405183 / 98231795') + '</p><hr/>' +
      '<p style="font-size:12px"><strong>' + esc(num) + '</strong><br/>Client: ' + esc(doc.clientName) + (doc.clientMF ? '<br/>MF: ' + esc(doc.clientMF) : '') + '<br/>Date: ' + new Date(doc.date).toLocaleDateString('fr-FR') + '</p><hr/>' +
      '<table style="width:100%;font-size:12px">' + rows + '</table><hr/>' +
      (doc.discountAmount > 0 ? '<div style="display:flex;justify-content:space-between;font-size:12px"><span>Remise déduite:</span><span>-' + fmt(doc.discountAmount) + '</span></div>' : '') +
      '<div style="display:flex;justify-content:space-between;font-weight:bold;font-size:14px"><span>NET TTC:</span><span>' + fmt(doc.totalTTC) + '</span></div>' +
      '</div>';
    window.print();
    setTimeout(function() { pa.style.display = 'none'; }, 500);
  };

  window.exportBackupJson = function() {
    var payload = {
      appName: 'Ste Zitouni Frères - ZitouniPDA',
      version: '2.0.0',
      exportDate: new Date().toISOString(),
      config: state.config,
      products: state.products,
      clients: state.clients,
      orders: state.orders,
      invoices: state.invoices,
      payments: state.payments,
      stockMovements: state.stockMovements
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'zitouni_sauvegarde_' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast('Sauvegarde JSON téléchargée');
  };

  window.importBackupJson = function(input) {
    var file = input.files && input.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function(ev) {
      try {
        var parsed = JSON.parse(ev.target.result);
        if (!parsed || typeof parsed !== 'object' || (
          !Array.isArray(parsed.products) &&
          !Array.isArray(parsed.clients) &&
          !Array.isArray(parsed.orders) &&
          !Array.isArray(parsed.invoices) &&
          !Array.isArray(parsed.payments) &&
          !Array.isArray(parsed.stockMovements)
        )) {
          toast('Fichier de sauvegarde invalide');
          return;
        }
        state.products = Array.isArray(parsed.products) ? parsed.products : [];
        state.clients = Array.isArray(parsed.clients) ? parsed.clients : [];
        state.orders = Array.isArray(parsed.orders) ? parsed.orders : [];
        state.invoices = Array.isArray(parsed.invoices) ? parsed.invoices : [];
        state.payments = Array.isArray(parsed.payments) ? parsed.payments : [];
        state.stockMovements = Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [];
        if (parsed.config && typeof parsed.config === 'object') {
          state.config = parsed.config;
        }
        draftItems = [];
        draftClientId = '';
        draftGlobalDisc = 0;
        saveState();
        render();
        toast('Base vidée et remplacée uniquement par les données importées');
      } catch (err) {
        toast('Fichier JSON invalide');
      } finally {
        input.value = '';
      }
    };
    reader.readAsText(file);
  };

  function renderBuilder(docType) {
    var totals = computeDraftTotals();
    var prodOpts = state.products.map(function(p) {
      var ttc = (p.sellPriceHT * (1 + (p.vatRate || 19)/100)).toFixed(3);
      return '<option value="' + esc(p.id) + '">' + esc(p.name) + ' (' + ttc + ' DT | Stk:' + p.stockQty + ')</option>';
    }).join('');
    var clientOpts = '<option value="">-- Client Comptoir --</option>' + state.clients.map(function(c) {
      return '<option value="' + esc(c.id) + '"' + (draftClientId === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
    var itemsHtml = draftItems.map(function(it, idx) {
      var net = it.quantity * it.unitPriceTTC * (1 - (it.discountPercent || 0)/100);
      return '<div class="row" style="padding:6px 0;border-bottom:1px solid #1e293b;font-size:12px">' +
        '<div><strong>' + esc(it.productName) + '</strong><div class="muted">' + it.quantity + ' x ' + fmt(it.unitPriceTTC) + (it.discountPercent ? ' (-' + it.discountPercent + '%)' : '') + '</div></div>' +
        '<div style="display:flex;align-items:center;gap:6px"><strong>' + fmt(net) + '</strong><button class="btn btn-rose" style="padding:4px 7px" onclick="removeDraftItem(' + idx + ')">X</button></div></div>';
    }).join('');

    return '<div class="card">' +
      '<div style="font-weight:800;font-size:13px;margin-bottom:6px;color:#fbbf24">' + (docType === 'ORDER' ? 'Nouvelle Commande' : 'Nouvelle Facture Directe') + '</div>' +
      '<div class="grid2"><div><label>Client existant</label><select id="doc-client" onchange="window._setClient(this.value)">' + clientOpts + '</select></div>' +
      '<div><label>Ou nouveau client</label><input id="doc-new-client" placeholder="Nom du client..." /></div></div>' +
      '<label>Ajouter un article</label>' +
      '<select id="di-prod">' + (prodOpts || '<option value="">Aucun article en stock</option>') + '</select>' +
      '<div class="grid3" style="margin-top:6px">' +
      '<div><label>Qté</label><input id="di-qty" type="number" value="1" min="1" /></div>' +
      '<div><label>Remise %</label><input id="di-disc" type="number" value="0" min="0" max="100" /></div>' +
      '<div style="display:flex;align-items:flex-end"><button class="btn btn-amber btn-full" onclick="addDraftItem()">+ Ajouter</button></div></div>' +
      (itemsHtml ? '<div style="margin-top:10px">' + itemsHtml + '</div>' : '') +
      '<div class="grid2" style="margin-top:8px">' +
      '<div><label>Remise globale (DT)</label><input type="number" step="0.001" value="' + draftGlobalDisc + '" oninput="window._setGDisc(this.value)" /></div>' +
      '<div style="display:flex;align-items:flex-end"><label style="display:flex;align-items:center;gap:6px;cursor:pointer;color:#f8fafc;margin-bottom:6px">' +
      '<input id="doc-deduct" type="checkbox" style="width:18px;height:18px;margin:0" ' + (draftDeductStock ? 'checked' : '') + ' onchange="window._setDeduct(this.checked)" />' +
      '<span>Déduire du stock</span></label></div></div>' +
      '<div style="margin-top:10px;padding:8px;background:#020617;border-radius:8px;font-size:12px">' +
      (totals.totalDisc > 0 ? '<div class="row" style="color:#fbbf24"><span>Remise totale déduite :</span><span>-' + fmt(totals.totalDisc) + '</span></div>' : '') +
      '<div class="row" style="font-size:15px;font-weight:900;margin-top:2px"><span>NET À PAYER TTC :</span><span style="color:#34d399">' + fmt(totals.netTTC) + '</span></div></div>' +
      '<button class="btn btn-emerald btn-full" style="margin-top:10px" onclick="saveDoc(\\'' + docType + '\\')">Valider ' + (docType === 'ORDER' ? 'la Commande' : 'la Facture') + '</button>' +
      '</div>';
  }

  window._setGDisc = function(v) { draftGlobalDisc = parseFloat(v) || 0; render(); };
  window._setDeduct = function(v) { draftDeductStock = !!v; };
  window._setClient = function(v) { draftClientId = v; };

  function render() {
    var main = document.getElementById('app-main');
    if (currentTab === 'stock') {
      var listHtml = state.products.map(function(p) {
        var ttc = p.sellPriceHT * (1 + (p.vatRate || 19)/100);
        return '<div class="card"><div class="row"><div><div style="font-weight:800;font-size:13px">' + esc(p.name) + '</div>' +
          '<div class="muted mono">' + esc(p.code) + ' · Prix TTC: ' + fmt(ttc) + '</div></div>' +
          '<span class="tag ' + (p.stockQty <= p.minStockAlert ? 'tag-err' : 'tag-ok') + '">Stock: ' + p.stockQty + '</span></div>' +
          '<div class="grid2" style="margin-top:8px">' +
          '<button class="btn btn-slate" onclick="adjustQty(\\'' + p.id + '\\', 1)">+1 Entrée</button>' +
          '<button class="btn btn-slate" onclick="adjustQty(\\'' + p.id + '\\', -1)">-1 Sortie</button></div></div>';
      }).join('');
      main.innerHTML =
        '<div class="grid2" style="margin-bottom:10px">' +
        '<div class="stat-box"><div class="stat-lbl">Articles</div><div class="stat-val">' + state.products.length + '</div></div>' +
        '<div class="stat-box"><div class="stat-lbl">Clients</div><div class="stat-val">' + state.clients.length + '</div></div></div>' +
        '<div class="card"><div style="font-weight:800;font-size:13px;color:#fbbf24">Nouvel Article Rapide</div>' +
        '<div class="grid2"><div><label>Désignation</label><input id="np-name" placeholder="Ex: Huile 5L" /></div>' +
        '<div><label>Code / EAN</label><input id="np-code" placeholder="ART-01" /></div></div>' +
        '<div class="grid3"><div><label>Prix TTC (DT)</label><input id="np-ttc" type="number" step="0.001" placeholder="0.000" /></div>' +
        '<div><label>TVA %</label><input id="np-vat" type="number" value="19" /></div>' +
        '<div><label>Stock initial</label><input id="np-qty" type="number" value="0" /></div></div>' +
        '<button class="btn btn-amber btn-full" style="margin-top:10px" onclick="addNewProduct()">Enregistrer l\\'article</button></div>' +
        (listHtml || '<div class="card muted" style="text-align:center">Aucun article enregistré.</div>');
    } else if (currentTab === 'orders') {
      var ordHtml = state.orders.map(function(o) {
        return '<div class="card"><div class="row"><div><strong class="mono">' + esc(o.orderNumber) + '</strong><div class="muted">' + esc(o.clientName) + ' · ' + new Date(o.date).toLocaleDateString('fr-FR') + '</div></div>' +
          '<div style="text-align:right"><div style="font-weight:800;color:#34d399">' + fmt(o.totalTTC) + '</div>' +
          (o.discountAmount > 0 ? '<div class="muted" style="color:#fbbf24">Remise: -' + fmt(o.discountAmount) + '</div>' : '') + '</div></div>' +
          '<div style="margin-top:8px"><button class="btn btn-slate btn-full" onclick="printDoc(\\'ORDER\\', \\'' + o.id + '\\')">Imprimer Bon</button></div></div>';
      }).join('');
      main.innerHTML = renderBuilder('ORDER') + (ordHtml || '<div class="card muted" style="text-align:center">Aucune commande.</div>');
    } else if (currentTab === 'invoices') {
      var invHtml = state.invoices.map(function(inv) {
        var stClass = inv.status === 'PAID' ? 'tag-ok' : (inv.status === 'PARTIAL' ? 'tag-warn' : 'tag-err');
        var stLabel = inv.status === 'PAID' ? 'Payée' : (inv.status === 'PARTIAL' ? 'Partiel' : 'Non payée');
        return '<div class="card"><div class="row"><div><strong class="mono">' + esc(inv.invoiceNumber) + '</strong> <span class="tag ' + stClass + '">' + stLabel + '</span>' +
          '<div class="muted">' + esc(inv.clientName) + ' · Stock: ' + (inv.deductStock ? 'Déduit' : 'Conservé tel quel') + '</div></div>' +
          '<div style="text-align:right"><div style="font-weight:900;color:#34d399">' + fmt(inv.totalTTC) + '</div>' +
          (inv.remainingAmount > 0 ? '<div class="muted" style="color:#fda4af">Reste: ' + fmt(inv.remainingAmount) + '</div>' : '') + '</div></div>' +
          (inv.remainingAmount > 0 ? '<div class="row" style="margin-top:8px"><input id="pay-amt-' + inv.id + '" type="number" step="0.001" value="' + inv.remainingAmount + '" style="margin:0" /><button class="btn btn-emerald" onclick="payInvoiceQuick(\\'' + inv.id + '\\')">Encaisser</button></div>' : '') +
          '<button class="btn btn-slate btn-full" style="margin-top:6px" onclick="printDoc(\\'INVOICE\\', \\'' + inv.id + '\\')">Imprimer Facture</button></div>';
      }).join('');
      main.innerHTML = renderBuilder('INVOICE') + (invHtml || '<div class="card muted" style="text-align:center">Aucune facture.</div>');
    } else {
      var payHtml = state.payments.map(function(p) {
        return '<div class="card"><div class="row"><div><strong class="mono">' + esc(p.paymentNumber) + '</strong><div class="muted">' + esc(p.clientName) + ' · ' + esc(p.invoiceNumber) + '</div></div>' +
          '<strong style="color:#34d399">' + fmt(p.amount) + '</strong></div></div>';
      }).join('');
      main.innerHTML =
        '<div class="card"><div style="font-weight:800;font-size:13px;color:#fbbf24;margin-bottom:6px">Synchronisation & Sauvegarde Hors-Ligne</div>' +
        '<p class="muted" style="margin-top:0">Exportez vos données en JSON pour les transférer vers votre ordinateur ou importez une sauvegarde JSON depuis l\\'application principale.</p>' +
        '<button class="btn btn-blue btn-full" onclick="exportBackupJson()">Exporter la sauvegarde (.JSON)</button>' +
        '<label class="btn btn-slate btn-full" style="margin-top:8px;text-align:center;color:#f8fafc">Importer une sauvegarde (.JSON)<input type="file" accept=".json,application/json" style="display:none" onchange="importBackupJson(this)" /></label></div>' +
        '<div style="font-weight:800;font-size:12px;margin:10px 0 6px;color:#94a3b8">HISTORIQUE DES RÈGLEMENTS (' + state.payments.length + ')</div>' +
        (payHtml || '<div class="card muted" style="text-align:center">Aucun règlement enregistré.</div>');
    }
  }

  render();
})();
</script>
</body>
</html>`;
}
