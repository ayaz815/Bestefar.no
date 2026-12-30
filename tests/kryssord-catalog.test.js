// `node --test tests/*.test.js` - Kryssord on the quiz list (client 28 Dec 2026: "Kryssord (when
// ready): an option in all catalogs"; 12 Dec: the finished crossword "open for subscribers ... a
// great promotion tool"). Since 30 Dec 2026 it has its own player (bestefar-crossword/).
// APP_ROOT / PLAYERS_ROOT can point at another copy.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const www = process.env.PLAYERS_ROOT || path.join(__dirname, "..", "httpd.www");
const app = process.env.APP_ROOT || path.join(www, "application");
const php = (harness, action, scenario) =>
  JSON.parse(execFileSync("php", [path.join(__dirname, "support", harness), app, action], { input: JSON.stringify(scenario), encoding: "utf8" }));
const row = (quiz_type, external_id, name = quiz_type + " " + external_id) => ({ quiz_type, external_id, name, question_count: 14, date: "2026-12-01", info: "", tier: "" });
const render = (quizzes, extra = {}) => php("access_harness.php", "render", { vars: { quizzes, quiz_type: "", sort: "", dir: "desc", access_message: "", ...extra } }).html;
const ID = "6a1b2c3d4e5f60718293a4b5";

test("Kryssord is on the PC list and on phones/iPads (all catalogs), fetched and in the Kategorier menu", () => {
  const out = php("controller_harness.php", "sporreleker", { get: {} });
  assert.ok(out.catalog_args[0].includes("Kryssord"), "fetched for the PC list");
  assert.ok(out.touch_types.includes("Kryssord"), "and for phones/iPads");
  const html = render([row("Kryssord", ID), row("AudioQuiz", "a1")]);
  assert.match(html, /type=Kryssord" class="">Kryssord<\/a>/);
  assert.doesNotMatch(html, /type=Kryssord" class="[^"]*" data-touch-hidden/);
  assert.doesNotMatch(html, /data-category="Kryssord"[^>]*data-touch-hidden/);
});

test("the Kryssord filter (and old TekstQuiz links) show the crosswords only", () => {
  for (const type of ["Kryssord", "TekstQuiz"]) {
    const out = php("controller_harness.php", "sporreleker", { get: { type } });
    assert.deepStrictEqual(out.catalog_args, ["Kryssord", "date", "desc"], type);
  }
});

test("a Kryssord row: Start opens the crossword player with its id; the PDF icon the print-out", () => {
  const html = render([row("Kryssord", ID, "Juleord")]);
  assert.match(html, new RegExp(`<a class="quiz-start" href="https://bestefar\\.no/bestefar-crossword/index\\.html\\?id=${ID}"`));
  assert.match(html, new RegExp(`<a class="quiz-pdf" href="https://api\\.bestefar\\.no/api/crossword/pdf/${ID}"`));
  assert.doesNotMatch(html, /<span class="quiz-start" title="Kommer snart">/, "no longer 'coming soon'");
  // the phone popup uses the same player link
  const js = fs.readFileSync(path.join(www, "assets", "frontend", "js", "sporreleker.js"), "utf8");
  assert.match(js, /Kryssord: 'https:\/\/bestefar\.no\/bestefar-crossword\/index\.html\?id=\{id\}'/);
  assert.match(js, /Kryssord: 'crossword'/);
  // the player reads ?id= (not ?show=)
  const player = require(path.join(www, "bestefar-crossword", "data", "crossword.js"));
  return player.loadCrossword({ search: `?id=${ID}`, hash: "", fetch: (url) => { assert.strictEqual(url, `${player.API}play/${ID}`); return Promise.resolve({ status: 404, ok: false }); } }).catch((e) => assert.strictEqual(e.code, "notfound"));
});

test("open to everyone also with access control on: a Kryssord row gets no lock and keeps its direct links", () => {
  const user = { users_id: 7, name: "Kari", allow_audio: 0, allow_image: 0, allow_imagemusic: 0, allow_plain: 0, allow_demo: 0, client_type: "", access_start: null, access_end: null, paid: 0 };
  const out = php("access_harness.php", "annotate", { enabled: true, session: { user_id: 7 }, tables: { users: [user], user_show_grants: [] }, quizzes: [row("Kryssord", ID), row("AudioQuiz", "a1")] }).quizzes;
  assert.strictEqual(out[0].access, undefined, "no decision for crosswords (no access rule for them)");
  assert.strictEqual(out[0].open_url, undefined);
  assert.ok(out[1].access, "AudioQuiz is still controlled");
});

test("REGRESSION: the order form still offers only the quiz types it can grant (no Kryssord to order)", () => {
  // Order_model keeps only rows whose category is in Access_model::QUIZ_TYPES (the harness proves
  // it with a Kryssord row in the catalog), and the real QUIZ_TYPES has no Kryssord.
  const catalog = [row("AudioQuiz", "a1"), row("Kryssord", ID), row("VanligQuiz", "p1")];
  const out = php("order_harness.php", "place", { catalog, customer: { users_id: 1, name: "Kari", email: "k@example.com" }, post: {} });
  assert.deepStrictEqual(Object.keys(out.choices).sort(), ["audio:a1", "plain:p1"]);
  const model = fs.readFileSync(path.join(app, "models", "Access_model.php"), "utf8");
  const quizTypes = model.slice(model.indexOf("const QUIZ_TYPES"), model.indexOf(");", model.indexOf("const QUIZ_TYPES")));
  assert.doesNotMatch(quizTypes, /Kryssord/);
  assert.match(model, /const CATALOG_TYPES = array\([^)]*'Kryssord'/);
  assert.match(fs.readFileSync(path.join(app, "models", "Order_model.php"), "utf8"), /array_intersect\(Access_model::CATALOG_TYPES, array_keys\(Access_model::QUIZ_TYPES\)\)/);
});
