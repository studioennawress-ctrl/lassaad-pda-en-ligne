import { Order, Invoice, Payment, Product, StockEntry, StockMovement, PDAConfig } from '../types';
import { formatCurrency, formatDate, formatDateShort, resolvePaymentStatusInfo, getPaymentCashBreakdown, getPaymentReceivedCashBreakdown, getPaymentReturnedChangeBreakdown } from './formatters';
import {
  formatOrderItemQtyLabel,
  getItemDisplayQty,
  getItemSaleUnit,
  hasProductColisage,
  getPiecesPerCarton,
  getStockDisplayParts,
  getProductUnitShort,
  getCartonSellPriceHT,
  getCartonSellPriceTTC,
  getPieceSellPriceHT,
  getPieceSellPriceTTC,
  getStockSaleValueTTC,
  getStockPurchaseValueHT,
  findProductForOrderItem,
  getEffectiveDocumentDiscount,
  getResolvedDocumentTaxBreakdown,
} from './packaging';

export type ThermalPaperWidth = 32 | 48; // 32 cols = 58mm (384 dots), 48 cols = 80mm (576 dots)
export type ThermalEncoding = 'ASCII' | 'CP858';
export type PrinterLanguage = 'ZPL' | 'CPCL' | 'ESCPOS';
export type InvoicePrintMode = 'WITH_VAT' | 'TTC_ONLY';

// Interfaces minimales Web Bluetooth pour compatibilité TypeScript stricte
interface BTCharacteristic {
  uuid: string;
  properties: {
    write: boolean;
    writeWithoutResponse: boolean;
  };
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue: (value: BufferSource) => Promise<void>;
}

interface BTService {
  uuid: string;
  getCharacteristics: () => Promise<BTCharacteristic[]>;
}

interface BTGattServer {
  connected: boolean;
  connect: () => Promise<BTGattServer>;
  disconnect: () => void;
  getPrimaryServices: () => Promise<BTService[]>;
}

interface BTDevice {
  id: string;
  name?: string;
  gatt?: BTGattServer;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorWithBluetooth extends Navigator {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      filters?: Array<{ services?: string[]; namePrefix?: string }>;
      optionalServices?: string[];
    }) => Promise<BTDevice>;
  };
}

// UUIDs GATT pour imprimantes thermiques Bluetooth BLE
// Inclut le service officiel Zebra Link-OS (ZQ320 Plus, ZQ310, ZQ520, iMZ...) + ESC/POS génériques
const ZEBRA_SERVICE_UUID = '38eb4a80-c570-11e3-9507-0002a5d5c51b';
const ZEBRA_WRITE_CHAR_UUID = '38eb4a82-c570-11e3-9507-0002a5d5c51b';

const KNOWN_PRINTER_SERVICE_UUIDS = [
  ZEBRA_SERVICE_UUID, // Zebra Link-OS BLE Printer Service (ZQ320 Plus, ZQ5xx, ZD/ZT...)
  '000018f0-0000-1000-8000-00805f9b34fb', // Standard POS / Xprinter / Rongta / Zjiang
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // Star / Epson / Dual-mode POS
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // ISSC / Microchip Transparent UART
  '0000ff00-0000-1000-8000-00805f9b34fb', // Goojprt / MTP / Generic 58mm/80mm
  '0000ffe0-0000-1000-8000-00805f9b34fb', // HM-10 / JDY / BT05 Serial BLE
  '0000fee7-0000-1000-8000-00805f9b34fb', // Generic POS / Tencent
  '0000ae30-0000-1000-8000-00805f9b34fb', // Mini Thermal Printer AE30
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f', // Bixolon / Sewoo
  '0000180a-0000-1000-8000-00805f9b34fb', // Device Information
  '00001101-0000-1000-8000-00805f9b34fb', // SPP UUID
];

const PREFERRED_WRITE_CHAR_UUIDS = [
  ZEBRA_WRITE_CHAR_UUID, // Zebra "From Host to Printer" Characteristic
  '00002af1-0000-1000-8000-00805f9b34fb',
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000ffe1-0000-1000-8000-00805f9b34fb',
  '0000ae01-0000-1000-8000-00805f9b34fb',
  '0000fec7-0000-1000-8000-00805f9b34fb',
];

export interface NativePairedPrinter {
  name: string;
  address: string;
  isZebra: boolean;
}

const NATIVE_BT_STORAGE_KEY = 'stockpda_native_bt_printer';

function loadSavedNativePrinter(): NativePairedPrinter | null {
  try {
    const raw = localStorage.getItem(NATIVE_BT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NativePairedPrinter;
    if (parsed && parsed.address) return parsed;
    return null;
  } catch {
    return null;
  }
}

let connectedDevice: BTDevice | null = null;
let writeCharacteristic: BTCharacteristic | null = null;
let disconnectListener: (() => void) | null = null;
let selectedNativePrinter: NativePairedPrinter | null = loadSavedNativePrinter();

export interface BluetoothStatus {
  supported: boolean;
  connected: boolean;
  deviceName: string | null;
  isZebra: boolean;
  mode: 'NATIVE_ANDROID' | 'WEB_BLE';
  address?: string | null;
}

export function isNativeAndroidBluetoothAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.ZitouniAndroid &&
      typeof window.ZitouniAndroid.listPairedBluetoothPrinters === 'function' &&
      typeof window.ZitouniAndroid.printBluetoothRaw === 'function'
  );
}

export function isWebBluetoothSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as NavigatorWithBluetooth;
  return Boolean(nav.bluetooth && typeof nav.bluetooth.requestDevice === 'function');
}

export function isZebraPrinterMatch(name?: string | null, charUuid?: string | null): boolean {
  if (charUuid && charUuid.toLowerCase() === ZEBRA_WRITE_CHAR_UUID) return true;
  if (!name) return false;
  return /zebra|zq\d|imz|ql|zd\d|zt\d|zr\d|xxz/i.test(name);
}

export function getBluetoothStatus(): BluetoothStatus {
  if (isNativeAndroidBluetoothAvailable()) {
    return {
      supported: true,
      connected: Boolean(selectedNativePrinter),
      deviceName: selectedNativePrinter?.name || null,
      isZebra: Boolean(selectedNativePrinter?.isZebra),
      mode: 'NATIVE_ANDROID',
      address: selectedNativePrinter?.address || null,
    };
  }
  const isConnected = Boolean(connectedDevice?.gatt?.connected && writeCharacteristic);
  return {
    supported: isWebBluetoothSupported(),
    connected: isConnected,
    deviceName: connectedDevice?.name || null,
    isZebra: isZebraPrinterMatch(connectedDevice?.name, writeCharacteristic?.uuid),
    mode: 'WEB_BLE',
    address: null,
  };
}

export function listNativePairedPrinters(): NativePairedPrinter[] {
  if (!isNativeAndroidBluetoothAvailable() || !window.ZitouniAndroid?.listPairedBluetoothPrinters) {
    throw new Error('Pont Bluetooth Android natif indisponible.');
  }
  const raw = window.ZitouniAndroid.listPairedBluetoothPrinters();
  let parsed: { devices?: NativePairedPrinter[]; error?: string } = {};
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Réponse Bluetooth Android invalide.');
  }

  if (parsed.error === 'PERMISSION_REQUIRED') {
    throw new Error(
      'Autorisation Bluetooth Android requise : acceptez la demande « Appareils à proximité / Bluetooth » puis réessayez.'
    );
  }
  if (parsed.error === 'BLUETOOTH_DISABLED') {
    throw new Error('Le Bluetooth est désactivé sur votre téléphone. Activez-le puis réessayez.');
  }
  if (parsed.error === 'NO_BLUETOOTH_ADAPTER') {
    throw new Error('Aucun module Bluetooth détecté sur cet appareil.');
  }
  if (parsed.error) {
    throw new Error(parsed.error);
  }

  return Array.isArray(parsed.devices) ? parsed.devices : [];
}

export function selectNativeBluetoothPrinter(printer: NativePairedPrinter): void {
  selectedNativePrinter = printer;
  try {
    localStorage.setItem(NATIVE_BT_STORAGE_KEY, JSON.stringify(printer));
  } catch {
    // Ignore storage error
  }
}

async function resolveWritableCharacteristic(server: BTGattServer): Promise<BTCharacteristic | null> {
  const services = await server.getPrimaryServices();
  const candidates: BTCharacteristic[] = [];

  for (const service of services) {
    try {
      const chars = await service.getCharacteristics();
      for (const char of chars) {
        if (char.properties.writeWithoutResponse || char.properties.write) {
          candidates.push(char);
        }
      }
    } catch {
      // Certains services systèmes refusent la lecture : on continue
    }
  }

  if (candidates.length === 0) return null;

  for (const preferred of PREFERRED_WRITE_CHAR_UUIDS) {
    const match = candidates.find((c) => c.uuid.toLowerCase() === preferred);
    if (match) return match;
  }

  const noResp = candidates.find((c) => c.properties.writeWithoutResponse);
  return noResp || candidates[0];
}

