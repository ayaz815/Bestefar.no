// `node --test tests/*.test.js` - quiz list layout, client e-mail 23 Dec 2026 ("Various", point 2):
// A "Mobile_listing.jpg": phones show an icon per quiz type at the end of each row;
// B "PC_listing_new.jpg": columns Dato, Navn, Ant spørsmål, Kategorier, then the icons.
// Renders the real view through tests/support/access_harness.php (no MySQL, no live API).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const repo = path.join(__dirname, "..");
const root = process.env.PLAYERS_ROOT || path.join(repo, "httpd.www");
const app = process.env.APP_ROOT || path.join(root, "application");
const harness = path.join(__dirname, "support", "access_harness.php");
const render = (quizzes) => JSON.parse(execFileSync("php", [harness, app, "render"], {
  input: JSON.stringify({ vars: { quizzes, quiz_type: "", sort: "date", dir: "desc" } }), encoding: "utf8",
})).html.replace(/<!--[\s\S]*?-->/g, "").replace(/\s+/g, " ");
const css = fs.readFileSync(path.join(root, "assets/frontend/css/sporreleker.css"), "utf8");
const phoneCss = (() => { const from = css.indexOf("@media (max-width:767px){"); return css.slice(from, css.indexOf("\n}\n", from)); })();
const pcCss = css.replace(/@media[^{]*\{[\s\S]*?\n\}\n/g, "");

const quiz = (o) => ({ quiz_type: "AudioQuiz", external_id: "q1", name: "Elvis", question_count: 16, date: "2026-10-01 00:00:00", info: "", music_type: "", ...o });
const text = (html) => html.replace(/<[^>]*>/g, "").replace(/[▲▼]/g, "").trim();
const rows = (html) => html.split('<tr class="quiz-row"').slice(1).map((r) => r.slice(0, r.indexOf("</tr>")));
const tds = (row) => [...row.matchAll(/<td class="([^"]*)">([\s\S]*?)<\/td>/g)].map((m) => ({ cls: m[1], html: m[2] }));
const typeIcon = (row) => { const m = row.match(/<span class="quiz-type-icon" role="img" aria-label="([^"]*)" title="([^"]*)">(<svg[\s\S]*?<\/svg>)<\/span>/); return m && { label: m[1], title: m[2], svg: m[3] }; };

// ── B: PC column order ───────────────────────────────────────────────────────
test("PC: the columns are Dato, Navn, Ant spørsmål, Kategorier, then the icons", () => {
  const ths = [...render([quiz()]).matchAll(/<th class="([^"]*)">([\s\S]*?)<\/th>/g)];
  assert.deepStrictEqual(ths.map((m) => text(m[2])), ["Dato", "Navn", "Ant spørsmål", "Kategorier", ""]);
  assert.deepStrictEqual(ths.map((m) => m[1]), ["quiz-date-col", "quiz-name-col", "align-center quiz-count-col", "quiz-type-col", "quiz-icons-col"]);
  // Sorting keys stay with their column.
  assert.deepStrictEqual(ths.slice(0, 4).map((m) => m[2].match(/sort=(\w+)/)[1]), ["date", "name", "count", "category"]);
});

test("PC: every row has its cells in the same order as the headings", () => {
  const cells = tds(rows(render([quiz({ name: "Historien", quiz_type: "VanligQuiz", question_count: 32 })]))[0]);
  assert.deepStrictEqual(cells.map((c) => c.cls), ["quiz-date", "quiz-name", "align-center quiz-count", "quiz-type", "quiz-info-cell"]);
  assert.deepStrictEqual(cells.slice(0, 4).map((c) => text(c.html)), ["01.10.26", "Historien", "32", "VanligQuiz"]);
});

test("PC: Navn starts about a fifth into the table, the two narrow columns fit heading + sort arrow, the icon column keeps its width", () => {
  assert.match(pcCss, /\.quiz-date-col\{ width:21%; \}/);
  assert.match(pcCss, /\.quiz-count-col\{ width:128px; \}/);
  assert.match(pcCss, /\.quiz-type-col\{ width:114px; \}/);
  assert.match(pcCss, /\.quiz-icons-col\{ width:120px; \}/);
  assert.doesNotMatch(css, /nth-child\((2|3|4|5)\)/, "no rule depends on a column's position any more");
});

test("PC: the type icon is not shown; info, PDF and Start are", () => {
  assert.match(pcCss, /\.quiz-type-icon\{ display:none; \}/);
  assert.doesNotMatch(pcCss, /\.quiz-icons\{[^}]*display:none/);
});

// ── A: phone icons ───────────────────────────────────────────────────────────
test("phone: speaker for AudioQuiz, sheet with pencil for VanligQuiz, picture for BildeQuiz", () => {
  const html = render([quiz(), quiz({ quiz_type: "VanligQuiz", external_id: "p1" }), quiz({ quiz_type: "BildeQuiz", external_id: "i1" })]);
  const icons = rows(html).map(typeIcon);
  assert.deepStrictEqual(icons.map((i) => i && [i.label, i.title]), [["AudioQuiz", "AudioQuiz"], ["VanligQuiz", "VanligQuiz"], ["BildeQuiz", "BildeQuiz"]]);
  assert.strictEqual(new Set(icons.map((i) => i.svg)).size, 3, "three different pictures");
  for (const i of icons) {
    assert.match(i.svg, /stroke="currentColor"/, "black outline like the rest of the row text");
    assert.match(i.svg, /aria-hidden="true"/, "screen readers read the label, not the drawing");
  }
});

test("phone: other types (Kryssord, BilderMusikk) get no icon rather than a wrong one", () => {
  const html = render([quiz({ quiz_type: "Kryssord", external_id: "c1" }), quiz({ quiz_type: "BilderMusikk", external_id: "m1" })]);
  assert.deepStrictEqual(rows(html).map(typeIcon), [null, null]);
});

test("phone: the icon is in the last cell, before the info/PDF/Start group", () => {
  const last = tds(rows(render([quiz()]))[0]).pop();
  assert.strictEqual(last.cls, "quiz-info-cell");
  const icon = last.html.indexOf('class="quiz-type-icon"');
  assert.ok(icon >= 0, "icon in the last cell");
  assert.ok(icon < last.html.indexOf('class="quiz-icons"'), "before the info/PDF/Start group");
});

test("phone: Ant spørsmål and Kategorier are hidden, the last column shows only the type icon", () => {
  assert.match(phoneCss, /table\.quiz-table \.quiz-count-col, table\.quiz-table td\.quiz-count,\s*table\.quiz-table \.quiz-type-col, table\.quiz-table td\.quiz-type\{ display:none; \}/);
  assert.match(phoneCss, /td\.quiz-info-cell \.quiz-icons\{ display:none; \}/);
  assert.match(phoneCss, /\.quiz-type-icon\{ display:inline-flex;/);
  assert.match(phoneCss, /table\.quiz-table td\.quiz-name\{ white-space:normal; width:auto; \}/);
});

test("locked row (access control on): the icon still shows; the lock stays in the hidden group", () => {
  const html = render([{ ...quiz(), access: { allowed: false, reason: "not_allowed" } }]);
  const last = tds(rows(html)[0]).pop().html;
  assert.ok(typeIcon(rows(html)[0]), "type icon");
  assert.ok(last.indexOf('class="quiz-icons"') < last.indexOf('class="quiz-lock"'), "lock inside the info/PDF/Start group");
});

// ── must not change ──────────────────────────────────────────────────────────
test("REGRESSION: the tap popup still gets everything from the row (category, count, info)", () => {
  const row = render([quiz({ info: "Om Elvis", music_type: "Musikk" })]);
  for (const attr of ['data-id="q1"', 'data-name="Elvis"', 'data-date="01.10.26"', 'data-category="AudioQuiz"', 'data-count="16"', 'data-info="Om Elvis"', 'data-musictype="Musikk"']) {
    assert.ok(row.includes(attr), attr);
  }
});

test("REGRESSION: an empty list still spans all 5 columns", () => {
  assert.match(render([]), /<td colspan="5" class="quiz-empty">Ingen spørreleker funnet\.<\/td>/);
});
