// `node --test tests/*.test.js` - catalog access (Module 3 of ACCESS_CONTROL_PLAN.md).
// Runs Access_model and the catalog view through tests/support/access_harness.php
// with fake session/database: no MySQL, no live API.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const repo = path.join(__dirname, "..");
const app = process.env.APP_ROOT || path.join(repo, "httpd.www", "application");
const harness = path.join(__dirname, "support", "access_harness.php");
const run = (action, scenario) => JSON.parse(execFileSync("php", [harness, app, action], { input: JSON.stringify(scenario), encoding: "utf8" }));

const quiz = (o) => ({ quiz_type: "AudioQuiz", external_id: "q1", name: "Elvis", question_count: 16, date: "2026-10-01 00:00:00", info: "", music_type: "", tier: "restricted", ...o });
const customer = (o) => ({ users_id: 7, status: "Active", approval_status: 1, client_type: "test", plan: null, payment_registered: 0, access_start: null, access_end: null, allow_audio: 0, allow_image: 0, allow_imagemusic: 0, allow_demo: 0, ...o });
const loggedIn = (user, grants = []) => ({ enabled: true, session: { users_id: user.users_id }, tables: { users: [user], user_show_grants: grants } });
const renderVars = (quizzes) => ({ quizzes, quiz_type: "", sort: "date", dir: "desc" });
const render = (quizzes) => run("render", { vars: renderVars(quizzes) }).html;

// ── switch off: nothing changes ──────────────────────────────────────────────
test("REGRESSION: switch off, rows are returned untouched", () => {
  const rows = [quiz(), quiz({ quiz_type: "Kryssord", external_id: "c1" })];
  assert.deepStrictEqual(run("annotate", { enabled: false, quizzes: rows }).quizzes, rows);
});

