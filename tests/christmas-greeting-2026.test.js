// `node --test tests/*.test.js` - holiday greeting card, 24-28 Dec 2026 (user: "a beautiful gesture
// when he logs in, or lands on the website"). bestefar.no: a Norwegian card for every visitor, with the
// first name when logged in. Admin panel: a personal note to Per Olav after the login. Once a day.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");

const root = process.env.PLAYERS_ROOT || path.join(__dirname, "..", "httpd.www");
const app = process.env.APP_ROOT || path.join(root, "application");
const harness = path.join(__dirname, "support", "christmas_harness.php");
const card = (area, state, session = {}) =>
  execFileSync("php", [harness, app, "greeting", area, state, JSON.stringify(session)], { encoding: "utf8" });
const text = (html, cls) => (html.match(new RegExp(`class="bf-hilsen__${cls}">([^<]*)<`)) || [])[1];
const key = (html) => (html.match(/data-key="([^"]+)"/) || [])[1];
const GUEST = {};
const USER = { user_login: "1", name: "Kari", users_id: "42" };
const ADMIN = { admin_login: "1", name: "Admin", admin_id: "1" };

test("outside the 5 days there is no card at all, on any page", () => {
  for (const [area, s] of [["site", GUEST], ["site", USER], ["admin", ADMIN]]) assert.strictEqual(card(area, "off", s).trim(), "", area);
});

test("bestefar.no, not logged in: a Norwegian welcome for every visitor", () => {
  const html = card("site", "on", GUEST);
  assert.strictEqual(text(html, "title"), "Velkommen til Bestefar.no!");
  assert.strictEqual(text(html, "body"), "Vi ønsker deg en fin høytid og et godt nytt år!");
  assert.match(key(html), /^bf-hilsen-\d{4}-\d{2}-\d{2}-gjest$/, "one key per day (Oslo date)");
  assert.doesNotMatch(html, /class="bf-hilsen__sign"/, "no signature for visitors");
  assert.match(html, /aria-label="Lukk"/);
});

test("bestefar.no, logged in: greets by first name, once more after the login (own key)", () => {
  const html = card("site", "on", USER);
  assert.strictEqual(text(html, "title"), "Hei, Kari!");
  assert.match(text(html, "body"), /^Takk for at du bruker Bestefar\.no\. Vi ønsker deg en fin høytid og et godt nytt år!$/);
  assert.match(key(html), /-u42$/);
  assert.notStrictEqual(key(html), key(card("site", "on", GUEST)));
});

test("a name typed at sign-up cannot break the page (escaped)", () => {
  const html = card("site", "on", { ...USER, name: '<img src=x onerror="alert(1)">' });
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /Hei, &lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;!/);
});

test("admin panel after the login: a personal note to Per Olav from Ayaz (the account is only called 'Admin')", () => {
  const html = card("admin", "on", ADMIN);
  assert.strictEqual(text(html, "title"), "Welcome back, Per Olav!");
  assert.match(text(html, "body"), /^Thank you for a great year with Bestefar\.no\. Wishing you and your family a peaceful holiday and a happy new year\.$/);
  assert.match(html, /class="bf-hilsen__sign">&ndash; Ayaz</);
  assert.match(key(html), /-admin$/);
  assert.match(html, /aria-label="Close"/);
});

test("the admin login page (same script file, not logged in yet) shows no card", () => {
  assert.strictEqual(card("admin", "on", GUEST).trim(), "");
});

test("the wording is a holiday greeting, no 'Merry Christmas' / 'God jul' (the user's wish)", () => {
  for (const html of [card("site", "on", GUEST), card("site", "on", USER), card("admin", "on", ADMIN)]) {
    assert.doesNotMatch(html, /christmas|god jul|julen/i);
  }
});

