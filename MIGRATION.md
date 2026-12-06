# Moving the API from Node to Java, while a shop was using it

OrderNest's API was written in Node/Express. It was rewritten in Java/Spring Boot
and moved to production piece by piece, with the same database and the same web app,
while a real shop kept working.

## The aim

1. The shop and its customers notice nothing.
2. No data is lost, changed or damaged.
3. There is always a quick way back.

## How it was done

- **One part at a time:** reports; login and sign-up; shop and staff; products and catalog;
  orders. A switch in the web app sent only the moved parts to Java.
- **Same behaviour first:** Java copies what Node did, including the odd cases. Improvements wait.
- **Comparison tests:** the same request goes to both servers, each with its own copy of the
  database. Answers, headers, every record written and every email must match.
- **Both on one database:** what one server writes (accounts, logins, emailed codes, order
  numbers) must work on the other, because during the move both are in use.
- **Rehearsals:** before a part went live, it was run on a copy of a backup with personal
  details replaced.
- **Careful release:** backup with a restore check, then the new part for one browser first
  (all parts except the last), then for everyone.

## Results

- 75 endpoints, no change to stored data needed.
- 1467 compared requests with no difference.
- 135 checks with both servers on one database, including 60 orders and 4 Excel uploads made at
  the same moment: no order number repeated or skipped.
- Under the limits of the free server (512 MB, 0.1 CPU) with 10,000 orders: 34 heavy cases
  passed, memory stayed below 460 MB.
- The cost: a sleeping Java server wakes in about 25 seconds, Node in about 17. The web app now
  wakes it as soon as the login page opens.

## Traps found, where Java would have damaged data or broken behaviour silently

| Trap | What was done |
|---|---|
| Saving a whole object drops fields the code does not know | Only named fields are updated |
| Large numbers print as `9.87654321E9`, and `8` as `8.0` | Numbers are written the way JavaScript writes them |
| Login libraries refuse a short secret, which would log everybody out | A library that accepts it |
| Newer password hashing refuses more than 72 bytes (long Hindi passwords) | Cut the same way as before |
| Old records miss newer fields | The same defaults as before |
| "Last changed" set at different moments reorders lists | Copied exactly |
| Order numbers made by two servers at once | One atomic step in the database |
| Sorting Hindi names differs | Matched to the old order |

## Going back to Node (kept possible for at least a month)

The Node server stays deployed and untouched, and reads everything Java writes.

1. In the live website's settings, set `REACT_APP_BASE_URL` to the Node server's address.
2. Redeploy the website.

Nothing in the database has to change. A server feature added only to Java after the move
would not exist in Node.

## Still to do

After a month without trouble: remove `server-node/` and `compare-tests/`,
and suspend the Node server. (The Java server's folder is `server/` since 2026-12.)