test("REGRESSION: switch off, the catalog HTML matches main's view (ignoring indentation)", () => {
  const oldView = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "catalog-")), "sporreleker.php");
  fs.writeFileSync(oldView, execFileSync("git", ["show", "main:httpd.www/application/views/frontend/sporreleker.php"], { cwd: repo }));
  const rows = [quiz(), quiz({ quiz_type: "BildeQuiz", external_id: "i1" }), quiz({ quiz_type: "Kryssord", external_id: "c1" })];
  // main still calls the crosswords "TekstQuiz" (renamed "Kryssord" 11 Dec 2026, client 10 Dec).
  const oldRows = rows.map((r) => (r.quiz_type === "Kryssord" ? { ...r, quiz_type: "TekstQuiz" } : r));
  const before = run("render", { view: oldView, vars: renderVars(oldRows) }).html;
  const squash = (html) => html.replace(/\s+/g, " ");
  // The only intended differences (24 Nov 2026, tests/catalog-no-jumping.test.js): the
  // stylesheet link moved from the top of this view into <head>, and the qc-ready
  // script was added after the list. 25 Nov 2026: the script link got ?v=<upload time>
  // (browsers kept old copies). 7 Dec 2026: the new category VanligQuiz (Vanlig Quiz,
  // client 3 Dec) in the Kategorier menu. 11 Dec 2026: "TekstQuiz" is "Kryssord" (menu,
  // row category) and two HTML comments were reworded. Everything else must stay identical.
  const beforeWithoutLink = before.replace(/^\s*<link rel="stylesheet" href="[^"]*sporreleker\.css">\s*/, "");
  assert.notStrictEqual(beforeWithoutLink, before, "main's view starts with the stylesheet link");
  const vanligLink = /<a href="[^"]*home\/sporreleker\?type=VanligQuiz" class="">VanligQuiz<\/a>\s*/;
  assert.match(render(rows), vanligLink, "the new category link is there");
  const nowWithoutReveal = render(rows).replace(vanligLink, "").replace(/(sporreleker\.js)\?v=\d+/, "$1").replace(/<!-- The whole list is on the page now:[\s\S]*?-->\s*<script id="qc-ready">[\s\S]*?<\/script>\s*/, "");
  assert.notStrictEqual(nowWithoutReveal, render(rows), "the qc-ready script is there");
  const noComments = (html) => html.replace(/<!--[\s\S]*?-->/g, "");
  assert.ok(/TekstQuiz/.test(beforeWithoutLink), "main's page says TekstQuiz");
  assert.ok(!/TekstQuiz/.test(nowWithoutReveal), "this page does not");
  // 19 Dec 2026 (client): Kryssord and BilderMusikk out of the menu (held back); phones and
  // tablets skip some categories (data-touch-hidden); the phone count has a class for the
  // paging script; the pager under the table (20 per page).
  // 28 Dec 2026 (client): "Skriv ut" shows the print-out full screen first (#quizPdfViewer).
  const viewer = /<div class="quiz-pdf-viewer" id="quizPdfViewer"[\s\S]*?<\/iframe>\s*<\/div>\s*/;
  assert.match(nowWithoutReveal, viewer, "the 28 Dec viewer is there");
  // 30 Dec 2026: Kryssord has its own player, so its row's Start opens it (was "Kommer snart").
  // It is back in the menu too (after BilderMusikk; main had it before BilderMusikk as TekstQuiz).
  const kryssStart = /<a class="quiz-start" href="https:\/\/bestefar\.no\/bestefar-crossword\/index\.html\?id=c1" target="_blank"" rel="noopener" title="Start quiz">(\s*<img[^>]*>\s*)<\/a>/;
  const kryssLink = /<a href="[^"]*type=Kryssord" class="">Kryssord<\/a>\s*/;
  assert.match(nowWithoutReveal, kryssStart, "the Kryssord row starts the new player");
  assert.match(nowWithoutReveal, kryssLink, "Kryssord in the Kategorier menu");
  const now19 = nowWithoutReveal
    .replace(kryssStart, '<span class="quiz-start" title="Kommer snart">$1</span>')
    .replace(kryssLink, "")
    .replace(viewer, "")
    .replace(/ data-touch-hidden="1"/g, "")
    .replace('<span class="quiz-mobile-count">', "<span>")
    .replace(/<nav class="quiz-pager" id="quizPager" aria-label="Sider" hidden><\/nav>\s*/, "");
  assert.notStrictEqual(now19, nowWithoutReveal, "the 19 Dec additions are there");
  // 28 Dec 2026 (client): BilderMusikk back in the menu (PC only), so only Kryssord is out.
  const before19 = beforeWithoutLink.replace(/TekstQuiz/g, "Kryssord").replace(/<a href="[^"]*type=Kryssord" class="">\w+<\/a>\s*/g, "");
  // 23 Dec 2026 (client): columns Dato, Navn, Ant spørsmål, Kategorier (was Dato, Kategorier,
  // Navn, Ant spørsmål), with class names instead of positions, and a type icon for phones.
  // Put back the old order and drop the icon; the rest must be the same.
  const undo23 = (html) => html
    .replace(/<span class="quiz-type-icon"[^>]*><svg[\s\S]*?<\/svg><\/span> /g, "")
    .replace(/(<th class="quiz-date-col">.*?<\/th> )<th class="quiz-name-col">(.*?<\/th> )<th class="align-center quiz-count-col">(.*?<\/th> )<th class="quiz-type-col">(.*?<\/th> )/, '$1<th>$4<th>$2<th class="align-center">$3')
    .replace(/(<td class="quiz-date">[^<]*<\/td> )<td class="quiz-name">([^<]*<\/td> )(<td class="align-center quiz-count">[^<]*<\/td> )<td class="quiz-type">([^<]*<\/td> )/g, "$1<td>$4<td>$2$3");
  const now23 = squash(noComments(now19)).trim();
  assert.notStrictEqual(undo23(now23), now23, "the 23 Dec column order and icons are there");
  assert.strictEqual(undo23(now23), squash(noComments(before19)).trim());
});

test("REGRESSION: switch off, open_quiz still opens the player for anyone", () => {
  const out = run("open", { enabled: false, type: "audio", id: "q1" });
  assert.strictEqual(out.decision.allowed, true);
  assert.strictEqual(out.decision.target_url, "https://bestefar.no/bestefar-audio/index.html?screen=1&show=q1&autostart=1");
  assert.deepStrictEqual(out.updates, []);
});

// ── switch on: rows ──────────────────────────────────────────────────────────
test("switch on: each controlled row gets a decision and an open_quiz link; crosswords are left alone", () => {
  const user = customer({ allow_audio: 1 });
  const rows = [quiz(), quiz({ quiz_type: "BildeQuiz", external_id: "i1" }), quiz({ quiz_type: "Kryssord", external_id: "c1" })];
  const out = run("annotate", { ...loggedIn(user), quizzes: rows }).quizzes;
  assert.deepStrictEqual(out.map((q) => q.access && [q.access.allowed, q.access.reason]), [[true, "type_allowed"], [false, "not_allowed"], undefined]);
  assert.strictEqual(out[0].open_url, "https://bestefar.no/home/open_quiz/audio/q1");
});

test("switch on: tags from the API are used (registered and demo shows)", () => {
  const rows = [quiz({ external_id: "r", tier: "registered" }), quiz({ external_id: "d", tier: "demo" })];
  const out = run("annotate", { ...loggedIn(customer({ approval_status: 0 })), quizzes: rows }).quizzes;
  assert.deepStrictEqual(out.map((q) => q.access.reason), ["open_to_registered", "not_approved"]);
});

