// `node --test tests/*.test.js` - the Vanlig Quiz player's screens and buttons
// (httpd.www/bestefar-plain), in the AudioQuiz layout the client asked for on 10 Dec 2026
// ("Layout ordinary Quiz.pdf"). The real data/plain.js runs on a small fake DOM built
// from the real index.html (tests/support/fake_dom.js); no browser needed.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { makeWindow } = require("./support/fake_dom.js");

const www = process.env.PLAYERS_ROOT || path.join(__dirname, "..", "httpd.www");
const html = fs.readFileSync(path.join(www, "bestefar-plain", "index.html"), "utf8");
const player = require(path.join(www, "bestefar-plain", "data", "plain.js"));
const memory = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; };
const tick = () => new Promise((r) => setImmediate(r));

// Notes are cleaned with the browser's DOMParser; this stand-in keeps the text.
global.DOMParser = class {
  parseFromString(s) {
    const inner = s.replace(/^<div>|<\/div>$/g, "");
    const box = { innerHTML: inner, textContent: inner.replace(/<[^>]*>/g, ""), querySelectorAll: () => [], querySelector: () => null };
    return { body: { firstChild: box } };
  }
};

const QUIZ = {
  id: "p1",
  quizName: "Fuglene i Norge",
  quizAuthor: "Per Olav Asplund",
  screens: [
    { page: 1, question: "Hva er hovedstaden i Norge?", answer: "Oslo", additionalNotes: "<p>Fra 1814</p>" },
    { page: 3, question: "Hvem skrev «Et dukkehjem»?", answer: "Henrik Ibsen", additionalNotes: "" },
    { page: 17, question: "Hvilket år ble Norge selvstendig?", answer: "1905" },
  ],
};

// Opens the player on the generator Preview copy of `data` (no network): the Preview
// link has &preview=1 (generator src/utils/plainQuiz.js plainPreviewUrl).
async function open(data = QUIZ, opts = {}) {
  const local = memory();
  if (data) local.setItem(player.PREVIEW_KEY, JSON.stringify(data));
  const win = makeWindow(html, {
    search: opts.search === undefined ? "?show=p1&preview=1" : opts.search,
    localStorage: local,
    sessionStorage: memory(),
    fetch: opts.fetch || (() => Promise.reject(new TypeError("offline"))),
  });
  player.start(win);
  await tick();
  const doc = win.document;
  const $ = (id) => doc.getElementById(id);
  return {
    win, doc, $,
    screen: () => ["pq-loading", "pq-title", "pq-question", "pq-list", "pq-end"].filter((id) => $(id).classList.contains("active")),
    title: () => $("pq-top-title").textContent,
    // Presses a key; returns true when the player stopped the browser's own action.
    key: (k, extra = {}) => {
      let stopped = false;
      doc.dispatch("keydown", { key: k, preventDefault() { stopped = true; }, ...extra });
      return stopped;
    },
    cursor: () => $("pq-list-items").children.map((li) => li.children[0].classList.contains("cursor")).indexOf(true),
    swipe: (dx, dy = 0) => {
      $("pq-main").dispatch("touchstart", { touches: [{ clientX: 200, clientY: 300 }] });
      $("pq-main").dispatch("touchend", { changedTouches: [{ clientX: 200 + dx, clientY: 300 + dy }] });
    },
  };
}

test("title screen first (his page 1): 'Vanlig Quiz' bar with ↑ only, quiz name, START; no 'previous' edge yet", async () => {
  const p = await open();
  assert.deepStrictEqual(p.screen(), ["pq-title"]);
  assert.strictEqual(p.title(), "Vanlig Quiz");
  assert.strictEqual(p.$("pq-quiz-name").textContent, "Fuglene i Norge");
  assert.strictEqual(p.$("pq-catalog").hidden, false, "↑ to the quiz list");
  assert.strictEqual(p.$("pq-list-btn").hidden, true, "no list icon on the title screen (his mockup)");
  assert.strictEqual(p.$("pq-prev").hidden, true);
  assert.strictEqual(p.$("pq-next").hidden, false, "right edge = START, as in the AudioQuiz");
  assert.strictEqual(p.doc.title, "Fuglene i Norge - Bestefar.no");
});

