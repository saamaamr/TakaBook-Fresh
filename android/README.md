# TakaBook Fresh for Android

This is a single native Android app with package name `app.takabook.fresh`. New installations start with a blank ledger. You can use **Continue offline** or connect to your own TakaBook Fresh web service.

Choose **Bangladesh** for BDT or **International** to search by currency name or code and tap a currency. Both lists create zero-balance accounts. **More → Entry suggestions** changes the suggested categories and descriptions without changing the ledger’s currency or existing entries.

## Build and test

Use JDK 17 or 21, Gradle 8.11.1, Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME` to your SDK folder or provide `sdk.dir` in a local `local.properties`. Run these commands from the repository root.

```sh
cd android
cp -n takabook.properties.example takabook.properties
gradle testDebugUnitTest assembleDebug
```

The example values let you compile and try the offline workflow. Look in `build/outputs/apk/debug/` for the debug APK. Android 8 or later is required. The local tests cover shortcut routing, operator precedence, percentage calculations, rounding and different currency precisions.

## Connect your own service

Set these public values in `android/takabook.properties` or provide the corresponding environment variables. The environment takes precedence. Both values are embedded in the app, so keep all secrets out of this configuration.

| Setting | Value |
| --- | --- |
| `TAKABOOK_ORIGIN` | The HTTPS origin of your web service, with no path, credentials or query. |
| `TAKABOOK_GOOGLE_CLIENT_ID` | The web OAuth client ID configured as `GOOGLE_CLIENT_ID` on the server. |

For Google sign-in, register the Android package and the certificate of the build you install in the same Google project. Set the Android OAuth client ID as `GOOGLE_ANDROID_FRESH` on the server. Rebuild after changing the app configuration. Use the same Google account on both devices. See the [repository setup guide](../README.md) for the web service.

## Prepare a release

The Android build and web release checks share `fresh-version.json`. Increase both version fields for an update. Keep your signing key and passwords outside this repository. Use the same key for every update to a given installation.

```sh
gradle assembleRelease
```

Find the unsigned APK in `build/outputs/apk/release/`. Sign it with your own Android release key, then place the signed APK in the repository root as `TakaBook-Fresh.apk`. From the root, with your SDK build tools on the command path, run the following before building the web release.

```sh
apksigner verify --verbose TakaBook-Fresh.apk
sha256sum TakaBook-Fresh.apk > TakaBook-Fresh.apk.sha256
```

Keep generated APKs, checksums, signing files and local properties out of version control. The app checks package identity, version, file size, checksum and signing certificate before handing an update to Android for confirmation.
