import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');

if (!fs.existsSync(androidDir)) {
  console.error('Dossier android/ introuvable. Lancez npx cap add android avant.');
  process.exit(1);
}

// 1. Ensure compatible SDK versions in android/variables.gradle (Android 6.0+ minSdk 23, compileSdk 35)
const variablesGradlePath = path.join(androidDir, 'variables.gradle');
if (fs.existsSync(variablesGradlePath)) {
  let vars = fs.readFileSync(variablesGradlePath, 'utf8');
  vars = vars
    .replace(/minSdkVersion\s*=\s*\d+/g, 'minSdkVersion = 23')
    .replace(/compileSdkVersion\s*=\s*\d+/g, 'compileSdkVersion = 35')
    .replace(/targetSdkVersion\s*=\s*\d+/g, 'targetSdkVersion = 35');
  fs.writeFileSync(variablesGradlePath, vars, 'utf8');
  console.log('variables.gradle mis a jour (minSdk=23, compileSdk=35, targetSdk=35)');
}

// 2. Increment versionCode & versionName dynamically in android/app/build.gradle & add Google Sign-In
const appBuildGradlePath = path.join(androidDir, 'app', 'build.gradle');
if (fs.existsSync(appBuildGradlePath)) {
  const runNum = Math.max(1, parseInt(process.env.GITHUB_RUN_NUMBER || '1', 10) || 1);
  const versionCode = 200 + runNum;
  const versionName = '1.0.1';
  let gradle = fs.readFileSync(appBuildGradlePath, 'utf8');
  gradle = gradle
    .replace(/versionCode\s+\d+/g, `versionCode ${versionCode}`)
    .replace(/versionName\s+"[^"]*"/g, `versionName "${versionName}"`);

  if (!gradle.includes('com.google.android.gms:play-services-auth')) {
    gradle = gradle.replace(
      /dependencies\s*\{/,
      'dependencies {\n    implementation "com.google.android.gms:play-services-auth:21.2.0"'
    );
  }

  fs.writeFileSync(appBuildGradlePath, gradle, 'utf8');
  console.log(`app/build.gradle mis a jour (versionCode=${versionCode}, versionName=${versionName}, play-services-auth=21.2.0)`);
}

// 3. Patch AndroidManifest.xml with Bluetooth, Storage & RawBT <queries> permissions
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  const requiredPermissions = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.FLASHLIGHT" />',
    '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
  ];

  for (const perm of requiredPermissions) {
    const nameMatch = perm.match(/android:name="([^"]+)"/);
    if (nameMatch && !manifest.includes(nameMatch[1])) {
      manifest = manifest.replace('</manifest>', `    ${perm}\n</manifest>`);
    }
  }

  if (!manifest.includes('android.hardware.camera')) {
    manifest = manifest.replace(
      '</manifest>',
      `    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />\n</manifest>`
    );
  }

  if (!manifest.includes('rawbt')) {
    const queriesBlock = `    <queries>
        <package android:name="ru.a402d.rawbtprinter" />
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="rawbt" />
        </intent>
    </queries>`;
    manifest = manifest.replace('</manifest>', `${queriesBlock}\n</manifest>`);
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('AndroidManifest.xml mis a jour (permissions Bluetooth + Stockage + RawBT queries)');
}

// 4. Write ZitouniNativeBridge.java for native Android PrintManager, Bluetooth SPP, Downloads export & Native Google Sign-In
const javaPkgDir = path.join(androidDir, 'app', 'src', 'main', 'java', 'tn', 'zitouni', 'stockpda');
fs.mkdirSync(javaPkgDir, { recursive: true });