test("START opens question 1: '1. Spørsmål', the question, the answer hidden behind 'Trykk her for å se svaret', list icon on", async () => {
  const p = await open();
  p.$("pq-start").click();
  assert.deepStrictEqual(p.screen(), ["pq-question"]);
  assert.strictEqual(p.title(), "1. Spørsmål");
  assert.strictEqual(p.$("pq-question-text").textContent, "Hva er hovedstaden i Norge?");
  assert.strictEqual(p.$("pq-answer-text").hidden, true);
  assert.strictEqual(p.$("pq-answer-hint").hidden, false);
  assert.strictEqual(p.$("pq-answer-box").getAttribute("aria-expanded"), "false");
  assert.strictEqual(p.$("pq-list-btn").hidden, false);
  assert.strictEqual(p.$("pq-prev").hidden, false);
  assert.strictEqual(p.$("pq-next").hidden, false);
});

test("a tap on the black answer box shows 'Oslo'; a second tap hides it; the next question starts hidden again", async () => {
  const p = await open();
  p.$("pq-start").click();
  p.$("pq-answer-box").click();
  assert.strictEqual(p.$("pq-answer-text").hidden, false);
  assert.strictEqual(p.$("pq-answer-text").textContent, "Oslo");
  assert.strictEqual(p.$("pq-answer-hint").hidden, true);
  assert.strictEqual(p.$("pq-answer-box").getAttribute("aria-expanded"), "true");
  p.$("pq-answer-box").click();
  assert.strictEqual(p.$("pq-answer-text").hidden, true);
  p.$("pq-answer-box").click();
  p.$("pq-next").click();
  assert.strictEqual(p.$("pq-answer-text").hidden, true, "never shows the next answer by itself");
  assert.strictEqual(p.$("pq-answer-text").textContent, "Henrik Ibsen");
});

test("numbers are the page numbers, so they match the printed answer sheets (1, 3, 17)", async () => {
  const p = await open();
  p.$("pq-start").click();
  const titles = [p.title()];
  p.$("pq-next").click(); titles.push(p.title());
  p.$("pq-next").click(); titles.push(p.title());
  assert.deepStrictEqual(titles, ["1. Spørsmål", "3. Spørsmål", "17. Spørsmål"]);
});

test("previous / next: the screen edges, the arrow keys (and PageUp/PageDown) and a swipe; back from question 1 = title", async () => {
  const p = await open();
  p.key("ArrowRight");
  assert.strictEqual(p.title(), "1. Spørsmål", "→ on the title = START");
  p.key("PageDown");
  assert.strictEqual(p.title(), "3. Spørsmål");
  p.swipe(-120);
  assert.strictEqual(p.title(), "17. Spørsmål", "swipe left = next");
  p.swipe(120);
  assert.strictEqual(p.title(), "3. Spørsmål", "swipe right = back");
  p.swipe(-30);
  p.swipe(-100, 200);
  assert.strictEqual(p.title(), "3. Spørsmål", "short or mostly vertical swipes do nothing");
  p.$("pq-prev").click();
  p.key("ArrowLeft");
  assert.deepStrictEqual(p.screen(), ["pq-title"]);
  p.key("ArrowLeft");
  assert.deepStrictEqual(p.screen(), ["pq-title"], "nothing before the title screen");
});

