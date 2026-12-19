// `node --test tests/*.test.js` - order form "Bestilling" (ACCESS_CONTROL_PLAN.md, Module 7)
// and the shared mailer that also fixes the registration e-mails.
// APP_ROOT can point at an older copy of httpd.www/application to prove the tests catch the old behaviour.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const repo = path.join(__dirname, "..");
const app = process.env.APP_ROOT || path.join(repo, "httpd.www", "application");
const read = (p) => fs.readFileSync(path.join(app, p), "utf8");
const exists = (p) => fs.existsSync(path.join(app, p));

// Calls a function from helpers/order_helper.php with JSON arguments.
const helper = (fn, ...args) => JSON.parse(execFileSync("php", ["-r", `
  define('BASEPATH', 'test'); require ${JSON.stringify(path.join(app, "helpers", "order_helper.php"))};
  echo json_encode(${fn}(...json_decode(file_get_contents('php://stdin'), true)));`], { input: JSON.stringify(args), encoding: "utf8" }));

// Runs Order_model / Admin_model::send_site_email in tests/support/order_harness.php.
const harness = (action, scenario) => JSON.parse(execFileSync("php", [path.join(__dirname, "support", "order_harness.php"), app, action], { input: JSON.stringify(scenario), encoding: "utf8" }));

const SHOWS = { "audio:a1": "AudioQuiz - Sang", "image:i1": "BildeQuiz - Dyr", "imagemusic:m1": "BilderMusikk - Vinter", "plain:p1": "VanligQuiz - Historie" };
const TODAY = "2026-11-14";
const customer = { users_id: 7, institute: "Instituttet for lek og moro", fname: "Kari", lname: "Nordmann", phone: "111", mobile: "222", email: "kari@example.no" };
const catalog = [
  { quiz_type: "AudioQuiz", external_id: "a1", name: "Sang" },
  { quiz_type: "BildeQuiz", external_id: "i1", name: "Dyr" },
  { quiz_type: "Kryssord", external_id: "t1", name: "Kryssord" },
  { quiz_type: "VanligQuiz", external_id: "p1", name: "Historie" },
  { quiz_type: "BilderMusikk", external_id: "m1", name: "Vinter" },
];
const admins = [{ email: "admin@bestefar.no", status: "1" }, { email: "old@bestefar.no", status: "0" }];

// ── Order rules (helpers/order_helper.php) ────────────────────────────────

test("plans are the three paid plans the access rule knows, per_show picks 3 shows (client 19 Dec 2026)", () => {
  const plans = helper("order_plans");
  assert.deepStrictEqual(Object.keys(plans), ["per_show", "audio_simple", "all_shows"]);
  assert.strictEqual(plans.per_show.shows, 3);
  assert.strictEqual(plans.audio_simple.shows, 0);
  assert.strictEqual(plans.all_shows.shows, 0);
  const rule = read("helpers/access_helper.php");
  for (const key of Object.keys(plans)) assert.match(rule, new RegExp(`'${key}'`), key);
});

test("client wording and prices (e-mail 16 Nov 2026; 3 quizzes for kr 210 since 19 Dec 2026)", () => {
  const plans = helper("order_plans");
  assert.deepStrictEqual(Object.fromEntries(Object.entries(plans).map(([k, p]) => [k, [p.label, p.price]])), {
    per_show: ["3 quizer i 3 dager", 210],
    audio_simple: ["Audio Quiz og Tekst Quiz i ett år", 1800],
    all_shows: ["Alle variantene i ett år", 2900],
  });
  assert.strictEqual(helper("order_plan_text", "per_show"), "3 quizer i 3 dager (kr 210)");
  assert.strictEqual(helper("order_plan_text", "audio_simple"), "Audio Quiz og Tekst Quiz i ett år (kr 1.800)");
  assert.strictEqual(helper("order_plan_text", "all_shows"), "Alle variantene i ett år (kr 2.900)");
});

