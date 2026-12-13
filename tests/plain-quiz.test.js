// `node --test tests/*.test.js` - Vanlig Quiz (PlainQuiz, client 3 Dec 2026; Module 9 of
// ACCESS_CONTROL_PLAN.md): catalog row, 4th "Allow to open" tick (allow_plain), the C2 plan
// "Audio Quiz og Tekst Quiz" opening it, the SQL, and the player in httpd.www/bestefar-plain/.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");

const root = path.join(__dirname, "..");
const app = process.env.APP_ROOT || path.join(root, "httpd.www", "application");
const www = path.join(root, "httpd.www");
const helper = path.join(app, "helpers", "access_helper.php");
const harness = path.join(__dirname, "support", "access_harness.php");
const run = (action, scenario) => JSON.parse(execFileSync("php", [harness, app, action], { input: JSON.stringify(scenario), encoding: "utf8" }));
const fn = (name, ...args) => run("fn", { fn: name, args });
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const ID = "68c93334e1e8359caede34c3";
const NOW = "2026-12-07 12:00:00";

// ── the rule ─────────────────────────────────────────────────────────────────
const base = { status: "Active", approval_status: 1, client_type: null, plan: null, payment_registered: 0, access_start: null, access_end: null, allow_audio: 0, allow_image: 0, allow_imagemusic: 0, allow_plain: 0, allow_demo: 0 };
const U = (o) => ({ ...base, ...o });
const Q = (type, tier, id = "q1") => ({ type, id, tier });
function decide(cases, enabled = true) {
  const code = `require ${JSON.stringify(helper)};
    $cases = json_decode(file_get_contents('php://stdin'), true); $now = new DateTime(${JSON.stringify(NOW)});
    echo json_encode(array_map(function($c) use ($now) { $d = access_can_open($c[0], $c[1], $c[2], $now, ${enabled ? "true" : "false"}); return [$d['allowed'], $d['reason']]; }, $cases));`;
  return JSON.parse(execFileSync("php", ["-r", code], { input: JSON.stringify(cases), encoding: "utf8" }));
}
const paid = (plan, o = {}) => U({ client_type: "paid", plan, payment_registered: 1, access_end: "2027-12-01 00:00:00", ...o });
const matrix = [
  ["test customer with the Vanlig Quiz tick", U({ client_type: "test", allow_plain: 1 }), Q("plain"), [], true, "type_allowed"],
  ["test customer without it", U({ client_type: "test" }), Q("plain"), [], false, "not_allowed"],
  ["the AudioQuiz tick does not open a Vanlig Quiz", U({ client_type: "test", allow_audio: 1 }), Q("plain"), [], false, "not_allowed"],
  ["the Vanlig Quiz tick does not open an AudioQuiz", U({ client_type: "test", allow_plain: 1 }), Q("audio"), [], false, "not_allowed"],
  ["old customer (not moved yet) with the tick", U({ allow_plain: 1 }), Q("plain"), [], true, "type_allowed"],
  ["C2 'Audio Quiz og Tekst Quiz' opens a Vanlig Quiz", paid("audio_simple"), Q("plain"), [], true, "paid_plan"],
  ["C2 still opens AudioQuiz", paid("audio_simple"), Q("audio"), [], true, "paid_plan"],
  ["C2 still does not open BildeQuiz", paid("audio_simple"), Q("image"), [], false, "plan_excludes_type"],
  ["C2 ended", paid("audio_simple", { access_end: "2026-12-01 00:00:00" }), Q("plain"), [], false, "expired"],
  ["C2 not paid", paid("audio_simple", { payment_registered: 0 }), Q("plain"), [], false, "payment_missing"],
  ["C3 all shows", paid("all_shows"), Q("plain"), [], true, "paid_plan"],
  ["full access", U({ client_type: "full" }), Q("plain"), [], true, "full_access"],
  ["open to every registered customer", U({ approval_status: 0 }), Q("plain", "registered"), [], true, "open_to_registered"],
  ["demo show needs the demo tick", U({ client_type: "test", allow_plain: 1 }), Q("plain", "demo"), [], false, "demo_not_allowed"],
  ["picked Vanlig Quiz (per show), first open starts the clock", paid("per_show"), Q("plain"), [{ quiz_type: "plain", quiz_id: "q1", days_valid: 3, first_opened_at: null, expires_at: null }], true, "grant_first_open"],
  ["a picked AudioQuiz with the same id is not this Vanlig Quiz", paid("per_show"), Q("plain"), [{ quiz_type: "audio", quiz_id: "q1", days_valid: 3, first_opened_at: null, expires_at: null }], false, "not_allowed"],
  ["not logged in", null, Q("plain"), [], false, "login_required"],
  ["REGRESSION: crossword still not controlled", U({ client_type: "full" }), Q("crossword"), [], false, "unknown_type"],
];

