import { Capacitor } from '@capacitor/core';

/**
 * Utilitaire d'impression thermique sur rouleau continu 80mm et document A4
 * Compatible navigateur/PWA (iframe.print) ET APK Android compilé (PrintManager natif via ZitouniAndroid)
 */

export interface ZitouniAndroidBridge {
  isAvailable?: () => string;
  hasNativeGoogleSignIn?: () => string;
  getAppSigningSha1?: () => string;
  startGoogleSignIn?: (webClientId: string) => void;
  signOutNativeGoogle?: (webClientId: string) => void;
  printHtml?: (htmlContent: string, jobName: string, isThermal80mm: boolean) => void;
  listPairedBluetoothPrinters?: () => string;
  printBluetoothRaw?: (macAddress: string, base64Bytes: string) => string;
  openRawBtUrl?: (rawbtUrl: string) => string;
  saveBackupToDownloads?: (fileName: string, content: string) => string;
  requestCameraPermission?: () => string;
}

declare global {
  interface Window {
    ZitouniAndroid?: ZitouniAndroidBridge;
    __zitouniOnNativeGoogleSignIn?: (payloadJson: string) => void;
  }
}

export function isNativeAndroidBridgeAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.ZitouniAndroid && typeof window.ZitouniAndroid.printHtml === 'function');
}

function escapeHtmlTitle(text: string): string {
  return String(text || 'Document ZitouniPDA')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function collectDocumentStylesHtml(): string {
  const parts: string[] = [];

  try {
    const sheets = Array.from(document.styleSheets || []);
    for (const sheet of sheets) {
      try {
        const rules = sheet.cssRules;
        if (rules && rules.length > 0) {
          let cssText = '';
          for (let i = 0; i < rules.length; i++) {
            cssText += rules[i].cssText + '\n';
          }
          if (cssText.trim()) {
            parts.push(`<style>${cssText}</style>`);
            continue;
          }
        }
      } catch {
        // Cross-origin stylesheet (e.g., Google Fonts) -> fallback to link tag below
      }
      if (sheet.href) {
        parts.push(`<link rel="stylesheet" href="${sheet.href}">`);
      }
    }
  } catch {
    // Fallback to raw DOM style/link nodes
  }

  if (parts.length === 0) {
    return Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map((node) => node.outerHTML)
      .join('\n');
  }

  return parts.join('\n');
}

export function buildPrintableHtmlDocument(
  contentHtml: string,
  title = 'Document PDA 80mm',
  isThermal80mm = true
): string {
  const stylesHtml = collectDocumentStylesHtml();
  const safeTitle = escapeHtmlTitle(title);

  return `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${safeTitle}</title>
    ${stylesHtml}
    <style>
      @page {
        size: ${isThermal80mm ? '80mm auto' : 'A4 portrait'};
        margin: ${isThermal80mm ? '0mm' : '8mm'};
      }
      * {
        box-sizing: border-box;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      html, body {
        background-color: #ffffff !important;
        color: #000000 !important;
        font-family: 'Courier New', Courier, 'JetBrains Mono', monospace;
        font-size: ${isThermal80mm ? '11px' : '12px'};
        line-height: 1.35;
        width: ${isThermal80mm ? '74mm' : '100%'};
        height: auto !important;
        min-height: 100% !important;
        margin: 0 auto;
        padding: ${isThermal80mm ? '4mm 2mm 12mm 2mm' : '6mm'};
        overflow: visible !important;
      }
      svg {
        max-width: 100%;
        height: auto;
        display: block;
        margin: 0 auto;
      }
      rect {
        fill: #000000 !important;
      }
      button, .no-print {
        display: none !important;
      }
    </style>
  </head>
  <body>
    ${contentHtml}
  </body>
</html>`;
}

export function printThermalElement(
  elementId: string,
  title = 'Document PDA 80mm',
  isThermal80mm = true
): boolean {
  const sourceEl = document.getElementById(elementId);
  if (!sourceEl) {
    if (!Capacitor.isNativePlatform()) {
      window.print();
    }
    return false;
  }

  const contentHtml = sourceEl.innerHTML;
  const fullHtml = buildPrintableHtmlDocument(contentHtml, title, isThermal80mm);

  // 1. Native Android APK PrintManager bridge (ZitouniNativeBridge.java)
  if (typeof window !== 'undefined' && window.ZitouniAndroid?.printHtml) {
    try {
      window.ZitouniAndroid.printHtml(fullHtml, title, isThermal80mm);
      return true;
    } catch (e) {
      console.error('Erreur impression native Android:', e);
    }
  }

  // 2. Standard Web / Chrome PWA isolated iframe print
  const printFrame = document.createElement('iframe');
  printFrame.style.position = 'fixed';
  printFrame.style.top = '-10000px';
  printFrame.style.left = '-10000px';
  printFrame.style.width = isThermal80mm ? '80mm' : '210mm';
  printFrame.style.height = '100%';
  printFrame.style.border = '0';
  document.body.appendChild(printFrame);

  const frameDoc = printFrame.contentWindow?.document || printFrame.contentDocument;
  if (!frameDoc) {
    if (!Capacitor.isNativePlatform()) {
      window.print();
    }
    return false;
  }

  frameDoc.open();
  frameDoc.write(fullHtml);
  frameDoc.close();

  const cleanup = () => {
    if (document.body.contains(printFrame)) {
      document.body.removeChild(printFrame);
    }
  };

  setTimeout(() => {
    try {
      const win = printFrame.contentWindow;
      if (win) {
        win.addEventListener('afterprint', cleanup, { once: true });
        win.focus();
        win.print();
      } else if (!Capacitor.isNativePlatform()) {
        window.print();
      }
    } catch (e) {
      console.error('Erreur impression iframe:', e);
      if (!Capacitor.isNativePlatform()) {
        window.print();
      }
    } finally {
      setTimeout(cleanup, 60000);
    }
  }, 400);

  return true;
}