test("an order keeps the price it was placed at; unknown plan shown as-is", () => {
  assert.strictEqual(helper("order_plan_text", "all_shows", 2500), "Alle variantene i ett år (kr 2.500)");
  assert.strictEqual(helper("order_plan_text", "all_shows", "2500"), "Alle variantene i ett år (kr 2.500)");
  assert.strictEqual(helper("order_plan_text", "all_shows", null), "Alle variantene i ett år (kr 2.900)");
  assert.strictEqual(helper("order_plan_text", "old_plan"), "old_plan");
  for (const plan of ["audio_simple", "all_shows"]) {
    assert.strictEqual(helper("order_input", { plan }, SHOWS, TODAY).order.price, helper("order_plans")[plan].price);
  }
});

test("valid 3-show order is accepted with the picked shows' names", () => {
  const r = helper("order_input", { plan: "per_show", shows: ["audio:a1", "image:i1", "plain:p1"], start_date: "2026-12-01", comment: "  Bursdag  " }, SHOWS, TODAY);
  assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(r.order.plan, "per_show");
  assert.deepStrictEqual(JSON.parse(r.order.shows), [{ value: "audio:a1", name: "AudioQuiz - Sang" }, { value: "image:i1", name: "BildeQuiz - Dyr" }, { value: "plain:p1", name: "VanligQuiz - Historie" }]);
  assert.strictEqual(r.order.start_date, "2026-12-01");
  assert.strictEqual(r.order.comment, "Bursdag");
  assert.strictEqual(r.order.status, "new");
  assert.strictEqual(r.order.price, 210);
});

test("3-show plan refuses 2 shows (the old plan), the same show twice, a show not in the catalog, or 4 shows", () => {
  for (const shows of [["audio:a1"], ["audio:a1", "image:i1"], ["audio:a1", "audio:a1", "image:i1"], ["audio:a1", "image:i1", "audio:fake"], ["audio:a1", "image:i1", "imagemusic:m1", "plain:p1"], undefined]) {
    const r = helper("order_input", { plan: "per_show", shows }, SHOWS, TODAY);
    assert.strictEqual(r.order, null, JSON.stringify(shows));
    assert.deepStrictEqual(r.errors, ["Velg 3 forskjellige quizer."]);
  }
});

test("annual plans ignore any posted shows", () => {
  for (const plan of ["audio_simple", "all_shows"]) {
    const r = helper("order_input", { plan, shows: ["audio:a1"] }, SHOWS, TODAY);
    assert.deepStrictEqual(r.errors, []);
    assert.strictEqual(r.order.shows, null);
    assert.strictEqual(r.order.start_date, null);
  }
});

test("unknown or missing plan is refused", () => {
  for (const plan of [undefined, "", "full", "test", ["all_shows"]]) {
    assert.deepStrictEqual(helper("order_input", { plan }, SHOWS, TODAY).errors, ["Velg hva du vil bestille."], JSON.stringify(plan));
  }
});

test("start date must be a real date, today or later", () => {
  const err = (d) => helper("order_input", { plan: "all_shows", start_date: d }, SHOWS, TODAY).errors;
  assert.deepStrictEqual(err("2026-02-30"), ["Ugyldig startdato."]);
  assert.deepStrictEqual(err("14.11.2026"), ["Ugyldig startdato."]);
  assert.deepStrictEqual(err("2026-11-13"), ["Startdatoen kan ikke være før i dag."]);
  assert.deepStrictEqual(err(TODAY), []);
  assert.deepStrictEqual(err(""), []);
});

test("comment is capped at 1000 characters (multi-byte safe)", () => {
  const r = helper("order_input", { plan: "all_shows", comment: "ø".repeat(1500) }, SHOWS, TODAY);
  assert.strictEqual([...r.order.comment].length, 1000);
});

test("e-mail summary escapes what the customer typed", () => {
  const html = helper("order_summary_html", { ...customer, institute: "<b>X</b>" },
    { plan: "per_show", shows: JSON.stringify([{ value: "audio:a1", name: "A & B" }]), start_date: "2026-12-01", comment: "<script>x</script>" });
  assert.match(html, /&lt;b&gt;X&lt;\/b&gt;/);
  assert.match(html, /A &amp; B/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /Ønsket startdato:<\/strong> 01\.12\.2026/);
  assert.match(html, /Bestilling:<\/strong> 3 quizer i 3 dager \(kr 210\)/);
  assert.match(html, /Quizer:<\/strong> A &amp; B/);
});