test("rule: who may open a Vanlig Quiz", () => {
  const got = decide(matrix.map((m) => [m[1], m[2], m[3]]));
  matrix.forEach((m, i) => assert.deepStrictEqual(got[i], [m[4], m[5]], m[0]));
});

test("rule: switch off, a Vanlig Quiz opens for anyone (as today)", () => {
  assert.deepStrictEqual(decide([[null, Q("plain"), []]], false)[0], [true, "switch_off"]);
});

// ── admin: the tick and picked shows ────────────────────────────────────────
test("admin form: the Vanlig Quiz tick is saved as 1/0; a Vanlig Quiz can be picked", () => {
  assert.strictEqual(fn("access_customer_fields", { allow_plain: "1" }).allow_plain, 1);
  assert.strictEqual(fn("access_customer_fields", {}).allow_plain, 0);
  assert.deepStrictEqual(fn("access_new_grant", 7, `plain:${ID}`, "3"), { users_id: 7, quiz_type: "plain", quiz_id: ID, days_valid: 3 });
});

test("admin form: shows the Vanlig Quiz tick (checked from the customer's row); C2 named after what it opens", () => {
  const html = (user) => run("render", { view: "views/admin/modals/customer_access.php", vars: { user, grants: [], show_choices: [] } }).html;
  assert.match(html({ allow_plain: 1 }), /name="access\[allow_plain\]" value="1" checked> Vanlig Quiz/);
  assert.match(html({ allow_plain: 0 }), /name="access\[allow_plain\]" value="1" > Vanlig Quiz/);
  assert.match(html({}), /AudioQuiz \+ Vanlig Quiz \(annual\)/);
});

const save = (o) => run("save_customer", { users_id: 7, fields: { client_type: "test", allow_plain: "1" }, remove: [], add_show: "", add_days: "", tables: { user_show_grants: [] }, ...o });
test("admin save: the tick is stored once the SQL has run; before that everything else still saves", () => {
  assert.strictEqual(save({}).updates[0].data.allow_plain, 1);
  const before = save({ missing_fields: ["allow_plain"] });
  assert.strictEqual(before.ok, true);
  assert.ok(!("allow_plain" in before.updates[0].data), "no unknown column in the update");
  assert.strictEqual(before.updates[0].data.client_type, "test");
});

// ── opening from the catalog ────────────────────────────────────────────────
test("catalog: a Vanlig Quiz row gets an open_quiz link with type plain (switch on)", () => {
  const rows = [{ quiz_type: "VanligQuiz", external_id: "p1", name: "Fredag", tier: "registered" }, { quiz_type: "Kryssord", external_id: "c1", name: "Kryss", tier: "" }];
  const out = run("annotate", { enabled: true, session: { users_id: 3 }, tables: { users: [{ users_id: 3, ...base }], user_show_grants: [] }, quizzes: rows }).quizzes;
  assert.match(out[0].open_url, /home\/open_quiz\/plain\/p1$/);
  assert.deepStrictEqual([out[0].access.allowed, out[0].access.reason], [true, "open_to_registered"]);
  assert.strictEqual(out[1].open_url, undefined, "crossword rows unchanged");
});

test("open: player and PDF of a Vanlig Quiz (switch off: plain links, no key)", () => {
  const player = run("open", { enabled: false, type: "plain", id: "p1" }).decision;
  assert.strictEqual(player.target_url, "https://bestefar.no/bestefar-plain/index.html?show=p1");
  const pdf = run("open", { enabled: false, type: "plain", id: "p1", target: "pdf" }).decision;
  assert.strictEqual(pdf.target_url, "https://api.bestefar.no/api/play/plain/p1/pdf");
});

