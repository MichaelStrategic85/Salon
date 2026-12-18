# KRG Ladies Salon — architecture

The app deliberately separates private operational data from the public Vercel deployment.

```text
Windows master folder (private images/PDFs)
        ↓  npm run process-folder
local-data/salon.db (SQLite, private) ← local review + corrections
        ↓  npm run publish-dashboard
data/public-dashboard.json (aggregated, no documents or transactions)
        ↓ git commit + push
Vercel public dashboard
```

- `app/` is the Next.js App Router interface. The public analytics screens read only the published aggregate JSON.
- `app/api/local/` is enabled solely when `LOCAL_ADMIN_ENABLED=true`. It exposes the private workflow only on the local machine and is intentionally unavailable in production.
- `lib/local/` contains the configurable folder scanner, OCR adapter, parsers, SQLite access, audit trail, and publisher.
- `data/public-dashboard.json` is the only dataset intended to be committed and deployed. It contains totals and grouped daily/category/treatment statistics only.

The OCR parser never auto-approves financial records. It stores low-confidence extractions for review; missing times remain allowed and duration reporting excludes them.
