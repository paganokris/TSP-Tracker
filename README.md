# Thriftwise

*Smarter tracking for your TSP.*

A free website with charts and planning tools for the Thrift Savings Plan funds (C, S, I, F, G and L Funds).
Visitors' balances stay in their own browser; nothing personal is sent anywhere.

## Files

- `index.html`, `style.css`, `app.js`: the site itself. There is no build step.
- `data/fund-price-history.csv`: share prices. **You upload this file yourself** (see below).
- `_headers`: security settings for Cloudflare Pages.

## One-time setup (free)

1. **Put the files in GitHub.** They go in this repository.
2. **Add the prices** (see "Updating prices" below).
3. **Publish with Cloudflare Pages.**
   1. Sign up free at dash.cloudflare.com.
   2. Go to **Workers & Pages → Create → Pages → Connect to Git**, and pick this repository.
   3. Framework preset: **None**. Build command: *leave empty*. Build output directory: `/`.
   4. Click **Save and Deploy**. A few minutes later your site is live at `https://<name>.pages.dev`.

## Updating prices (about 1 minute, whenever you like)

1. On your computer, open https://www.tsp.gov/share-price-history/.
2. Pick the date range (the longest available is best). Tick all funds, then click **Download results** to get a CSV file.
3. Rename the file to exactly `fund-price-history.csv`.
4. On GitHub, open this repository's `data` folder. Click **Add file → Upload files**, drag the file in, and click **Commit changes**. It replaces the old one.
5. Cloudflare republishes the site automatically within a minute or two.

TSP posts new prices each business evening. Weekly updates are plenty for most people.

## Install it on your phone

Open your site's address on the phone, then:

- **iPhone (Safari):** tap the Share button, then **Add to Home Screen**.
- **Android (Chrome):** tap the ⋮ menu, then **Install app** (or **Add to Home screen**).

It gets its own icon and opens full-screen like an app. It also opens without a connection, showing the last prices it loaded.
Balances are saved separately on each device; use **Back up my data** to move them.

## Later ideas

- Accounts and syncing across devices (Supabase, free tier).
- Email price alerts (Resend, free tier).
- Your own domain name (about $10 a year, bought through Cloudflare).
- Charging money: get advice first on investment-adviser rules.
