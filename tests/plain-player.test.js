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

// Opens the player on the generator Preview copy of `data` (no network).
async function open(data = QUIZ, opts = {}) {
  const local = memory();
  if (data) local.setItem(player.PREVIEW_KEY, JSON.stringify(data));
  const win = makeWindow(html, {
    search: opts.search === undefined ? "?show=p1" : opts.search,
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
    key: (k) => doc.dispatch("keydown", { key: k }),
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
  assert.deepStrictEqual(rows.map((b) => b.className), ["", "current", ""]);
  p.$("pq-list-btn").click();
  assert.strictEqual(p.title(), "3. Spørsmål", "the list icon again = back");
  p.$("pq-list-btn").click();
  p.$("pq-list-items").children[2].children[0].click();
  assert.strictEqual(p.title(), "17. Spørsmål");
  p.$("pq-list-btn").click();
  p.key("ArrowRight");
  assert.deepStrictEqual(p.screen(), ["pq-list"], "→ does nothing in the list");
  p.key("ArrowLeft");
  assert.strictEqual(p.title(), "17. Spørsmål");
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

test("Nyttig å vite: the button only when the question has notes; slides up, closes with ↓ or Escape; arrows wait while open", async () => {
  const p = await open();
  p.$("pq-start").click();
  assert.strictEqual(p.$("pq-show-notes").hidden, false);
  p.$("pq-show-notes").click();
  assert.ok(p.$("pq-notes").classList.contains("open"));
  assert.strictEqual(p.$("pq-notes-body").innerHTML, "<p>Fra 1814</p>");
  p.key("ArrowRight");
  p.swipe(-150);
  assert.strictEqual(p.title(), "1. Spørsmål", "no page turn behind the notes");
  p.$("pq-notes-close").click();
  assert.ok(!p.$("pq-notes").classList.contains("open"), "↓ closes");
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
