// `node --test tests/*.test.js` - Per Olav's e-mail "Comments, etc" (28 Dec 2026):
// 1. "is it possible to have the print out sheets up in full screen (on phone and laptop) when
//    clicking on «Skriv ut»? ... to be able to read them before printing" -> openQuizPdf() in
//    sporreleker.js: PC = a full-screen viewer on the page (#quizPdfViewer) with Skriv ut + Lukk;
//    phones and iPad = the device's own full-screen PDF viewer.
// 2. "let ImageMusic be an option (in the PC catalog only)" -> Access_model::CATALOG_TYPES.
// The script runs in node's vm on a small fake page; the PHP through the test harnesses.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");

const www = process.env.PLAYERS_ROOT || path.join(__dirname, "..", "httpd.www");
const app = process.env.APP_ROOT || path.join(www, "application");
const read = (...p) => fs.readFileSync(path.join(www, ...p), "utf8");
const php = (harness, action, scenario) =>
  JSON.parse(execFileSync("php", [path.join(__dirname, "support", harness), app, action], { input: JSON.stringify(scenario), encoding: "utf8" }));

const PC = { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131", platform: "Win32", maxTouchPoints: 0 };
const MAC = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605", platform: "MacIntel", maxTouchPoints: 0 };
const IPHONE = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) Safari/604.1", platform: "iPhone", maxTouchPoints: 5 };
const IPAD = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605", platform: "MacIntel", maxTouchPoints: 5 };

