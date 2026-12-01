# Masia Patata

A tiny pixel-art farm game that turns a Google Sheet of household savings into milestones. No data lives in this repo: every figure is read from a private Sheet after login.

- `/login` is the only public page. Everything else needs the family password.
- `api/sheet.js` reads and writes the Sheet with a Google service account. Only fixed ranges can be read, and only the Close month and Plan input cells can be written.
- No Google key file exists. Vercel's OIDC token is exchanged with Google Workload Identity Federation for a short-lived token of a service account that can only see the one Sheet shared with it.
- Vercel environment variables:
  - `APP_PASSWORD` (sensitive): the family password, at least 12 characters. Changing it logs every device out.
  - `SHEET_ID`: the ID of the Google Sheet
  - `GCP_PROJECT_NUMBER`, `GCP_SERVICE_ACCOUNT_EMAIL`: where the trust link lives
  - Optional `GCP_POOL_ID` / `GCP_PROVIDER_ID` (default `vercel`)