// ── Order_model (saving + e-mails) ────────────────────────────────────────

test("placing an order saves one row for that customer and e-mails the active admins and the customer", () => {
  const out = harness("place", { tables: { admin_emails: admins, orders: [] }, customer, catalog, post: { plan: "per_show", shows: ["audio:a1", "image:i1", "plain:p1"] } });
  assert.deepStrictEqual(out.result, { ok: true, errors: [] });
  assert.strictEqual(out.inserts.length, 1);
  assert.strictEqual(out.inserts[0].table, "orders");
  assert.strictEqual(out.inserts[0].data.users_id, 7);
  assert.strictEqual(out.inserts[0].data.status, "new");
  assert.match(out.inserts[0].data.created_at, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  assert.deepStrictEqual(out.sent.map((m) => [m.to, m.subject]), [[["admin@bestefar.no"], "NY BESTILLING"], ["kari@example.no", "Bekreftelse på bestilling"]]);
  assert.match(out.sent[0].message, /AudioQuiz - Sang, BildeQuiz - Dyr, VanligQuiz - Historie/);
  assert.match(out.sent[0].message, /3 quizer i 3 dager \(kr 210\)/);
});

test("only what the quiz list shows can be ordered: no Kryssord, no BilderMusikk (held back, client 19 Dec 2026)", () => {
  const out = harness("place", { tables: { orders: [] }, customer, catalog, post: { plan: "per_show", shows: ["audio:a1", "imagemusic:m1", "plain:p1"] } });
  assert.deepStrictEqual(Object.keys(out.choices), ["audio:a1", "plain:p1", "image:i1"]);
  assert.deepStrictEqual(out.catalog_args, [["AudioQuiz", "VanligQuiz", "BildeQuiz"], "date", "desc"], "only fetches the shown types");
  assert.strictEqual(out.result.ok, false);
});

test("an invalid order saves nothing and sends nothing", () => {
  const out = harness("place", { tables: { admin_emails: admins, orders: [] }, customer, catalog, post: { plan: "per_show", shows: ["audio:a1"] } });
  assert.strictEqual(out.result.ok, false);
  assert.deepStrictEqual(out.inserts, []);
  assert.deepStrictEqual(out.sent, []);
});

test("no active admin address: only the customer's copy is sent", () => {
  const out = harness("place", { tables: { admin_emails: [admins[1]], orders: [] }, customer, catalog, post: { plan: "all_shows" } });
  assert.deepStrictEqual(out.sent.map((m) => m.subject), ["Bekreftelse på bestilling"]);
});

test("current customer comes from the session; nobody logged in = null", () => {
  const users = [customer, { ...customer, users_id: 8, email: "other@example.no" }];
  assert.strictEqual(harness("customer", { tables: { users }, session: { users_id: 8 } }).customer.email, "other@example.no");
  assert.strictEqual(harness("customer", { tables: { users }, session: {} }).customer, null);
});

test("admin list shows only that customer's orders, newest first; no table yet = empty", () => {
  const orders = [
    { orders_id: 1, users_id: 7, created_at: "2026-11-10 10:00:00" },
    { orders_id: 2, users_id: 8, created_at: "2026-11-12 10:00:00" },
    { orders_id: 3, users_id: 7, created_at: "2026-11-13 10:00:00" },
  ];
  assert.deepStrictEqual(harness("for_customer", { tables: { orders }, users_id: 7 }).orders.map((o) => o.orders_id), [3, 1]);
  assert.deepStrictEqual(harness("for_customer", { tables: {}, users_id: 7 }).orders, []);
});

// ── Shared mailer / registration e-mail fix ──────────────────────────────

test("SMTP settings live in config/email.php, which CodeIgniter applies on every load", () => {
  assert.ok(exists("config/email.php"), "config/email.php missing");
  const cfg = execFileSync("php", ["-r", `define('BASEPATH','t'); require ${JSON.stringify(path.join(app, "config", "email.php"))}; echo json_encode($config);`], { encoding: "utf8" });
  const c = JSON.parse(cfg);
  assert.strictEqual(c.protocol, "smtp");
  assert.strictEqual(c.smtp_host, "mailout.one.com");
  assert.strictEqual(c.smtp_port, 587);
  assert.strictEqual(c.smtp_user, "support@bestefar.no");
  assert.ok(typeof c.smtp_pass === "string");
  assert.strictEqual(c.mailtype, "html");
  assert.strictEqual(c.charset, "utf-8");
});

test("SMTP password is not in git: read from the gitignored email_secret.php", () => {
  const cfg = read("config/email.php");
  assert.match(cfg, /\$config\['smtp_pass'\]\s*=\s*'';/);
  assert.match(cfg, /include __DIR__ \. '\/email_secret\.php';/);
  assert.match(read("config/email_secret.example.php"), /\$config\['smtp_pass'\] = '';/);
  assert.match(fs.readFileSync(path.join(repo, ".gitignore"), "utf8"), /^httpd\.www\/application\/config\/email_secret\.php$/m);
  const tracked = execFileSync("git", ["ls-files", "httpd.www/application"], { cwd: repo, encoding: "utf8" });
  assert.doesNotMatch(tracked, /email_secret\.php\n/, "email_secret.php must not be committed");
  // The model only reads the loaded setting, to keep it out of the failure log.
  assert.doesNotMatch(read("models/Admin_model.php").replace(/\$this->email->smtp_pass/g, ""), /smtp_pass/);
});

test("registration no longer loads the e-mail library twice (second load with the SMTP settings was skipped)", () => {
  const model = read("models/Admin_model.php");
  const body = model.slice(model.indexOf("function add_new_user()"), model.indexOf("function register_user()"));
  assert.doesNotMatch(body, /load->library\('email'/);
  assert.doesNotMatch(body, /smtp_pass/);
  assert.match(body, /send_site_email\(\$this->input->post\('email'\), 'Bekreftelse på registrering', \$message\)/);
  assert.match(body, /send_site_email\(\$user_emails, 'NY REGISTRERING', \$email_body\)/);
});

test("a failed send is logged, not shown as an error page (the customer is already saved)", () => {
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "mail-"));
  fs.mkdirSync(path.join(dir, "logs"));
  const out = harness("mail", { mail_fails: true, to: "k@example.no", subject: "Test", html: "x", apppath: dir });
  assert.strictEqual(out.exception, undefined);
  assert.strictEqual(out.result, false);
  assert.match(out.logged.join("\n"), /error: E-mail "Test" smtp failed: smtp refused/);
  assert.deepStrictEqual(out.protocols_tried, ["smtp", "mail"], "tried PHP mail() too");
  assert.strictEqual(out.protocol_after, "smtp", "SMTP stays the first choice for the next e-mail");
  const log = fs.readFileSync(path.join(dir, "logs", fs.readdirSync(path.join(dir, "logs"))[0]), "utf8");
  assert.match(log, /PHP mail\(\) failed too/);
  const model = read("models/Admin_model.php");
  const body = model.slice(model.indexOf("function add_new_user()"), model.indexOf("function register_user()"));
  assert.doesNotMatch(body, /show_error/);
});

