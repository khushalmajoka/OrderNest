# Browser tests (Selenium)

A robot opens Chrome and clicks through OrderNest, the way a person would.

## Safe by design
It runs only against a **throwaway setup on this computer**: an empty MongoDB in Docker,
the Java server and the built website, all on `127.0.0.1`, with made-up data. It refuses to
start if an address is not local. It never touches dev or live.

For these tests only, the throwaway server runs with `REQUIRE_EMAIL_VERIFICATION=false`, so a
new test account needs no emailed code. Live and dev keep it on.

## Run it
Needs Docker running, Java 21, Node and Google Chrome.

```sh
e2e-tests/run.sh
```

It builds the Java server, builds the website for the test server, then runs the tests.
To run only the tests again (everything already built): `cd e2e-tests && ./mvnw test`.

## What is tested (8 tests)
1. The owner logs in and sees the Orders dashboard (and a wrong password stays on the login page).
2. Create an order and see it in the list.
3. Move an order to its next status.
4. The customer tracks the order with the Order ID and phone number.
5. Add a product with a size and price.
6. The customer catalog link opens (no login) and shows the product.
7. A staff member without "See amounts" sees the orders but no money. (Checked to fail if the permission is given.)

Data that is not the point of a test is made through the server (faster and steadier); what the
test is about is done in the browser.

## In GitHub
`.github/workflows/e2e.yml` runs these tests on `master` and on pull requests.
