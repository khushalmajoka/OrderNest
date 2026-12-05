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

## What is tested
1. The owner logs in and sees the Orders dashboard (and a wrong password stays on the login page).

More flows are added one at a time (create an order, change status, tracking page, products,
catalog, staff permissions).

## In GitHub
`.github/workflows/e2e.yml` runs these tests on `master` and on pull requests.