test("open: switch on, the link carries a play key for type plain (the backend checks t=plain)", () => {
  const out = run("open", { enabled: true, secret: "s3cret", tier: "registered", type: "plain", id: "p1", session: { users_id: 3 }, tables: { users: [{ users_id: 3, ...base }], user_show_grants: [] } }).decision;
  assert.strictEqual(out.allowed, true);
  const key = new URL(out.target_url).searchParams.get("key");
  const payload = JSON.parse(Buffer.from(key.split(".")[0], "base64url").toString());
  assert.deepStrictEqual([payload.t, payload.q, payload.u], ["plain", "p1", 3]);
});

test("catalog list: Vanlig Quiz rows come from the backend's plain-quiz list with their Info", () => {
  const src = fs.readFileSync(path.join(app, "models", "Admin_model.php"), "utf8");
  const body = src.slice(src.indexOf("private function fetch_plain_quizzes()"), src.indexOf("private function fetch_crosswords()"));
  assert.match(body, /\/plain-quiz\/get-all-plain-quizzes/);
  assert.match(body, /'quiz_type'\s*=> 'VanligQuiz'/);
  assert.match(body, /'info'\s*=> isset\(\$show\['quizInfo'\]\) \? trim\(\$show\['quizInfo'\]\) : ''/);
  assert.match(body, /'tier'\s*=> \$this->access_tier\(\$show\)/);
  assert.match(src, /'VanligQuiz'\s*=> 'fetch_plain_quizzes'/);
});

test("catalog page: VanligQuiz category, PDF and Start (desktop view and phone popup)", () => {
  const view = fs.readFileSync(path.join(app, "views", "frontend", "sporreleker.php"), "utf8");
  assert.match(view, /home\/sporreleker\?type=VanligQuiz/);
  assert.match(view, /'VanligQuiz' => 'plain-quiz'/);
  assert.match(view, /'VanligQuiz'\s*=> 'https:\/\/bestefar\.no\/bestefar-plain\/index\.html\?show=%s'/);
  const js = read("httpd.www/assets/frontend/js/sporreleker.js");
  assert.match(js, /VanligQuiz: 'plain-quiz'/);
  assert.match(js, /VanligQuiz: 'https:\/\/bestefar\.no\/bestefar-plain\/index\.html\?show=\{id\}'/);
  const rows = [{ quiz_type: "VanligQuiz", external_id: "p1", name: "Fredag", question_count: 20, date: "2026-12-07", info: "Om alt", tier: "restricted" }];
  const html = run("render", { vars: { quizzes: rows, quiz_type: "", sort: "", dir: "desc", access_message: "" } }).html;
  assert.match(html, /https:\/\/api\.bestefar\.no\/api\/plain-quiz\/pdf\/p1/);
  assert.match(html, /https:\/\/bestefar\.no\/bestefar-plain\/index\.html\?show=p1/);
});

test("order form: Vanlig Quiz shows can be picked (ranked right after AudioQuiz)", () => {
  const src = fs.readFileSync(path.join(app, "models", "Access_model.php"), "utf8");
  const types = src.slice(src.indexOf("const QUIZ_TYPES"), src.indexOf(");", src.indexOf("const QUIZ_TYPES")));
  assert.deepStrictEqual([...types.matchAll(/'(\w+)'\s*=> '(\w+)'/g)].map((m) => m[1] + ":" + m[2]), ["AudioQuiz:audio", "VanligQuiz:plain", "BildeQuiz:image", "BilderMusikk:imagemusic"]);
});

// ── the SQL ─────────────────────────────────────────────────────────────────
const dir = path.join(root, "database", "migrations");
const upSql = fs.readFileSync(path.join(dir, "2026-12-07_plain_quiz_up.sql"), "utf8");
const downSql = fs.readFileSync(path.join(dir, "2026-12-07_plain_quiz_down.sql"), "utf8");
const accessUp = fs.readFileSync(path.join(dir, "2026-11-04_access_control_up.sql"), "utf8");
const mysql = (args, input) => spawnSync("mysql", ["-uroot", ...args], { input, encoding: "utf8" });
const haveMysql = mysql(["-e", "select 1"]).status === 0;
const DB = "scratch_plain_test";
const q = (sql) => mysql(["-N", DB, "-e", sql]);