test("mailer sends from support@bestefar.no and returns true on success", () => {
  const out = harness("mail", { to: ["a@x.no", "b@x.no"], subject: "S", html: "<b>h</b>" });
  assert.strictEqual(out.result, true);
  assert.deepStrictEqual(out.sent, [{ from: "support@bestefar.no", to: ["a@x.no", "b@x.no"], subject: "S", message: "<b>h</b>", protocol: "smtp" }]);
  assert.deepStrictEqual(out.protocols_tried, ["smtp"], "no second send when SMTP works");
});

// Client 19 Dec 2026: "I cannot see any email" after ordering; nothing was logged on live.
test("SMTP fails: the same e-mail goes out with PHP mail(), and the SMTP error is written to logs/email-<date>.php", () => {
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "mail-"));
  fs.mkdirSync(path.join(dir, "logs"));
  const out = harness("mail", { smtp_fails: true, to: "kari@example.no", subject: "Bekreftelse på bestilling", html: "<p>Takk</p>", apppath: dir });
  assert.strictEqual(out.result, true);
  assert.deepStrictEqual(out.protocols_tried, ["smtp", "mail"]);
  assert.deepStrictEqual(out.sent, [{ from: "support@bestefar.no", to: "kari@example.no", subject: "Bekreftelse på bestilling", message: "<p>Takk</p>", protocol: "mail" }]);
  assert.strictEqual(out.protocol_after, "smtp");
  const files = fs.readdirSync(path.join(dir, "logs"));
  assert.strictEqual(files.length, 1);
  assert.match(files[0], /^email-\d{4}-\d\d-\d\d\.php$/);
  const log = fs.readFileSync(path.join(dir, "logs", files[0]), "utf8");
  assert.match(log, /^<\?php defined\('BASEPATH'\) OR exit\('No direct script access allowed'\); \?>\n/, "not readable from the web");
  assert.match(log, /"Bekreftelse på bestilling" smtp failed: smtp refused .* -> sent with PHP mail\(\) instead/);
  assert.doesNotMatch(log, /Pw-secret1/, "password never in the log");
  assert.doesNotMatch(log, new RegExp(Buffer.from("Pw-secret1").toString("base64")), "nor its base64 form");
  // A second failure the same day adds a line, no second exit line.
  const again = harness("mail", { smtp_fails: true, to: "x@example.no", subject: "NY BESTILLING", html: "x", apppath: dir });
  assert.strictEqual(again.result, true);
  const log2 = fs.readFileSync(path.join(dir, "logs", files[0]), "utf8");
  assert.strictEqual((log2.match(/<\?php/g) || []).length, 1);
  assert.strictEqual(log2.trim().split("\n").length, 3);
});

