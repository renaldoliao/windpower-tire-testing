# Google Sheet link: setup (about 5 minutes, once)

The app reads Via's **Bookeeping Windpower** tab and writes every new or changed sale back into it, in her own layout.
`Code.gs` is the small script that sits inside the spreadsheet and does the reading and writing.

**Test on the working copy first:** "Windpower Bookkeeping (working copy for the app)" in Kevin's Google Drive.
Only repeat these steps on Via's real spreadsheet once the copy looks right.

## 1. Add the script to the spreadsheet
1. Open the spreadsheet, then **Extensions → Apps Script**.
2. Delete what is in `Code.gs` and paste in this folder's `Code.gs`. Click **Save**.

## 2. Set the key
1. In Apps Script, click **Project Settings** (the gear icon) → **Script properties** → **Add script property**.
2. Property: `KEY`. Value: a long random password, **at least 16 characters** (for example 24 random letters and numbers). Save it.
   The key is only for Kevin, to add and remove people. Nobody else needs it. A key shorter than 16 characters is refused.

## 3. Deploy it
1. Click **Deploy → New deployment**, then the gear next to "Select type" → **Web app**.
2. Execute as: **Me**. Who has access: **Anyone**. (The key still protects it.)
3. Click **Deploy** and allow access when Google asks.
4. Copy the **Web app URL**. It ends in `/exec`.

## 4. Add the people who can sign in
1. Open the app and press **Kevin: use the key**. The `/exec` link is already filled in for Via's sheet; paste another one if this is a different sheet. Type the key and press **Connect**.
2. Go to **More → Settings → People who can sign in**. Add each person with a temporary password (8+ characters).
3. Send each person their temporary password privately, never in a group chat.
4. They sign in with their name and that password, then choose their own. **Keep me signed in** (ticked by default) keeps them in on that phone; each time they open the app the 30 days start again. Unticked, they are signed out when the browser closes or after 12 hours.
5. Forgot a password: add the same name again with a new temporary password. That also signs them out everywhere. **Remove** stops someone signing in.
6. Kevin: press **Disconnect** when done, so the key does not stay on that device.

Five wrong passwords in a row lock that name for 15 minutes. Each invoice changed from the app gets a small note on its invoice-number cell: who changed it and when.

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