export async function connectBluetoothPrinter(): Promise<{
  deviceName: string;
  isZebra: boolean;
}> {
  if (!isWebBluetoothSupported()) {
    throw new Error(
      'Web Bluetooth (BLE) indisponible dans ce navigateur ou bloqué par une vue intégrée. Ouvrez l\'application directement dans Google Chrome sur Android (avec Localisation/GPS activée) ou utilisez « Imprimer Système » avec l\'application gratuite Zebra Print.'
    );
  }

  const nav = navigator as NavigatorWithBluetooth;
  let device: BTDevice;

  try {
    device = await nav.bluetooth!.requestDevice({
      acceptAllDevices: true,
      optionalServices: KNOWN_PRINTER_SERVICE_UUIDS,
    });
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    if (err?.name === 'NotFoundError' || msg.toLowerCase().includes('cancel')) {
      throw new Error('Sélection d\'imprimante Bluetooth annulée.');
    }
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('policy')) {
      throw new Error(
        'Accès Bluetooth bloqué par les permissions du navigateur/iframe. Ouvrez l\'URL directement dans Google Chrome ou utilisez Zebra Print via « Système 80mm ».'
      );
    }
    throw new Error(`Erreur recherche Bluetooth : ${msg}`);
  }

  if (!device.gatt) {
    throw new Error(
      `L'appareil "${device.name || 'Imprimante'}" n'expose pas de profil BLE GATT. Sur Zebra ZQ320 Plus, vérifiez que Bluetooth Low Energy (BLE) est activé ou utilisez l'appli officielle Zebra Print via « Système 80mm ».`
    );
  }

  if (connectedDevice && disconnectListener && connectedDevice.removeEventListener) {
    connectedDevice.removeEventListener('gattserverdisconnected', disconnectListener);
  }

  const server = await device.gatt.connect();
  const char = await resolveWritableCharacteristic(server);

  if (!char) {
    try {
      server.disconnect();
    } catch {
      // ignore
    }
    throw new Error(
      `Imprimante "${device.name || 'Bluetooth'}" connectée, mais aucun canal d'écriture BLE compatible trouvé. Pour une Zebra ZQ320 Plus en Bluetooth Classique, utilisez l'application officielle Zebra Print (Play Store) puis cliquez sur « Système 80mm ».`
    );
  }

  connectedDevice = device;
  writeCharacteristic = char;
  disconnectListener = () => {
    writeCharacteristic = null;
  };
  device.addEventListener('gattserverdisconnected', disconnectListener);

  const label = device.name || 'Imprimante Bluetooth';
  const isZebra = isZebraPrinterMatch(label, char.uuid);
  try {
    localStorage.setItem('stockpda_bt_last_name', label);
  } catch {
    // ignore
  }

  return { deviceName: label, isZebra };
}

