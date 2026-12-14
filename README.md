# December 31 Countdown — GitHub Pages

A static, single-page countdown website with:
- A countdown to **December 31, 2026 at 00:00 Asia/Colombo (UTC+05:30)**.
- A Google Calendar add link for December 31, 2026.
- No backend, database, API key, build step, or paid service.

## Files
- `index.html` — page markup.
- `css/style.css` — visual styles.
- `css/stars.css` — star-field canvas layer.
- `js/countdown.js` — countdown timer logic.
- `js/calendar.js` — Google Calendar link builder.
- `js/stars.js` — interactive star-field effect.

## Publish free with GitHub Pages

1. Sign in to [GitHub](https://github.com/).
2. Create a new **public** repository, for example `december-countdown`.
3. Upload `index.html`, the `css/` folder, and the `js/` folder to the repository's root (top level).
4. Open **Settings → Pages**.
5. Under **Build and deployment**, choose **Deploy from a branch**.
6. Choose branch **main** and folder **/(root)**, then click **Save**.
7. Wait a minute or two. GitHub will show the public website URL, usually:
   `https://YOUR-USERNAME.github.io/december-countdown/`

The site is static, so GitHub Pages is enough. No server or database is needed.

## Create the QR code

After the website is published:
1. Copy the exact GitHub Pages URL shown in repository Settings → Pages.
2. Open a reputable static QR generator such as [QRCode Monkey](https://www.qrcode-monkey.com/) or use a local QR-code application.
3. Paste the public URL and generate a **static** QR code.
4. Download it as PNG or SVG and test it with a phone before printing.

A static QR code contains the URL itself and does not depend on a paid redirect service.

## Countdown and calendar details

The countdown target is encoded as `2026-12-31T00:00:00+05:30`, so visitors outside Sri Lanka still see the correct instant. The calendar link adds an all-day event on December 31, 2026. The calendar event title is simply “December 31”.

## Customization

Edit the CSS variables at the top of `css/style.css` to change colours. The target is the `const target` line in `js/countdown.js`. If you change the target, update the calendar dates in `js/calendar.js` too.