test("after the last question: 'Ferdig! Du har nå to valg' - the first question, or the list of all", async () => {
  const p = await open();
  p.$("pq-start").click();
  p.$("pq-next").click(); p.$("pq-next").click(); p.$("pq-next").click();
  assert.deepStrictEqual(p.screen(), ["pq-end"]);
  assert.strictEqual(p.title(), "Vanlig Quiz");
  assert.strictEqual(p.$("pq-list-btn").hidden, true, "the end screen has its own list choice");
  p.$("pq-restart").click();
  assert.strictEqual(p.title(), "1. Spørsmål", "Gå til første spørsmål");
  p.key("ArrowLeft"); p.key("ArrowLeft");
  assert.deepStrictEqual(p.screen(), ["pq-title"]);
  ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight"].forEach(p.key);
  p.$("pq-end-list").click();
  assert.deepStrictEqual(p.screen(), ["pq-list"], "se listen over alle");
  p.$("pq-prev").click();
  assert.deepStrictEqual(p.screen(), ["pq-end"], "back from the list = where it was opened");
  p.$("pq-next").click();
  assert.deepStrictEqual(p.screen(), ["pq-list"], "right edge on the end screen = the list (AudioQuiz)");
});

test("the list: every question with its number, the current one marked; a row opens it; list icon / left edge go back", async () => {
  const p = await open();
  p.$("pq-start").click();
  p.$("pq-next").click();
  p.$("pq-list-btn").click();
  assert.deepStrictEqual(p.screen(), ["pq-list"]);
  assert.strictEqual(p.title(), "Alle spørsmål");
  assert.strictEqual(p.$("pq-next").hidden, true);
  const rows = p.$("pq-list-items").children.map((li) => li.children[0]);
  assert.deepStrictEqual(rows.map((b) => b.textContent), ["1.Hva er hovedstaden i Norge?", "3.Hvem skrev «Et dukkehjem»?", "17.Hvilket år ble Norge selvstendig?"]);
  assert.deepStrictEqual(rows.map((b) => b.className), ["", "current", ""], "no remote frame after a tap");
  p.$("pq-list-btn").click();
  assert.strictEqual(p.title(), "3. Spørsmål", "the list icon again = back");
  p.$("pq-list-btn").click();
  p.$("pq-list-items").children[2].children[0].click();
  assert.strictEqual(p.title(), "17. Spørsmål");
  p.$("pq-list-btn").click();
  p.$("pq-prev").click();
  assert.strictEqual(p.title(), "17. Spørsmål", "the left edge = back");
});

test("Forfatter: 'Forfatter:' + the name under 'Nyttig å vite' when the quiz has one; nothing when it has none", async () => {
  const p = await open();
  p.$("pq-start").click();
  assert.strictEqual(p.$("pq-author").hidden, false);
  assert.strictEqual(p.$("pq-author-name").textContent, "Per Olav Asplund");
  const q = await open({ ...QUIZ, quizAuthor: "  " });
  q.$("pq-start").click();
  assert.strictEqual(q.$("pq-author").hidden, true);
  const old = { ...QUIZ };
  delete old.quizAuthor;
  const r = await open(old);
  assert.strictEqual(r.$("pq-author").hidden, true, "quizzes saved before the field read as empty");
});

test("Nyttig å vite: the button only when the question has notes; slides up, closes with a tap on the top title or Escape; arrows wait while open", async () => {
  const p = await open();
  p.$("pq-start").click();
  assert.strictEqual(p.$("pq-show-notes").hidden, false);
  p.$("pq-show-notes").click();
  assert.ok(p.$("pq-notes").classList.contains("open"));
  assert.strictEqual(p.$("pq-notes-body").innerHTML, "<p>Fra 1814</p>");
  p.key("ArrowRight");
  p.swipe(-150);
  assert.strictEqual(p.title(), "1. Spørsmål", "no page turn behind the notes");
  p.$("pq-top-title").click();
  assert.ok(!p.$("pq-notes").classList.contains("open"), "a tap on '1. Spørsmål' closes");
  p.$("pq-show-notes").click();
  p.key("Escape");
  assert.ok(!p.$("pq-notes").classList.contains("open"), "Escape closes");
  p.$("pq-show-notes").click();
  p.$("pq-next").click();
  assert.ok(!p.$("pq-notes").classList.contains("open"), "a new question closes them");
  assert.strictEqual(p.$("pq-show-notes").hidden, true, "question 3 has no notes: no button");
});