test("both sites load the card: bestefar.no pages and the admin panel", () => {
  const site = fs.readFileSync(path.join(app, "views/frontend/theme/script.php"), "utf8");
  const admin = fs.readFileSync(path.join(app, "views/admin/theme/script.php"), "utf8");
  assert.match(site, /\$this->load->view\('christmas_greeting', array\('bf_area' => 'site'\)\)/);
  assert.match(admin, /\$this->load->view\('christmas_greeting', array\('bf_area' => 'admin'\)\)/);
  // REGRESSION: the admin pop-ups (login welcome, errors) are still there
  assert.match(admin, /notify\('fa fa-comments', 'success', 'Title ', '<\?php echo \$this->session->flashdata\("msg_success"\)\?>'\);/);
});

test("the card sits in a corner and never covers the page; full width on phones; still for reduced motion", () => {
  const html = card("site", "on", GUEST);
  const base = html.match(/\.bf-hilsen \{([^}]*)\}/)[1];
  assert.match(base, /position: fixed; right: 20px; bottom: 20px;/);
  assert.doesNotMatch(base, /top:|inset|height: 100/);
  assert.match(base, /max-width: calc\(100vw - 32px\)/);
  assert.match(html, /@media \(max-width: 600px\) \{ \.bf-hilsen \{ left: 16px; right: 16px; bottom: 16px; width: auto; max-width: none; \} \}/);
  assert.match(html, /@media \(prefers-reduced-motion: reduce\) \{ \.bf-hilsen \{ transition: none; \} \.bf-hilsen__flake \{ animation: none; \} \}/);
  assert.match(html, /\.bf-hilsen\[hidden\] \{ display: none; \}/);
});

// ── the card's own script, run against a tiny fake page ─────────────────────
function runScript(html, storage) {
  const timers = [];
  const classes = new Set();
  let removed = false;
  let onClose = null;
  const el = {
    hidden: true,
    offsetWidth: 360,
    parentNode: { removeChild: () => { removed = true; } },
    getAttribute: (n) => (n === "data-key" ? key(html) : null),
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    querySelector: () => ({ addEventListener: (ev, fn) => { if (ev === "click") onClose = fn; } }),
  };
  const ctx = {
    document: { getElementById: (id) => (id === "bf-hilsen" && !removed ? el : null) },
    localStorage: storage,
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
  };
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], ctx);
  const tick = () => { const t = timers.shift(); if (t) t.fn(); return t; };
  return { el, classes, timers, tick, close: () => onClose(), get removed() { return removed; } };
}
const memStorage = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };

test("first visit of the day: the card slides in after a moment and is remembered for today", () => {
  const html = card("site", "on", GUEST);
  const store = memStorage();
  const page = runScript(html, store);
  assert.strictEqual(page.el.hidden, true, "not straight away");
  assert.strictEqual(page.timers[0].ms, 800);
  page.tick();
  assert.strictEqual(page.el.hidden, false);
  assert.ok(page.classes.has("bf-hilsen--in"));
  assert.strictEqual(store.m[key(html)], "1");
  assert.strictEqual(page.timers[0].ms, 20000, "goes away by itself after 20 s");
});

test("second page the same day: no card again", () => {
  const html = card("site", "on", GUEST);
  const store = memStorage();
  runScript(html, store).tick();
  const again = runScript(html, store);
  assert.strictEqual(again.removed, true);
  assert.strictEqual(again.timers.length, 0);
});

test("the × closes it (fades out, then removed)", () => {
  const page = runScript(card("site", "on", GUEST), memStorage());
  page.tick();
  page.close();
  assert.ok(!page.classes.has("bf-hilsen--in"));
  page.tick(); // the 20 s auto-close is queued first; harmless
  page.tick();
  assert.strictEqual(page.removed, true);
});

test("browser storage blocked (private mode): the card still shows, no error", () => {
  const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  const page = runScript(card("site", "on", USER), blocked);
  page.tick();
  assert.strictEqual(page.el.hidden, false);
});