test("SQL: the up file only adds (no DROP/DELETE/UPDATE)", () => {
  assert.ok(!/\b(DROP|DELETE|UPDATE|TRUNCATE)\b/i.test(upSql.replace(/^--.*$/gm, "")));
});

test("SQL: up (after the access SQL), run twice, then down, on a scratch database", { skip: haveMysql ? false : "local MySQL not running" }, () => {
  mysql(["-e", `DROP DATABASE IF EXISTS ${DB}; CREATE DATABASE ${DB}`]);
  try {
    q("CREATE TABLE users (users_id int AUTO_INCREMENT PRIMARY KEY, email varchar(100) NOT NULL, approval_status int DEFAULT 0)");
    q("INSERT INTO users (email, approval_status) VALUES ('a@x.no', 1), ('b@x.no', 0)");
    assert.strictEqual(mysql([DB], accessUp).status, 0, "access SQL");
    q("UPDATE users SET allow_audio = 1 WHERE users_id = 1");
    assert.strictEqual(q("INSERT INTO user_show_grants (users_id, quiz_type, quiz_id) VALUES (1, 'audio', 'a1')").status, 0);
    const up = mysql([DB], upSql);
    assert.strictEqual(up.status, 0, up.stderr);
    // existing customers keep everything; the new tick starts off
    assert.strictEqual(q("SELECT users_id, allow_audio, allow_plain FROM users ORDER BY users_id").stdout, "1\t1\t0\n2\t0\t0\n");
    assert.strictEqual(q("SELECT quiz_type FROM user_show_grants").stdout, "audio\n");
    assert.strictEqual(q("INSERT INTO user_show_grants (users_id, quiz_type, quiz_id) VALUES (1, 'plain', 'p1')").status, 0, "a Vanlig Quiz can be picked");
    assert.notStrictEqual(q("INSERT INTO user_show_grants (users_id, quiz_type, quiz_id) VALUES (1, 'crossword', 'c1')").status, 0, "crossword still postponed");
    const again = mysql([DB], upSql);
    assert.notStrictEqual(again.status, 0);
    assert.match(again.stderr, /Duplicate column name 'allow_plain'/);
    assert.strictEqual(mysql([DB], downSql).status, 0, "down");
    assert.strictEqual(q("SHOW COLUMNS FROM users LIKE 'allow_plain'").stdout.trim(), "");
    assert.strictEqual(q("SELECT quiz_type FROM user_show_grants").stdout, "audio\n", "only the Vanlig Quiz pick removed");
  } finally {
    mysql(["-e", `DROP DATABASE IF EXISTS ${DB}`]);
  }
});

// ── the player (httpd.www/bestefar-plain) ────────────────────────────────────
const player = require(path.join(www, "bestefar-plain", "data", "plain.js"));
const memory = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };

test("player: questions in page order, empty pages skipped, numbers = page numbers (match the answer sheets)", () => {
  const qs = player.questionsFrom({ screens: [
    { page: 3, question: " Tre ", answer: "3", additionalNotes: "<p>n</p>" },
    { page: 1, question: "En", answer: "1" },
    { page: 2, question: "  ", answer: "x" },
    { page: 33, question: "for langt" },
    { page: 17, question: "Sytten" },
  ] });
  assert.deepStrictEqual(qs.map((q) => [q.n, q.question]), [[1, "En"], [3, "Tre"], [17, "Sytten"]]);
  assert.strictEqual(qs[1].notes, "<p>n</p>");
  assert.deepStrictEqual(player.questionsFrom(null), []);
});

test("player: play key from the link is kept for the tab, so a reload still opens the show", () => {
  const s = memory();
  assert.strictEqual(player.playKey("?show=p1&key=abc", s, "p1"), "abc");
  assert.strictEqual(player.playKey("?show=p1", s, "p1"), "abc");
  assert.strictEqual(player.playKey("?show=p2", s, "p2"), "", "keys are per show");
});

