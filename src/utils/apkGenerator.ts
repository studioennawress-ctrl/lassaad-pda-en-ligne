import { Product, Client, Order, Invoice, Payment, StockMovement, PDAConfig } from '../types';
import { saveTextFileCrossPlatform } from './backupDownload';
import { APP_VERSION, APP_CREATOR } from './appVersion';

export interface ApkPackageInfo {
  packageName: string;
  versionName: string;
  versionCode: number;
  appName: string;
  shortName: string;
  author: string;
  creator: string;
  mf: string;
  phone: string;
}

export const APK_INFO: ApkPackageInfo = {
  packageName: 'tn.zitouni.stockpda',
  versionName: APP_VERSION,
  versionCode: 201,
  appName: 'Ste Zitouni Frères - ZitouniPDA',
  shortName: 'ZitouniPDA',
  author: 'Ste Zitouni Frères de commerce',
  creator: APP_CREATOR,
  mf: '1854487SPM000',
  phone: '98405183 / 98231795',
};

// Generates an Android TWA build manifest / PWABuilder Android CLI configuration
export function generateAndroidTwaConfig(appUrl: string) {
  return {
    packageId: APK_INFO.packageName,
    name: APK_INFO.appName,
    launcherName: APK_INFO.shortName,
    themeColor: '#0f172a',
    navigationColor: '#020617',
    backgroundColor: '#020617',
    enableNotifications: false,
    startUrl: appUrl,
    host: new URL(appUrl).host,
    appVersionName: APK_INFO.versionName,
    appVersionCode: APK_INFO.versionCode,
    shortcuts: [],
    generator: 'PWABuilder / Bubblewrap CLI',
    fallbackType: 'customtabs',
    features: {
      locationDelegation: { enabled: false },
      playBilling: { enabled: false },
    },
    alphaDependencies: {
      enabled: false,
    },
  };
}

// Download the Android Studio / TWA project configuration package as a ready-to-build JSON
export function downloadAndroidApkConfig(appUrl: string) {
  const twaConfig = generateAndroidTwaConfig(appUrl);
  void saveTextFileCrossPlatform({
    fileName: `android_apk_twa_manifest_${APK_INFO.packageName}.json`,
    content: JSON.stringify(twaConfig, null, 2),
    mimeType: 'application/json',
    shareTitle: 'Configuration APK Android ZitouniPDA',
    shareText: 'Fichier manifeste TWA pour compilation APK Android.',
  });
}

// Generates an Android WebApp Installer Helper script (.sh / .bat) and manifest
export function downloadAndroidApkBuilderBundle(appUrl: string) {
  const twaConfig = generateAndroidTwaConfig(appUrl);
  const readme = `# Ste Zitouni Frères - Génération du fichier APK Android

Ce dossier contient les fichiers nécessaires pour compiler l'APK natif Android installable :

- Application : ${APK_INFO.appName}
- Nom court : ${APK_INFO.shortName}
- Package ID : ${APK_INFO.packageName}
- Version : ${APK_INFO.versionName}
- URL de l'application : ${appUrl}

## Méthode 1 — 1-Clic sur PWABuilder (Recommandé, gratuit, sans code) :
1. Allez sur https://www.pwabuilder.com
2. Entrez l'URL : ${appUrl}
3. Cliquez sur "Start" puis sur "Package for Stores" -> "Android".
4. Téléchargez directement le fichier APK ou AAB signé pour Android !

## Méthode 2 — Ligne de commande Bubblewrap (Google Chrome CLI) :
\`\`\`bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest=${appUrl}/manifest.webmanifest
bubblewrap build
\`\`\`
Le fichier APK final \`app-release-signed.apk\` sera généré dans ce dossier !
`;

  const content = JSON.stringify(
    {
      readme,
      twaConfig,
      generatedAt: new Date().toISOString(),
    },
    null,
    2
  );

  void saveTextFileCrossPlatform({
    fileName: `zitouni_apk_builder_${new Date().toISOString().slice(0, 10)}.json`,
    content,
    mimeType: 'application/json',
    shareTitle: 'Kit Compilation APK ZitouniPDA',
    shareText: 'Kit de configuration et guide de compilation APK Android.',
  });
}
