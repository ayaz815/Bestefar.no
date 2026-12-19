// Vanlig Quiz (PlainQuiz) player, client 3 Dec 2026; AudioQuiz layout 10 Dec 2026;
// remote-control keys as in the ImageQuiz 13 Dec 2026.
//   index.html?show=<id>[&key=<play key>]       quiz list, Share link
//   index.html?show=<id>&preview=1              the generator's Preview
// The show comes from the backend's key-checked read route (/api/play/plain/<id>).
// Only the generator's Preview (&preview=1) reads the copy it left in localStorage
// "pq_preview_json" (same site, same id): a copy left by an old Preview must never
// replace the saved quiz (client 13 Dec: "only 3 questions on PC"). Questions are
// numbered by their page in the generator, so the numbers match the printed answer
// sheets (1-32).
(function (root) {
  "use strict";

  var PLAY_API = "https://api.bestefar.no/api/play/plain/";
  var PREVIEW_KEY = "pq_preview_json";
  var CATALOG_URL = "/home/sporreleker";

  // Play key from bestefar.no's Start button (access control, valid 12 h). Saved for
  // this tab, so a reload without ?key= still opens the show. "" when the switch is off.
  function playKey(search, storage, showId) {
    var storageKey = "pq_play_key:" + showId;
    var key = new URLSearchParams(search || "").get("key") || "";
    try {
      if (key) storage.setItem(storageKey, key);
      else key = storage.getItem(storageKey) || "";
    } catch (e) {}
    return key;
  }

  // The show's questions in page order; pages without a question are skipped.
  function questionsFrom(data) {
    var screens = (data && (data.screens || data.quizForms)) || [];
    return screens
      .filter(function (s) { return s && String(s.question || "").trim(); })
      .map(function (s) {
        return {
          n: parseInt(s.page, 10) || 0,
          question: String(s.question).trim(),
          answer: String(s.answer || "").trim(),
          notes: String(s.additionalNotes || ""),
        };
      })
      .filter(function (q) { return q.n >= 1 && q.n <= 32; })
      .sort(function (a, b) { return a.n - b.n; });
  }

  // QuizMaster notes are HTML from the generator's editor. Keep the formatting,
  // drop anything that could run code. Returns "" when there is no real text or image.
  function cleanNotes(html, doc) {
    if (!html || !String(html).trim()) return "";
    var parsed = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html");
    var box = parsed.body.firstChild;
    var bad = box.querySelectorAll("script,style,iframe,object,embed,form,input,button,link,meta,base,svg,math");
    for (var i = 0; i < bad.length; i++) bad[i].parentNode.removeChild(bad[i]);
    var all = box.querySelectorAll("*");
    for (var j = 0; j < all.length; j++) {
      var el = all[j];
      for (var k = el.attributes.length - 1; k >= 0; k--) {
        var name = el.attributes[k].name.toLowerCase();
        var value = el.attributes[k].value;
        var isUrl = name === "href" || name === "src" || name === "xlink:href" || name === "action" || name === "formaction";
        if (name.indexOf("on") === 0 || (isUrl && !/^(https?:|mailto:|data:image\/)/i.test(value.trim()))) {
          el.removeAttribute(el.attributes[k].name);
        }
      }
      if (el.tagName === "A") { el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener"); }
    }
    var hasContent = box.textContent.trim() || box.querySelector("img");
    return hasContent ? box.innerHTML : "";
  }

  function previewShow(storage, showId) {
    try {
      var data = JSON.parse(storage.getItem(PREVIEW_KEY) || "null");
      return data && String(data.id) === String(showId) ? data : null;
    } catch (e) {
      return null;
    }
  }

  // Resolves to { quizName, quizInfo, quizAuthor, questions }; rejects with an Error whose .code
  // is "no_show", "locked", "not_found" or "network".
  function loadQuiz(opts) {
    var showId = opts.showId;
    var fail = function (code) { var e = new Error(code); e.code = code; return e; };
    if (!showId) return Promise.reject(fail("no_show"));
    var toQuiz = function (data) {
      return {
        quizName: String(data.quizName || "").trim(),
        quizInfo: String(data.quizInfo || "").trim(),
        quizAuthor: String(data.quizAuthor || "").trim(), // "Forfatter" under the answer
        questions: questionsFrom(data),
      };
    };
    var wantsPreview = new URLSearchParams(opts.search || "").get("preview") === "1";
    var preview = wantsPreview ? previewShow(opts.localStorage, showId) : null;
    if (preview) return Promise.resolve(toQuiz(preview));
    var key = playKey(opts.search, opts.sessionStorage, showId);
    var url = PLAY_API + encodeURIComponent(showId) + (key ? "?key=" + encodeURIComponent(key) : "");
    return opts.fetch(url).then(
      function (r) {
        if (r.status === 401 || r.status === 403) throw fail("locked");
        if (r.status === 404 || r.status === 400) throw fail("not_found");
        if (!r.ok) throw fail("network");
        return r.json().then(toQuiz);
      },
      function () { throw fail("network"); }
    );
  }

  var MESSAGES = {
    no_show: "Fant ingen quiz. Åpne quizen fra quiz-listen på bestefar.no.",
    locked: "Denne quizen er låst, eller lenken er for gammel. Åpne den på nytt fra quiz-listen på bestefar.no.",
    not_found: "Fant ikke denne quizen.",
    network: "Kunne ikke laste quizen. Sjekk nettet og prøv igjen.",
    empty: "Denne quizen har ingen spørsmål ennå.",
  };

  // Top bar title per screen (the AudioQuiz shows "1. Melodi"; here "1. Spørsmål").
  function topTitle(view, q) {
    if (view === "question" && q) return q.n + ". Spørsmål";
    if (view === "list") return "Alle spørsmål";
    return "Vanlig Quiz";
  }

  // Long question/answer: the text gets smaller (down to 14 px) so the box keeps its
  // size, like the AudioQuiz (#aq-fit-text); anything still too long scrolls.
  function fitText(el, box) {
    if (!el || !box) return;
    var css = el.ownerDocument.defaultView.getComputedStyle.bind(el.ownerDocument.defaultView);
    el.style.fontSize = "";
    el.style.overflowY = "";
    var b = css(box);
    var room = box.clientHeight - parseFloat(b.paddingTop) - parseFloat(b.paddingBottom);
    var size = parseFloat(css(el).fontSize) || 24;
    while (size > 14 && el.scrollHeight > room) {
      size -= 1;
      el.style.fontSize = size + "px";
    }
    if (el.scrollHeight > room) el.style.overflowY = "auto";
  }

  // Full screen like the AudioQuiz and BildeQuiz players (client 19 Dec 2026: "It does
  // not start in full screen on PC"). Asked for at load (works when the browser allows
  // it) and on the first tap or key press. Escape is not a key the browser accepts for
  // this, so it does not use up the key try. Esc / F11 leave full screen as usual, and it
  // is not asked for again. iPhone Safari has no full screen for pages: nothing happens.
  function autoFullscreen(doc) {
    function tryFs() {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) return;
      var el = doc.documentElement;
      var request = el && (el.requestFullscreen || el.webkitRequestFullscreen);
      if (!request) return;
      try {
        var result = request.call(el);
        if (result && result.catch) result.catch(function () {});
      } catch (e) {}
    }
    function onKey(e) {
      if (e.key === "Escape") return;
      doc.removeEventListener("keydown", onKey);
      tryFs();
    }
    doc.addEventListener("click", tryFs, { once: true });
    doc.addEventListener("keydown", onKey);
    tryFs();
  }

  // ── The page ────────────────────────────────────────────────────────────────
  function start(win) {
    var doc = win.document;
    autoFullscreen(doc);
    var $ = function (id) { return doc.getElementById(id); };
    var quiz = null;
    var index = -1; // -1 title, 0..n-1 questions, n end
    var view = "loading";
    var cursor = 0; // the row the remote points at in the list
    var rows = [];

    function show(name) {
      view = name;
      $("pq-app").setAttribute("data-view", name); // the end page has thin bars (index.html)
      ["pq-loading", "pq-title", "pq-question", "pq-list", "pq-end"].forEach(function (id) {
        $(id).classList.toggle("active", id === "pq-" + name);
      });
      $("pq-list").scrollTop = 0;
      $("pq-end").scrollTop = 0;
      $("pq-main").scrollTop = 0; // a title screen scrolled down to START must not leave question 1 scrolled
    }

    function goCatalog(e) {
      if (e) e.preventDefault();
      try { win.top.location.href = CATALOG_URL; } catch (err) { win.location.href = CATALOG_URL; }
    }

    // The edges of the screen step back / forward (AudioQuiz): none before the title,
    // the end screen's "next" is the list of all questions.
    // The list icon top right: on the questions and the list only (the title screen in
    // his mockup has just ↑; the end screen has its own "se listen over alle").
    function sideZones() {
      $("pq-prev").hidden = !quiz || (view !== "list" && index < 0);
      $("pq-next").hidden = !quiz || view === "list";
      $("pq-list-btn").hidden = !quiz || (view !== "question" && view !== "list");
    }

    function setAnswer(open) {
      $("pq-answer-text").hidden = !open;
      $("pq-answer-hint").hidden = open;
      $("pq-answer-box").setAttribute("aria-expanded", open ? "true" : "false");
      if (open) fitText($("pq-answer-text"), $("pq-answer-box"));
    }

    function render() {
      var n = quiz.questions.length;
      closeNotes();
      if (index < 0) {
        show("title");
      } else if (index >= n) {
        show("end");
      } else {
        var q = quiz.questions[index];
        $("pq-question-text").textContent = q.question;
        $("pq-answer-text").textContent = q.answer || "-";
        q.cleanNotes = q.cleanNotes === undefined ? cleanNotes(q.notes, doc) : q.cleanNotes;
        $("pq-show-notes").hidden = !q.cleanNotes;
        show("question");
        setAnswer(false);
        fitText($("pq-question-text"), $("pq-question-box"));
      }
      $("pq-top-title").textContent = topTitle(view, quiz.questions[index]);
      sideZones();
    }

    function go(i) {
      if (!quiz) return;
      index = Math.max(-1, Math.min(quiz.questions.length, i));
      render();
    }

    function next() {
      if (!quiz) return;
      if (view === "list") return;
      if (index >= quiz.questions.length) return openList();
      go(index + 1);
    }
    function prev() {
      if (!quiz) return;
      if (view === "list") return render(); // back to where the list was opened from
      if (index >= 0) go(index - 1);
    }

    function openList() {
      if (!quiz) return;
      if (view === "list") return render();
      closeNotes();
      var ul = $("pq-list-items");
      ul.textContent = "";
      rows = [];
      quiz.questions.forEach(function (q, i) {
        var li = doc.createElement("li");
        var b = doc.createElement("button");
        b.type = "button";
        if (i === index) b.className = "current";
        var num = doc.createElement("span");
        num.className = "n";
        num.textContent = q.n + ".";
        var text = doc.createElement("span");
        text.textContent = q.question;
        b.appendChild(num);
        b.appendChild(text);
        b.addEventListener("click", function () { go(i); });
        li.appendChild(b);
        ul.appendChild(li);
        rows.push(b);
      });
      show("list");
      $("pq-top-title").textContent = topTitle("list");
      sideZones();
      setCursor(index, false); // starts on the question it was opened from
    }

    // The remote's ↑ ↓ move a frame over the list rows (ImageQuiz drawer); Enter opens.
    // The frame shows only once a key is used (a tap on a phone needs none).
    function setCursor(i, frame) {
      cursor = Math.max(0, Math.min(rows.length - 1, i));
      rows.forEach(function (b, j) { b.classList.toggle("cursor", frame && j === cursor); });
      if (frame && rows[cursor].scrollIntoView) rows[cursor].scrollIntoView({ block: "nearest" });
    }

    function openNotes() {
      var q = quiz && quiz.questions[index];
      if (view !== "question" || !q || !q.cleanNotes) return;
      $("pq-notes-body").innerHTML = q.cleanNotes;
      $("pq-notes-body").scrollTop = 0;
      $("pq-notes").classList.add("open");
      $("pq-app").classList.add("pq-notes-open");
      $("pq-top-title").setAttribute("title", "Lukk");
    }
    function closeNotes() {
      $("pq-notes").classList.remove("open");
      $("pq-app").classList.remove("pq-notes-open");
      $("pq-top-title").setAttribute("title", "");
    }
    function notesOpen() { return $("pq-notes").classList.contains("open"); }

    $("pq-catalog").addEventListener("click", goCatalog);
    $("pq-list-btn").addEventListener("click", openList);
    $("pq-start").addEventListener("click", function () { go(0); });
    $("pq-restart").addEventListener("click", function () { go(0); });
    $("pq-end-list").addEventListener("click", openList);
    $("pq-prev").addEventListener("click", prev);
    $("pq-next").addEventListener("click", next);
    $("pq-answer-box").addEventListener("click", function () {
      setAnswer($("pq-answer-text").hidden);
    });
    $("pq-show-notes").addEventListener("click", openNotes);
    // "Nyttig å vite" has no close button of its own: a tap on the top title closes it
    // (client 16 Dec, "Correction 2.pdf": "Click here for exit!"); ↓ and Escape too.
    $("pq-top-title").addEventListener("click", function () { if (notesOpen()) closeNotes(); });

    // Long notes: the remote scrolls them (most of a screen per press).
    function scrollNotes(dir) {
      var body = $("pq-notes-body");
      var step = dir * Math.max(80, Math.round(body.clientHeight * 0.8));
      if (body.scrollBy) body.scrollBy({ top: step, behavior: "smooth" });
      else body.scrollTop = Math.max(0, body.scrollTop + step);
    }

    // Keys = a remote control (client 13 Dec 2026: "navigated the same ways as with
    // ImageQuiz", bestefar-image/data/screens/dynamicQuiz.html):
    //   ← →        previous / next (PageUp / PageDown too: presenter remotes send those)
    //   Enter      show / hide the answer; START on the title, first question on the end
    //   ↓          open / close "Nyttig å vite"; while open ↑ ← → scroll it, Escape closes
    //   ↑          the list of all questions: ↑ ↓ (← →) move, Enter opens, Escape goes back
    var KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Enter", "Escape"];
    doc.addEventListener("keydown", function (e) {
      if (!quiz || e.ctrlKey || e.metaKey || e.altKey || KEYS.indexOf(e.key) < 0) return;
      e.preventDefault(); // no page scroll; Enter does not also "click" the focused button
      var k = e.key;
      var back = k === "ArrowLeft" || k === "PageUp";
      var forward = k === "ArrowRight" || k === "PageDown";
      if (notesOpen()) {
        if (k === "ArrowDown" || k === "Escape") closeNotes();
        else if (forward) scrollNotes(1);
        else if (back || k === "ArrowUp") scrollNotes(-1);
      } else if (view === "list") {
        if (k === "Escape") render();
        else if (k === "Enter") go(cursor);
        else setCursor(cursor + (back || k === "ArrowUp" ? -1 : 1), true);
      } else if (forward) next();
      else if (back) prev();
      else if (k === "ArrowUp") { if (view === "question" || view === "end") openList(); }
      else if (k === "ArrowDown") openNotes();
      else if (k === "Enter") {
        if (view === "question") setAnswer($("pq-answer-text").hidden);
        else go(0); // title: START; end: "Gå til første spørsmål"
      }
      if (view === "list") setCursor(cursor, true); // opened by a key (↑, → on the end screen)
    });

    // Swipe left/right on phones and tablets.
    var touchX = null, touchY = null;
    $("pq-main").addEventListener("touchstart", function (e) {
      touchX = e.touches[0].clientX; touchY = e.touches[0].clientY;
    }, { passive: true });
    $("pq-main").addEventListener("touchend", function (e) {
      if (touchX === null || !quiz || view === "list" || notesOpen()) { touchX = null; return; }
      var dx = e.changedTouches[0].clientX - touchX, dy = e.changedTouches[0].clientY - touchY;
      touchX = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? next : prev)();
    }, { passive: true });

    // Rotation / window size: fit the texts again.
    win.addEventListener("resize", function () {
      if (view !== "question") return;
      fitText($("pq-question-text"), $("pq-question-box"));
      if (!$("pq-answer-text").hidden) fitText($("pq-answer-text"), $("pq-answer-box"));
    });

    var params = new URLSearchParams(win.location.search);
    loadQuiz({
      showId: params.get("show") || "",
      search: win.location.search,
      sessionStorage: win.sessionStorage,
      localStorage: win.localStorage,
      fetch: win.fetch.bind(win),
    }).then(
      function (q) {
        quiz = q;
        doc.title = (q.quizName || "Vanlig Quiz") + " - Bestefar.no";
        $("pq-quiz-name").textContent = q.quizName;
        $("pq-author-name").textContent = q.quizAuthor;
        $("pq-author").hidden = !q.quizAuthor;
        if (!q.questions.length) {
          quiz = null;
          $("pq-message").textContent = MESSAGES.empty;
          return;
        }
        go(-1);
      },
      function (err) {
        $("pq-message").textContent = MESSAGES[err.code] || MESSAGES.network;
      }
    );
  }

  // start is exported for tests/plain-player.test.js (runs the page on a small fake DOM).
  var api = { playKey: playKey, questionsFrom: questionsFrom, cleanNotes: cleanNotes, loadQuiz: loadQuiz, topTitle: topTitle, start: start, autoFullscreen: autoFullscreen, MESSAGES: MESSAGES, PLAY_API: PLAY_API, PREVIEW_KEY: PREVIEW_KEY, CATALOG_URL: CATALOG_URL };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root && root.document && root.document.getElementById("pq-app")) start(root);
})(typeof window !== "undefined" ? window : null);