const respond = (status, body) => Promise.resolve({ status, ok: status >= 200 && status < 300, json: async () => body });
test("player: loads from the key-checked play route, with the key", async () => {
  let asked;
  const quiz = await player.loadQuiz({ showId: "p1", search: "?show=p1&key=k1", sessionStorage: memory(), localStorage: memory(),
    fetch: (url) => { asked = url; return respond(200, { quizName: "Fredag", quizInfo: "Om alt", screens: [{ page: 1, question: "Q", answer: "A" }] }); } });
  assert.strictEqual(asked, "https://api.bestefar.no/api/play/plain/p1?key=k1");
  assert.deepStrictEqual([quiz.quizName, quiz.quizInfo, quiz.quizAuthor, quiz.questions.length], ["Fredag", "Om alt", "", 1], "no Forfatter sent = empty");
});

test("player: generator Preview (&preview=1) uses its saved copy for the same id only", async () => {
  const local = memory();
  local.setItem(player.PREVIEW_KEY, JSON.stringify({ id: "p1", quizName: "Utkast", screens: [{ page: 1, question: "Q" }] }));
  const noFetch = () => { throw new Error("should not fetch"); };
  assert.strictEqual((await player.loadQuiz({ showId: "p1", search: "?show=p1&preview=1", sessionStorage: memory(), localStorage: local, fetch: noFetch })).quizName, "Utkast");
  let fetched = false;
  await player.loadQuiz({ showId: "p2", search: "?show=p2&preview=1", sessionStorage: memory(), localStorage: local, fetch: () => { fetched = true; return respond(200, { quizName: "Annen" }); } });
  assert.ok(fetched, "another show is fetched");
});

// Client 13 Dec 2026: "It only show up 3 questions on laptops/PC" - his PC kept the copy
// of an early Preview (3 questions) and the quiz list opened that instead of the 7 saved.
test("player: an old Preview copy never replaces the saved quiz when opened from the quiz list or a Share link", async () => {
  const local = memory();
  const three = [1, 2, 3].map((n) => ({ page: n, question: "Q" + n, answer: "A" + n }));
  const seven = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ page: n, question: "Q" + n, answer: "A" + n }));
  local.setItem(player.PREVIEW_KEY, JSON.stringify({ id: "6b1a", quizName: "Historien", screens: three }));
  for (const search of ["?show=6b1a", "?show=6b1a&key=k1", "?show=6b1a&preview=0"]) {
    let asked = 0;
    const quiz = await player.loadQuiz({ showId: "6b1a", search, sessionStorage: memory(), localStorage: local,
      fetch: () => { asked++; return respond(200, { quizName: "Historien", screens: seven }); } });
    assert.strictEqual(asked, 1, search + ": loads the saved quiz");
    assert.strictEqual(quiz.questions.length, 7, search);
  }
  assert.ok(local.m[player.PREVIEW_KEY], "the Preview copy is left alone (the next Preview overwrites it)");
});

test("player: clear messages for no show, locked (403), unknown (404) and no network", async () => {
  const codeOf = (o) => player.loadQuiz({ showId: "p1", search: "", sessionStorage: memory(), localStorage: memory(), ...o }).then(() => "ok", (e) => e.code);
  assert.strictEqual(await codeOf({ showId: "" }), "no_show");
  assert.strictEqual(await codeOf({ fetch: () => respond(403, {}) }), "locked");
  assert.strictEqual(await codeOf({ fetch: () => respond(404, {}) }), "not_found");
  assert.strictEqual(await codeOf({ fetch: () => respond(500, {}) }), "network");
  assert.strictEqual(await codeOf({ fetch: () => Promise.reject(new TypeError("offline")) }), "network");
  for (const k of ["no_show", "locked", "not_found", "network", "empty"]) assert.ok(player.MESSAGES[k], k);
});