test("allowed row: Start goes through open_quiz, PDF button stays", () => {
  const html = render([{ ...quiz(), access: { allowed: true, reason: "type_allowed" }, open_url: "https://bestefar.no/home/open_quiz/audio/q1" }]);
  assert.match(html, /class="quiz-start" href="https:\/\/bestefar\.no\/home\/open_quiz\/audio\/q1"/);
  assert.match(html, /class="quiz-pdf" href=/);
  assert.match(html, /data-start-url="https:\/\/bestefar\.no\/home\/open_quiz\/audio\/q1"/);
});

test("locked row: a lock with the message, no Start and no PDF link", () => {
  const html = render([{ ...quiz(), access: { allowed: false, reason: "not_allowed" }, open_url: "x" }]);
  assert.match(html, /class="quiz-lock"/);
  assert.match(html, /title="Du har ikke tilgang til denne quizen\."/);
  assert.match(html, /class="quiz-lock-text">Låst</);
  assert.match(html, /data-locked="1"/);
  assert.doesNotMatch(html, /class="quiz-start"|class="quiz-pdf"/);
});

test("expired row shows the client's renewal text", () => {
  const html = render([{ ...quiz(), access: { allowed: false, reason: "expired" }, open_url: "x" }]);
  assert.match(html, /data-lock-message="Ditt abonnement har utgått\. Vil du fornye det\?"/);
  assert.match(html, /class="quiz-lock-text">Utgått</);
});

test("a refused open shows its message at the top of the catalog", () => {
  const html = run("render", { vars: { ...renderVars([]), access_message: "Ditt abonnement har utgått. Vil du fornye det?" } }).html;
  assert.match(html, /class="quiz-access-message">Ditt abonnement har utgått/);
});

test("refused message: from the ?access= reason, only when the switch is on", () => {
  assert.strictEqual(run("refused", { enabled: true, reason: "expired" }).message, "Ditt abonnement har utgått. Vil du fornye det?");
  assert.strictEqual(run("refused", { enabled: true, reason: "<script>" }).message, "Du har ikke tilgang til denne quizen.");
  assert.strictEqual(run("refused", { enabled: true, reason: null }).message, "");
  assert.strictEqual(run("refused", { enabled: false, reason: "expired" }).message, "");
});

// ── switch on: open_quiz ─────────────────────────────────────────────────────
test("open: not logged in is refused", () => {
  const out = run("open", { enabled: true, type: "audio", id: "q1" });
  assert.deepStrictEqual([out.decision.allowed, out.decision.reason], [false, "login_required"]);
});

test("open: unknown type (e.g. crossword) is refused", () => {
  assert.strictEqual(run("open", { ...loggedIn(customer({ client_type: "full" })), type: "crossword", id: "c1" }).decision.reason, "unknown_type");
});

test("open: the show's tag from the API is used", () => {
  const out = run("open", { ...loggedIn(customer({ approval_status: 0 })), tier: "registered", type: "image", id: "i1" });
  assert.strictEqual(out.decision.allowed, true);
  assert.strictEqual(out.decision.target_url, "https://bestefar.no/bestefar-image/index.html?show=i1");
});

test("open: birthday show's first open saves first_opened_at and expires_at = +3 days, only if not started", () => {
  const user = customer({ client_type: "paid", plan: "per_show", payment_registered: 1 });
  const grant = { grant_id: 5, users_id: 7, quiz_type: "audio", quiz_id: "q1", days_valid: 3, first_opened_at: null, expires_at: null };
  const out = run("open", { ...loggedIn(user, [grant]), type: "audio", id: "q1" });
  assert.strictEqual(out.decision.allowed, true);
  assert.strictEqual(out.updates.length, 1);
  const { table, where, data } = out.updates[0];
  assert.strictEqual(table, "user_show_grants");
  assert.deepStrictEqual(where, [{ grant_id: 5 }, "first_opened_at IS NULL"]);
  const ms = new Date(data.expires_at.replace(" ", "T")) - new Date(data.first_opened_at.replace(" ", "T"));
  assert.strictEqual(ms, 3 * 24 * 3600 * 1000);
});

test("open: a running grant is not restarted", () => {
  const user = customer({ client_type: "paid", plan: "per_show", payment_registered: 1 });
  const grant = { grant_id: 5, users_id: 7, quiz_type: "audio", quiz_id: "q1", days_valid: 3, first_opened_at: "2099-01-01 00:00:00", expires_at: "2099-01-04 00:00:00" };
  assert.deepStrictEqual(run("open", { ...loggedIn(user, [grant]), type: "audio", id: "q1" }).updates, []);
});