// Found 19 Dec 2026 (local run): the site shows PHP errors, and when SMTP and mail() both
// failed, mail()'s warning was printed before redirect(), so the customer got a warning page
// instead of the thank-you page. No warning is shown while sending; it goes to the log.
test("a failed send never shows PHP warnings to the customer; the site's error display is back afterwards", () => {
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "mail-"));
  fs.mkdirSync(path.join(dir, "logs"));
  for (const [scenario, tries] of [[{ smtp_fails: true }, 2], [{ mail_fails: true }, 2], [{}, 1]]) {
    const out = harness("mail", { ...scenario, to: "k@example.no", subject: "T", html: "x", apppath: dir });
    assert.deepStrictEqual(out.display_at_send, Array(tries).fill("0"), JSON.stringify(scenario));
    assert.strictEqual(out.display_after, "1", JSON.stringify(scenario));
  }
});

test("REGRESSION: registration e-mail texts and admin lookup unchanged", () => {
  const model = read("models/Admin_model.php");
  assert.match(model, /takk for registreringen din\./);
  assert.match(model, /Ny bruker er registrert på Bestefar\.no/);
  assert.match(model, /logo_3000-300x101\.png/);
  assert.match(model, /'admin_emails'[\s\S]{0,80}["']status["'][^)]{0,6}["']1["']/, "admin addresses still read from active admin_emails rows");
});

// ── Page, menu, admin, SQL ────────────────────────────────────────────────

test("route requires a logged-in customer and redirects after saving (no resubmit on reload)", () => {
  const home = read("controllers/Home.php");
  const body = home.slice(home.indexOf("public function bestilling("), home.indexOf("public function blogs("));
  assert.match(body, /if\(!\$customer\)\{\s*redirect\('login', 'refresh'\);/);
  assert.match(body, /redirect\('home\/bestilling\/sendt'\)/);
  assert.match(body, /table_ready\(\)/);
  assert.doesNotMatch(body, /Access_model->enabled/, "must not depend on the access switch");
});

test("every registered customer can order: free/test customers too (client, 16 Nov 2026)", () => {
  const home = read("controllers/Home.php");
  const body = home.slice(home.indexOf("public function bestilling("), home.indexOf("public function blogs("));
  assert.doesNotMatch(body, /client_type|approval_status|payment_registered|\['plan'\]|access_end/);
  const model = read("models/Order_model.php");
  const cur = model.slice(model.indexOf("function current_customer"), model.indexOf("function show_choices"));
  assert.doesNotMatch(cur, /client_type|payment_registered|plan/);
  for (const client_type of ["test", "free", "full"]) {
    const out = harness("place", { tables: { admin_emails: admins, orders: [] }, customer: { ...customer, client_type }, catalog, post: { plan: "all_shows" } });
    assert.deepStrictEqual(out.result, { ok: true, errors: [] }, client_type);
    assert.strictEqual(out.inserts[0].data.price, 2900);
  }
});

test("form shows each option with its price and the quiz pickers in the client's words", () => {
  const view = read("views/frontend/bestilling.php");
  assert.match(view, /<\?= \$e\(order_plan_text\(\$key\)\) \?><\/label>/);
  assert.match(view, /Quizer:/);
  assert.match(view, /Velg quiz <\?= \$i \+ 1 \?>/);
  assert.doesNotMatch(view, /forestilling/i);
  assert.match(read("views/admin/modals/customer_orders.php"), /order_plan_text\(\$order\['plan'\], isset\(\$order\['price'\]\)/);
});

test("form matches the client's sketch: read-only details, Detaljer options, Bestill button", () => {
  const view = read("views/frontend/bestilling.php");
  for (const label of ["Institusjon/forening:", "Kontaktperson:", "Telefon(er):", "Epostadresse:"]) assert.ok(view.includes(label), label);
  for (const ph of ["Fornavn", "Etternavn", "Institusjon/Forening", "Privat"]) assert.ok(view.includes(`placeholder="${ph}"`), ph);
  for (const f of ["institute", "fname", "lname", "phone", "mobile", "email"]) assert.match(view, new RegExp(`\\$customer\\['${f}'\\]\\) \\?>" [^>]*readonly`), f);
  assert.match(view, /<h3><b>Bestilling<\/b><\/h3>/);
  assert.match(view, /<h3><b>Detaljer<\/b><\/h3>/);
  assert.match(view, /<button type="submit" class="order-btn">Bestill<\/button>/);
  assert.match(view, /name="plan"/);
  assert.match(view, /name="shows\[\]"/);
  assert.doesNotMatch(view, /<\?= \$customer\[/, "customer values must be escaped");
});

test("menu: Bestilling only for logged-in customers, in both desktop and mobile blocks", () => {
  const nav = read("views/frontend/theme/navigation.php");
  const blocks = nav.match(/<\?php if\(isset\(\$_SESSION\['users_id'\]\)\)\{ \?>[\s\S]*?<\?php \} \?>/g) || [];
  assert.strictEqual(blocks.length, 2);
  for (const b of blocks) {
    const [loggedIn, loggedOut] = b.split("<?php }else{ ?>");
    assert.match(loggedIn, /home\/bestilling">Bestilling<\/a>\|<a href="<\?= base_url\(\); \?>login\/logout_user">Logg ut<\/a>/);
    assert.doesNotMatch(loggedOut, /bestilling/);
    assert.match(loggedOut, /login">Åpne<\/a>\|.*login\/signup">Registrere<\/a>/, "REGRESSION: logged-out links unchanged");
  }
});

test("admin customer window lists orders only once the orders table exists", () => {
  const details = read("views/admin/modals/user_details.php");
  assert.match(details, /if \(\$CI->Order_model->table_ready\(\)\) \{\s*\$this->load->view\('admin\/modals\/customer_orders'/);
  assert.match(read("views/admin/modals/customer_orders.php"), /htmlspecialchars/);
});

test("SQL creates the orders table with every column the model writes; down script drops only it", () => {
  const sql = (f) => fs.readFileSync(path.join(repo, "database", "migrations", f), "utf8").replace(/--.*$/gm, "");
  const up = sql("2026-11-14_orders_up.sql");
  const down = sql("2026-11-14_orders_down.sql");
  assert.match(up, /CREATE TABLE IF NOT EXISTS `orders`/);
  for (const col of ["orders_id", "users_id", "plan", "price", "shows", "start_date", "comment", "status", "created_at"]) assert.match(up, new RegExp("`" + col + "`"), col);
  assert.doesNotMatch(up, /ALTER TABLE|DROP|DELETE|UPDATE/i);
  assert.match(down, /DROP TABLE IF EXISTS `orders`;/);
  assert.doesNotMatch(down.replace(/DROP TABLE IF EXISTS `orders`;/, ""), /DROP|DELETE|ALTER/i);
});

// ── Client 26 Nov 2026 (iPhone screenshots): same quiz twice, unsorted list, date field too wide ──
const renderForm = (vars) => execFileSync("php", ["-r", `
  define('BASEPATH', 'test');
  function base_url($p = '') { return 'https://bestefar.no/' . $p; }
  require $argv[1] . '/helpers/order_helper.php';
  extract(json_decode($argv[2], true));
  include $argv[1] . '/views/frontend/bestilling.php';`, app, JSON.stringify(vars)], { encoding: "utf8" });
const formVars = (o = {}) => ({ customer, show_choices: {}, errors: [], posted: {}, sent: false, ...o });

test("quiz list: grouped by type (AudioQuiz, VanligQuiz, BildeQuiz), newest first inside each type", () => {
  // catalog as the quiz list returns it: newest first, types mixed
  const mixed = [
    { quiz_type: "BildeQuiz", external_id: "i2", name: "Berømte personer I" },
    { quiz_type: "AudioQuiz", external_id: "a3", name: "Historiske stemmer I" },
    { quiz_type: "BilderMusikk", external_id: "m1", name: "Livet på dypet" },
    { quiz_type: "Kryssord", external_id: "t1", name: "Kryssord" },
    { quiz_type: "AudioQuiz", external_id: "a1", name: "Elvis Presley" },
    { quiz_type: "BildeQuiz", external_id: "i1", name: "Musikkinstrumenter" },
    { quiz_type: "VanligQuiz", external_id: "p1", name: "Historien i store linjer" },
  ];
  const out = harness("place", { tables: { orders: [] }, customer, catalog: mixed, post: {} });
  assert.deepStrictEqual(out.catalog_args, [["AudioQuiz", "VanligQuiz", "BildeQuiz"], "date", "desc"], "asks the catalog for newest first");
  assert.deepStrictEqual(Object.keys(out.choices), ["audio:a3", "audio:a1", "plain:p1", "image:i2", "image:i1"]);
  assert.strictEqual(out.choices["audio:a3"], "AudioQuiz - Historiske stemmer I", "regression: stored name (e-mails, admin) unchanged");
});

test("order_show_groups: one group per type, names without the type, order kept", () => {
  assert.deepStrictEqual(helper("order_show_groups", { "audio:a3": "AudioQuiz - Historiske stemmer I", "audio:a1": "AudioQuiz - Elvis Presley", "image:i2": "BildeQuiz - Navn - med bindestrek" }),
    { AudioQuiz: { "audio:a3": "Historiske stemmer I", "audio:a1": "Elvis Presley" }, BildeQuiz: { "image:i2": "Navn - med bindestrek" } });
  assert.deepStrictEqual(helper("order_show_groups", {}), []);
});

test("form: each picker shows the types as headings with the quiz names under them; a posted pick stays selected", () => {
  const html = renderForm(formVars({ show_choices: { "audio:a1": "AudioQuiz - Elvis Presley", "image:i1": "BildeQuiz - Dyr & <natur>" }, posted: { plan: "per_show", shows: ["image:i1", "", ""] } }));
  const selects = html.match(/<select[\s\S]*?<\/select>/g);
  assert.strictEqual(selects.length, 3, "3 pickers for the 3-quiz plan (client 19 Dec 2026)");
  assert.match(selects[2], /Velg quiz 3/);
  for (const s of selects) {
    assert.deepStrictEqual([...s.matchAll(/<optgroup label="([^"]*)">/g)].map((m) => m[1]), ["AudioQuiz", "BildeQuiz"]);
    assert.match(s, /<option value="audio:a1" >Elvis Presley<\/option>/);
    assert.match(s, /Dyr &amp; &lt;natur&gt;/, "names escaped");
  }
  assert.match(selects[0], /<option value="image:i1" selected>/);
  assert.doesNotMatch(selects[1], /selected/);
  assert.doesNotMatch(selects[2], /selected/);
});

// The picker script against a tiny fake page.
function pickerPage(values, plan = "per_show") {
  const html = renderForm(formVars({ show_choices: { "audio:a1": "AudioQuiz - A", "audio:a2": "AudioQuiz - B", "image:i1": "BildeQuiz - C" } }));
  const code = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const opts = ["", "audio:a1", "audio:a2", "image:i1"];
  const pickers = values.map((v) => ({ value: v, disabled: false, required: false, options: opts.map((value) => ({ value, disabled: false })) }));
  pickers.forEach((p) => { const set = p.value; Object.defineProperty(p, "value", { get: () => set === undefined ? "" : p._v, set: (x) => { p._v = x; } }); p._v = set; });
  let onChange;
  const form = { querySelector: () => (plan ? { value: plan } : null), addEventListener: (ev, fn) => { onChange = fn; } };
  const shows = { style: {}, querySelectorAll: () => pickers };
  const document = { getElementById: (id) => ({ order_form: form, order_shows: shows })[id] };
  new Function("document", code)(document);
  const greyed = (p) => p.options.filter((o) => o.disabled).map((o) => o.value);
  return { pickers, shows, change: () => onChange(), greyed };
}

test("same quiz can't be picked twice: the other picker greys it out", () => {
  const p = pickerPage(["audio:a1", ""]);
  assert.deepStrictEqual(p.greyed(p.pickers[1]), ["audio:a1"]);
  assert.deepStrictEqual(p.greyed(p.pickers[0]), [], "a picker never greys out its own choice");
  p.pickers[1].value = "image:i1"; p.change();
  assert.deepStrictEqual(p.greyed(p.pickers[0]), ["image:i1"]);
  assert.deepStrictEqual(p.greyed(p.pickers[1]), ["audio:a1"]);
  p.pickers[0].value = "audio:a2"; p.change();
  assert.deepStrictEqual(p.greyed(p.pickers[1]), ["audio:a2"], "changing a pick frees the old quiz");
});

test("same quiz already in both (e.g. sent back with an error): the second is cleared", () => {
  const p = pickerPage(["audio:a1", "audio:a1"]);
  assert.strictEqual(p.pickers[0].value, "audio:a1");
  assert.strictEqual(p.pickers[1].value, "");
  assert.deepStrictEqual(p.greyed(p.pickers[1]), ["audio:a1"]);
});

test("regression: pickers only for the per-show plan (3 quizzes), required there, hidden and off for the year plans", () => {
  const on = pickerPage(["", "", ""]);
  assert.ok(on.pickers.every((s) => !s.disabled && s.required));
  assert.strictEqual(on.shows.style.display, "");
  const off = pickerPage(["", "", ""], "all_shows");
  assert.ok(off.pickers.every((s) => s.disabled && !s.required));
  assert.strictEqual(off.shows.style.display, "none");
});

test("date field is as wide as the other fields on iPhone (no own width), date in the middle (client 3 Dec)", () => {
  const view = read("views/frontend/bestilling.php");
  const rule = view.match(/\.order-form input\[type="date"\]\{([^}]*)\}/);
  assert.ok(rule, "date field rule");
  for (const d of ["-webkit-appearance: none", "display: block", "width: 100%", "min-width: 0", "max-width: 100%"]) assert.ok(rule[1].includes(d), d);
  assert.match(view, /input\[type="date"\]::-webkit-date-and-time-value\{ text-align: center;/);
  assert.match(renderForm(formVars()), /<input type="date" class="form-control" name="start_date" min="\d{4}-\d{2}-\d{2}"/, "regression: same field, earliest date today");
});