test("player page: the parts the script needs, the catalog button, no-cache rule, script version", () => {
  const html = read("httpd.www/bestefar-plain/index.html");
  for (const id of ["pq-app", "pq-catalog", "pq-list-btn", "pq-top-title", "pq-title", "pq-quiz-name", "pq-start", "pq-question", "pq-question-box", "pq-question-text", "pq-answer-box", "pq-answer-hint", "pq-answer-text", "pq-show-notes", "pq-author", "pq-author-name", "pq-list", "pq-list-items", "pq-end", "pq-restart", "pq-end-list", "pq-prev", "pq-next", "pq-notes", "pq-notes-close", "pq-notes-body", "pq-message", "pq-main", "pq-loading"]) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.match(html, /<script src="\.\/data\/plain\.js\?v=20261213b"><\/script>/, "new script version, so browsers load the new player");
  assert.match(html, /100svh/, "phone height without the address-bar jump");
  // Found in the browser 7 Dec: the flex parts ignored the hidden attribute.
  assert.match(html, /\[hidden\] \{ display: none !important; \}/);
  assert.strictEqual(player.CATALOG_URL, "/home/sporreleker");
  assert.match(read("httpd.www/bestefar-plain/.htaccess"), /Cache-Control "no-cache, must-revalidate"/);
  for (const f of ["data/assets/plainquiz.png", "data/assets/logo.jpg", "data/assets/list-icon.png", "data/assets/start-button.png", "data/assets/vite.jpg", "data/assets/pointer-up.png", "data/fonts/AGENCYR.TTF", "data/fonts/AGENCYB.TTF"]) {
    assert.ok(fs.existsSync(path.join(www, "bestefar-plain", f)), f);
  }
});

test("player page: the AudioQuiz layout from his 10 Dec mockup (same pictures and words as the AudioQuiz player)", () => {
  const html = read("httpd.www/bestefar-plain/index.html");
  const audio = (f) => fs.readFileSync(path.join(www, "bestefar-audio", "data", "assets", f));
  for (const f of ["start-button.png", "vite.jpg", "pointer-up.png", "logo.jpg", "list-icon.png"]) {
    assert.ok(fs.readFileSync(path.join(www, "bestefar-plain", "data", "assets", f)).equals(audio(f)), `${f} is the AudioQuiz picture`);
  }
  assert.match(html, /<h1 class="pq-top-title" id="pq-top-title">Vanlig Quiz<\/h1>/);
  assert.match(html, /src="\.\/data\/assets\/plainquiz\.png"[\s\S]*src="\.\/data\/assets\/logo\.jpg"[\s\S]*id="pq-quiz-name"[\s\S]*id="pq-start"[\s\S]*start-button\.png/, "title: icon, Bestefar.no, quiz name, START");
  assert.match(html, /id="pq-question-box"[\s\S]*<h2 class="pq-svaret">Svaret<\/h2>[\s\S]*id="pq-answer-box"[\s\S]*Trykk her for å se svaret[\s\S]*id="pq-show-notes"[\s\S]*vite\.jpg[\s\S]*Forfatter:/, "question, Svaret, answer, Nyttig å vite, Forfatter");
  assert.match(html, /<p>Ferdig!<\/p><p>Du har nå to valg<\/p>[\s\S]*Gå til første spørsmål[\s\S]*<span>Eller<\/span>[\s\S]*se listen over alle/, "end screen like the AudioQuiz");
  assert.match(html, /class="pq-notes-close" id="pq-notes-close" aria-label="Lukk">&#x2193;</, "blue ↓ closes the notes");
  assert.match(html, /\.pq-notes-close \{[^}]*background: var\(--blue\)/);
  assert.match(html, /\.pq-side \{ position: absolute; top: 0; bottom: 0; z-index: 20; width: 10%;/, "previous/next = the 10% edges");
  assert.match(html, /\.pq-top \{[^}]*z-index: 30;/, "↑ and the list icon stay above the edges");
  const main = html.slice(html.indexOf('<main class="pq-main"'), html.indexOf("</main>"));
  assert.ok(main.includes('id="pq-notes"'), "the notes open under the top bar (it stays, as in his mockup)");
  assert.ok(!/Vis svar|‹ Forrige|Neste ›|pq-count/.test(html), "the old buttons and counter are gone");
});

test("player script: answers and notes are never put in as HTML except the cleaned notes", () => {
  const src = read("httpd.www/bestefar-plain/data/plain.js");
  assert.deepStrictEqual(src.match(/\.innerHTML\s*=/g), [".innerHTML ="], "one innerHTML write");
  assert.match(src, /\$\("pq-notes-body"\)\.innerHTML = q\.cleanNotes;/);
  assert.match(src, /script,style,iframe,object,embed/);
});
