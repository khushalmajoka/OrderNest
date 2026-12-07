# OrderNest

Order management and tracking for small shops.

**Why:** a small shop that takes custom orders has to remember who ordered what, what is paid,
what is due today and what to tell the customer. OrderNest keeps all of that in one place, on a
phone or a computer. The shop owner (admin) and staff manage orders; customers track an order
with the Order ID and their phone number.

## What it does

- Dashboard: today's numbers, what needs action, charts; a fuller Reports page with Excel download
- Orders: create (pick products or just type), edit in place, bulk status change, delete,
  Excel upload and export, search, filters, sorting, paging
- Products with sizes, prices, categories and pictures; a public catalog behind a secret link
- Customers: who ordered, how often, with filters and labels
- Roles: admin and staff (the admin decides what each staff member may do); a My account page
- Delivery slip, share picture, ready-made WhatsApp messages
- Activity history, needs-review list, tools to close old orders and clean up names
- Sign-up with an emailed code, forgot password, change password and email
- Public order tracking for customers
- About, Contact, Privacy and Terms pages; the contact form emails the support address

## How it is built

```
Browser  ->  Website (React, Tailwind; on Vercel)
                |
                v
             API (Java 21, Spring Boot 4; Docker on Render)  ->  MongoDB (Atlas)
                |
                v
             Redis (optional, request limits) and Brevo (emails)
```

| Folder | What it is |
|---|---|
| `client/` | The website |
| `client/src/features/` | One folder per part of the app: orders, products, customers, reports, ... |
| `client/src/common/` | Pieces shared by those parts |
| `server/` | **The API in use** |
| `server/src/main/java/com/ordernest/server/` | One package per part: `order`, `product`, `shop`, `auth`, `security`, ... |
| `server-node/` | The earlier Node/Express API, kept for a while as the way back (see [MIGRATION.md](MIGRATION.md)) |
| `e2e-tests/` | Browser tests (Selenium): a robot clicks through the app ([how](e2e-tests/README.md)) |
| `compare-tests/` | Sends the same requests to both APIs and compares answers and database changes |
| `compose.yaml` | Runs the whole app on your computer |

## Run it on your computer

You need only [Docker Desktop](https://www.docker.com/products/docker-desktop/) (and Git).

```bash
git clone https://github.com/khushalmajoka/OrderNest.git && cd OrderNest && docker compose up --build
```

Already have the code? In its folder:

```bash
docker compose up --build
```

The first run takes a few minutes. When it says `webpack compiled`, open
<http://localhost:3000/shop> and press **Sign up**: no email code is needed on your computer.

- You get an empty database of your own. It never connects to the live app, and sends no emails.
- Website changes show by themselves. After a server change, press Ctrl+C and run the command again.
- Stop: Ctrl+C. Start over with an empty database: `docker compose down -v`.
- Ports 3000 and 8080 must be free.

### Without Docker for the app (faster server restarts)

You need Java 21, Node 22 or newer, and a MongoDB on your computer
(`docker run -d -p 27017:27017 mongo:8.0`). Never point it at a live database.

1. Install: `npm run install:all`
2. Create `client/.env` with `REACT_APP_BASE_URL=http://localhost:8080`
3. Start both:

```bash
JWT_SECRET=any-long-local-secret-of-32-characters REQUIRE_EMAIL_VERIFICATION=false npm start
```

The server uses `mongodb://localhost:27017/ordernest-test` unless `MONGO_URI` says otherwise.

## Server settings (environment variables)

| Name | What it is |
|---|---|
| `MONGO_URI` | database address, including the database name |
| `JWT_SECRET` | secret used for logins |
| `CORS_ORIGINS` | the website address(es) allowed to call the API, comma separated. Not set = any |
| `BREVO_API_KEY`, `MAIL_FROM` | sends the emailed codes through Brevo (works on Render's free plan) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | another way to send mail, where mail ports are open |
| `DEVELOPER_EMAILS` | accounts that may open the developer page and work inside a shop |
| `APP_TIMEZONE` | the shop's time zone for "today" and order numbers (default `Asia/Kolkata`) |
| `SUPPORT_EMAIL` | where contact-form messages are sent |
| `REDIS_URL`, `REDIS_PREFIX` | optional: keeps the request limits in Redis; without it they are kept in memory |

The website needs one setting: `REACT_APP_BASE_URL`, the server's address.
`REACT_APP_ENV_NAME=dev` shows a "DEV - test copy" strip.

At start the server adds any missing database indexes (it never removes or changes one).

## Live and dev

| | Branch | Website | Server | Database |
|---|---|---|---|---|
| Live | `master` | Vercel | Render | its own |
| Dev (testing) | `dev` | a second Vercel project | a second Render service | its own, a copy with made-up customer details |

Both deploy by themselves when their branch is pushed. A change goes: small branch,
then `dev`, then tried by hand, then `master`.

## Tests

```bash
cd server && ./mvnw verify               # Java tests (needs Docker)
CI=true npm --prefix client test         # website tests
e2e-tests/run.sh                         # browser tests (needs Docker and Chrome)
node compare-tests/run.js --b java       # Java against Node, every endpoint (needs Docker)
node compare-tests/cross.js              # both servers on one database
```

GitHub runs the server and browser tests when the code changes, and scans it with SonarQube Cloud.

The API is described in [server/openapi.yaml](server/openapi.yaml).

## Backups

A free MongoDB Atlas cluster makes no backups. Make one with `mongodump` about once a month and
keep it somewhere private (it holds real customer details), then press "I made a backup" on the
developer page. The database user the server uses only needs `readWrite` on its own database.

## Good to know

- Order IDs look like `ORD-20261112-5-3` (date, shop running number, day number)
  and are unique per shop, also when many are made at the same moment.
- Every request is checked on the server for the person's role and powers, so
  hiding a button on screen is never the only protection.
- Activity lines are kept for 6 months and contact messages for 12 months, then removed automatically.
- Requests from people who are not logged in are limited in size and number.
- The free server plan sleeps after 15 quiet minutes. The app wakes it when the
  login page opens.

## License and contributing

The code is public to read and to contribute to, but it is **not open source**: you may not use it
for real work, copy it or sell it without permission. See [LICENSE](LICENSE). Contributions are
welcome as pull requests to the `dev` branch.
