// Node and Java on ONE database, as they are while the backend moves: what one
// server makes (accounts, logins, password fingerprints, emailed codes, shops, staff) must
// work on the other. Everything is on this computer with a throwaway database.
//
//   node compare-tests/cross.js     (build Java first: cd server-java && ./mvnw package)
const env = require("./lib/env");

const jwt = env.need("jsonwebtoken");
// 3 bytes a letter: far more than the 72 bytes bcrypt uses
const LONG = "मेरा-बहुत-लंबा-पासवर्ड-जो-बहत्तर-बाइट-से-बड़ा-है";

let pass = 0;
let fail = 0;
const ok = (cond, name, extra) => {
  if (cond) return void pass++;
  fail++;
  console.log("FAIL:", name, extra ?? "");
};

const main = async () => {
  let mongo;
  let mail;
  const servers = [];
  try {
    mongo = await env.startMongo();
    await env.prepareIndexes("a");
    mail = await env.startMail();
    // both use database "a"
    const node = await env.startServer("a", "node");
    const java = await env.startServer("a", "java", 5102);
    servers.push(node, java);
    const db = mongo.db("cmp_a");

    let address = 0;
    const call = async (server, method, path, body, token) => {
      const res = await fetch(server.base + path, {
        method,
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `10.9.0.${++address}`,
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: res.status, data: await res.json().catch(() => null) };
    };
    const lastCode = async (before) => {
      for (let i = 0; i < 100 && mail.box.a.length === before; i++) await env.sleep(50);
      return mail.box.a.at(-1)?.textContent.match(/\b\d{6}\b/)?.[0];
    };
    const login = (server, identifier, password) => call(server, "POST", "/api/auth/login", { identifier, password });

    for (const [from, to, label] of [[node, java, "Node to Java"], [java, node, "Java to Node"]]) {
      const email = `${label.replace(/\W/g, "").toLowerCase()}@example.test`;

      // sign up on one, confirm on the other with the emailed code
      let before = mail.box.a.length;
      const made = await call(from, "POST", "/api/auth/register", { name: "Asha", email, password: LONG });
      ok(made.status === 201, `${label}: sign up`, made.status);
      let code = await lastCode(before);
      ok((await call(to, "POST", "/api/auth/verify-email", { email, code })).status === 200, `${label}: confirm code on the other server`);

      // the password and the login token work on both
      const there = await login(to, email, LONG);
      ok(there.status === 200, `${label}: long Hindi password works on the other server`, there.status);
      const here = await login(from, email, LONG);
      for (const [server, token] of [[from, there.data.token], [to, here.data.token]]) {
        ok((await call(server, "GET", "/api/auth/me", null, token)).data?.email === email, `${label}: a login from one server works on the other`);
      }
      const [a, b] = [jwt.decode(here.data.token), jwt.decode(there.data.token)];
      ok(a.exp - a.iat === b.exp - b.iat && Object.keys(a).sort().join() === Object.keys(b).sort().join(), `${label}: the same kind of token`);

      // forgot password: code from one, used on the other
      before = mail.box.a.length;
      ok((await call(from, "POST", "/api/auth/forgot-password", { email })).status === 200, `${label}: ask for a code`);
      code = await lastCode(before);
      await env.sleep(1100); // tokens are dated in whole seconds
      ok((await call(to, "POST", "/api/auth/reset-password", { email, code, newPassword: "next-password-2" })).status === 200, `${label}: reset on the other server`);
      ok((await login(from, email, "next-password-2")).status === 200, `${label}: the new password works back on the first`);
      for (const server of [from, to]) {
        ok((await call(server, "GET", "/api/auth/me", null, here.data.token)).status === 401, `${label}: the old login ended on both`);
      }

      // change password on one, then the fresh token on the other
      const now = (await login(from, email, "next-password-2")).data.token;
      await env.sleep(1100);
      const changed = await call(from, "POST", "/api/auth/change-password", { currentPassword: "next-password-2", newPassword: "third-password-3" }, now);
      ok(changed.status === 200, `${label}: change password`, changed.status);
      ok((await call(to, "GET", "/api/auth/me", null, changed.data.token)).status === 200, `${label}: the fresh login works on the other server`);
      ok((await call(to, "GET", "/api/auth/me", null, now)).status === 401, `${label}: the replaced login ended there too`);

      // new email: asked on one, confirmed on the other
      before = mail.box.a.length;
      const moved = `moved.${email}`;
      ok((await call(from, "POST", "/api/auth/change-email/request", { newEmail: moved, password: "third-password-3" }, changed.data.token)).status === 200, `${label}: ask to change email`);
      code = await lastCode(before);
      ok((await call(to, "POST", "/api/auth/change-email/confirm", { code }, changed.data.token)).status === 200, `${label}: confirm email on the other server`);
      ok((await login(from, moved, "third-password-3")).status === 200, `${label}: log in with the new email`);
    }

    // both made accounts of the same shape
    const shapes = (await db.collection("users").find().toArray()).map((u) => Object.keys(u).sort().join());
    ok(shapes.length === 2 && shapes[0] === shapes[1], "accounts made by Node and by Java have the same fields", JSON.stringify(shapes));
    // ---------- shop and staff: made on one server, used on the other (orders are still Node's) ----------
    await db.collection("users").deleteMany({});
    const owner = async (server, email) => {
      const before = mail.box.a.length;
      await call(server, "POST", "/api/auth/register", { name: "Asha", email, password: "pass-word-1" });
      await call(server, "POST", "/api/auth/verify-email", { email, code: await lastCode(before) });
      return (await login(server, email, "pass-word-1")).data;
    };
    for (const [from, to, label] of [[java, node, "Java shop on Node"], [node, java, "Node shop on Java"]]) {
      const tag = from === java ? "java" : "node";
      const me = await owner(from, `shop.${tag}@example.test`);
      const made = await call(from, "POST", "/api/shop/setup", { name: "Asha Prints", phone: "9876543210", category: "Printing" }, me.token);
      ok(made.status === 201, `${label}: set up`, made.status);
      const seen = await call(to, "GET", `/api/shop/${me.user._id}`, null, me.token);
      ok(seen.status === 200 && seen.data.shop._id === made.data.shop._id, `${label}: the other server finds it`, seen.status);
      const order = await call(node, "POST", "/api/orders/create", { customerName: "Sunil", phone: "9876501234", item: "Frame", total: 100 }, me.token);
      ok(order.status === 201, `${label}: Node takes an order for it`, order.status);
      ok((await call(to, "PUT", "/api/shop/settings/needs-review", { enabled: true, days: 9 }, me.token)).status === 200, `${label}: change a setting`);
      const after = (await call(from, "GET", `/api/shop/${me.user._id}`, null, me.token)).data.shop;
      ok(after.needsReview.days === 9 && after.totalOrderCount === 1, `${label}: setting and order count both kept`, JSON.stringify(after));

      const staff = await call(from, "POST", "/api/staff", { name: "Ravi", username: `ravi.${tag}`, password: LONG.slice(0, 40), permissions: { createOrders: true } }, me.token);
      ok(staff.status === 201, `${label}: add staff`, staff.status);
      const there = await login(to, `ravi.${tag}`, LONG.slice(0, 40));
      ok(there.status === 200, `${label}: staff log in on the other server`, there.status);
      const byStaff = await call(node, "POST", "/api/orders/create", { customerName: "Neha", phone: "9876501235", item: "Banner", total: 50 }, there.data.token);
      ok(byStaff.status === 201, `${label}: staff make an order on Node`, `${byStaff.status} ${JSON.stringify(byStaff.data)}`);

      const id = staff.data.staff._id;
      const path = `/api/staff/${id}`;
      ok((await call(to, "PUT", path, { permissions: {} }, me.token)).status === 200, `${label}: take a power away on the other server`);
      ok((await call(node, "POST", "/api/orders/create", { customerName: "Neha", phone: "9876501235", item: "Banner", total: 50 }, there.data.token)).status === 403, `${label}: Node refuses at once`);

      ok((await call(from, "POST", "/api/staff/me/password-request", {}, there.data.token)).status === 200, `${label}: staff ask`);
      ok((await call(to, "POST", `${path}/password-request/approve`, {}, me.token)).status === 200, `${label}: admin approves on the other server`);
      await env.sleep(1100);
      ok((await call(from, "POST", "/api/staff/me/password", { currentPassword: LONG.slice(0, 40), newPassword: "staff-new-pass" }, there.data.token)).status === 200, `${label}: staff change it`);
      ok((await login(to, `ravi.${tag}`, "staff-new-pass")).status === 200, `${label}: the new staff password works on both`);
      for (const server of [node, java]) {
        ok((await call(server, "GET", `/api/shop/${there.data.user._id}`, null, there.data.token)).status === 401, `${label}: the old staff login ended on both`);
      }
      const history = (await call(to, "GET", "/api/activity?kind=staff", null, me.token)).data.items.map((i) => i.action);
      ok(["staff.create", "staff.update", "staff.password_requested", "staff.password_approved", "staff.password_changed"].every((a) => history.includes(a)), `${label}: history from both servers reads together`, history.join());
    }
  } finally {
    servers.forEach((s) => s.child.kill());
    mail?.server.close();
    await env.stopMongo(mongo);
  }
  console.log(`Across the two servers: ${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