test("↑ goes to the quiz list (the top window) from every screen", async () => {
  const p = await open();
  for (const step of [() => {}, () => p.$("pq-start").click(), () => p.$("pq-list-btn").click()]) {
    step();
    p.win.top.location.href = "";
    p.$("pq-catalog").click();
    assert.strictEqual(p.win.top.location.href, "/home/sporreleker");
  }
});

test("messages: no questions, no show, locked or gone - just the message, no edges or list icon", async () => {
  const empty = await open({ ...QUIZ, screens: [{ page: 1, question: " ", answer: "x" }] });
  assert.strictEqual(empty.$("pq-message").textContent, player.MESSAGES.empty);
  assert.deepStrictEqual(empty.screen(), ["pq-loading"]);
  empty.key("ArrowRight");
  assert.deepStrictEqual(empty.screen(), ["pq-loading"], "keys do nothing");
  for (const p of [empty]) {
    assert.ok(p.$("pq-prev").hidden && p.$("pq-next").hidden && p.$("pq-list-btn").hidden);
  }
  const none = await open(null, { search: "" });
  assert.strictEqual(none.$("pq-message").textContent, player.MESSAGES.no_show);
  const locked = await open(null, { fetch: () => Promise.resolve({ status: 403, ok: false }) });
  assert.strictEqual(locked.$("pq-message").textContent, player.MESSAGES.locked);
  assert.ok(locked.$("pq-prev").hidden && locked.$("pq-next").hidden && locked.$("pq-list-btn").hidden);
});

test("a real show from the play route: name, Forfatter and questions as sent by the backend", async () => {
  let asked;
  const p = await open(null, {
    search: "?show=abc&key=k9",
    fetch: (url) => { asked = url; return Promise.resolve({ status: 200, ok: true, json: async () => ({ quizName: "Fredag", quizAuthor: "Kari", screens: [{ page: 2, question: "Q2", answer: "A2" }] }) }); },
  });
  assert.strictEqual(asked, "https://api.bestefar.no/api/play/plain/abc?key=k9");
  p.$("pq-start").click();
  assert.strictEqual(p.title(), "2. Spørsmål");
  assert.strictEqual(p.$("pq-author-name").textContent, "Kari");
});

// ── Remote control, client 13 Dec 2026: "It should be navigated the same ways as with
// ImageQuiz. The QuizMaster will use remote control - 1. arrow left right for: Previous -
// next 2. Click to show question 3. Arrow down to show 'Nyttig å vite'" ──────────────
test("remote: ← → previous / next, Enter shows and hides the answer (START on the title)", async () => {
  const p = await open();
  assert.ok(p.key("Enter"), "the browser does not also 'click' a focused button");
  assert.strictEqual(p.title(), "1. Spørsmål", "Enter on the title = START");
  p.key("Enter");
  assert.strictEqual(p.$("pq-answer-text").hidden, false, "Enter = the answer");
  assert.strictEqual(p.$("pq-answer-text").textContent, "Oslo");
  p.key("Enter");
  assert.strictEqual(p.$("pq-answer-text").hidden, true, "Enter again hides it");
  p.key("Enter");
  p.key("ArrowRight");
  assert.strictEqual(p.title(), "3. Spørsmål");
  assert.strictEqual(p.$("pq-answer-text").hidden, true, "the next answer starts hidden");
  p.key("ArrowLeft");
  assert.strictEqual(p.title(), "1. Spørsmål");
});