const bridgeJavaCode = `package tn.zitouni.stockpda;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.tasks.Task;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

public class ZitouniNativeBridge {
    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805f9b34fb");
    private static final int REQ_BT_CONNECT = 4102;
    private static final int REQ_STORAGE = 4103;
    private static final int REQ_CAMERA = 4104;
    private static final int REQ_GOOGLE_SIGN_IN = 4105;

    private final BridgeActivity activity;
    private WebView lastPrintWebView = null;

    public ZitouniNativeBridge(BridgeActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public String isAvailable() {
        return "1";
    }

    @JavascriptInterface
    public String hasNativeGoogleSignIn() {
        return "1";
    }

    @JavascriptInterface
    @SuppressWarnings("deprecation")
    public String getAppSigningSha1() {
        try {
            PackageManager pm = activity.getPackageManager();
            String pkg = activity.getPackageName();
            Signature[] sigs = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageInfo info = pm.getPackageInfo(pkg, PackageManager.GET_SIGNING_CERTIFICATES);
                SigningInfo signingInfo = info.signingInfo;
                if (signingInfo != null) {
                    sigs = signingInfo.hasMultipleSigners()
                            ? signingInfo.getApkContentsSigners()
                            : signingInfo.getSigningCertificateHistory();
                }
            } else {
                PackageInfo info = pm.getPackageInfo(pkg, PackageManager.GET_SIGNATURES);
                sigs = info.signatures;
            }
            if (sigs == null || sigs.length == 0) {
                return "";
            }
            MessageDigest md = MessageDigest.getInstance("SHA-1");
            byte[] digest = md.digest(sigs[0].toByteArray());
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < digest.length; i++) {
                if (i > 0) sb.append(":");
                sb.append(String.format(Locale.US, "%02X", digest[i] & 0xFF));
            }
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private GoogleSignInClient buildGoogleSignInClient(String webClientId) {
        GoogleSignInOptions.Builder gsoBuilder =
                new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                        .requestEmail();
        if (webClientId != null && !webClientId.trim().isEmpty()) {
            gsoBuilder.requestIdToken(webClientId.trim());
        }
        return GoogleSignIn.getClient(activity, gsoBuilder.build());
    }

    private void dispatchGoogleSignInResult(final JSONObject payload) {
        activity.runOnUiThread(() -> {
            try {
                if (activity.getBridge() != null && activity.getBridge().getWebView() != null) {
                    String js = "window.__zitouniOnNativeGoogleSignIn && window.__zitouniOnNativeGoogleSignIn("
                            + JSONObject.quote(payload.toString()) + ");";
                    activity.getBridge().getWebView().evaluateJavascript(js, null);
                }
            } catch (Exception ignored) {
            }
        });
    }

    @JavascriptInterface
    public void startGoogleSignIn(final String webClientId) {
        activity.runOnUiThread(() -> {
            try {
                final GoogleSignInClient client = buildGoogleSignInClient(webClientId);
                client.signOut().addOnCompleteListener(activity, task -> {
                    try {
                        Intent signInIntent = client.getSignInIntent();
                        activity.startActivityForResult(signInIntent, REQ_GOOGLE_SIGN_IN);
                    } catch (Exception e) {
                        JSONObject err = new JSONObject();
                        try {
                            err.put("ok", false);
                            err.put("code", -1);
                            err.put("sha1", getAppSigningSha1());
                            err.put("error", e.getMessage() != null ? e.getMessage() : "Erreur lancement Google Sign-In.");
                        } catch (Exception ignored) {
                        }
                        dispatchGoogleSignInResult(err);
                    }
                });
            } catch (Exception e) {
                JSONObject err = new JSONObject();
                try {
                    err.put("ok", false);
                    err.put("code", -1);
                    err.put("sha1", getAppSigningSha1());
                    err.put("error", e.getMessage() != null ? e.getMessage() : "Google Play Services indisponible.");
                } catch (Exception ignored) {
                }
                dispatchGoogleSignInResult(err);
            }
        });
    }

    @JavascriptInterface
    public void signOutNativeGoogle(final String webClientId) {
        activity.runOnUiThread(() -> {
            try {
                buildGoogleSignInClient(webClientId).signOut();
            } catch (Exception ignored) {
            }
        });
    }

    public boolean handleActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != REQ_GOOGLE_SIGN_IN) {
            return false;
        }
        try {
            Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(data);
            GoogleSignInAccount account = task.getResult(ApiException.class);
            String idToken = account != null ? account.getIdToken() : null;
            String email = account != null ? account.getEmail() : "";
            if (idToken == null || idToken.trim().isEmpty()) {
                JSONObject err = new JSONObject();
                err.put("ok", false);
                err.put("code", 10);
                err.put("sha1", getAppSigningSha1());
                err.put("error", "Jeton Google (idToken) manquant. Vérifiez l'empreinte SHA-1 dans Firebase Console.");
                dispatchGoogleSignInResult(err);
                return true;
            }
            JSONObject ok = new JSONObject();
            ok.put("ok", true);
            ok.put("idToken", idToken);
            ok.put("email", email != null ? email : "");
            dispatchGoogleSignInResult(ok);
        } catch (ApiException e) {
            int statusCode = e.getStatusCode();
            JSONObject err = new JSONObject();
            try {
                err.put("ok", false);
                err.put("code", statusCode);
                err.put("sha1", getAppSigningSha1());
                err.put("error", e.getMessage() != null ? e.getMessage() : ("Erreur Google Play Services (" + statusCode + ")"));
            } catch (Exception ignored) {
            }
            dispatchGoogleSignInResult(err);
        } catch (Exception e) {
            JSONObject err = new JSONObject();
            try {
                err.put("ok", false);
                err.put("code", -1);
                err.put("sha1", getAppSigningSha1());
                err.put("error", e.getMessage() != null ? e.getMessage() : "Erreur connexion Google native.");
            } catch (Exception ignored) {
            }
            dispatchGoogleSignInResult(err);
        }
        return true;
    }

    @JavascriptInterface
    public String requestCameraPermission() {
        try {
            if (ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA)
                    == PackageManager.PERMISSION_GRANTED) {
                return "GRANTED";
            }
            ActivityCompat.requestPermissions(
                    activity,
                    new String[]{Manifest.permission.CAMERA},
                    REQ_CAMERA
            );
            return "REQUESTED";
        } catch (Exception e) {
            return "ERROR:" + (e.getMessage() != null ? e.getMessage() : "Camera permission error");
        }
    }

    @JavascriptInterface
    public void printHtml(final String htmlContent, final String jobName, final boolean isThermal80mm) {
        activity.runOnUiThread(() -> {
            try {
                final WebView printWebView = new WebView(activity);
                lastPrintWebView = printWebView;

                WebSettings settings = printWebView.getSettings();
                settings.setJavaScriptEnabled(false);
                settings.setAllowFileAccess(false);
                settings.setLoadWithOverviewMode(true);
                settings.setUseWideViewPort(false);

                printWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                        return true;
                    }

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        PrintManager printManager = (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
                        if (printManager != null) {
                            String safeTitle = (jobName != null && !jobName.trim().isEmpty())
                                    ? jobName.trim()
                                    : "Document_ZitouniPDA";
                            PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(safeTitle);
                            PrintAttributes.Builder builder = new PrintAttributes.Builder();
                            if (isThermal80mm) {
                                builder.setMediaSize(new PrintAttributes.MediaSize(
                                        "ZITOUNI_THERMAL_80MM",
                                        "Rouleau 80mm",
                                        3150,
                                        11700
                                ));
                                builder.setMinMargins(PrintAttributes.Margins.NO_MARGINS);
                            } else {
                                builder.setMediaSize(PrintAttributes.MediaSize.ISO_A4);
                            }
                            printManager.print(safeTitle, adapter, builder.build());
                        }
                    }
                });

                printWebView.loadDataWithBaseURL(
                        "https://localhost/",
                        htmlContent,
                        "text/html",
                        "UTF-8",
                        null
                );
            } catch (Exception ignored) {
                // Non-blocking fallback
            }
        });
    }

    private BluetoothAdapter getBluetoothAdapter() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            BluetoothManager mgr = (BluetoothManager) activity.getSystemService(Context.BLUETOOTH_SERVICE);
            if (mgr != null && mgr.getAdapter() != null) {
                return mgr.getAdapter();
            }
        }
        return BluetoothAdapter.getDefaultAdapter();
    }

    private boolean hasBluetoothConnectPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ContextCompat.checkSelfPermission(activity, Manifest.permission.BLUETOOTH_CONNECT)
                    == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    @JavascriptInterface
    public String listPairedBluetoothPrinters() {
        try {
            if (!hasBluetoothConnectPermission()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    ActivityCompat.requestPermissions(
                            activity,
                            new String[]{
                                    Manifest.permission.BLUETOOTH_CONNECT,
                                    Manifest.permission.BLUETOOTH_SCAN
                            },
                            REQ_BT_CONNECT
                    );
                }
                JSONObject err = new JSONObject();
                err.put("error", "PERMISSION_REQUIRED");
                return err.toString();
            }

            BluetoothAdapter adapter = getBluetoothAdapter();
            if (adapter == null) {
                JSONObject err = new JSONObject();
                err.put("error", "NO_BLUETOOTH_ADAPTER");
                return err.toString();
            }
            if (!adapter.isEnabled()) {
                JSONObject err = new JSONObject();
                err.put("error", "BLUETOOTH_DISABLED");
                return err.toString();
            }

            Set<BluetoothDevice> bonded = adapter.getBondedDevices();
            JSONArray arr = new JSONArray();
            if (bonded != null) {
                for (BluetoothDevice dev : bonded) {
                    String devName = dev.getName();
                    if (devName == null || devName.trim().isEmpty()) {
                        devName = dev.getAddress();
                    }
                    JSONObject item = new JSONObject();
                    item.put("name", devName);
                    item.put("address", dev.getAddress());
                    String lower = devName.toLowerCase();
                    boolean isZebra = lower.contains("zebra")
                            || lower.contains("zq")
                            || lower.contains("imz")
                            || lower.contains("zd")
                            || lower.contains("zt");
                    item.put("isZebra", isZebra);
                    arr.put(item);
                }
            }
            JSONObject ok = new JSONObject();
            ok.put("devices", arr);
            return ok.toString();
        } catch (SecurityException se) {
            return "{\\"error\\":\\"PERMISSION_REQUIRED\\"}";
        } catch (Exception e) {
            return "{\\"error\\":\\"" + safeJsonText(e.getMessage()) + "\\"}";
        }
    }

    @JavascriptInterface
    public String printBluetoothRaw(final String macAddress, final String base64Bytes) {
        if (!hasBluetoothConnectPermission()) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                ActivityCompat.requestPermissions(
                        activity,
                        new String[]{
                                Manifest.permission.BLUETOOTH_CONNECT,
                                Manifest.permission.BLUETOOTH_SCAN
                        },
                        REQ_BT_CONNECT
                );
            }
            return "ERROR:PERMISSION_REQUIRED";
        }

        BluetoothSocket socket = null;
        try {
            BluetoothAdapter adapter = getBluetoothAdapter();
            if (adapter == null) {
                return "ERROR:Adaptateur Bluetooth introuvable.";
            }
            if (!adapter.isEnabled()) {
                return "ERROR:Activez le Bluetooth sur votre appareil.";
            }

            try {
                adapter.cancelDiscovery();
            } catch (SecurityException ignored) {
            }

            BluetoothDevice device = adapter.getRemoteDevice(macAddress);
            if (device == null) {
                return "ERROR:Imprimante introuvable (" + macAddress + ").";
            }

            try {
                socket = device.createRfcommSocketToServiceRecord(SPP_UUID);
                socket.connect();
            } catch (Exception primaryErr) {
                try {
                    if (socket != null) socket.close();
                } catch (Exception ignored) {
                }
                Method fallbackMethod = device.getClass().getMethod("createRfcommSocket", int.class);
                socket = (BluetoothSocket) fallbackMethod.invoke(device, 1);
                socket.connect();
            }

            byte[] payload = Base64.decode(base64Bytes, Base64.DEFAULT);
            OutputStream out = socket.getOutputStream();
            int chunkSize = 512;
            for (int offset = 0; offset < payload.length; offset += chunkSize) {
                int len = Math.min(chunkSize, payload.length - offset);
                out.write(payload, offset, len);
                out.flush();
                Thread.sleep(15);
            }
            out.flush();
            Thread.sleep(320);
            return "OK";
        } catch (SecurityException se) {
            return "ERROR:PERMISSION_REQUIRED";
        } catch (Exception e) {
            String msg = e.getMessage() != null ? e.getMessage() : "Connexion Bluetooth echouee.";
            return "ERROR:" + msg;
        } finally {
            if (socket != null) {
                try {
                    socket.close();
                } catch (Exception ignored) {
                }
            }
        }
    }

    @JavascriptInterface
    public String openRawBtUrl(final String rawbtUrl) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(rawbtUrl));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
            return "OK";
        } catch (Exception e) {
            return "ERROR:Application RawBT non installee sur ce telephone.";
        }
    }

    @JavascriptInterface
    public String saveBackupToDownloads(final String fileName, final String content) {
        try {
            String safeName = fileName.replaceAll("[^a-zA-Z0-9._-]", "_");
            byte[] data = content.getBytes(StandardCharsets.UTF_8);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = activity.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                values.put(
                        MediaStore.MediaColumns.RELATIVE_PATH,
                        Environment.DIRECTORY_DOWNLOADS + "/ZitouniPDA"
                );
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    return "ERROR:Impossible de creer le fichier dans Telechargements.";
                }
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) {
                        return "ERROR:Flux d'ecriture indisponible.";
                    }
                    out.write(data);
                    out.flush();
                }
                return "OK:Download/ZitouniPDA/" + safeName;
            } else {
                if (ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                        != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(
                            activity,
                            new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                            REQ_STORAGE
                    );
                    return "ERROR:PERMISSION_REQUIRED";
                }
                File downloadsDir = Environment.getExternalStoragePublicDirectory(
                        Environment.DIRECTORY_DOWNLOADS
                );
                File targetDir = new File(downloadsDir, "ZitouniPDA");
                if (!targetDir.exists()) {
                    targetDir.mkdirs();
                }
                File outFile = new File(targetDir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(data);
                    fos.flush();
                }
                return "OK:Download/ZitouniPDA/" + safeName;
            }
        } catch (Exception e) {
            return "ERROR:" + (e.getMessage() != null ? e.getMessage() : "Echec sauvegarde Downloads.");
        }
    }

    private static String safeJsonText(String s) {
        if (s == null) return "";
        return s.replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"");
    }
}
`;

