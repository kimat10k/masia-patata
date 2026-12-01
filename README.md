# Masia Patata

A tiny pixel-art farm game that turns a Google Sheet of household savings into milestones. No data lives in this repo: every figure is read from a private Sheet after login.

- `/login` is the only public page. Everything else needs the family password.
- `api/sheet.js` reads and writes the Sheet with a Google service account. Only fixed ranges can be read, and only the Close month and Plan input cells can be written.
- Secrets live only in Vercel environment variables:
  - `GOOGLE_SERVICE_ACCOUNT_JSON`: the full JSON key file of the service account
  - `APP_PASSWORD`: the family password (at least 12 characters). Changing it logs every device out.
  - `SHEET_ID`: the ID of the Google Sheet (from its URL)
