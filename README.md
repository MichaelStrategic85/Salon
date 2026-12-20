# KRG Ladies Salon — Intelligence Suite

A Next.js financial and operational intelligence platform for KRG Ladies Salon in JVC, Dubai. It turns private handwritten ledgers and expenses into reviewed structured records, then publishes only aggregated approved analytics.

> **Home page (from 20 Dec 2026):** `/` now serves `public/dashboard.html`, the same KRG Daily Performance dashboard as the Claude artifact, with the reconciled revenue lines (including stylist names) embedded. This was the owner's choice; the aggregate screens below remain at their own routes.

## Privacy-first workflow

```text
Private Windows folder → scan + OCR locally → review / approve locally
      → publish aggregate JSON → GitHub → Vercel public dashboard
```

Original documents, extracted transaction rows, audit logs, SQLite data, and the configured folder path live in `local-data/`, which is ignored by Git. The Vercel dashboard uses only `data/public-dashboard.json`: totals, daily totals, expense-category totals, and treatment aggregates. It intentionally has no source images, local paths, raw records, employee names, or customer data.

The public operating result is management reporting (`approved revenue − approved operating expenses`), not audited accounting profit.

## Run locally

Requirements: Node.js 20.9+ (Node 24 is supported) and npm.

```powershell
npm.cmd install
Copy-Item .env.example .env.local
```

Set `LOCAL_ADMIN_ENABLED=true` in `.env.local`, then start the local application:

```powershell
npm.cmd run dev -- --hostname 127.0.0.1
```

Open `http://localhost:3000`. The local-only sidebar entries (Data import, Document review, Settings, Employee performance) appear only when that environment variable is enabled and are blocked on Vercel.

## First-time configuration

1. Go to **Settings** locally and set the master folder (for example, a folder containing `September`, `October`, and so on). The path is stored in `local-data/settings.json`, never committed.
2. Optionally add filename hints and employee/treatment mappings. Mapping one alias per line, `alias = canonical name`, makes conservative OCR extraction more reliable.
3. Go to **Data import** and choose **Scan & process new files**.
4. Open **Document review**, compare each extracted line to the local original document, correct it, then explicitly approve or reject it. If a handwritten page yields no usable extraction, add a pending-review manual entry linked to that source document.
5. Choose **Publish approved aggregate**. This writes `data/public-dashboard.json` with no private records.
6. Review the public dashboard locally, then commit and push only the changed aggregate JSON and code. Vercel rebuilds from the connected branch.

The same workflow can be driven from a terminal:

```powershell
npm.cmd run process-folder
npm.cmd run publish-dashboard
```

## Automatic daily update

A Windows scheduled task, **KRG Salon daily update**, runs every day at 23:00, or as soon as the computer is next available while you are signed in. It:

1. Starts OneDrive if needed and looks for new photos in the master folder.
2. Reads each new page with Claude through the Claude Code login on this computer. A copy of the photo is sent to Anthropic for reading; the reader has no access to other files.
3. Approves a sales page only when its date is consistent and cash, card and ClassPass each match the totals written on it. Expense lists must match their own written total. Everything else waits in **Document review**, and the dashboard says what is missing.
4. Rebuilds `data/public-dashboard.json` and, if `SITE_AUTO_PUBLISH=true`, commits and pushes that one file so Vercel updates the live site.

Revenue excludes VAT, which is shown separately.

```powershell
claude                      # once: sign in with /login
npm.cmd run daily-update    # run it now
npm.cmd test                # check the approval rules
powershell -ExecutionPolicy Bypass -File scripts\install-daily-task.ps1 -At 22:00   # install, or change the time
```

Settings are in `.env.local` (see `.env.example`). Results are logged in `local-data/daily-update.log`. Failed pages are tried again on the next run.

## OCR and file handling

The scanner recursively supports `.png`, `.jpg`, `.jpeg`, and `.pdf` files and uses a SHA-256 fingerprint to avoid processing a file twice. It never changes the originals. Folder and file names are classified with configurable revenue/expense hints; unrecognised files are retained as `unknown` for manual review.

OCR is disabled by default so a normal installation never downloads language data unexpectedly. To enable local English OCR, set `OCR_ENABLED=true` in `.env.local` before scanning. Tesseract extraction is deliberately conservative: it does not auto-approve values, does not infer missing financial amounts, and gives every extracted record a review status. PDF OCR requires a locally configured PDF OCR provider in a later integration; PDFs are still indexed and available for review now.

Missing treatment times are allowed. Duration metrics include only valid start/end pairs; the historical timing exception ending date is configurable in Settings.

## Validations and audit trail

- Source-document fingerprint duplicate detection.
- Amount, date, and correction validation.
- Configurable employee and treatment name mappings.
- Configurable expense categories.
- `Pending Review`, `Approved`, `Rejected`, and `Requires Correction` statuses.
- Only approved rows enter published totals.
- Original extracted values and every submitted correction are retained in SQLite audit history.
- An approval/rejection action is always explicit; approved records are not silently overwritten.

## Exports and filtering

The public analytics screens support date range, month/year, and weekday filters. They offer aggregated CSV and Excel-compatible exports plus the browser’s **Print / PDF** route. Detailed employee and source-document views remain local by design.

## Quality checks

```powershell
npm.cmd run typecheck
npm.cmd run build
```

## Vercel deployment

1. Push this repository to GitHub and import it in Vercel.
2. Do **not** add `LOCAL_ADMIN_ENABLED` to Vercel; local workflow routes return 404 when it is absent.
3. Do not commit `local-data/`, master folders, image/PDF source documents, `.env.local`, or API credentials.
4. After each local review/publish cycle, commit the revised `data/public-dashboard.json` and push the configured production branch.

This first version is intentionally unauthenticated only because its deployed content is aggregate-only. Introduce authenticated storage (for example Supabase or a secured backend) before exposing detailed records, documents, or employee-level data in the cloud.