test("remote: ↓ opens 'Nyttig å vite' and closes it again; ↑ ← → scroll the text meanwhile, no page turn", async () => {
  const p = await open();
  p.key("Enter");
  assert.ok(p.key("ArrowDown"), "no page scroll");
  assert.ok(p.$("pq-notes").classList.contains("open"), "↓ opens");
  assert.strictEqual(p.$("pq-notes-body").innerHTML, "<p>Fra 1814</p>");
  p.key("ArrowRight");
  assert.strictEqual(p.$("pq-notes-body").scrollTop, 80, "→ scrolls down");
  p.key("PageDown");
  assert.strictEqual(p.$("pq-notes-body").scrollTop, 160);
  p.key("ArrowUp");
  assert.strictEqual(p.$("pq-notes-body").scrollTop, 80, "↑ scrolls up (ImageQuiz)");
  p.key("ArrowLeft"); p.key("ArrowLeft");
  assert.strictEqual(p.$("pq-notes-body").scrollTop, 0, "never above the top");
  assert.strictEqual(p.title(), "1. Spørsmål", "no page turn while the notes are open");
  assert.strictEqual(p.$("pq-answer-text").hidden, true);
  p.key("Enter");
  assert.strictEqual(p.$("pq-answer-text").hidden, true, "Enter waits too");
  p.key("ArrowDown");
  assert.ok(!p.$("pq-notes").classList.contains("open"), "↓ again closes");
  p.key("ArrowRight");
  assert.strictEqual(p.title(), "3. Spørsmål");
  p.key("ArrowDown");
  assert.ok(!p.$("pq-notes").classList.contains("open"), "question 3 has no notes: ↓ does nothing");
});

test("remote: ↑ opens the list on the question it came from; ↑ ↓ move the frame, Enter opens, Escape goes back", async () => {
  const p = await open();
  p.key("ArrowUp");
  assert.deepStrictEqual(p.screen(), ["pq-title"], "no list from the title screen (his mockup)");
  p.key("Enter"); p.key("ArrowRight");
  p.key("ArrowUp");
  assert.deepStrictEqual(p.screen(), ["pq-list"]);
  assert.strictEqual(p.cursor(), 1, "the frame starts on question 3");
  p.key("ArrowDown");
  assert.strictEqual(p.cursor(), 2);
  p.key("ArrowDown");
  assert.strictEqual(p.cursor(), 2, "stops at the last one");
  p.key("ArrowUp"); p.key("ArrowLeft"); p.key("ArrowUp");
  assert.strictEqual(p.cursor(), 0, "← works like ↑ (ImageQuiz), stops at the first one");
  p.key("ArrowRight");
  assert.strictEqual(p.cursor(), 1, "→ works like ↓");
  p.key("Escape");
  assert.strictEqual(p.title(), "3. Spørsmål", "Escape = back where it was opened");
  p.key("ArrowUp"); p.key("ArrowDown");
  p.key("Enter");
  assert.deepStrictEqual(p.screen(), ["pq-question"]);
  assert.strictEqual(p.title(), "17. Spørsmål", "Enter opens the framed question");
  p.$("pq-list-btn").click();
  assert.strictEqual(p.cursor(), -1, "opened by a tap: no frame");
  p.key("ArrowUp");
  assert.strictEqual(p.cursor(), 1, "the first key shows the frame, one up from question 17");
});

test("remote: the end screen - ↑ the list (frame on the last question), Enter the first question, ← back", async () => {
  const p = await open();
  ["Enter", "ArrowRight", "ArrowRight", "ArrowRight"].forEach((k) => p.key(k));
  assert.deepStrictEqual(p.screen(), ["pq-end"]);
  p.key("ArrowRight");
  assert.deepStrictEqual(p.screen(), ["pq-list"], "→ on the end screen = the list (as before)");
  assert.strictEqual(p.cursor(), 2, "with the frame on the last question");
  p.key("Escape");
  p.key("ArrowUp");
  assert.deepStrictEqual(p.screen(), ["pq-list"]);
  assert.strictEqual(p.cursor(), 2);
  p.key("Escape");
  assert.deepStrictEqual(p.screen(), ["pq-end"]);
  p.key("Enter");
  assert.strictEqual(p.title(), "1. Spørsmål", "Gå til første spørsmål");
  ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowLeft"].forEach((k) => p.key(k));
  assert.strictEqual(p.title(), "17. Spørsmål");
});