test("open: another customer's grant does not count", () => {
  const user = customer({ client_type: "paid", plan: "per_show", payment_registered: 1 });
  const grant = { grant_id: 9, users_id: 99, quiz_type: "audio", quiz_id: "q1", days_valid: 3, first_opened_at: null, expires_at: null };
  const out = run("open", { ...loggedIn(user, [grant]), type: "audio", id: "q1" });
  assert.deepStrictEqual([out.decision.allowed, out.updates.length], [false, 0]);
});

// ── play keys (Module 4a) ─────────────────────────────────────────────────────
const SECRET = "test-secret";
const keyOf = (url) => decodeURIComponent((url.match(/[?&]key=([^&]+)/) || [])[1] || "");
const payloadOf = (key) => JSON.parse(Buffer.from(key.split(".")[0], "base64url").toString());

test("open with the switch on: player link carries a 12-hour key for this customer and show", () => {
  const out = run("open", { ...loggedIn(customer({ allow_audio: 1 })), secret: SECRET, type: "audio", id: "q1" });
  assert.match(out.decision.target_url, /^https:\/\/bestefar\.no\/bestefar-audio\/index\.html\?screen=1&show=q1&autostart=1&key=/);
  const p = payloadOf(keyOf(out.decision.target_url));
  assert.deepStrictEqual([p.u, p.t, p.q], [7, "audio", "q1"]);
  const hours = (p.exp - Date.now() / 1000) / 3600;
  assert.ok(hours > 11.9 && hours <= 12, `key lasts ${hours} h`);
});

test("open ?pdf=1: goes to the key-checked PDF route", () => {
  const out = run("open", { ...loggedIn(customer({ allow_image: 1 })), secret: SECRET, type: "image", id: "i1", target: "pdf" });
  assert.match(out.decision.target_url, /^https:\/\/api\.bestefar\.no\/api\/play\/image\/i1\/pdf\?key=/);
});

test("REGRESSION: switch off, no key is added (players and PDFs work as today)", () => {
  const out = run("open", { enabled: false, secret: SECRET, type: "image", id: "i1" });
  assert.strictEqual(out.decision.target_url, "https://bestefar.no/bestefar-image/index.html?show=i1");
});

test("switch on but no secret on the server: link without key (backend then refuses if enforcing)", () => {
  const out = run("open", { ...loggedIn(customer({ allow_audio: 1 })), type: "audio", id: "q1" });
  assert.strictEqual(keyOf(out.decision.target_url), "");
});

test("PHP keys pass the backend's own check (same format both sides)", (t) => {
  const backendUtil = path.join(repo, "..", "backend", "utils", "playKey.js");
  if (!fs.existsSync(backendUtil)) return t.skip("backend repo not next to this one");
  const { verifyPlayKey } = require(backendUtil);
  const out = run("open", { ...loggedIn(customer({ allow_audio: 1 })), secret: SECRET, type: "audio", id: "q1" });
  const key = keyOf(out.decision.target_url);
  assert.strictEqual(verifyPlayKey(key, { type: "audio", id: "q1", secret: SECRET }).ok, true);
  assert.strictEqual(verifyPlayKey(key, { type: "audio", id: "q2", secret: SECRET }).reason, "wrong_show");
  assert.strictEqual(verifyPlayKey(key, { type: "audio", id: "q1", secret: "wrong" }).reason, "bad_signature");
});

test("allowed row (switch on): PDF goes through open_quiz ?pdf=1", () => {
  const html = render([{ ...quiz(), access: { allowed: true, reason: "type_allowed" }, open_url: "https://bestefar.no/home/open_quiz/audio/q1" }]);
  assert.match(html, /class="quiz-pdf" href="https:\/\/bestefar\.no\/home\/open_quiz\/audio\/q1\?pdf=1"/);
  assert.match(html, /data-pdf-url="https:\/\/bestefar\.no\/home\/open_quiz\/audio\/q1\?pdf=1"/);
});

test("the secret file is never committed", () => {
  assert.match(fs.readFileSync(path.join(repo, ".gitignore"), "utf8"), /^httpd\.www\/application\/config\/access_secret\.php$/m);
});

// ── wiring ───────────────────────────────────────────────────────────────────
test("controller: catalog asks for login when the switch is on, and annotates rows", () => {
  const home = fs.readFileSync(path.join(app, "controllers", "Home.php"), "utf8");
  const fn = home.slice(home.indexOf("public function sporreleker("), home.indexOf("public function open_quiz("));
  assert.match(fn, /enabled\(\) && !\$this->Access_model->is_logged_in\(\)[\s\S]*redirect\('login'/);
  assert.match(fn, /annotate_catalog\(\$quizzes\)/);
  assert.match(home, /public function open_quiz\(\$type = '', \$quiz_id = ''\)/);
  assert.match(home, /redirect\('home\/sporreleker\?access=' \. rawurlencode\(\$decision\['reason'\]\)\)/);
});
