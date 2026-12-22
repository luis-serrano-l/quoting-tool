# Quoting tool

A solar quote in under a minute, for small installers in Mexico. Type the customer's CFE bill
and the proposal writes itself: system size, new bill, price with IVA, payback and 25-year
savings. Send it by WhatsApp or save it as a one-page PDF.

**Live demo:** https://luis-serrano-l.github.io/quoting-tool/

This is a demo and a starting point, not a finished product.

## What it does

- **Live proposal.** Bill, city and tariff on the left; the customer's proposal updates on the
  right with every change. On a phone the two are tabs.
- **Cash or financing.** 12 to 48 monthly payments, shown against what the customer pays CFE today.
- **Your brand.** Company name, logo, colour, price per watt and panel size, under *Mi empresa*.
- **Projects.** Saved quotes with status (draft, sent, accepted). Five sample projects are
  included so the list is not empty.
- **Sharing.** A link that opens the proposal read-only on the customer's phone, a ready
  WhatsApp message, and a print layout that fits one letter page.
- Spanish by default, English with one tap.

## Run it

No build step and no dependencies. It needs a local server because it uses ES modules.

```sh
npm start   # http://localhost:8090
npm test    # node --test, needs Node 20 or later
```

## How it is built

Plain HTML, CSS and JavaScript modules, hosted on GitHub Pages from `main`.

| File | Purpose |
|---|---|
| `js/data.js` | CFE tariffs, cities, solar yields, defaults, sample projects |
| `js/calc.js` | The maths: bill to kWh, sizing, new bill, payback, financing |
| `js/store.js` | Saving in the browser, share links, input checks |
| `js/i18n.js` | Spanish and English text |
| `js/chart.js` | The 25-year chart |
| `js/app.js` | Screen logic |
| `css/tokens.css` | Spacing, type sizes and colours (golden-ratio scale) |

Everything is stored in the browser (`localStorage`). There is no server and no account.

## Check before using with real customers

- **Price and interest are placeholders.** 22 MXN per watt before IVA and 16% a year. Set your
  own under *Mi empresa*.
- **Tariffs are a snapshot** of CFE's published prices for December 2026 (tariffs 1 to 1F and
  DAC). They change every month; update `js/data.js`.
- **Consumption is spread evenly over the year.** A real bill history gives a better size.
- **Savings are estimates.** They assume CFE prices rise 4% a year and panels lose 0.5% of
  output a year. The CO2 figure uses 0.44 kg per kWh, an approximation.
- **A bill between the subsidised limit and the DAC price** is treated as a subsidised bill at
  the limit, not as DAC.
- **Share links carry the quote in the link itself.** Anyone with the link can read it, and
  data saved in one browser does not appear in another.

## Next steps

Accounts and a shared database, an equipment catalogue with real panel and inverter prices,
reading the bill from a photo, 12-month consumption history, and e-signature on acceptance.

## Credits

Font: [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans), SIL Open Font License 1.1.