export function disconnectBluetoothPrinter(): void {
  if (selectedNativePrinter) {
    selectedNativePrinter = null;
    try {
      localStorage.removeItem(NATIVE_BT_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  try {
    if (connectedDevice?.gatt?.connected) {
      connectedDevice.gatt.disconnect();
    }
  } catch {
    // ignore
  }
  connectedDevice = null;
  writeCharacteristic = null;
}

async function writeChunk(char: BTCharacteristic, chunk: Uint8Array): Promise<void> {
  const copy = new Uint8Array(chunk.length);
  copy.set(chunk);
  const buffer = copy.buffer as ArrayBuffer;
  if (char.properties.writeWithoutResponse && typeof char.writeValueWithoutResponse === 'function') {
    await char.writeValueWithoutResponse(buffer);
  } else if (char.properties.write && typeof char.writeValueWithResponse === 'function') {
    await char.writeValueWithResponse(buffer);
  } else {
    await char.writeValue(buffer);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function printBytesOverBluetooth(bytes: Uint8Array): Promise<{
  deviceName: string;
  isZebra: boolean;
}> {
  if (isNativeAndroidBluetoothAvailable() && window.ZitouniAndroid?.printBluetoothRaw) {
    if (!selectedNativePrinter) {
      const paired = listNativePairedPrinters();
      if (paired.length === 0) {
        throw new Error(
          'Aucune imprimante Bluetooth appairée dans les paramètres Android. Associez d’abord votre imprimante dans Paramètres > Bluetooth du téléphone.'
        );
      }
      const autoPick =
        paired.find((d) => d.isZebra || /printer|pos|xp-|mpt|rpp|bixolon|epson/i.test(d.name)) ||
        paired[0];
      if (paired.length === 1) {
        selectNativeBluetoothPrinter(autoPick);
      } else {
        throw new Error('SELECT_NATIVE_PRINTER');
      }
    }

    const base64 = bytesToBase64(bytes);
    const res = window.ZitouniAndroid.printBluetoothRaw(selectedNativePrinter!.address, base64);
    if (res === 'OK') {
      return {
        deviceName: selectedNativePrinter!.name,
        isZebra: selectedNativePrinter!.isZebra,
      };
    }
    if (res === 'ERROR:PERMISSION_REQUIRED') {
      throw new Error(
        'Autorisation Bluetooth Android requise : acceptez la demande « Appareils à proximité » puis relancez l’impression.'
      );
    }
    throw new Error(
      res.startsWith('ERROR:')
        ? `${res.slice(6)} Vérifiez que "${selectedNativePrinter!.name}" est allumée et à portée.`
        : 'Échec de l’envoi vers l’imprimante Bluetooth.'
    );
  }

  if (!connectedDevice) {
    await connectBluetoothPrinter();
  }

  if (connectedDevice && (!connectedDevice.gatt?.connected || !writeCharacteristic)) {
    const server = await connectedDevice.gatt!.connect();
    writeCharacteristic = await resolveWritableCharacteristic(server);
  }

  if (!connectedDevice || !writeCharacteristic) {
    throw new Error('Impossible de se connecter au canal d\'écriture de l\'imprimante Bluetooth.');
  }

  const CHUNK_SIZE = 20;
  for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
    const slice = bytes.subarray(offset, Math.min(offset + CHUNK_SIZE, bytes.length));
    try {
      await writeChunk(writeCharacteristic, slice);
    } catch {
      await delay(60);
      await writeChunk(writeCharacteristic, slice);
    }
    await delay(15);
  }

  return {
    deviceName: connectedDevice.name || 'Imprimante Bluetooth',
    isZebra: isZebraPrinterMatch(connectedDevice.name, writeCharacteristic.uuid),
  };
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const sub = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function buildRawBtBase64Url(bytes: Uint8Array): string {
  return `rawbt:base64,${bytesToBase64(bytes)}`;
}

export function triggerRawBtPrint(bytes: Uint8Array): void {
  const url = buildRawBtBase64Url(bytes);
  if (typeof window !== 'undefined' && window.ZitouniAndroid?.openRawBtUrl) {
    const res = window.ZitouniAndroid.openRawBtUrl(url);
    if (res.startsWith('ERROR:')) {
      throw new Error(res.slice(6));
    }
    return;
  }
  const link = document.createElement('a');
  link.href = url;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (document.body.contains(link)) {
      document.body.removeChild(link);
    }
  }, 500);
}

// ---------------- NORMALISATION TEXTE ----------------

const CP858_MAP: Record<string, number> = {
  'Ç': 0x80, 'ü': 0x81, 'é': 0x82, 'â': 0x83, 'ä': 0x84, 'à': 0x85,
  'ç': 0x87, 'ê': 0x88, 'ë': 0x89, 'è': 0x8a, 'ï': 0x8b, 'î': 0x8c,
  'ì': 0x8d, 'Ä': 0x8e, 'É': 0x90, 'ô': 0x93, 'ö': 0x94, 'ò': 0x95,
  'û': 0x96, 'ù': 0x97, 'ÿ': 0x98, 'Ö': 0x99, 'Ü': 0x9a, '€': 0xd5,
  '°': 0xf8, 'À': 0xb7, 'Â': 0xb6, 'È': 0xd4, 'Ê': 0xd2, 'Ë': 0xd3,
  'Î': 0xd7, 'Ï': 0xd8, 'Ô': 0xe2, 'Ù': 0xeb, 'Û': 0xea, '·': 0x2d,
  '—': 0x2d, '–': 0x2d, '’': 0x27, '‘': 0x27, '«': 0x22, '»': 0x22,
  '→': 0x3e,
};

const ASCII_TRANSLIT: Record<string, string> = {
  'à': 'a', 'â': 'a', 'ä': 'a', 'á': 'a',
  'À': 'A', 'Â': 'A', 'Ä': 'A', 'Á': 'A',
  'ç': 'c', 'Ç': 'C',
  'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
  'É': 'E', 'È': 'E', 'Ê': 'E', 'Ë': 'E',
  'î': 'i', 'ï': 'i', 'í': 'i', 'ì': 'i',
  'Î': 'I', 'Ï': 'I', 'Í': 'I',
  'ô': 'o', 'ö': 'o', 'ò': 'o', 'ó': 'o',
  'Ô': 'O', 'Ö': 'O', 'Ò': 'O',
  'ù': 'u', 'û': 'u', 'ü': 'u', 'ú': 'u',
  'Ù': 'U', 'Û': 'U', 'Ü': 'U',
  'ÿ': 'y', 'Ÿ': 'Y',
  '°': 'o', '€': 'EUR', '·': '-', '—': '-', '–': '-',
  '’': "'", '‘': "'", '«': '"', '»': '"', '→': '->', '✓': 'OK', '⚠️': '!', '⚠': '!',
};

function toSafeAscii(input: string): string {
  let res = '';
  for (const ch of String(input ?? '')) {
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code <= 0x7e) {
      res += ch;
    } else if (ASCII_TRANSLIT[ch]) {
      res += ASCII_TRANSLIT[ch];
    } else {
      const norm = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      for (const c of norm) {
        const nc = c.charCodeAt(0);
        if (nc >= 0x20 && nc <= 0x7e) res += c;
      }
    }
  }
  return res;
}

function sanitizeEscPosString(input: string, encoding: ThermalEncoding): number[] {
  const str = String(input ?? '');
  const out: number[] = [];

  for (const ch of str) {
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code <= 0x7e) {
      out.push(code);
      continue;
    }
    if (ch === '\n') {
      out.push(0x0a);
      continue;
    }
    if (encoding === 'CP858' && CP858_MAP[ch] !== undefined) {
      out.push(CP858_MAP[ch]);
      continue;
    }
    const ascii = ASCII_TRANSLIT[ch];
    if (ascii) {
      for (let i = 0; i < ascii.length; i++) out.push(ascii.charCodeAt(i));
      continue;
    }
    const normalized = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    for (let i = 0; i < normalized.length; i++) {
      const nc = normalized.charCodeAt(i);
      if (nc >= 0x20 && nc <= 0x7e) out.push(nc);
    }
  }
  return out;
}

function wrapToLines(text: string, maxWidth: number): string[] {
  const clean = toSafeAscii(text).trim();
  if (!clean) return [''];
  if (clean.length <= maxWidth) return [text];

  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (toSafeAscii(candidate).length > maxWidth) {
      if (current) lines.push(current);
      if (toSafeAscii(w).length > maxWidth) {
        lines.push(w.slice(0, maxWidth));
        current = w.slice(maxWidth);
      } else {
        current = w;
      }
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// ---------------- MODÈLE UNIFIÉ DE LIGNES ----------------

type AlignMode = 'LEFT' | 'CENTER' | 'RIGHT';
type FontSizeMode = 'NORMAL' | 'TALL' | 'WIDE' | 'LARGE';

interface ReceiptLine {
  kind: 'text' | 'row' | 'hr' | 'doubleHr';
  text?: string;
  left?: string;
  right?: string;
  align?: AlignMode;
  bold?: boolean;
  size?: FontSizeMode;
}

class ReceiptLayout {
  public readonly lines: ReceiptLine[] = [];
  public readonly width: ThermalPaperWidth;

  constructor(width: ThermalPaperWidth) {
    this.width = width;
  }

  writeLine(text = '', opts?: { align?: AlignMode; bold?: boolean; size?: FontSizeMode }): this {
    this.lines.push({
      kind: 'text',
      text,
      align: opts?.align || 'LEFT',
      bold: opts?.bold || false,
      size: opts?.size || 'NORMAL',
    });
    return this;
  }

  wrapText(text: string, opts?: { align?: AlignMode; bold?: boolean; size?: FontSizeMode }): this {
    const effectiveWidth = opts?.size === 'WIDE' || opts?.size === 'LARGE' ? Math.floor(this.width / 2) : this.width;
    const chunks = wrapToLines(text, Math.max(12, effectiveWidth));
    for (const c of chunks) {
      this.writeLine(c, opts);
    }
    return this;
  }

  row(left: string, right: string, opts?: { bold?: boolean; size?: FontSizeMode }): this {
    const leftLen = toSafeAscii(left).length;
    const rightLen = toSafeAscii(right).length;
    if (leftLen + 1 + rightLen <= this.width) {
      this.lines.push({
        kind: 'row',
        left,
        right,
        bold: opts?.bold || false,
        size: opts?.size || 'NORMAL',
      });
    } else {
      this.wrapText(left, { align: 'LEFT', bold: opts?.bold, size: opts?.size });
      this.writeLine(right, { align: 'RIGHT', bold: opts?.bold, size: opts?.size });
    }
    return this;
  }

  hr(): this {
    this.lines.push({ kind: 'hr' });
    return this;
  }

  doubleHr(): this {
    this.lines.push({ kind: 'doubleHr' });
    return this;
  }
}

// ---------------- ENCODEURS : ESC/POS, ZEBRA ZPL, ZEBRA CPCL ----------------

function encodeEscPos(lines: ReceiptLine[], width: ThermalPaperWidth, encoding: ThermalEncoding): Uint8Array {
  const buf: number[] = [];
  const push = (...bytes: number[]) => buf.push(...bytes);

  // ESC @ (Init)
  push(0x1b, 0x40);
  if (encoding === 'CP858') {
    push(0x1b, 0x74, 19);
  }

  for (const line of lines) {
    if (line.kind === 'hr') {
      push(0x1b, 0x61, 0, 0x1b, 0x45, 0, 0x1d, 0x21, 0x00);
      buf.push(...sanitizeEscPosString('-'.repeat(width), encoding), 0x0a);
      continue;
    }
    if (line.kind === 'doubleHr') {
      push(0x1b, 0x61, 0, 0x1b, 0x45, 0, 0x1d, 0x21, 0x00);
      buf.push(...sanitizeEscPosString('='.repeat(width), encoding), 0x0a);
      continue;
    }

    const alignVal = line.align === 'CENTER' ? 1 : line.align === 'RIGHT' ? 2 : 0;
    const sizeVal =
      line.size === 'TALL' ? 0x01 : line.size === 'WIDE' ? 0x10 : line.size === 'LARGE' ? 0x11 : 0x00;

    push(0x1b, 0x61, alignVal);
    push(0x1b, 0x45, line.bold ? 1 : 0);
    push(0x1d, 0x21, sizeVal);

    if (line.kind === 'row') {
      const l = line.left || '';
      const r = line.right || '';
      const spaces = ' '.repeat(Math.max(1, width - toSafeAscii(l).length - toSafeAscii(r).length));
      buf.push(...sanitizeEscPosString(`${l}${spaces}${r}`, encoding), 0x0a);
    } else {
      buf.push(...sanitizeEscPosString(line.text || '', encoding), 0x0a);
    }
  }

  // Avance papier + Coupe partielle
  push(0x1b, 0x64, 4);
  push(0x1d, 0x56, 0x42, 0x00);
  return new Uint8Array(buf);
}

function cleanZplField(str: string): string {
  return toSafeAscii(str).replace(/[\^~]/g, ' ');
}

function encodeZpl(lines: ReceiptLine[], width: ThermalPaperWidth): Uint8Array {
  // Zebra ZQ320 Plus = 203 DPI : 80mm (72mm imprimable) = 576 dots ; 58mm = 384 dots
  const pw = width === 48 ? 576 : 384;
  const marginX = 12;
  const boxW = pw - marginX * 2;
  let y = 24;
  const bodyCmds: string[] = [];

  for (const line of lines) {
    if (line.kind === 'hr') {
      bodyCmds.push(`^FO${marginX},${y + 6}^GB${boxW},2,2^FS`);
      y += 16;
      continue;
    }
    if (line.kind === 'doubleHr') {
      bodyCmds.push(`^FO${marginX},${y + 4}^GB${boxW},3,3^FS`);
      bodyCmds.push(`^FO${marginX},${y + 10}^GB${boxW},2,2^FS`);
      y += 20;
      continue;
    }

    const isTall = line.size === 'TALL' || line.size === 'LARGE';
    const isWide = line.size === 'WIDE' || line.size === 'LARGE';
    const fontH = isTall ? 28 : 19;
    const fontW = isWide ? 18 : 10;
    const stepY = isTall ? 36 : 26;

    if (line.kind === 'row') {
      const l = cleanZplField(line.left || '');
      const r = cleanZplField(line.right || '');
      bodyCmds.push(`^FO${marginX},${y}^ADN,${fontH},${fontW}^FD${l}^FS`);
      bodyCmds.push(`^FO${marginX},${y}^ADN,${fontH},${fontW}^FB${boxW},1,0,R^FD${r}^FS`);
      if (line.bold) {
        bodyCmds.push(`^FO${marginX + 1},${y}^ADN,${fontH},${fontW}^FD${l}^FS`);
        bodyCmds.push(`^FO${marginX + 1},${y}^ADN,${fontH},${fontW}^FB${boxW},1,0,R^FD${r}^FS`);
      }
      y += stepY;
      continue;
    }

    const txt = cleanZplField(line.text || '');
    const zAlign = line.align === 'CENTER' ? 'C' : line.align === 'RIGHT' ? 'R' : 'L';
    bodyCmds.push(`^FO${marginX},${y}^ADN,${fontH},${fontW}^FB${boxW},1,0,${zAlign}^FD${txt}^FS`);
    if (line.bold) {
      bodyCmds.push(`^FO${marginX + 1},${y}^ADN,${fontH},${fontW}^FB${boxW},1,0,${zAlign}^FD${txt}^FS`);
    }
    y += stepY;
  }

  const totalHeight = y + 60;
  const zpl = [
    '^XA',
    '^CI0',
    '^MNN',
    `^PW${pw}`,
    `^LL${totalHeight}`,
    '^LH0,0',
    ...bodyCmds,
    '^XZ',
  ].join('\r\n') + '\r\n';

  return new TextEncoder().encode(zpl);
}

function encodeCpcl(lines: ReceiptLine[], width: ThermalPaperWidth): Uint8Array {
  const pw = width === 48 ? 576 : 384;
  const marginX = 8;
  const rightEdge = pw - 8;
  let y = 20;
  const cmds: string[] = [];

  for (const line of lines) {
    if (line.kind === 'hr') {
      cmds.push(`LINE ${marginX} ${y + 6} ${rightEdge} ${y + 6} 2`);
      y += 16;
      continue;
    }
    if (line.kind === 'doubleHr') {
      cmds.push(`LINE ${marginX} ${y + 4} ${rightEdge} ${y + 4} 3`);
      cmds.push(`LINE ${marginX} ${y + 10} ${rightEdge} ${y + 10} 2`);
      y += 20;
      continue;
    }

    const isTall = line.size === 'TALL' || line.size === 'LARGE';
    const isWide = line.size === 'WIDE' || line.size === 'LARGE';
    const stepY = isTall ? 42 : 28;

    if (line.bold) cmds.push('SETBOLD 1');
    if (isTall || isWide) {
      cmds.push(`SETMAG ${isWide ? 2 : 1} ${isTall ? 2 : 1}`);
    }

    if (line.kind === 'row') {
      const l = toSafeAscii(line.left || '');
      const r = toSafeAscii(line.right || '');
      const spaces = ' '.repeat(Math.max(1, width - l.length - r.length));
      cmds.push(`LEFT`);
      cmds.push(`T 7 0 ${marginX} ${y} ${l}${spaces}${r}`);
    } else {
      const txt = toSafeAscii(line.text || '');
      if (line.align === 'CENTER') {
        cmds.push(`CENTER ${pw}`);
        cmds.push(`T 7 0 0 ${y} ${txt}`);
        cmds.push('LEFT');
      } else if (line.align === 'RIGHT') {
        const pad = ' '.repeat(Math.max(0, width - txt.length));
        cmds.push('LEFT');
        cmds.push(`T 7 0 ${marginX} ${y} ${pad}${txt}`);
      } else {
        cmds.push('LEFT');
        cmds.push(`T 7 0 ${marginX} ${y} ${txt}`);
      }
    }

    if (isTall || isWide) cmds.push('SETMAG 1 1');
    if (line.bold) cmds.push('SETBOLD 0');
    y += stepY;
  }

  const totalHeight = y + 60;
  const header = `! 0 200 200 ${totalHeight} 1\r\nPW ${pw}\r\nJOURNAL\r\n`;
  const footer = 'PRINT\r\n';
  const full = `${header}${cmds.join('\r\n')}\r\n${footer}`;
  return new TextEncoder().encode(full);
}

function encodeLayout(
  layout: ReceiptLayout,
  language: PrinterLanguage,
  encoding: ThermalEncoding
): Uint8Array {
  if (language === 'ZPL') {
    return encodeZpl(layout.lines, layout.width);
  }
  if (language === 'CPCL') {
    return encodeCpcl(layout.lines, layout.width);
  }
  return encodeEscPos(layout.lines, layout.width, encoding);
}

// ---------------- BUILDERS DOCUMENTS ----------------

export function buildTestTicketBytes(
  companyName = 'Ste Zitouni Freres de commerce',
  width: ThermalPaperWidth = 48,
  encoding: ThermalEncoding = 'ASCII',
  language: PrinterLanguage = 'ZPL'
): Uint8Array {
  const b = new ReceiptLayout(width);
  b.writeLine('TEST IMPRESSION BT', { align: 'CENTER', bold: true, size: 'WIDE' })
    .wrapText(companyName, { align: 'CENTER', bold: true })
    .writeLine(new Date().toLocaleString('fr-FR'), { align: 'CENTER' })
    .hr()
    .writeLine(`Protocole      : ${language}`)
    .writeLine(`Largeur ticket : ${width === 48 ? '80mm (48 col)' : '58mm (32 col)'}`)
    .writeLine(`Encodage       : ${encoding}`)
    .writeLine('Statut         : CONNEXION OK')
    .hr()
    .writeLine('Imprimante prete - StockPDA Pro', { align: 'CENTER', bold: true });

  return encodeLayout(b, language, encoding);
}

export interface EscPosDocumentParams {
  type:
    | 'ORDER'
    | 'INVOICE'
    | 'INVOICES_JOURNAL'
    | 'PAYMENT'
    | 'PAYMENTS_JOURNAL'
    | 'STOCK_PRODUCT'
    | 'STOCK_REPORT'
    | 'STOCK_ENTRY'
    | 'INVOICES_DETAILED_REPORT'
    | 'CLIENTS_CREDIT_REPORT'
    | 'CLIENT_ACCOUNT_STATEMENT'
    | 'MARGIN_REPORT'
    | 'TREASURY_REPORT'
    | 'BON_SORTIE_REPORT'
    | 'CREDIT_IN_OUT_REPORT';
  item: any;
  config: PDAConfig;
  docCode: string;
  docTitle: string;
  paperWidth: ThermalPaperWidth;
  encoding: ThermalEncoding;
  language?: PrinterLanguage;
  invoicePrintMode?: InvoicePrintMode;
  productDepotLabel?: string;
  productQtyInDepot?: number;
  productMovements?: StockMovement[];
  reportDepotLabel?: string;
  reportProducts?: Product[];
  products?: Product[];
  getProductStockInScope?: (product: Product) => number;
}

export function buildDocumentBytes(params: EscPosDocumentParams): Uint8Array {
  const {
    type,
    item,
    config,
    docCode,
    docTitle,
    paperWidth,
    encoding,
    language = 'ESCPOS',
    invoicePrintMode = 'WITH_VAT',
    productDepotLabel = '',
    productQtyInDepot = 0,
    productMovements = [],
    reportDepotLabel = '',
    reportProducts = [],
    products = [],
    getProductStockInScope,
  } = params;

  const b = new ReceiptLayout(paperWidth);
  const nowStr = `${new Date().toLocaleDateString('fr-FR')} ${new Date().toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;

  b.wrapText(config.companyName || 'Ste Zitouni Freres de commerce', {
    align: 'CENTER',
    bold: true,
    size: paperWidth === 48 ? 'WIDE' : 'NORMAL',
  })
    .writeLine(`MF : ${config.companyMF || '1854487SPM000'}`, { align: 'CENTER', bold: true })
    .writeLine(`Tel : ${config.companyPhone || '98405183 / 98231795'}`, { align: 'CENTER' });
  if (config.companyAddress) {
    b.wrapText(config.companyAddress, { align: 'CENTER' });
  }
  b.writeLine(`PDA: ${config.deviceSerial} | Op: ${config.operatorName || 'Principal'}`, {
    align: 'CENTER',
  })
    .writeLine(`Edite le ${nowStr}`, { align: 'CENTER' })
    .doubleHr();

  b.writeLine(docTitle, { align: 'CENTER', bold: true })
    .writeLine(`N° ${docCode}`, { align: 'CENTER', bold: true, size: 'TALL' });

  if (type === 'INVOICE' && item?.status === 'CANCELLED') {
    b.writeLine('*** FACTURE ANNULEE ***', { align: 'CENTER', bold: true, size: 'WIDE' });
    if (item.cancelReason) {
      b.wrapText(`Motif : ${item.cancelReason}`, { align: 'CENTER' });
    }
  }

  if ((type === 'INVOICE' || type === 'ORDER') && item) {
    b.writeLine(`Date : ${formatDate(item.date)}`, { align: 'CENTER' });
  } else if (type === 'STOCK_ENTRY' && item) {
    b.writeLine(`Reception : ${formatDate(item.date)}`, { align: 'CENTER' });
  }
  b.hr();

  // 1. FACTURE CLIENT ou BON DE COMMANDE
  if ((type === 'INVOICE' || type === 'ORDER') && item) {
    const isInvoice = type === 'INVOICE';
    const doc = item as Invoice | Order;
    const inv = isInvoice ? (item as Invoice) : null;
    const isTtcOnlyInvoice = isInvoice && invoicePrintMode === 'TTC_ONLY';

    if (isInvoice) {
      b.writeLine(isTtcOnlyInvoice ? '(MODE FACTURE TTC)' : '(FACTURE AVEC TVA)', {
        align: 'CENTER',
        bold: true,
      });
    }

    b.row('CLIENT :', String(doc.clientName || '').toUpperCase(), { bold: true });
    if (inv?.clientMF) b.row('MF CLIENT :', String(inv.clientMF).toUpperCase(), { bold: true });
    if (inv?.clientAddress) b.wrapText(`Adr : ${inv.clientAddress}`);
    if (inv?.clientPhone || doc.clientPhone) b.writeLine(`Tel : ${inv?.clientPhone || doc.clientPhone}`);
    if (doc.depotName) b.row('DEPOT :', doc.depotName);
    if (inv?.driverName) b.row('CHAUFFEUR :', String(inv.driverName).toUpperCase(), { bold: true });
    if (inv?.vehiclePlate) b.row('MATRICULE :', String(inv.vehiclePlate).toUpperCase(), { bold: true });
    if (inv?.orderNumber) b.row('REF CMD :', inv.orderNumber);
    b.hr();

    b.row('ARTICLE (QTE x PU TTC)', 'TOTAL TTC', { bold: true }).hr();

    const catalogProducts = products.length > 0 ? products : reportProducts;
    doc.items.forEach((it, idx) => {
      const prodRef = findProductForOrderItem(catalogProducts, it);
      const saleUnit = getItemSaleUnit(it, prodRef);
      const displayQty = getItemDisplayQty(it, prodRef);
      const unitDisplayTTC = it.totalTTC / Math.max(1, displayQty);
      b.row(`${idx + 1}. ${it.productName}`, formatCurrency(it.totalTTC), { bold: true });
      const remLabel = it.discountPercent > 0 ? ` (-${it.discountPercent}%)` : '';
      b.writeLine(
        `   ${formatOrderItemQtyLabel(it, true, prodRef)} x ${formatCurrency(unitDisplayTTC)} TTC${saleUnit === 'CARTON' ? '/ctn' : ''}${remLabel}`
      );
    });

    b.hr();

    const docDisc = getEffectiveDocumentDiscount(doc);

    const timbreVal = isInvoice ? inv?.timbreFiscal || 0 : 0;
    const brutTTC =
      docDisc > 0.005
        ? doc.totalBrutTTC || Math.max(0, doc.totalTTC - timbreVal) + docDisc
        : Math.max(0, doc.totalTTC - timbreVal);

    if (docDisc > 0.005) {
      b.row('Total Brut TTC :', formatCurrency(brutTTC));
      b.row('Remise Deduite :', `- ${formatCurrency(docDisc)}`, { bold: true });
    }
    if (!isTtcOnlyInvoice) {
      const docTax = getResolvedDocumentTaxBreakdown(
        doc,
        config.taxRateDefault || 19,
        catalogProducts
      );
      b.row('Total Net HT :', formatCurrency(docTax.totalHT));
      b.row(`${docTax.vatLabel} :`, formatCurrency(docTax.totalVAT));
    }
    if (isInvoice && timbreVal > 0) {
      b.row('Timbre Fiscal :', `+ ${formatCurrency(timbreVal)}`, { bold: true });
    }
    b.doubleHr();
    b.row('NET A PAYER TTC:', formatCurrency(doc.totalTTC), { bold: true, size: 'TALL' });

    if (isInvoice && inv) {
      b.hr();
      b.row('Deja Regle :', formatCurrency(inv.paidAmount));
      b.row('SOLDE RESTANT DU :', formatCurrency(inv.remainingAmount), { bold: true });
    }
  }

  // 2. REÇU D'ENCAISSEMENT
  else if (type === 'PAYMENT' && item) {
    const pay = item as Payment;
    const payStatus = resolvePaymentStatusInfo({
      payment: pay,
      montantRestantClient: typeof pay.balanceAfter === 'number' ? pay.balanceAfter : 0,
    });
    b.writeLine(payStatus.statusLabel, { align: 'CENTER', bold: true });
    b.row(payStatus.scope === 'INVOICE' ? 'Facture Ref :' : 'Imputation :', pay.invoiceNumber);
    b.row('Client :', pay.clientName);
    b.row('Mode :', pay.method === 'CASH' ? 'Especes' : pay.method === 'CHECK' ? 'Cheque' : pay.method === 'CARD' ? 'Carte CB' : 'Virement');
    if (pay.method === 'CASH') {
      const split = getPaymentCashBreakdown(pay);
      b.row('  Net Billets :', `${split.billets >= 0 ? '+' : ''}${formatCurrency(split.billets)}`);
      b.row('  Net Monnaie :', `${split.monnaie >= 0 ? '+' : ''}${formatCurrency(split.monnaie)}`);
    }
    b.doubleHr();
    if (
      (payStatus.scope === 'INVOICE' || payStatus.scope === 'INITIAL_BALANCE') &&
      typeof payStatus.invoiceBefore === 'number' &&
      typeof payStatus.invoiceAfter === 'number'
    ) {
      b.row(
        payStatus.scope === 'INITIAL_BALANCE' ? 'Ancien Solde Avant :' : 'Reste Fact. Avant :',
        formatCurrency(payStatus.invoiceBefore)
      );
      b.row(
        payStatus.scope === 'INITIAL_BALANCE' ? 'RESTE ANCIEN SOLDE :' : 'RESTE SUR FACTURE :',
        formatCurrency(payStatus.invoiceAfter),
        { bold: true }
      );
    }
    if (typeof pay.balanceBefore === 'number') {
      b.row('SOLDE TOTAL COMPTE :', formatCurrency(pay.balanceBefore), { bold: true });
    }
    b.row('MONTANT REGLEMENT :', formatCurrency(pay.amount), { bold: true, size: 'TALL' });
    if (typeof pay.balanceAfter === 'number') {
      b.hr();
      b.row('RESTE SOLDE COMPTE :', formatCurrency(pay.balanceAfter), { bold: true });
    }
    if (pay.receivedCash !== undefined) {
      const recSplit = getPaymentReceivedCashBreakdown(pay);
      b.hr();
      b.row('Especes Recues :', formatCurrency(pay.receivedCash));
      b.row('  Recu Billets :', formatCurrency(recSplit.billets));
      b.row('  Recu Monnaie :', formatCurrency(recSplit.monnaie));
      b.row('Monnaie Rendue :', formatCurrency(pay.returnedChange || 0), { bold: true });
      if (pay.returnedChange && pay.returnedChange > 0) {
        const retSplit = getPaymentReturnedChangeBreakdown(pay);
        b.row('  Rendu Billets :', formatCurrency(retSplit.billets));
        b.row('  Rendu Monnaie :', formatCurrency(retSplit.monnaie));
      }
    }
  }

  // 3. BON D'ENTRÉE EN STOCK
  else if (type === 'STOCK_ENTRY' && item) {
    const se = item as StockEntry;
    b.row('DEPOT DEST :', se.depotName.toUpperCase(), { bold: true });
    if (se.supplierName) b.row('Fournisseur :', se.supplierName);
    if (se.supplierBL) b.row('N° BL / Fac :', se.supplierBL);
    b.row('Operateur :', se.operator);
    b.hr();
    b.row('ARTICLE (CODE)', 'QTE RECUE', { bold: true }).hr();

    se.items.forEach((it, idx) => {
      const qtyStr =
        it.saleUnit === 'CARTON' && it.packCount
          ? `+${it.packCount} ctn (${it.quantity}p)`
          : `+${it.quantity}`;
      const mult = it.saleUnit === 'CARTON' && it.packCount ? it.packCount : it.quantity;
      b.row(`${idx + 1}. ${it.productName}`, qtyStr, { bold: true });
      if (it.unitPriceHT) {
        b.writeLine(
          `   ${it.productCode} | PA HT: ${formatCurrency(it.unitPriceHT)} = ${formatCurrency(
            it.totalHT || mult * it.unitPriceHT
          )}`
        );
      } else {
        b.writeLine(`   Code: ${it.productCode}`);
      }
    });

    b.doubleHr();
    b.row('TOTAL UNITES RECUES :', `${se.totalQty} pcs`, { bold: true });
    if (se.totalValueHT !== undefined && se.totalValueHT > 0) {
      b.row('VALEUR TOTALE HT :', formatCurrency(se.totalValueHT), { bold: true });
    }
    if (se.notes) {
      b.hr().wrapText(`Note: ${se.notes}`);
    }
  }

  // 4. FICHE ARTICLE STOCK
  else if (type === 'STOCK_PRODUCT' && item) {
    const p = item as Product;
    b.wrapText(p.name, { bold: true });
    b.row(`Ref: ${p.code}`, `Allee: ${p.aisleLocation}`);
    b.writeLine(`Categorie : ${p.category}`);
    b.writeLine(`Depot : ${productDepotLabel}`, { bold: true });
    b.doubleHr();
    const stockParts = getStockDisplayParts(productQtyInDepot, p);
    b.writeLine(`STOCK PHYSIQUE (${productDepotLabel.toUpperCase()})`, { align: 'CENTER', bold: true })
      .writeLine(stockParts.primaryText, { align: 'CENTER', bold: true, size: 'TALL' });
    if (stockParts.hasColisage) {
      b.writeLine(`${stockParts.totalPieces} pcs (${stockParts.piecesPerCarton} pcs/ctn)`, {
        align: 'CENTER',
        bold: true,
      });
      if (stockParts.secondaryText) {
        b.writeLine(stockParts.secondaryText, {
          align: 'CENTER',
          bold: true,
        });
      }
    }
    b.writeLine(
        productQtyInDepot === 0
          ? '! RUPTURE DE STOCK'
          : productQtyInDepot <= p.minStockAlert
          ? `! STOCK FAIBLE (Min: ${p.minStockAlert})`
          : 'OK STOCK DISPONIBLE',
        { align: 'CENTER', bold: true }
      )
      .hr();
    if (hasProductColisage(p)) {
      const ppc = getPiecesPerCarton(p);
      b.row('Prix Carton HT :', formatCurrency(getCartonSellPriceHT(p)));
      b.row(`PRIX CARTON (${ppc}) TTC :`, formatCurrency(getCartonSellPriceTTC(p)), { bold: true });
      b.row('Prix Piece HT :', formatCurrency(getPieceSellPriceHT(p)));
      b.row('PRIX PIECE TTC :', formatCurrency(getPieceSellPriceTTC(p)), { bold: true });
    } else {
      const unitTTC = p.sellPriceHT * (1 + p.vatRate / 100);
      b.row('Prix Vente HT :', formatCurrency(p.sellPriceHT));
      b.row(`TVA (${p.vatRate}%) :`, formatCurrency((p.sellPriceHT * p.vatRate) / 100));
      b.row('PRIX PUBLIC TTC :', formatCurrency(unitTTC), { bold: true });
    }
    b.row('VALEUR STOCK TTC :', formatCurrency(getStockSaleValueTTC(productQtyInDepot, p)), { bold: true });
    if (productMovements.length > 0) {
      b.hr().writeLine('DERNIERS MOUVEMENTS :', { bold: true });
      productMovements.slice(0, 10).forEach((m) => {
        const dt = new Date(m.date).toLocaleDateString('fr-FR');
        b.row(`${dt} ${m.reason}`, m.type === 'IN' ? `+${m.qty}` : `-${m.qty}`);
      });
    }
  }

  // 5. ÉTAT DU STOCK GLOBAL
  else if (type === 'STOCK_REPORT') {
    const totalUnits = reportProducts.reduce(
      (sum, p) => sum + (getProductStockInScope ? getProductStockInScope(p) : p.stockQty),
      0
    );
    const totalValAchat = reportProducts.reduce(
      (sum, p) =>
        sum +
        getStockPurchaseValueHT(getProductStockInScope ? getProductStockInScope(p) : p.stockQty, p),
      0
    );
    const totalValVenteTTC = reportProducts.reduce(
      (sum, p) =>
        sum +
        getStockSaleValueTTC(
          getProductStockInScope ? getProductStockInScope(p) : p.stockQty,
          p,
          config.taxRateDefault || 19
        ),
      0
    );

    b.writeLine(`SYNTHESE STOCK - ${reportDepotLabel.toUpperCase()}`, { align: 'CENTER', bold: true }).hr();
    b.row('Total References :', String(reportProducts.length));
    b.row('Total Unites :', String(totalUnits));
    b.row('Valeur Achat HT :', formatCurrency(totalValAchat));
    b.row('Valeur Vente TTC :', formatCurrency(totalValVenteTTC), { bold: true });
    b.doubleHr();

    const defaultVat = config.taxRateDefault || 19;
    b.row('DESIGNATION', 'QTE / VALEUR', { bold: true }).hr();
    reportProducts.forEach((p) => {
      const q = getProductStockInScope ? getProductStockInScope(p) : p.stockQty;
      const parts = getStockDisplayParts(q, p);
      const unitShort = getProductUnitShort(p);
      const unitTTC = hasProductColisage(p)
        ? getCartonSellPriceTTC(p, defaultVat)
        : getPieceSellPriceTTC(p, defaultVat);
      const valTTC = getStockSaleValueTTC(q, p, defaultVat);

      const qtyUnitStr = parts.inlineText;
      const maxNameLen = Math.max(8, b.width - toSafeAscii(qtyUnitStr).length - 1);
      const rawName = p.name || '';
      const cleanNameAscii = toSafeAscii(rawName);
      const displayName =
        cleanNameAscii.length > maxNameLen ? cleanNameAscii.slice(0, maxNameLen) : rawName;
      b.row(displayName, qtyUnitStr, { bold: true });

      const valStr = formatCurrency(valTTC);
      const leftRaw = ` ${p.code} (${formatCurrency(unitTTC)}/${unitShort})`;
      const maxLeftLen = Math.max(8, b.width - toSafeAscii(valStr).length - 1);
      const cleanLeftAscii = toSafeAscii(leftRaw);
      const displayLeft =
        cleanLeftAscii.length > maxLeftLen ? cleanLeftAscii.slice(0, maxLeftLen) : leftRaw;
      b.row(displayLeft, valStr);
    });
    b.doubleHr();
    b.row('VALEUR TOTALE TTC :', formatCurrency(totalValVenteTTC), { bold: true });
  }

  // 6. JOURNAL DES FACTURES
  else if (type === 'INVOICES_JOURNAL' && item?.invoices) {
    const invoices: Invoice[] = item.invoices;
    const catalogProducts = products.length > 0 ? products : reportProducts;
    const totalHT = Number(
      invoices
        .reduce(
          (s, i) =>
            s + getResolvedDocumentTaxBreakdown(i, config.taxRateDefault || 19, catalogProducts).totalHT,
          0
        )
        .toFixed(3)
    );
    const totalTTC = invoices.reduce((s, i) => s + i.totalTTC, 0);
    const totalPaid = invoices.reduce((s, i) => s + i.paidAmount, 0);
    const totalRem = invoices.reduce((s, i) => s + i.remainingAmount, 0);
    const jLabel = String(item.dateLabel || 'DU JOUR').toUpperCase();

    b.writeLine(`SYNTHESE ${jLabel} (${invoices.length} FACTURES)`, { bold: true });
    b.row('Total CA Net HT :', formatCurrency(totalHT));
    b.row('Total Facture TTC :', formatCurrency(totalTTC));
    b.row('Total Encaisse :', formatCurrency(totalPaid));
    b.row('Reste a Encaisser :', formatCurrency(totalRem));
    b.doubleHr();

    invoices.forEach((inv) => {
      b.row(`${inv.invoiceNumber} ${formatDateShort(inv.date)}`, formatCurrency(inv.totalTTC), { bold: true });
      b.row(
        ` ${inv.clientName}`,
        inv.status === 'PAID' ? 'SOLDEE' : `Reste ${formatCurrency(inv.remainingAmount)}`
      );
    });
    b.doubleHr();
    b.row(`TOTAL (${jLabel}) TTC :`, formatCurrency(totalTTC), { bold: true });
  }

  // 6b. JOURNAL DES RÈGLEMENTS DÉFALQUÉ BILLET / MONNAIE / CHÈQUE
  else if (type === 'PAYMENTS_JOURNAL' && item?.payments) {
    const paymentsList: Payment[] = item.payments;
    const globalOnly = Boolean(item.globalOnly);
    const cashList = paymentsList.filter((p) => p.method === 'CASH');
    const cardList = paymentsList.filter((p) => p.method === 'CARD');
    const checkList = paymentsList.filter((p) => p.method === 'CHECK');
    const transferList = paymentsList.filter((p) => p.method === 'TRANSFER');

    const totalCash = cashList.reduce((s, p) => s + p.amount, 0);
    const totalCashBillets = Number(
      cashList.reduce((s, p) => s + getPaymentCashBreakdown(p).billets, 0).toFixed(3)
    );
    const totalCashMonnaie = Number(
      cashList.reduce((s, p) => s + getPaymentCashBreakdown(p).monnaie, 0).toFixed(3)
    );
    const floatBillets = Number(item.caisseFloat?.billets || 0);
    const floatMonnaie = Number(item.caisseFloat?.monnaie || 0);
    const floatTotal = Number((floatBillets + floatMonnaie).toFixed(3));
    const soldeBillets = Number((floatBillets + totalCashBillets).toFixed(3));
    const soldeMonnaie = Number((floatMonnaie + totalCashMonnaie).toFixed(3));
    const soldeCash = Number((soldeBillets + soldeMonnaie).toFixed(3));
    const totalCard = cardList.reduce((s, p) => s + p.amount, 0);
    const totalCheck = checkList.reduce((s, p) => s + p.amount, 0);
    const totalTransfer = transferList.reduce((s, p) => s + p.amount, 0);
    const totalAll = paymentsList.reduce((s, p) => s + p.amount, 0);
    const totalGlobalCaisse = Number((floatTotal + totalAll).toFixed(3));
    const pLabel = String(item.dateLabel || 'DU JOUR').toUpperCase();

    const methodLabel = (m: Payment['method']) =>
      m === 'CASH' ? 'Especes' : m === 'CARD' ? 'Carte CB' : m === 'CHECK' ? 'Cheque' : 'Virement';

    b.row('JOURNEE :', pLabel, { bold: true });
    if (item.depotName) {
      b.row('DEPOT :', String(item.depotName).toUpperCase(), { bold: true });
    }
    b.writeLine(
      globalOnly
        ? `MONTANT GLOBAL DEFALQUE (${paymentsList.length} REGL.)`
        : `DEFALCATION ${pLabel} (${paymentsList.length} REGL.)`,
      { bold: true }
    );
    if (floatTotal > 0) {
      b.row('  Fond Billets :', formatCurrency(floatBillets));
      b.row('  Fond Monnaie :', formatCurrency(floatMonnaie));
      b.row('Total Fond Caisse :', formatCurrency(floatTotal), { bold: true });
      b.hr();
    }
    b.row(
      '  Net Billets :',
      `${totalCashBillets >= 0 ? '+' : ''}${formatCurrency(totalCashBillets)}`,
      { bold: true }
    );
    b.row(
      '  Net Monnaie :',
      `${totalCashMonnaie >= 0 ? '+' : ''}${formatCurrency(totalCashMonnaie)}`,
      { bold: true }
    );
    b.row(`Sous-Total Especes (${cashList.length}) :`, formatCurrency(totalCash));
    if (floatTotal > 0) {
      b.hr();
      b.row('  SOLDE BILLETS :', formatCurrency(soldeBillets), { bold: true });
      b.row('  SOLDE MONNAIE :', formatCurrency(soldeMonnaie), { bold: true });
      b.row('SOLDE CAISSE ESP. :', formatCurrency(soldeCash), { bold: true });
    }
    b.hr();
    b.row(`Cheque (${checkList.length}) :`, formatCurrency(totalCheck), { bold: true });
    b.row(`Carte CB (${cardList.length}) :`, formatCurrency(totalCard));
    b.row(`Virement (${transferList.length}) :`, formatCurrency(totalTransfer));
    b.doubleHr();

    if (!globalOnly) {
      paymentsList.forEach((p) => {
        const dtStr = `${formatDateShort(p.date)} ${new Date(p.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
        b.row(`${p.paymentNumber} (${dtStr})`, formatCurrency(p.amount), { bold: true });
        b.row(` ${p.clientName}`, methodLabel(p.method));
        if (p.method === 'CASH') {
          const split = getPaymentCashBreakdown(p);
          b.writeLine(
            ` Net B: ${split.billets >= 0 ? '+' : ''}${formatCurrency(split.billets)} | M: ${split.monnaie >= 0 ? '+' : ''}${formatCurrency(split.monnaie)}`
          );
          if (p.returnedChange && p.returnedChange > 0 && p.receivedCash !== undefined) {
            const recSplit = getPaymentReceivedCashBreakdown(p);
            const retSplit = getPaymentReturnedChangeBreakdown(p);
            b.writeLine(
              ` Recu ${formatCurrency(recSplit.billets)}B/${formatCurrency(recSplit.monnaie)}M | Rendu ${formatCurrency(retSplit.billets)}B/${formatCurrency(retSplit.monnaie)}M`
            );
          }
        }
        const tag = p.isPartial ? ' [PARTIEL]' : p.isPartial === false ? ' [SOLDE]' : '';
        b.writeLine(` Ref: ${p.invoiceNumber}${tag} | Op: ${p.operator}`);
        if (p.isPartial) {
          if (typeof p.invoiceRemainingAfter === 'number') {
            b.writeLine(` Reste facture: ${formatCurrency(p.invoiceRemainingAfter)}`);
          } else if (typeof p.balanceAfter === 'number') {
            b.writeLine(` Reste compte: ${formatCurrency(p.balanceAfter)}`);
          }
        }
        if (p.referenceNote) {
          b.wrapText(` Note: ${p.referenceNote}`);
        }
      });
      b.doubleHr();
    }

    b.row(globalOnly ? 'TOTAL GLOBAL ENCAISSE :' : `TOTAL (${pLabel}) :`, formatCurrency(totalAll), {
      bold: true,
      size: floatTotal > 0 ? undefined : 'TALL',
    });
    if (floatTotal > 0) {
      b.row('TOTAL CAISSE (+FOND) :', formatCurrency(totalGlobalCaisse), {
        bold: true,
        size: 'TALL',
      });
    }
  }

  // 7. ÉTAT DÉTAILLÉ DES FACTURES
  else if (type === 'INVOICES_DETAILED_REPORT' && item?.invoices) {
    const invoices: Invoice[] = item.invoices;
    const catalogProducts = products.length > 0 ? products : reportProducts;
    const totalHT = Number(
      invoices
        .reduce(
          (s, i) =>
            s + getResolvedDocumentTaxBreakdown(i, config.taxRateDefault || 19, catalogProducts).totalHT,
          0
        )
        .toFixed(3)
    );
    const totalTTC = invoices.reduce((s, i) => s + i.totalTTC, 0);
    const totalPaid = invoices.reduce((s, i) => s + i.paidAmount, 0);
    const totalRem = invoices.reduce((s, i) => s + i.remainingAmount, 0);

    b.row('Nb Factures :', String(invoices.length));
    b.row('Total CA Net HT :', formatCurrency(totalHT));
    b.row('Total Facture TTC :', formatCurrency(totalTTC));
    b.row('Total Encaisse :', formatCurrency(totalPaid));
    b.row('Reste Du :', formatCurrency(totalRem));
    b.doubleHr();
    invoices.forEach((inv) => {
      b.row(inv.invoiceNumber, formatCurrency(inv.totalTTC), { bold: true });
      b.row(` ${inv.clientName}`, formatDateShort(inv.date));
      inv.items.forEach((it) => {
        const prodRef = findProductForOrderItem(catalogProducts, it);
        b.row(`  ${formatOrderItemQtyLabel(it, true, prodRef)} ${it.productName}`, formatCurrency(it.totalTTC));
      });
      if ((inv.timbreFiscal || 0) > 0) {
        b.row('  Timbre Fiscal :', `+ ${formatCurrency(inv.timbreFiscal || 0)}`);
      }
      b.row(
        `  Paye: ${formatCurrency(inv.paidAmount)}`,
        `Reste: ${inv.status === 'PAID' ? '0.000 DT' : formatCurrency(inv.remainingAmount)}`
      );
      b.hr();
    });
    b.row('TOTAL FACTURE TTC :', formatCurrency(totalTTC), { bold: true });
  }

  // 8. ÉTAT GLOBAL DES CRÉDITS CLIENTS
  else if (type === 'CLIENTS_CREDIT_REPORT' && item) {
    const debtors = (item.clientStats || []).filter((s: any) => s.totalDue > 0.001);
    b.row('Nb Debiteurs :', String(debtors.length));
    b.row('Solde Depart :', formatCurrency(item.globalTotalInitial || 0));
    b.row('Total Facture :', formatCurrency(item.globalTotalInvoiced || 0));
    b.row('Total Encaisse :', formatCurrency(item.globalTotalPaid || 0));
    b.row('TOTAL CREANCES :', formatCurrency(item.globalTotalDue || 0), { bold: true });
    b.doubleHr();

    debtors.forEach((stat: any) => {
      b.row(String(stat.client.name).toUpperCase(), formatCurrency(stat.totalDue), { bold: true });
      b.writeLine(` ${stat.client.code} | Tel: ${stat.client.phone || '-'}`);
    });
    b.doubleHr();
    b.row('TOTAL CREANCE GLOBALE:', formatCurrency(item.globalTotalDue || 0), { bold: true });
  }

  // 9. RELEVÉ DE COMPTE CLIENT
  else if (type === 'CLIENT_ACCOUNT_STATEMENT' && item) {
    b.row('Client :', String(item.client?.name || '').toUpperCase(), { bold: true });
    if (item.client?.matriculeFiscal) {
      b.writeLine(`MF : ${String(item.client.matriculeFiscal).toUpperCase()}`);
    }
    b.row(`Code: ${item.client?.code || ''}`, `Tel: ${item.client?.phone || '-'}`);
    if (item.stat?.initialBal > 0) {
      b.row('Solde Depart :', formatCurrency(item.stat.initialBal));
    }
    b.row('SOLDE RESTANT DU :', formatCurrency(item.currentTotalDue || 0), { bold: true });
    b.doubleHr();

    (item.ledger || []).forEach((entry: any) => {
      const prefix = entry.type === 'INITIAL_BALANCE' ? 'REPORT' : formatDateShort(entry.date);
      const val =
        entry.debit > 0 ? `+${formatCurrency(entry.debit)}` : `-${formatCurrency(entry.credit)}`;
      b.row(`${prefix} ${entry.ref}`, val, { bold: true });
      b.row(` ${entry.label}`, `Solde: ${formatCurrency(entry.balanceAfter)}`);
    });
    b.doubleHr();
    b.row('SOLDE FINAL DU :', formatCurrency(item.currentTotalDue || 0), { bold: true });
  }

  // 10. ÉTAT DE MARGE PAR DATE / PAR MOIS
  else if (type === 'MARGIN_REPORT' && item) {
    const totals = item.totals || {};
    const groups = item.groups || [];
    const productsSummary = item.productsSummary || [];
    const isProductsMode = item.detailTab === 'PRODUCTS';
    const isMonthMode = item.mode === 'MONTH';

    if (item.depotLabel) {
      b.row('Depot :', String(item.depotLabel));
    }
    if (item.periodLabel) {
      b.wrapText(`Periode : ${item.periodLabel}`);
    }
    b.row('Nb Factures :', `${totals.invoiceCount || 0} (${totals.totalPieces || 0} pcs)`);
    b.row('CA Net HT :', formatCurrency(totals.caHT || 0));
    b.row('CA TTC :', formatCurrency(totals.caTTC || 0));
    b.row('Cout Achat HT :', formatCurrency(totals.costHT || 0));
    b.row(
      'MARGE BRUTE HT :',
      `${(totals.marginHT || 0) >= 0 ? '+' : ''}${formatCurrency(totals.marginHT || 0)}`,
      { bold: true, size: 'TALL' }
    );
    b.row('Taux de Marge :', `${Number(totals.marginRate || 0).toFixed(2)}%`, { bold: true });
    b.doubleHr();

    if (isProductsMode) {
      b.writeLine('DETAIL PAR ARTICLE (HT)', { bold: true });
      b.hr();
      productsSummary.forEach((p: any, idx: number) => {
        const unitMargin =
          typeof p.unitMarginHT === 'number'
            ? p.unitMarginHT
            : Number(((p.avgUnitSaleHT || 0) - (p.unitCostHT || 0)).toFixed(3));
        b.writeLine(`${idx + 1}. ${p.productName}`, { bold: true });
        b.row(
          ` ${p.quantityPieces} pcs | PV: ${formatCurrency(p.caHT)}`,
          `PA: ${formatCurrency(p.costHT)}`
        );
        b.row(
          ` PUV:${formatCurrency(p.avgUnitSaleHT || 0)} PUA:${formatCurrency(p.unitCostHT || 0)}`,
          `MU:${unitMargin >= 0 ? '+' : ''}${formatCurrency(unitMargin)}`
        );
        b.row(
          ` Marge Tot (${Number(p.marginRate || 0).toFixed(2)}%) :`,
          `${p.marginHT >= 0 ? '+' : ''}${formatCurrency(p.marginHT)}`,
          { bold: true }
        );
      });
    } else {
      b.writeLine(isMonthMode ? 'RECAPITULATIF PAR MOIS' : 'RECAPITULATIF PAR DATE', {
        bold: true,
      });
      b.hr();
      groups.forEach((g: any) => {
        b.row(`${g.label} (${g.invoiceCount} fact)`, `${Number(g.marginRate || 0).toFixed(2)}%`, {
          bold: true,
        });
        b.row(` CA HT: ${formatCurrency(g.caHT)}`, `Ach: ${formatCurrency(g.costHT)}`);
        b.row(
          ' Marge HT :',
          `${g.marginHT >= 0 ? '+' : ''}${formatCurrency(g.marginHT)}`,
          { bold: true }
        );
        b.hr();
      });
    }
    b.doubleHr();
    b.row(
      'TOTAL MARGE HT :',
      `${(totals.marginHT || 0) >= 0 ? '+' : ''}${formatCurrency(totals.marginHT || 0)}`,
      { bold: true, size: 'TALL' }
    );
  }

  // 11. ÉTAT ADMIN CAISSE & TRÉSORERIE
  else if (type === 'TREASURY_REPORT' && item) {
    const r = item.report || {};
    const ecart = Number(r.ecart || 0);
    const ecartStatus =
      Math.abs(ecart) <= 0.005
        ? 'EQUILIBREE'
        : ecart > 0.005
        ? 'MANQUE EN CAISSE'
        : 'EXCEDENT CAISSE';

    if (item.depotLabel) {
      b.row('Depot :', String(item.depotLabel));
    }
    if (item.periodLabel) {
      b.wrapText(`Periode : ${item.periodLabel}`);
    }
    if (item.globalModeLabel) {
      b.wrapText(`Mode Global : ${item.globalModeLabel}`);
    }
    b.doubleHr();
    b.writeLine('FORMULE DE CONTROLE TRESORERIE', { align: 'CENTER', bold: true });
    b.writeLine('(Tot Facture+Global)-(Non Reg.+Caisse)', { align: 'CENTER' });
    b.hr();
    b.row(`+ Total Facture (${r.invoiceCount || 0})`, formatCurrency(r.totalFacture || 0), { bold: true });
    b.row('+ Global', formatCurrency(r.globalAmount || 0), { bold: true });
    b.row('= Sous-total A (Fact+Glo)', formatCurrency(r.leftSum || 0), { bold: true });
    b.hr();
    b.row(`- Facture Non Reglee (${r.unpaidInvoiceCount || 0})`, formatCurrency(r.factureNonReglee || 0), { bold: true });
    b.row(`- Caisse de Jour (${r.paymentCount || 0})`, formatCurrency(r.caisseDeJour || 0), { bold: true });
    b.row('= Sous-total B (NR+Caisse)', formatCurrency(r.rightSum || 0), { bold: true });
    b.doubleHr();
    b.row(
      'ECART (A - B) :',
      `${ecart > 0.005 ? '+' : ''}${formatCurrency(ecart)}`,
      { bold: true, size: 'TALL' }
    );
    b.row('Statut :', ecartStatus, { bold: true });
    b.row('Attendu en Caisse :', formatCurrency(r.theoriqueAttenduEnCaisse || 0));
    b.doubleHr();
    b.writeLine('VENTILATION CAISSE DE JOUR', { bold: true });
    b.hr();
    b.row('Especes Nets :', formatCurrency(r.caisseCashTotal || 0), { bold: true });
    b.row('  Billets :', formatCurrency(r.caisseCashBillets || 0));
    b.row('  Monnaie :', formatCurrency(r.caisseCashMonnaie || 0));
    b.row('Cheques :', formatCurrency(r.caisseCheckTotal || 0));
    b.row('Carte Bancaire :', formatCurrency(r.caisseCardTotal || 0));
    b.row('Virements :', formatCurrency(r.caisseTransferTotal || 0));
    if (item.includeFondInCaisse && (r.fondDeCaisseTotal || 0) > 0) {
      b.row('Fond de caisse inclus :', formatCurrency(r.fondDeCaisseTotal || 0));
    }
    if (item.usePhysicalCountedCaisse) {
      b.row('Caisse physique comptee :', formatCurrency(r.caisseDeJour || 0), { bold: true });
      b.row('Ecart Physique/Sys :', formatCurrency(r.caisseGapSystemVsCounted || 0));
    }
    const unpaidList = (r.unpaidInvoices || []).slice(0, 20);
    if (unpaidList.length > 0) {
      b.hr();
      b.writeLine(`FACTURES NON REGLEES (${r.unpaidInvoices.length})`, { bold: true });
      unpaidList.forEach((u: any) => {
        const inv = u.invoice || {};
        const reste = item.useHistoricalUnpaidAtEnd ? u.unpaidAtPeriodEnd : u.currentRemaining;
        b.row(`${inv.invoiceNumber || ''} ${inv.clientName || ''}`, formatCurrency(reste || 0));
      });
    }
  }

  // 12. ÉTAT BON DE SORTIE (ARTICLE, QUANTITÉ, VALEUR DE STOCK)
  else if (type === 'BON_SORTIE_REPORT' && item) {
    const totals = item.totals || {};
    const rows = item.rows || [];

    if (item.depotLabel) {
      b.row('Depot :', String(item.depotLabel));
    }
    b.row('Date :', String(item.targetDateLabel || ''));
    if (item.driverName) {
      b.row('Chauffeur :', String(item.driverName).toUpperCase(), { bold: true });
    }
    if (item.vehiclePlate) {
      b.row('Matricule :', String(item.vehiclePlate).toUpperCase(), { bold: true });
    }
    b.row('Articles :', `${rows.length}`);
    b.doubleHr();
    b.row('QUANTITE TOTALE :', `${totals.j1PlusBe || 0} unites`, { bold: true, size: 'TALL' });
    b.row('VALEUR DE STOCK :', formatCurrency(totals.valTTC || 0), { bold: true });
    b.doubleHr();

    b.row('ARTICLE', 'QTE / VALEUR', { bold: true });
    b.hr();
    rows.forEach((r: any, idx: number) => {
      const p = r.product || {};
      const totParts = getStockDisplayParts(r.totalJ1PlusBE || 0, p);
      const qtyUnitStr = totParts.inlineText;
      const rawName = `${idx + 1}. ${p.name || ''}`;
      const maxNameLen = Math.max(8, b.width - toSafeAscii(qtyUnitStr).length - 1);
      const cleanNameAscii = toSafeAscii(rawName);
      const displayName =
        cleanNameAscii.length > maxNameLen ? cleanNameAscii.slice(0, maxNameLen) : rawName;
      b.row(displayName, qtyUnitStr, { bold: true });

      const valStr = formatCurrency(r.valVenteTTC_J1PlusBE || 0);
      const leftRaw = ` ${p.code || ''}${p.aisleLocation ? ` (${p.aisleLocation})` : ''}`;
      const maxLeftLen = Math.max(8, b.width - toSafeAscii(valStr).length - 1);
      const cleanLeftAscii = toSafeAscii(leftRaw);
      const displayLeft =
        cleanLeftAscii.length > maxLeftLen ? cleanLeftAscii.slice(0, maxLeftLen) : leftRaw;
      b.row(displayLeft, valStr);
    });
    b.doubleHr();
    b.row('TOTAL QTE :', `${totals.j1PlusBe || 0} unites`, { bold: true, size: 'TALL' });
    b.row('TOTAL VALEUR :', formatCurrency(totals.valTTC || 0), { bold: true, size: 'TALL' });
  }

  // 13. ÉTAT ENTRÉE & SORTIE CRÉDIT (JOURNALIER & GLOBAL)
  else if (type === 'CREDIT_IN_OUT_REPORT' && item) {
    const r = item.report || {};
    if (item.depotLabel) {
      b.row('Depot :', String(item.depotLabel));
    }
    if (item.periodLabel) {
      b.wrapText(`Periode : ${item.periodLabel}`);
    }
    if (item.scopeModeLabel) {
      b.wrapText(`Source Entree : ${item.scopeModeLabel}`);
    }
    b.doubleHr();
    b.row(
      `ENTREE CREDIT (${r.entreeCount || 0}) :`,
      `+${formatCurrency(r.totalEntreeCredit || 0)}`,
      { bold: true, size: 'TALL' }
    );
    b.row('  Ancien Solde Depart :', formatCurrency(r.entreeInitialBalanceAmount || 0));
    b.row('  Factures Anterieures :', formatCurrency(r.entreePriorInvoicesAmount || 0));
    b.hr();
    b.row(
      `SORTIE CREDIT (${r.sortieCount || 0}) :`,
      `-${formatCurrency(r.totalSortieCredit || 0)}`,
      { bold: true, size: 'TALL' }
    );
    b.row('  Impayees / Partielles :', `${r.sortieUnpaidOnlyCount || 0} / ${r.sortiePartialCount || 0}`);
    b.doubleHr();
    const net = Number(r.soldeNetFlux || 0);
    b.row(
      'SOLDE NET (ENT-SOR) :',
      `${net > 0.005 ? '+' : ''}${formatCurrency(net)}`,
      { bold: true, size: 'TALL' }
    );
    b.row('Creances Globales :', formatCurrency(r.globalTotalDue || 0), { bold: true });

    const entrees = (r.entreeItems || []).slice(0, 25);
    if (entrees.length > 0) {
      b.doubleHr();
      b.writeLine(`ENTREES - ANCIENS SOLDES (${r.entreeCount || entrees.length})`, { bold: true });
      b.hr();
      entrees.forEach((e: any) => {
        const pay = e.payment || {};
        b.row(`${formatDateShort(pay.date)} ${pay.clientName || ''}`, `+${formatCurrency(e.entreeAmount || 0)}`, { bold: true });
        b.writeLine(` ${pay.paymentNumber || ''} | ${e.linkedRefs || ''}`);
      });
    }

    const sorties = (r.sortieItems || []).slice(0, 25);
    if (sorties.length > 0) {
      b.doubleHr();
      b.writeLine(`SORTIES - FACT. NON REGLEES (${r.sortieCount || sorties.length})`, { bold: true });
      b.hr();
      sorties.forEach((s: any) => {
        const inv = s.invoice || {};
        b.row(`${inv.invoiceNumber || ''} ${inv.clientName || ''}`, `-${formatCurrency(s.remainingAmount || 0)}`, { bold: true });
        b.row(` ${formatDateShort(inv.date)} TTC:${formatCurrency(s.totalTTC || 0)}`, `Pay:${formatCurrency(s.paidAmount || 0)}`);
      });
    }
  }

  b.hr()
    .writeLine(`Ref: ${docCode}`, { align: 'CENTER' })
    .writeLine('Merci de votre visite et de votre confiance.', { align: 'CENTER' })
    .writeLine('Ste Zitouni Freres de commerce - StockPDA Pro', { align: 'CENTER' });

  return encodeLayout(b, language, encoding);
}

// Compatibilité éventuelle avec anciens imports
export const buildDocumentEscPos = buildDocumentBytes;
export const buildTestTicketEscPos = buildTestTicketBytes;
export const printEscPosOverBluetooth = printBytesOverBluetooth;