// The viewer part of the real sporreleker.js (from its first line to the end of the file).
function page(nav, { withViewer = true, openReturns = {} } = {}) {
  const js = read("assets", "frontend", "js", "sporreleker.js");
  const start = js.indexOf('// "Skriv ut" shows the print-out first');
  assert.ok(start > 0, "the viewer code is there");
  const cls = () => {
    const set = new Set();
    return { set, add: (...c) => c.forEach((x) => set.add(x)), remove: (...c) => c.forEach((x) => set.delete(x)), contains: (c) => set.has(c) };
  };
  const calls = { open: [], fetch: [], print: 0, focus: 0, revoked: [], exitFullscreen: 0, requestFullscreen: 0 };
  const title = { textContent: "" }, errorLink = { href: "" };
  const frame = { src: "about:blank", contentWindow: { focus: () => calls.focus++, print: () => calls.print++ } };
  const viewer = {
    classList: cls(),
    querySelector: (s) => ({ ".quiz-pdf-title": title, ".quiz-pdf-error a": errorLink, ".quiz-pdf-frame": frame })[s],
    requestFullscreen: () => { calls.requestFullscreen++; document.fullscreenElement = viewer; return Promise.resolve(); },
  };
  const listeners = {};
  const document = {
    fullscreenElement: null,
    documentElement: { classList: cls() },
    getElementById: (id) => (id === "quizPdfViewer" && withViewer ? viewer : null),
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
    exitFullscreen: () => { calls.exitFullscreen++; document.fullscreenElement = null; return Promise.resolve(); },
  };
  let pending = [];
  const fetch = (url) => {
    calls.fetch.push(url);
    return new Promise((ok, fail) => pending.push({ ok, fail }));
  };
  let n = 0;
  const window = { open: (url, target) => { calls.open.push([url, target]); return "open" in openReturns ? openReturns.open : {}; }, location: { href: "https://bestefar.no/home/sporreleker" } };
  const sb = {
    document, window, navigator: nav, fetch,
    Blob: class { constructor(parts, o) { this.type = o.type; } },
    URL: { createObjectURL: () => `blob:https://bestefar.no/${++n}`, revokeObjectURL: (u) => calls.revoked.push(u) },
  };
  vm.createContext(sb);
  vm.runInContext(js.slice(start) + "\nthis.openQuizPdf = openQuizPdf;", sb);
  const fire = (type, ev) => (listeners[type] || []).forEach((fn) => fn(ev));
  const el = (sel, parent) => ({ closest: (s) => (s === sel ? el.self(sel, parent) : parent ? parent.closest(s) : null) });
  el.self = (sel, parent) => ({ sel, closest: (s) => (s === sel ? el.self(sel, parent) : parent ? parent.closest(s) : null) });
  // a click on the PDF icon's <img> inside <a class="quiz-pdf"> inside a quiz row
  const clickIcon = (href, name = "Elvis Presley", id = "q1") => {
    const row = { dataset: { id, name }, closest: (s) => (s === ".quiz-row" ? row : null) };
    const a = { href, closest: (s) => (s === "a.quiz-pdf" ? a : s === ".quiz-row" ? row : null) };
    const img = { closest: (s) => a.closest(s) };
    const ev = { target: img, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    fire("click", ev);
    return ev;
  };
  const clickButton = (cls2) => fire("click", { target: { closest: (s) => (s === cls2 ? {} : null) }, preventDefault() {}, stopPropagation() {} });
  const answer = async (blobType = "application/pdf") => { pending.shift().ok({ ok: true, blob: async () => ({ type: blobType }) }); await new Promise((r) => setImmediate(r)); };
  const fail = async (status = 500) => { pending.shift().ok({ ok: false, status }); await new Promise((r) => setImmediate(r)); };
  return { sb, calls, viewer, frame, title, errorLink, document, window, fire, clickIcon, clickButton, answer, fail, pending: () => pending };
}
const isOpen = (p) => p.viewer.classList.contains("open");

const URL1 = "https://bestefar.no/home/open_quiz/audio/q1?pdf=1";

test("PC: one click on the PDF icon shows the print-out full screen, to read before printing", async () => {
  for (const nav of [PC, MAC]) {
    const p = page(nav);
    const ev = p.clickIcon(URL1);
    assert.ok(ev.prevented && ev.stopped, "no new tab");
    assert.ok(isOpen(p) && p.viewer.classList.contains("loading"), "opens at once with 'Henter utskriften'");
    assert.strictEqual(p.calls.requestFullscreen, 1, "full screen, asked inside the click");
    assert.strictEqual(p.title.textContent, "Elvis Presley");
    assert.deepStrictEqual(p.calls.fetch, [URL1], "the same (access-checked) link as before");
    assert.ok(p.document.documentElement.classList.contains("quiz-pdf-open"), "page behind does not scroll");
    await p.answer();
    assert.strictEqual(p.frame.src, "blob:https://bestefar.no/1#view=FitH");
    assert.ok(!p.viewer.classList.contains("loading"));
    assert.deepStrictEqual(p.calls.open, [], "nothing opened in a new tab");
  }
});

test("PC: 'Skriv ut' in the viewer opens the browser's print dialog for the PDF; 'Lukk' closes everything", async () => {
  const p = page(PC);
  p.clickIcon(URL1);
  await p.answer();
  p.clickButton(".quiz-pdf-print");
  assert.strictEqual(p.calls.print, 1);
  assert.strictEqual(p.calls.focus, 1);
  p.clickButton(".quiz-pdf-close");
  assert.ok(!isOpen(p));
  assert.strictEqual(p.frame.src, "about:blank");
  assert.strictEqual(p.calls.exitFullscreen, 1);
  assert.deepStrictEqual(p.calls.revoked, ["blob:https://bestefar.no/1"], "memory freed");
  assert.ok(!p.document.documentElement.classList.contains("quiz-pdf-open"));
});

test("PC: 'Skriv ut' before the PDF has arrived does nothing (no empty print)", () => {
  const p = page(PC);
  p.clickIcon(URL1);
  p.clickButton(".quiz-pdf-print");
  assert.strictEqual(p.calls.print, 0);
});

test("PC: Esc, or leaving full screen with the browser's own button, closes the viewer", async () => {
  const p = page(PC);
  p.clickIcon(URL1);
  await p.answer();
  p.fire("keydown", { key: "Escape" });
  assert.ok(!isOpen(p));
  const q = page(PC);
  q.clickIcon(URL1);
  await new Promise((r) => setImmediate(r));
  q.fire("fullscreenchange", {}); // entering: still open
  assert.ok(isOpen(q));
  q.document.fullscreenElement = null;
  q.fire("fullscreenchange", {});
  assert.ok(!isOpen(q));
  q.fire("keydown", { key: "Escape" }); // closed already: nothing breaks
});

test("PC: closed (or another quiz opened) before the PDF arrives -> the late PDF is not shown", async () => {
  const p = page(PC);
  p.clickIcon(URL1);
  p.clickButton(".quiz-pdf-close");
  await p.answer();
  assert.ok(!isOpen(p));
  assert.strictEqual(p.frame.src, "about:blank");
  const q = page(PC);
  q.clickIcon(URL1, "Først");
  q.clickIcon("https://bestefar.no/home/open_quiz/image/i1?pdf=1", "Andre", "i1");
  await q.answer(); // the first one arrives late
  assert.strictEqual(q.frame.src, "about:blank");
  await q.answer();
  assert.strictEqual(q.title.textContent, "Andre");
  assert.strictEqual(q.frame.src, "blob:https://bestefar.no/1#view=FitH", "the late one never made a blob (nothing to free)");
});

test("PC: the PDF cannot be fetched (e.g. 403 when the access ran out) -> a message with a link to open it", async () => {
  const p = page(PC);
  p.clickIcon(URL1);
  await p.fail(403);
  assert.ok(isOpen(p) && p.viewer.classList.contains("failed"));
  assert.strictEqual(p.errorLink.href, URL1);
  assert.strictEqual(p.frame.src, "about:blank");
});

test("phones and iPad: one click opens the PDF in the device's own full-screen viewer (inside the click)", () => {
  for (const nav of [IPHONE, IPAD, { ...PC, userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile" }]) {
    const p = page(nav);
    const ev = p.clickIcon(URL1);
    assert.ok(ev.prevented);
    assert.deepStrictEqual(p.calls.open, [[URL1, "_blank"]], nav.platform);
    assert.ok(!isOpen(p), "no viewer on the page");
    assert.deepStrictEqual(p.calls.fetch, [], "opened directly, not after a download");
  }
});

test("phones: a blocked new tab -> the PDF opens in the same tab instead of nothing happening", () => {
  const p = page(IPHONE, { openReturns: { open: null } });
  p.clickIcon(URL1);
  assert.strictEqual(p.window.location.href, URL1);
});

test("the phone popup's 'Skriv ut' uses the same viewer (no more straight-to-printer)", () => {
  const js = read("assets", "frontend", "js", "sporreleker.js");
  assert.match(js, /printBtn\.onclick = pdfPath \? function\(\)\{\s*openQuizPdf\(row\.dataset\.pdfUrl \|\| quizPdfUrl\(row\.dataset\.category, quizId\), row\.dataset\.name\);/);
  assert.doesNotMatch(js, /printQuizPdf|navigator\.share/, "the old direct print flow is gone");
});

test("REGRESSION: clicks elsewhere are left alone (rows, links, the info button)", () => {
  const p = page(PC);
  const ev = { target: { closest: () => null }, preventDefault() { this.prevented = true; } };
  p.fire("click", ev);
  assert.ok(!ev.prevented);
  assert.ok(!isOpen(p));
  const noTarget = { target: null, preventDefault() { this.prevented = true; } };
  p.fire("click", noTarget);
  assert.ok(!noTarget.prevented);
});

test("the viewer on the quiz list page: title, Skriv ut, Lukk, wait + error text, the PDF frame; full screen above the header", () => {
  const html = php("access_harness.php", "render", { vars: { quizzes: [], quiz_type: "", sort: "", dir: "desc", access_message: "" } }).html;
  const viewer = html.match(/<div class="quiz-pdf-viewer" id="quizPdfViewer" role="dialog" aria-modal="true" aria-label="Utskrift">[\s\S]*?<\/iframe>\s*<\/div>/);
  assert.ok(viewer, "viewer markup");
  for (const part of [/class="quiz-pdf-title"/, /<button type="button" class="quiz-pdf-print">Skriv ut<\/button>/, /<button type="button" class="quiz-pdf-close" aria-label="Lukk">Lukk &times;<\/button>/, /Henter utskriften/, /Kunne ikke vise utskriften\. <a href="#" target="_blank" rel="noopener">/, /<iframe class="quiz-pdf-frame" title="Utskrift" src="about:blank"><\/iframe>/]) {
    assert.match(viewer[0], part);
  }
  const css = read("assets", "frontend", "css", "sporreleker.css");
  const rule = css.match(/\.quiz-pdf-viewer\{([^}]*)\}/)[1];
  assert.match(rule, /display:none; position:fixed; inset:0;/);
  assert.ok(Number(rule.match(/z-index:(\d+)/)[1]) > 9999, "above the menu bar (z 9999)");
  assert.match(css, /\.quiz-pdf-viewer\.open\{ display:flex; \}/);
  assert.match(css, /\.quiz-pdf-viewer\.loading \.quiz-pdf-print, \.quiz-pdf-viewer\.failed \.quiz-pdf-print\{ visibility:hidden; \}/);
});

// ── 2. BilderMusikk on the PC list only ──────────────────────────────────────
const row = (quiz_type, external_id) => ({ quiz_type, external_id, name: quiz_type + " " + external_id, question_count: 16, date: "2026-12-01", info: "" });

test("BilderMusikk is on the PC list: fetched, in the Kategorier menu, its rows shown with Start + PDF", () => {
  const out = php("controller_harness.php", "sporreleker", { get: {} });
  assert.deepStrictEqual(out.catalog_args[0], ["AudioQuiz", "VanligQuiz", "BildeQuiz", "BilderMusikk", "Kryssord"], "Kryssord added 30 Dec");
  assert.deepStrictEqual(php("controller_harness.php", "sporreleker", { get: { type: "BilderMusikk" } }).catalog_args, ["BilderMusikk", "date", "desc"], "its own filter works");
  const html = php("access_harness.php", "render", { vars: { quizzes: [row("BilderMusikk", "m1")], quiz_type: "", sort: "", dir: "desc", access_message: "" } }).html;
  assert.match(html, /type=BilderMusikk" class="[^"]*"[^>]*>BilderMusikk<\/a>/);
  assert.match(html, /<tr class="quiz-row"[^>]*data-category="BilderMusikk"/);
  assert.match(html, /href="https:\/\/api\.bestefar\.no\/api\/image-music\/pdf\/m1"/);
  assert.match(html, /href="https:\/\/bestefar\.no\/bestefar-imagemusic\/index\.html\?show=m1"/);
});

test("...but not on phones and iPad: its rows and menu link are marked for touch screens", () => {
  const out = php("controller_harness.php", "sporreleker", { get: {} });
  assert.deepStrictEqual(out.touch_types, ["AudioQuiz", "VanligQuiz", "BildeQuiz", "Kryssord"], "Kryssord added 30 Dec");
  const html = php("access_harness.php", "render", { vars: { quizzes: [row("BilderMusikk", "m1"), row("BildeQuiz", "i1"), row("AudioQuiz", "a1")], quiz_type: "", sort: "", dir: "desc", access_message: "" } }).html;
  assert.match(html, /<tr class="quiz-row"[^>]*data-category="BilderMusikk"[^>]*data-touch-hidden="1"/);
  assert.match(html, /type=BilderMusikk" class="[^"]*" data-touch-hidden="1">/);
  assert.doesNotMatch(html, /data-category="(BildeQuiz|AudioQuiz)"[^>]*data-touch-hidden/);
});

// Changed 30 Dec 2026: Kryssord has its own player now and is on every list (client 28 Dec:
// "an option in all catalogs"), see tests/kryssord-catalog.test.js.
test("Kryssord (held back here on 28 Dec) is on the list since 30 Dec: ?type=Kryssord = the crosswords", () => {
  const out = php("controller_harness.php", "sporreleker", { get: { type: "Kryssord" } });
  assert.deepStrictEqual(out.catalog_args[0], "Kryssord");
  assert.strictEqual(out.quiz_type, "Kryssord");
});