test("remote: other keys and browser shortcuts are left to the browser", async () => {
  const p = await open();
  p.key("Enter");
  assert.strictEqual(p.key("ArrowLeft", { altKey: true }), false, "Alt+← = the browser's Back");
  assert.strictEqual(p.key("ArrowRight", { metaKey: true }), false);
  assert.strictEqual(p.key("ArrowDown", { ctrlKey: true }), false);
  assert.strictEqual(p.key("Tab"), false);
  assert.strictEqual(p.key("a"), false);
  assert.strictEqual(p.title(), "1. Spørsmål");
  assert.ok(!p.$("pq-notes").classList.contains("open"));
});

// Client 12 Dec 2026, "Layout typography": the "Nyttig å vite" text was too small on a PC;
// his mockup has it about twice as big.
test("Nyttig å vite text: 34 px on a PC / tablet (was 17), 22 px on a phone", () => {
  const css = (sel, inMedia) => {
    const part = inMedia ? html.slice(html.indexOf("@media (min-width: 700px)")) : html.slice(0, html.indexOf("@media (min-width: 700px)"));
    const m = new RegExp(sel.replace(/[.]/g, "\\.") + " \\{([^}]*)\\}").exec(part);
    return m && /font-size: (\d+)px/.exec(m[1])[1];
  };
  assert.strictEqual(css(".pq-notes-body", false), "22");
  assert.strictEqual(css(".pq-notes-body", true), "34");
});

// Client 13 Dec 2026: "last page ... is not responsive and also text is coming out, it must
// be exact as per design" - the design is the AudioQuiz end page
// (bestefar-audio/data/screens/screen17.html). Measured in Chrome: at 390 x 664 every part
// sits where it sits there; from 280 x 500 to 2560 x 1300 and landscape nothing leaves the page.
test("end page = the AudioQuiz end page: thin yellow bars, no title or ↑; normal bar again elsewhere", async () => {
  const p = await open();
  const view = () => p.$("pq-app").getAttribute("data-view");
  assert.strictEqual(view(), "title");
  ["Enter", "ArrowRight", "ArrowRight", "ArrowRight"].forEach((k) => p.key(k));
  assert.strictEqual(view(), "end");
  p.$("pq-restart").click();
  assert.strictEqual(view(), "question");
  p.key("ArrowUp");
  assert.strictEqual(view(), "list");
  const css = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
  assert.match(css, /\.pq-app\[data-view="end"\] \.pq-top \{ min-height: 0; height: calc\(26px \+ env\(safe-area-inset-top, 0px\)\); padding: 0; \}/, "thin top bar (26 px, as drawn there)");
  assert.match(css, /\.pq-app\[data-view="end"\] \.pq-top > \* \{ display: none; \}/, "no 'Vanlig Quiz', no ↑, no list icon");
  assert.match(css, /\.pq-app\[data-view="end"\] \.pq-bottom \{ height: calc\(26px \+ env\(safe-area-inset-bottom, 0px\)\); \}/);
});

