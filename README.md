# Fresh Coffee — cafe website with online orders, bookings and an admin dashboard

A complete cafe site for **Fresh Coffee**, Smouha · Alexandria: a public storefront (home, menu,
about, gallery, reservations, contact), a working cart that takes pickup and dine-in orders, table
bookings, and a password-protected admin dashboard for the menu, orders, bookings and messages.

Built as a real application, not a mock-up: an Express API on top of SQLite, with every page,
form and dashboard screen wired to it.

<img src="docs/screenshots/home-hero.jpg" alt="Fresh Coffee home page" width="100%">

## Contents

- [What is inside](#what-is-inside)
- [Screenshots](#screenshots)
- [Tech stack](#tech-stack)
- [Run it locally](#run-it-locally)
- [Admin dashboard](#admin-dashboard)
- [API](#api)
- [Project structure](#project-structure)
- [Tests](#tests)
- [Design notes](#design-notes)
- [Before you go live](#before-you-go-live)
- [Credits](#credits)

## What is inside

**Storefront**

- Six pages, hand-built CSS (no framework, no page builder), responsive from 360px up.
- A menu that comes from the database, grouped into five sections with descriptions and EGP prices.
- A cart that survives a page reload (localStorage), with quantity controls, a running total, and a
  checkout form for **pickup** or **dine-in** (table number required for dine-in).
- Table reservations with server-side checks: date not in the past, opening hours, party size
  between 1 and 12, and a cap of six bookings per sitting.
- Contact form that lands in the admin inbox.
- Gallery with a keyboard-friendly lightbox, a real map of the Smouha area, and scroll animations
  that respect `prefers-reduced-motion`.

**Admin dashboard** (`/admin`)

- Cookie session login (bcrypt password hash + signed JWT, httpOnly cookie, login rate limit).
- Overview: orders today, revenue today, open orders, bookings today, unread messages.
- Menu: create, edit, hide/show and delete items; a hidden item disappears from the public menu
  immediately. Items can be flagged to appear on the home page.
- Orders: filter by status and move each order through `new → preparing → ready → completed`, or
  cancel it. Totals and line items are shown exactly as stored.
- Bookings: `pending → confirmed → seated`, or cancel.
- Messages: read/unread, reply by email.

## Screenshots

| Menu | Admin · orders |
| --- | --- |
| <img src="docs/screenshots/menu-desktop.jpg" alt="Menu page"> | <img src="docs/screenshots/admin-orders.jpg" alt="Admin orders board"> |

| Reservations | Admin · overview |
| --- | --- |
| <img src="docs/screenshots/reservations-desktop.jpg" alt="Reservations page"> | <img src="docs/screenshots/admin-overview.jpg" alt="Admin overview"> |

| Mobile menu | Mobile cart |
| --- | --- |
| <img src="docs/screenshots/mobile-menu.jpg" alt="Menu on a phone" width="320"> | <img src="docs/screenshots/mobile-cart.jpg" alt="Cart drawer on a phone" width="320"> |

Full-page captures of every screen are in [`docs/screenshots`](docs/screenshots), including
`home-desktop.jpg`, `about-desktop.jpg`, `gallery-desktop.jpg`, `contact-desktop.jpg`,
`admin-menu.jpg` and the mobile admin.

## Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Server | Node.js + Express 5 | Small surface, easy to read, no build step |
| Database | SQLite via `better-sqlite3` | A cafe has one location: a single file, real SQL, no server to run |
| Auth | `bcryptjs` + `jsonwebtoken` in an httpOnly cookie | Standard session handling without a framework |
| Frontend | Plain HTML, CSS and JavaScript | Fast, no bundler, nothing to break |
| Fonts | Fraunces + Inter, self-hosted `woff2` | Real typography without a network dependency |
| Tooling | `node:test` for the API, `puppeteer-core` for browser checks | Both run against the real server |

## Run it locally

Requirements: **Node.js 18.17+** (20+ recommended) and npm.

```bash
git clone https://github.com/mahmoudnegm-dev/Cafe.git
cd Cafe
npm install
npm start
```

Open <http://localhost:3000>. The database is created and seeded on the first run at
`data/cafe.db`, with the full menu and an admin account.

Optional environment variables (see `.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `DB_PATH` | `data/cafe.db` | SQLite file location |
| `ADMIN_USER` | `admin` | Admin username created on first run |
| `ADMIN_PASSWORD` | `freshcoffee2026` | Admin password created on first run |
| `JWT_SECRET` | generated into `data/.jwt-secret` | Session signing key |

On Node 20+ you can keep them in a file: `node --env-file=.env server/index.js`.
`npm run seed` recreates the menu and admin account in an empty database.

> GitHub Pages cannot host this project: it needs a Node server. Any Node host works
> (Render, Railway, Fly.io, a small VPS), and the SQLite file lives next to the app.

## Admin dashboard

Go to <http://localhost:3000/admin>.

```
username: admin
password: freshcoffee2026
```

That is the demo account created on first run. Change `ADMIN_USER` / `ADMIN_PASSWORD` before
putting this online, and delete `data/cafe.db` if you want the new values to be used.

The dashboard is not linked from the public site on purpose; only `/admin` reaches it.

## API

All responses are JSON. Admin routes require the session cookie set by `POST /api/admin/login`.

| Method | Route | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | – | Uptime check |
| `GET` | `/api/menu` | – | Sections with their available items |
| `POST` | `/api/orders` | – | Place an order; totals are calculated on the server |
| `POST` | `/api/reservations` | – | Request a table |
| `POST` | `/api/messages` | – | Send a message to the cafe |
| `POST` | `/api/admin/login` | – | Sign in (10 attempts per 10 minutes per IP) |
| `POST` | `/api/admin/logout` | – | Clear the session |
| `GET` | `/api/admin/session` | admin | Current admin |
| `GET` | `/api/admin/overview` | admin | Dashboard counters and recent activity |
| `GET` `POST` | `/api/admin/items` | admin | List / create menu items |
| `PATCH` `DELETE` | `/api/admin/items/:id` | admin | Update / delete an item |
| `GET` | `/api/admin/orders` | admin | Orders, newest first (`?status=` to filter) |
| `PATCH` | `/api/admin/orders/:id` | admin | Change order status |
| `GET` | `/api/admin/reservations` | admin | Bookings |
| `PATCH` | `/api/admin/reservations/:id` | admin | Change booking status |
| `GET` | `/api/admin/messages` | admin | Inbox |
| `PATCH` | `/api/admin/messages/:id` | admin | Mark read / unread |

Example:

```bash
curl -X POST http://localhost:3000/api/orders \
  -H 'Content-Type: application/json' \
  -d '{"customerName":"Yara","phone":"01001234567","fulfilment":"pickup","items":[{"id":1,"qty":2}]}'
```

```json
{ "code": "FC-1A2B3C", "total": 90, "currency": "EGP", "fulfilment": "pickup", "items": [ ... ] }
```

Prices are stored as whole Egyptian pounds. The client never sends prices: the server looks up
each item, checks it is available, and computes the total itself.

## Project structure

```text
Cafe/
├── server/
│   ├── index.js        starts the HTTP server
│   ├── app.js          Express app: routes, validation, auth
│   ├── db.js           schema, seed menu, admin account
│   ├── auth.js         JWT sessions and cookie parsing
│   └── seed.js         `npm run seed`
├── public/
│   ├── index.html menu.html about.html gallery.html reservations.html contact.html
│   ├── admin.html      404.html
│   ├── css/site.css    storefront styles
│   ├── css/admin.css   dashboard styles
│   ├── js/             site.js (cart, drawer), menu.js, home.js, gallery.js,
│   │                   reservations.js, contact.js, admin.js
│   ├── img/            photography, logo, map
│   └── fonts/          Fraunces and Inter (woff2)
├── test/api.test.js    API tests (node:test)
├── scripts/
│   ├── screenshots.mjs regenerates docs/screenshots and checks for overflow
│   └── ui-check.mjs    browser end-to-end check
├── docs/screenshots/   the images in this README
└── data/               SQLite database (git-ignored)
```

## Tests

Both suites run against a real server, not mocks.

```bash
npm test          # 11 API tests: menu, orders, bookings, messages, auth, admin actions, pages
npm run ui-check  # 30 browser checks: order, booking, message, add/remove item, 360/390/430px fit
npm run shots     # regenerates docs/screenshots and fails if any page scrolls sideways
```

`ui-check` and `shots` need Chrome. They look for it in the usual places; set `CHROME_PATH` if
yours is elsewhere, and `BASE_URL` if the site is not on `http://localhost:3000`.

## Design notes

- Palette: espresso `#1B1310`, cream `#F7F1E6`, terracotta `#B4552D`, brass `#B08A4F`.
- Type: Fraunces (display, with its italic for emphasis) and Inter (interface), both self-hosted.
- The arched hero image, dotted menu rows, numbered pillars and the thin marquee band are all
  hand-written CSS; there is no UI kit and no template underneath.
- A very light SVG grain sits over the page so large flat areas do not look flat.
- Every page is checked at 360, 390 and 430px; no horizontal scrolling anywhere.

## Before you go live

- Replace the demo admin password (or delete `data/cafe.db` and start with your own
  `ADMIN_USER` / `ADMIN_PASSWORD`).
- Add the shop's real phone number, Instagram and opening hours where they appear (footer,
  contact page, home page).
- Swap the photography in `public/img` for pictures of the actual room when you have them.
- Put the app behind HTTPS so the session cookie is sent as `secure`.

## Credits

- Photography: [Pexels](https://www.pexels.com) (free to use).
- Map: © [OpenStreetMap](https://www.openstreetmap.org) contributors.
- Fonts: [Fraunces](https://fonts.google.com/specimen/Fraunces) and
  [Inter](https://fonts.google.com/specimen/Inter), SIL Open Font License.

## License

MIT — see [LICENSE](LICENSE).
