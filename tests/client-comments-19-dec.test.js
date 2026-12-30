// `node --test tests/*.test.js` - Per Olav's "Comments 19.12.26.pdf" (19 Dec 2026, 11 pages,
// "Some needs before I test in public"), see ACCESS_CONTROL_PLAN.md "Client comments (19 Dec 2026)".
// The order form (3 quizzes, kr 210) and the e-mail fallback are tested in tests/order-form.test.js.
// PLAYERS_ROOT / APP_ROOT can point at an older copy of httpd.www to prove the tests catch the old files.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");
const { makeWindow } = require("./support/fake_dom.js");

const www = process.env.PLAYERS_ROOT || path.join(__dirname, "..", "httpd.www");
const app = process.env.APP_ROOT || path.join(www, "application");
const read = (...p) => fs.readFileSync(path.join(www, ...p), "utf8");
const php = (harness, action, scenario) =>
  JSON.parse(execFileSync("php", [path.join(__dirname, "support", harness), app, action], { input: JSON.stringify(scenario), encoding: "utf8" }));
const row = (quiz_type, external_id) => ({ quiz_type, external_id, name: quiz_type + " " + external_id, question_count: 16, date: "2026-12-01", info: "" });

// ── p2: phone / tablet menu ─────────────────────────────────────────────────
test("p2: the phone/tablet menu says 'Spørreleker' and opens the whole list (was 'AudioQuiz', ?type=AudioQuiz)", () => {
  const nav = read("application", "views", "frontend", "theme", "navigation.php");
  const mobile = nav.slice(nav.indexOf("elementor-hidden-desktop"));
  assert.match(mobile, /<a href="<\?php echo base_url\(\)\.'home\/sporreleker'; \?>" class="hfe-menu-item">Spørreleker<\/a>/);
  assert.doesNotMatch(nav, /sporreleker\?type=AudioQuiz/);
  assert.doesNotMatch(mobile, /class="hfe-menu-item">AudioQuiz</);
  // REGRESSION: the desktop menu item is unchanged.
  assert.match(nav.slice(0, nav.indexOf("elementor-hidden-desktop")), /home\/sporreleker'; \?>" class="ekit-menu-nav-link menu-link">Spørreleker<\/a>/);
});

// ── p5: Kategorier ──────────────────────────────────────────────────────────
// Changed 28 Dec 2026 (client: "let ImageMusic be an option (in the PC catalog only)"):
// BilderMusikk is back in the menu and the list; Kryssord stays out.
// Changed 30 Dec 2026: Kryssord back too (its own player; client 28 Dec "an option in all catalogs").
test("p5: the list shows AudioQuiz, VanligQuiz, BildeQuiz (+ BilderMusikk since 28 Dec, + Kryssord since 30 Dec)", () => {
  const html = php("access_harness.php", "render", { vars: { quizzes: [row("AudioQuiz", "a1")], quiz_type: "", sort: "", dir: "desc", access_message: "" } }).html;
  const menu = html.slice(html.indexOf('class="quiz-filter-menu"'), html.indexOf("</div>", html.indexOf('class="quiz-filter-menu"')));
  assert.deepStrictEqual([...menu.matchAll(/>(\w+)<\/a>/g)].map((m) => m[1]), ["Alle", "AudioQuiz", "VanligQuiz", "BildeQuiz", "BilderMusikk", "Kryssord"]);
  const out = php("controller_harness.php", "sporreleker", { get: {} });
  assert.deepStrictEqual(out.catalog_args[0], ["AudioQuiz", "VanligQuiz", "BildeQuiz", "BilderMusikk", "Kryssord"]);
});

// Changed 24 Dec 2026 (client: once the videos are fixed, "we can put ImageQuiz into phone
// and iPads lists as well"): all three on phones and iPad; the touch-screen hiding stays
// for types that come back later (Kryssord), see tests/bildequiz-on-phones-24-dec.test.js.
test("p5: phones and iPad list AudioQuiz, VanligQuiz and BildeQuiz (BildeQuiz added 24 Dec)", () => {
  const rows = [row("AudioQuiz", "a1"), row("VanligQuiz", "p1"), row("BildeQuiz", "i1")];
  const html = php("access_harness.php", "render", { vars: { quizzes: rows, quiz_type: "", sort: "", dir: "desc", access_message: "" } }).html;
  // Since 28 Dec 2026 only the BilderMusikk menu link is hidden there (PC only).
  assert.deepStrictEqual([...html.matchAll(/type=(\w+)" class="[^"]*" data-touch-hidden="1"/g)].map((m) => m[1]), ["BilderMusikk"]);
  assert.doesNotMatch(html, /<tr class="quiz-row"[^>]*data-touch-hidden/);
  assert.match(html, /type=BildeQuiz" class="">BildeQuiz<\/a>/);
  assert.match(html, /type=AudioQuiz" class="">AudioQuiz<\/a>/);
  // CSS and JS use the same touch-screen test.
  const css = read("assets", "frontend", "css", "sporreleker.css");
  const js = read("assets", "frontend", "js", "sporreleker.js");
  assert.match(css, /@media \(hover: none\) and \(pointer: coarse\)\{\s*\.quiz-row\[data-touch-hidden\], \.quiz-filter-menu a\[data-touch-hidden\]\{ display:none; \}/);
  assert.match(js, /matchMedia\('\(hover: none\) and \(pointer: coarse\)'\)/);
});

// ── p6: 20 per page ─────────────────────────────────────────────────────────
// Runs paginateQuizCatalog() from the real sporreleker.js on a tiny fake page.
function catalogPage(types, touch = false) {
  const js = read("assets", "frontend", "js", "sporreleker.js");
  const start = js.indexOf("function quizTouchDevice");
  assert.ok(start >= 0, "paginateQuizCatalog exists");
  const code = js.slice(start, js.indexOf("function quizInfoToggle"));
  const el = (tag, attrs = {}) => {
    const e = {
      tagName: tag, attrs, children: [], hidden: false, textContent: "", innerHTML: "", listeners: {}, disabled: false, className: "",
      classSet: new Set(),
      classList: { toggle(c, on) { on ? e.classSet.add(c) : e.classSet.delete(c); }, add(c) { e.classSet.add(c); }, contains(c) { return e.classSet.has(c); } },
      hasAttribute: (k) => k in attrs,
      setAttribute: (k, v) => { attrs[k] = String(v); },
      appendChild: (c) => { e.children.push(c); return c; },
      addEventListener: (t, fn) => { e.listeners[t] = fn; },
    };
    Object.defineProperty(e, "innerHTML", { get: () => "", set: () => { e.children = []; } });
    return e;
  };
  const rows = types.map((t, i) => el("tr", t === "BildeQuiz" ? { "data-category": t, "data-touch-hidden": "1", i } : { "data-category": t, i }));
  const body = el("tbody");
  rows.forEach((r) => body.appendChild(r));
  const table = el("table");
  table.querySelectorAll = (sel) => (sel === "tbody .quiz-row" ? rows : []);
  table.querySelector = (sel) => (sel === "tbody" ? body : sel === ".quiz-row" ? rows[0] || null : sel === ".quiz-empty-touch" ? body.children.find((c) => c.className === "quiz-empty-touch") || null : null);
  const count = el("span"), mobileCount = el("span"), pager = el("nav");
  const document = {
    querySelector: (sel) => ({ ".quiz-table": table, ".quiz-catalog-count": count, ".quiz-mobile-count": mobileCount, ".quiz-catalog": null })[sel],
    getElementById: (id) => (id === "quizPager" ? pager : null),
    createElement: (tag) => el(tag),
  };
  const window = { matchMedia: (q) => ({ matches: touch && q === "(hover: none) and (pointer: coarse)" }) };
  const sb = { document, window };
  vm.createContext(sb);
  vm.runInContext(code + "\nthis.paginateQuizCatalog = paginateQuizCatalog;", sb);
  const shown = () => rows.filter((r) => !r.classSet.has("qc-off") && !(touch && r.hasAttribute("data-touch-hidden"))).map((r) => r.attrs.i);
  const buttons = () => pager.children.map((b) => b.textContent + (b.disabled ? "(off)" : "") + (b.className === "active" ? "(on)" : ""));
  return { page: sb.paginateQuizCatalog, rows, body, table, count, mobileCount, pager, shown, buttons };
}

test("p6: maximum 20 quizzes per page, then the next page (pager ‹ 1 2 3 ›, count '1 - 20')", () => {
  const p = catalogPage(Array.from({ length: 45 }, () => "AudioQuiz"));
  p.page(1);
  assert.deepStrictEqual(p.shown(), Array.from({ length: 20 }, (_, i) => i));
  assert.strictEqual(p.count.textContent, "1 - 20");
  assert.strictEqual(p.pager.hidden, false);
  assert.deepStrictEqual(p.buttons(), ["‹(off)", "1(on)", "2", "3", "›"]);
  assert.ok(p.table.classSet.has("qc-paged"));
  p.pager.children[3].listeners.click(); // "3"
  assert.deepStrictEqual(p.shown(), [40, 41, 42, 43, 44]);
  assert.strictEqual(p.count.textContent, "41 - 45");
  assert.deepStrictEqual(p.buttons(), ["‹", "1", "2", "3(on)", "›(off)"]);
  p.pager.children[0].listeners.click(); // "‹"
  assert.strictEqual(p.count.textContent, "21 - 40");
});

test("p6: 20 or fewer quizzes: all shown, no pager, count as before ('1 - 8')", () => {
  const p = catalogPage(Array.from({ length: 8 }, () => "AudioQuiz"));
  p.page(1);
  assert.strictEqual(p.shown().length, 8);
  assert.strictEqual(p.count.textContent, "1 - 8");
  assert.strictEqual(p.pager.hidden, true);
  assert.deepStrictEqual(p.pager.children, []);
});

test("p5+p6: on a touch screen BildeQuiz rows are left out of the pages and the counts", () => {
  const types = Array.from({ length: 30 }, (_, i) => (i % 3 === 2 ? "BildeQuiz" : i % 3 ? "VanligQuiz" : "AudioQuiz"));
  const pc = catalogPage(types, false);
  pc.page(1);
  assert.strictEqual(pc.count.textContent, "1 - 20", "PC: all 30");
  assert.ok(pc.shown().some((i) => types[i] === "BildeQuiz"));
  const phone = catalogPage(types, true);
  phone.page(1);
  assert.strictEqual(phone.mobileCount.textContent, 20, "phone: 20 AudioQuiz + VanligQuiz");
  assert.strictEqual(phone.count.textContent, "1 - 20");
  assert.ok(phone.shown().every((i) => types[i] !== "BildeQuiz"));
  assert.strictEqual(phone.pager.hidden, true, "20 left = one page");
});

test("p5: a touch screen opening ?type=BildeQuiz sees 'Ingen spørreleker funnet.' instead of an empty table", () => {
  const p = catalogPage(["BildeQuiz", "BildeQuiz"], true);
  p.page(1);
  assert.strictEqual(p.count.textContent, "0");
  assert.strictEqual(p.body.children.filter((c) => c.className === "quiz-empty-touch").length, 1);
  p.page(1);
  assert.strictEqual(p.body.children.filter((c) => c.className === "quiz-empty-touch").length, 1, "only once");
});

test("p6: rows after the 20th are hidden by CSS until the script has paged them (no jump), and every AJAX swap pages again", () => {
  const css = read("assets", "frontend", "css", "sporreleker.css");
  assert.match(css, /table\.quiz-table:not\(\.qc-paged\) tbody tr\.quiz-row:nth-child\(n\+21\),\s*table\.quiz-table tr\.quiz-row\.qc-off\{ display:none; \}/);
  const js = read("assets", "frontend", "js", "sporreleker.js");
  assert.match(js, /bindQuizCatalogLinks\(\);\s*paginateQuizCatalog\(1\);\s*\}/, "after an AJAX sort/filter");
  assert.match(js, /bindQuizCatalogLinks\(\);\s*paginateQuizCatalog\(1\);\s*\n\s*window\.addEventListener\('popstate'/, "on load");
  const html = php("access_harness.php", "render", { vars: { quizzes: [row("AudioQuiz", "a1")], quiz_type: "", sort: "", dir: "desc", access_message: "" } }).html;
  assert.match(html, /<nav class="quiz-pager" id="quizPager" aria-label="Sider" hidden><\/nav>\s*(<!--[\s\S]*?-->\s*)?<div class="quiz-mobile-modal"/, "pager inside the swapped .quiz-catalog");
  assert.match(html, /<span class="quiz-mobile-count">1<\/span>/);
});

// ── p8: Vanlig Quiz full screen on PC ───────────────────────────────────────
const plain = require(path.join(www, "bestefar-plain", "data", "plain.js"));

function fsDoc({ api = true, already = false } = {}) {
  const calls = [];
  const listeners = {};
  const doc = {
    fullscreenElement: already ? {} : null,
    documentElement: api ? { requestFullscreen() { calls.push("fs"); return Promise.reject(new Error("not granted")); } } : {},
    addEventListener(type, fn, opts) { (listeners[type] = listeners[type] || []).push({ fn, once: opts && opts.once }); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter((l) => l.fn !== fn); },
    fire(type, e = {}) { (listeners[type] || []).slice().forEach((l) => { if (l.once) doc.removeEventListener(type, l.fn); l.fn(e); }); },
  };
  return { doc, calls };
}

test("p8: Vanlig Quiz asks for full screen at load and on the first tap, like the AudioQuiz (was: never)", () => {
  assert.strictEqual(typeof plain.autoFullscreen, "function");
  const { doc, calls } = fsDoc();
  plain.autoFullscreen(doc);
  assert.strictEqual(calls.length, 1, "at load");
  doc.fire("click");
  assert.strictEqual(calls.length, 2, "first tap");
  doc.fire("click");
  assert.strictEqual(calls.length, 2, "only the first tap: Esc out of full screen is respected");
});

test("p8: remote control: the first key (not Escape) asks for full screen once", () => {
  const { doc, calls } = fsDoc();
  plain.autoFullscreen(doc);
  doc.fire("keydown", { key: "Escape" });
  assert.strictEqual(calls.length, 1, "Escape does not count");
  doc.fire("keydown", { key: "ArrowRight" });
  assert.strictEqual(calls.length, 2);
  doc.fire("keydown", { key: "ArrowRight" });
  assert.strictEqual(calls.length, 2);
});

test("p8: nothing happens when already full screen or without the API (iPhone Safari), and no error", () => {
  const full = fsDoc({ already: true });
  plain.autoFullscreen(full.doc);
  full.doc.fire("click");
  assert.strictEqual(full.calls.length, 0);
  const none = fsDoc({ api: false });
  assert.doesNotThrow(() => { plain.autoFullscreen(none.doc); none.doc.fire("click"); none.doc.fire("keydown", { key: "Enter" }); });
});

test("p8: the player turns it on by itself; script version bumped so browsers load it", async () => {
  const html = read("bestefar-plain", "index.html");
  const memory = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; };
  const local = memory();
  local.setItem(plain.PREVIEW_KEY, JSON.stringify({ id: "p1", quizName: "Q", screens: [{ page: 1, question: "Q1", answer: "A1" }] }));
  const win = makeWindow(html, { search: "?show=p1&preview=1", localStorage: local, sessionStorage: memory(), fetch: () => Promise.reject(new Error("offline")) });
  const calls = [];
  win.document.documentElement = { requestFullscreen() { calls.push(1); } };
  plain.start(win);
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(calls.length, 1);
  assert.match(html, /plain\.js\?v=20261219/);
  // Scrolled down to START on a small screen: question 1 starts at the top.
  win.document.getElementById("pq-main").scrollTop = 278;
  win.document.getElementById("pq-start").click();
  assert.strictEqual(win.document.getElementById("pq-main").scrollTop, 0);
});

// ── p4: BildeQuiz start screen ──────────────────────────────────────────────
test("p4: BildeQuiz start screen: type and name at the top, the logo at the bottom and smaller", () => {
  const html = read("bestefar-image", "index.html");
  const link = html.slice(html.indexOf('id="quizLink"'), html.indexOf("</a>", html.indexOf('id="quizLink"')));
  assert.match(link, /class="flex flex-col items-center justify-between /, "title block up, logo down");
  assert.ok(link.indexOf("BildeQuiz om:") < link.indexOf('id="quizTitle"') && link.indexOf('id="quizTitle"') < link.indexOf('id="quizLogo"'));
  assert.match(link, /id="quizLogo"[\s\S]*class="w-\[40%\] md:w-\[18%\]"/, "smaller (was 60% / 30%)");
  assert.doesNotMatch(link, /mb-\[53vh\]|pt-\[22vh\]/, "old middle position gone");
  assert.match(link, /height: 100vh; height: 100svh/, "logo never under the phone's browser bar");
  // REGRESSION: same ids the script fills and clicks.
  assert.match(html, /const quizLink = document\.getElementById\("quizLink"\);/);
  assert.match(html, /const quizTitle = document\.getElementById\("quizTitle"\);/);
});

// ── p9: BildeQuiz "Nyttig å vite" keeps the editor's formatting ─────────────
test("p9: BildeQuiz notes keep bold, italic, underline, bullet and numbered lists from the generator editor", () => {
  const html = read("bestefar-image", "data", "screens", "dynamicQuiz.html");
  const rule = (sel) => {
    // The rule whose selector starts a line (so "#notes-content ol" is not the "ul,\n ol" group).
    const m = html.match(new RegExp("(?:\\}|\\*/)\\s*\\n      " + sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " \\{([^}]*)\\}"));
    return m ? m[1] : "";
  };
  assert.match(rule("#notes-content strong,\n      #notes-content b"), /font-weight: 700 !important/);
  assert.match(rule("#notes-content ul"), /list-style: disc outside !important/);
  assert.match(rule("#notes-content ol"), /list-style: decimal outside !important/);
  assert.match(rule("#notes-content li"), /display: list-item !important/);
  assert.match(rule("#notes-content u"), /text-decoration: underline !important/);
  // The catch-all rule no longer forces every tag to normal weight / upright.
  const all = rule("#notes-content *,\n      #notes-content *:not(img):not(a)");
  assert.ok(all.length > 0);
  assert.doesNotMatch(all, /font-weight|font-style/);
  assert.doesNotMatch(rule("#notes-content em,\n      #notes-content i"), /font-weight/, "bold + italic stays bold");
  // REGRESSION: same font, paragraphs normal weight, notes still put in as HTML.
  assert.match(all, /font-family: "Inter", Arial, sans-serif !important/);
  assert.match(rule("#notes-content p"), /font-weight: 400 !important/);
  assert.match(html, /notesContent\.innerHTML =\s*q && q\.notes \? q\.notes/);
});

test("p4+p9: the BildeQuiz player pages are always checked with the server, like the other players (new .htaccess)", () => {
  const file = path.join(www, "bestefar-image", ".htaccess");
  assert.ok(fs.existsSync(file), "bestefar-image/.htaccess");
  const rules = fs.readFileSync(file, "utf8");
  assert.match(rules, /<FilesMatch "\\.\(html\|js\|css\)\$">\s*Header set Cache-Control "no-cache, must-revalidate"/);
  assert.strictEqual(rules.replace(/^#.*\n/gm, ""), fs.readFileSync(path.join(www, "bestefar-plain", ".htaccess"), "utf8").replace(/^#.*\n/gm, ""), "same rule as bestefar-plain");
});