test("end page sizes: the design's 390 x 664 sizes times one unit that fits width and height, never a scrollbar", () => {
  const css = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
  const end = css.slice(css.indexOf("/* End: exactly the AudioQuiz end page"), css.indexOf(".pq-message {"));
  assert.ok(end.length > 500, "the end page rules");
  assert.match(end, /--s: min\(calc\(min\(100vw, 900px\) \/ 390\), calc\(\(100vh - var\(--bars\)\) \/ 612\)\);/, "width / 390 or height between the bars / 612, the smaller");
  assert.match(end, /@supports \(height: 100svh\) \{\s*#pq-end \{ --s: min\(calc\(min\(100vw, 900px\) \/ 390\), calc\(\(100svh - var\(--bars\)\) \/ 612\)\); \}/, "phones: the visible height");
  assert.match(end, /#pq-end \{[^}]*overflow: hidden;/, "it fits, so no scrolling");
  const sizes = {
    "Ferdig! / Du har nå to valg (text-4xl)": /\.pq-end-head p \{[^}]*font-size: calc\(36 \* var\(--s\)\); line-height: calc\(40 \* var\(--s\)\);/,
    "Gå til første spørsmål, Eller (text-3xl)": /\.pq-end-choice \{[^}]*font-size: calc\(30 \* var\(--s\)\); line-height: calc\(36 \* var\(--s\)\);/,
    "my-7 around the first choice": /#pq-restart \{ margin: calc\(28 \* var\(--s\)\) 0; \}/,
    "Bestefar.no: full width minus 5% each side": /\.pq-end-choice \.logo \{ width: calc\(351 \* var\(--s\)\); height: auto; \}/,
    "hand w-[35%], rotate-12": /\.pq-end-choice \.hand \{ width: calc\(136\.5 \* var\(--s\)\); height: auto; transform: rotate\(12deg\); \}/,
    "small hand w-[25%]": /\.pq-end-choice \.hand\.small \{ width: calc\(97\.5 \* var\(--s\)\); \}/,
  };
  for (const [what, re] of Object.entries(sizes)) assert.match(end, re, what);
  assert.ok(!/font-size: \d+px|max-width: \d+px|overflow-y: auto/.test(end), "no fixed sizes that can spill out");
});

// Client 16 Dec 2026, "Correction 2.pdf": the black strip with the blue ↓ "takes too much of
// the Top space"; his solution: the notes right under the top bar, and "Click here for exit!"
// on the top title ("3. Spørsmål").
test("Correction 2: no black strip or blue ↓ in 'Nyttig å vite'; a tap on the top title closes it", async () => {
  assert.ok(!/pq-notes-head|pq-notes-close|&#x2193;/.test(html), "no strip, no ↓ button");
  const notes = html.slice(html.indexOf('<div class="pq-notes"'), html.indexOf("</main>"));
  assert.match(notes, /^<div class="pq-notes" id="pq-notes"[^>]*>\s*<div class="pq-notes-body" id="pq-notes-body"><\/div>\s*<\/div>/, "only the text, right under the top bar");
  assert.match(html, /\.pq-app\.pq-notes-open \.pq-top-title \{ cursor: pointer; \}/);
  const p = await open();
  p.key("Enter");
  p.$("pq-top-title").click();
  assert.deepStrictEqual(p.screen(), ["pq-question"], "a tap on the title does nothing while the notes are closed");
  assert.strictEqual(p.$("pq-app").classList.contains("pq-notes-open"), false);
  p.$("pq-show-notes").click();
  assert.ok(p.$("pq-notes").classList.contains("open"));
  assert.strictEqual(p.$("pq-app").classList.contains("pq-notes-open"), true, "the title shows a hand pointer");
  assert.strictEqual(p.$("pq-top-title").getAttribute("title"), "Lukk");
  assert.strictEqual(p.title(), "1. Spørsmål", "the bar keeps the question number");
  p.$("pq-top-title").click();
  assert.ok(!p.$("pq-notes").classList.contains("open"), "Click here for exit!");
  assert.strictEqual(p.$("pq-app").classList.contains("pq-notes-open"), false);
  assert.strictEqual(p.$("pq-top-title").getAttribute("title"), "");
  assert.deepStrictEqual(p.screen(), ["pq-question"]);
  assert.strictEqual(p.title(), "1. Spørsmål", "same question");
  p.key("ArrowDown");
  p.key("ArrowRight");
  assert.ok(p.$("pq-notes").classList.contains("open"), "→ only scrolls while open");
  p.key("ArrowDown");
  assert.ok(!p.$("pq-notes").classList.contains("open"), "the remote's ↓ still closes it");
  p.key("ArrowDown");
  p.$("pq-next").click();
  assert.strictEqual(p.$("pq-app").classList.contains("pq-notes-open"), false, "a new question closes them");
});
