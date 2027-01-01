# TakaBook Fresh

Track household expenses, income and transfers on the web and Android. Start with an empty ledger, choose a currency, and sign in with the same Google account to keep your devices in sync. Android also works offline.

[Try the demo](#try-the-demo) · [Screenshots](#screenshots) · [Android build](android/README.md) · [Web and sync setup](#web-and-sync-setup)

## Screenshots

The screenshots show a fictional household in the web app. The demo generates the transactions locally. New ledgers start at zero.

![Desktop overview with income, spending, cash flow and four example accounts](docs/screenshots/desktop.png)

### Setup on a phone

| Starter accounts | Currency selection |
| --- | --- |
| ![Bangladesh and International starter lists](docs/screenshots/setup.png) | ![Search currencies by name or code](docs/screenshots/currency.png) |

**Bangladesh** uses BDT and includes Cash, Bank, bKash, Nagad, Rocket and Savings. **International** offers 155 currencies and includes Cash, Bank, Savings, Credit Card and Digital Wallet.

Each ledger uses one currency. Its precision applies to all entries, balances, limits and reports. A Japanese yen amount uses whole units, while a Kuwaiti dinar amount supports three decimal places. There is no currency conversion. You can change the suggestion list later without changing your accounts or currency.

### Daily use on a phone

| Monthly overview | Transaction editor |
| --- | --- |
| ![Mobile home view with account balances, spending chart and daily entries](docs/screenshots/phone.png) | ![Edit a sample lunch expense, date, account and budget settings](docs/screenshots/entry.png) |

- Search categories, descriptions, accounts and payees. Save frequent entries for quick access.
- Use the calculator for parentheses, powers and percentages. Split an expense between categories or add a monthly reminder.
- Move between days, jump to a date or search the full history.
- Reorder accounts, exclude selected accounts from the home total or hide all balances with one tap.

### Reports

![Annual report showing income, expenses, transfers and net cash flow by month](docs/screenshots/reports.png)

Monthly and yearly reports separate transfers from income and spending. Share a short text summary, a summary PDF or a detailed PDF. Review transaction descriptions before sharing a detailed report. Account names and notes stay out of the shared report. CSV exports and JSON backups can contain private details.

## Try the demo

Use Node.js 22.13 or newer with npm. Run these commands from the repository root.

```sh
npm ci
npm run demo
```

Open `demo/index.html` in a browser. The generated site works locally without a Google account, server or database. Edits reset on reload. Open `demo/index.html#setup` for a new ledger or `demo/index.html#currency` for the currency picker. The other views are `#entry` and `#reports`.

## Run the tests

```sh
npm test
```

The tests use synthetic transactions, generated test credentials and an in-memory SQLite database. They cover precision, imports, budget calculations, web and mobile sync, account isolation, reports and PDF rendering. The test build omits Android downloads.

See the [Android guide](android/README.md) to compile the native app, run its tests and prepare a signed release. Android requires version 8.0 or later.

## Web and sync setup

The web client uses a Cloudflare Worker, D1 and Google sign-in. Supply your own resources for a separate deployment. The repository contains source code, migrations, example configuration and sample data.

1. Copy `wrangler.example.jsonc` to `wrangler.jsonc`. Create a D1 database and replace the placeholder database ID. Keep the configured database binding named `DB`.
2. Apply the migrations in `migrations/` to that database. Use a separate test database when developing.
3. Register the HTTPS site origin in a Google web OAuth client. Register the Android app ID `app.takabook.fresh` with its signing certificate in the same Google project. Configure Android with the site origin and web client ID as described in the [Android guide](android/README.md).
4. Configure the Worker settings below. For local development, keep them in an untracked `.dev.vars` file. For deployment use Wrangler secrets.
5. Run `npm run dev` for a local web build. For a release, place the signed Fresh APK and its checksum in the root as described in the Android guide. Run `npm run check` for a dry run, then deploy the verified Worker and assets together.

| Worker setting | Purpose |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Web OAuth client ID and expected token audience |
| `GOOGLE_ANDROID_FRESH` | Android OAuth client ID |
| `LEDGER_KEY` | A unique 32-byte random key encoded as 64 hexadecimal characters, stored outside the repository |

Keep a secure backup of the ledger key. Losing it makes existing encrypted records unreadable. The Worker decrypts records to serve authenticated clients. See the [privacy notice](web/privacy.html) for storage and sharing details.

## Project layout

| Path | Contents |
| --- | --- |
| `android/` | Native Fresh app, resources and Gradle build |
| `android/res/raw/` | Shared currencies, starter accounts and household suggestions |
| `web/` | Responsive interface, ledger calculations, sync and reports |
| `src/` | Worker routes, authentication and storage |
| `migrations/` | Database schema |
| `scripts/` | Test bundle, production build and offline demo |
| `tests/` | Automated tests and fictional sample data |

Currency codes and decimal precision follow the ISO 4217 list maintained by SIX at <https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html>. The picker excludes fund codes and non-currency units. Currency names use English CLDR labels. See [web notices](web/LICENSES.txt) and [Android icon notices](android/res/raw/lucide_licenses.txt) for bundled assets.
