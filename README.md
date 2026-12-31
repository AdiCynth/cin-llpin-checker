# CIN and LLPIN format checker

Paste Indian company (CIN) or LLP (LLPIN) numbers, one per line, to check their format and see what each part means. It is a static page with no build step and no dependencies.

**"Valid" means the format is right. It does not mean the company or LLP exists.** To confirm that, look up the number on the [MCA website](https://www.mca.gov.in/).

## Privacy

Everything runs in the browser.

- There is no backend, database, analytics, cookies, external fonts or CDN.
- Pasted text is not sent, saved or put in the URL. It is gone when the page is closed.
- A content security policy in `index.html` stops the page's code from making network requests, apart from loading its own files.
- "Copy results" writes to the device clipboard, and only when clicked.

GitHub Pages can still see normal visitor data, such as IP addresses, when the page loads. Browser extensions may also be able to read any page, including this one.

Please don't put real client data in issues, tests or commits.

## Run it locally

You need [Node.js](https://nodejs.org/) 20 or later. There is nothing to install.

```sh
npm start
```

Then open http://localhost:8080. Opening `index.html` directly won't work, because browsers don't load JavaScript modules from `file://` pages.

## Run the tests

```sh
npm test
```

## Publish on GitHub Pages

1. Push this repository to GitHub.
2. Go to **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`.

All paths are relative, so it works at `https://<user>.github.io/<repo>/`.

## How it is organised

| Path | Purpose |
|---|---|
| `src/parser.js` | Pure function: text and current year in, result object out. All rules and character positions are here. |
| `src/data/` | State, company class and industry tables |
| `src/ui.js` | Displays what the parser returns |
| `index.html`, `styles.css` | Page and layout |
| `tests/` | Parser and page tests |
| `scripts/serve.mjs` | Local preview server, not used by the published site |
| `scripts/export-chat.mjs` | Converts a saved Claude Code session to Markdown |

The AI chats used to build this are in [ai-chats](ai-chats/).

## What it accepts

Lowercase, spaces, hyphens, blank lines, list numbers (`1.`), `CIN:` or `LLPIN:` labels and trailing commas are all fine. Spreadsheet rows, GSTINs and lines with other text get a message saying what to fix. Likely typos, such as the letter O for zero, are pointed out but never corrected.

## Known limits

- **No check digit is used.** A mistyped registration number can still have a valid format.
- **The code lists are not official.** No complete, current MCA list was found. 35 state codes come from General Circular 12/2000; the other 12 were seen in published CINs. An unlisted code is reported as an error, so new MCA codes must be added to `src/data/states.js`.
- **A CIN can be out of date.** It can change when a company moves state, lists or converts.
- **Industry names are broad.** Only the first two digits are described, once per NIC edition, because a CIN doesn't say which edition it uses. Titles come from the UN's ISIC, which NIC follows at this level.
- **Foreign company numbers (FCRN) are not supported.**