fs.writeFileSync(path.join(javaPkgDir, 'ZitouniNativeBridge.java'), bridgeJavaCode, 'utf8');
console.log('ZitouniNativeBridge.java cree (Print + Bluetooth + Downloads + Google Sign-In natif)');

// 5. Update MainActivity.java to attach ZitouniAndroid JavascriptInterface and forward onActivityResult
const mainActivityPath = path.join(javaPkgDir, 'MainActivity.java');
const mainActivityCode = `package tn.zitouni.stockpda;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private ZitouniNativeBridge zitouniBridge = null;
    private boolean bridgeAttached = false;

    private void attachZitouniBridge() {
        if (!bridgeAttached && getBridge() != null && getBridge().getWebView() != null) {
            if (zitouniBridge == null) {
                zitouniBridge = new ZitouniNativeBridge(this);
            }
            getBridge().getWebView().addJavascriptInterface(
                    zitouniBridge,
                    "ZitouniAndroid"
            );
            bridgeAttached = true;
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        attachZitouniBridge();
    }

    @Override
    public void onStart() {
        super.onStart();
        attachZitouniBridge();
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (zitouniBridge != null && zitouniBridge.handleActivityResult(requestCode, resultCode, data)) {
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }
}
`;

fs.writeFileSync(mainActivityPath, mainActivityCode, 'utf8');
console.log('MainActivity.java mis a jour avec ZitouniAndroid bridge + Google Sign-In');
