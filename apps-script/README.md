# Google Sheet link: setup (about 5 minutes, once)

The app reads Via's **Bookeeping Windpower** tab and writes every new or changed sale back into it, in her own layout.
`Code.gs` is the small script that sits inside the spreadsheet and does the reading and writing.

**Test on the working copy first:** "Windpower Bookkeeping (working copy for the app)" in the hello@1801.studio Drive.
Only repeat these steps on Via's real spreadsheet once the copy looks right.

## 1. Add the script to the spreadsheet
1. Open the spreadsheet, then **Extensions → Apps Script**.
2. Delete what is in `Code.gs` and paste in this folder's `Code.gs`. Click **Save**.

## 2. Set the key
1. In Apps Script, click **Project Settings** (the gear icon) → **Script properties** → **Add script property**.
2. Property: `KEY`. Value: a long random password (for example 24 random letters and numbers). Save it.
   Anyone with the key and the link can read and write the tab, so share it only with the people who use the app.

## 3. Deploy it
1. Click **Deploy → New deployment**, then the gear next to "Select type" → **Web app**.
2. Execute as: **Me**. Who has access: **Anyone**. (The key still protects it.)
3. Click **Deploy** and allow access when Google asks.
4. Copy the **Web app URL**. It ends in `/exec`.

## 4. Connect the app
1. In the app, open **More → Settings**, find **Google Sheet**.
2. Paste the `/exec` link and the key, then press **Connect and load sales**.

## After changing Code.gs
Use **Deploy → Manage deployments → Edit → Version: New version → Deploy**. The `/exec` link stays the same.

## What it writes
- A new invoice goes on the next row under the last one, numbered after her last **No**.
- Each extra tire type goes on its own row underneath, like she does now.
- **Total** is the formula `=F*G`, **Type** keeps the dropdown, and the money columns keep the Rp format.
- **Faktur** and **Tgl.** are stored as text, so `00708` keeps its zeros and `04-11-25` can never be read as 11 April again.
- **Payment** says `due 15/12/26` until paid. Payments recorded in the app go into **Notes** in her style:
  `bayar Rp 5.000.000 trf bella 01/12, sisa Rp 14.500.000`.
- On invoices that came from the sheet, her own words in **Notes** are kept, and new payments are added after them.
- Column **K**, colors on existing rows and every other tab are never touched.
- A cancelled invoice is written as **VOID** in Store/Customer, the same way she marks them.
