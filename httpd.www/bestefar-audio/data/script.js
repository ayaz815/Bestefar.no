// ── AUTO FULLSCREEN ─────────────────────────────────────────────────────
// (Kept at the very TOP of this file on purpose: it must run on every audio
// screen even if something further down throws or redirects.)
// Same behaviour as the BildeQuiz / BilderMusikk players. A browser drops
// fullscreen on every page navigation, so it is re-requested on every screen:
// immediately on load (allowed when the screen was reached by tapping START /
// a nav area, exactly how the image players get in on the START click) and,
// if the browser refused that, on the first tap or key press. The existing double-tap/top-area
// toggle (setupDoubleTapListeners) is untouched and still exits it.
// (iPhone Safari has no Fullscreen API for pages - the call is a no-op there.)
// The quiz runs inside player.html's iframe (single-page shell), so
// fullscreen has to be requested on the TOP document: that one never
// navigates, which is what keeps fullscreen alive across screens. Falls
// back to the current document when not framed or the top is unreachable.
function getFullscreenDoc(doc) {
  doc = doc || document;
  try {
    if (doc.defaultView && doc.defaultView.top && doc.defaultView.top !== doc.defaultView) {
      const topDoc = doc.defaultView.top.document;
      if (topDoc) return topDoc;
    }
  } catch {}
  return doc;
}

function setupAutoFullscreen(doc) {
  doc = doc || document;
  function tryFs() {
    const target = getFullscreenDoc(doc);
    if (target.fullscreenElement || target.webkitFullscreenElement) return;
    const el = target.documentElement;
    const request = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!request) return;
    try {
      const result = request.call(el);
      if (result && result.catch) result.catch(() => {});
    } catch {}
  }
  doc.addEventListener("click", tryFs, { once: true });
  doc.addEventListener("keydown", tryFs, { once: true });
  tryFs();
  return tryFs;
}
setupAutoFullscreen();
// ── END AUTO FULLSCREEN ─────────────────────────────────────────────────

// ── Shareable-link support ──────────────────────────────────────────────
// Mirrors the same pattern already used for image-music and image-quiz:
// localStorage is checked FIRST (instant, no network — this is what makes
// internal Preview smooth), verified against ?show=<id> so a stale cache
// from a DIFFERENT show/link is never silently reused, falling back to a
// fresh API fetch by ID, and finally to the static content.json file as
// a last resort for standalone/offline use.
//
// The real API returns { quizForms: [...] } — an ARRAY of screen objects
// keyed by `page`. Every consumer in this file expects an OBJECT keyed by
// "screen1", "screen2", etc. (matching data.screenN lookups throughout).
// That conversion happens once, here, so nothing downstream needs to
// change.
const AQ_STORAGE_KEY = "aq_preview_json";
// Key-checked read route (backend routes/playRoutes.js).
const AQ_PLAY_API = "https://api.bestefar.no/api/play/audio";

// Play key from bestefar.no's Start button (access control, valid 12 h).
// Saved for this tab so later screens, whose URL has no key, still load
// the show. Empty when access control is off or for the generator Preview.
function playKeyQuery(showId) {
  const storageKey = "aq_play_key:" + showId;
  let key = new URLSearchParams(location.search).get("key") || "";
  try {
    if (key) sessionStorage.setItem(storageKey, key);
    else key = sessionStorage.getItem(storageKey) || "";
  } catch {}
  return key ? "?key=" + encodeURIComponent(key) : "";
}

// ── Always enter through the title screen ──────────────────────────────
// A shared link is only ever supposed to point at index.html (the title
// screen) — but someone mid-quiz can end up copying the address bar's
// CURRENT url instead of using the dedicated Share button (every internal
// "next" click rewrites the url to that screen's file, e.g.
// data/screens/show.html?show=<id>). Sharing THAT drops the recipient
// straight into the middle of the quiz instead of the start.
//
// navigateToScreen() (below) marks every internal hop with a one-shot
// sessionStorage flag right before navigating. If a deep screen file
// loads WITHOUT that flag present, it wasn't reached by clicking through
// the quiz — it was a fresh typed/pasted/bookmarked entry — so send it
// back to the title screen instead. The flag is consumed (removed)
// immediately so browser back/forward and refresh on a mid-quiz page
// still behave like a normal page (no flag → would redirect) is the one
// accepted tradeoff: back/forward on a deep screen also lands on the
// title screen rather than resuming mid-quiz, which is still correct
// for how this quiz is meant to be taken (start to finish, not resumed).
(function guardDirectDeepLinkEntry() {
  try {
    const onDeepScreen = window.location.pathname.includes("/data/screens/");
    if (!onDeepScreen) {
      // Title screen opened at top level, outside the player.html shell. Its
      // own inline redirect normally handles this, but a browser can serve an
      // OLD cached index.html (no redirect) with this fresh script: send it
      // through the shell here too, or fullscreen drops on every screen.
      if (window.top === window.self) {
        window.location.replace(
          "player.html" + window.location.search + (window.location.hash || "")
        );
      }
      return;
    }
    const cameFromInternalNav =
      sessionStorage.getItem("aq_internal_nav") === "1";
    sessionStorage.removeItem("aq_internal_nav");
    // Also bounce a deep screen opened at top level (outside the
    // player.html shell, e.g. a stale cached link): index.html re-enters
    // through the shell so fullscreen and navigation work as designed.
    if (!cameFromInternalNav || window.top === window.self) {
      window.location.replace("../../index.html" + window.location.search);
    }
  } catch {}
})();

let _audioQuizDataPromise = null;

function getAudioQuizJsonPath() {
  return window.location.pathname.includes("/data/screens/")
    ? "../content/content.json"
    : "./data/content/content.json";
}

function quizFormsArrayToScreenMap(quizForms, quizName) {
  const map = { quizName: quizName || "" };
  (quizForms || []).forEach((f) => {
    if (f && f.page != null) {
      map[`screen${f.page}`] = { ...f, quizName: quizName || f.quizName || "" };
    }
  });
  return map;
}

// True only if `data` actually has at least one screenN entry. A response
// (or a cached copy of one) that resolves successfully but carries no
// screens — seen intermittently from the API, cause not yet identified —
// used to get treated as valid data and cached forever under the show's
// id, so every later load of that same quiz reused the broken, empty
// result (matching id ⇒ never treated as stale) instead of ever retrying.
// That's why the bug came and went unpredictably, including on the same
// device/browser: whichever load happened to hit it first poisoned every
// load after it until localStorage was cleared by hand.
function hasScreenData(data) {
  return !!data && Object.keys(data).some((k) => /^screen\d+$/.test(k));
}

// Calling .pause() on an HTMLMediaElement while a previous .play() call is
// still pending (still buffering/starting up — play() is asynchronous) does
// NOT reliably stop playback in every browser: the delayed play() can still
// audibly start even after pause() was already called, leaving the UI
// showing "stopped" while sound keeps playing. Used everywhere in this file
// that plays/pauses audio, instead of calling .play()/.pause() directly, so
// a pause is never issued until any in-flight play() has actually settled.
function safePlay(audioEl) {
  const p = audioEl.play();
  audioEl._pendingPlay = p && p.catch ? p.catch(() => {}) : null;
  return p;
}

function safePause(audioEl) {
  if (audioEl._pendingPlay) {
    audioEl._pendingPlay.then(() => audioEl.pause());
  } else {
    audioEl.pause();
  }
}

// Single shared loader — called by every consumer in this file instead of
// each fetching content.json independently. Resolves to the SAME object
// shape content.json always provided ({ screen1: {...}, screen2: {...} }),
// so no other code in this file needs to change.
// Some mobile networks / carrier proxies silently swallow a cross-origin
// request instead of erroring it — the connection just never completes,
// so a bare `fetch()` hangs forever and the page is stuck on "Loading..."
// with no error ever reaching a .catch(). Race every fetch against a hard
// timeout so a stalled request fails fast and the static content.json
// fallback (or the "could not load" message) actually gets a chance to run.
function fetchWithTimeout(url, ms = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(url, { signal: controller.signal, cache: "no-store" }).finally(() =>
    clearTimeout(timer)
  );
}

// Back/forward cache restores a page with its old in-memory data; reload so
// the melody list and tunes reflect the latest saved show.
window.addEventListener("pageshow", (e) => {
  if (e.persisted && /[?&]show=/.test(location.search)) location.reload();
});

function loadAudioQuizData() {
  if (_audioQuizDataPromise) return _audioQuizDataPromise;

  _audioQuizDataPromise = (async () => {
    // Primary: standard query-string parsing. Fallback: some in-app
    // browsers (WhatsApp/Instagram/Messenger link previews) or a stray
    // copy-paste can mangle location.search (extra whitespace, encoding,
    // a "show" param that ends up outside the recognized query string) —
    // in that case fall back to a plain regex over the full URL so a
    // technically-malformed but still-present ?show=<id> still works.
    let expectedId = (new URLSearchParams(location.search).get("show") || "").trim();
    if (!expectedId) {
      const m = window.location.href.match(/[?&]show=([^&#\s]+)/);
      if (m) {
        try {
          expectedId = decodeURIComponent(m[1]).trim();
        } catch {
          expectedId = m[1].trim();
        }
      }
    }
    if (!expectedId) {
      window._aqErr = "no show id in URL (" + window.location.href + ")";
    }

    let data = null;
    let cached = null;
    try {
      const stored = JSON.parse(localStorage.getItem(AQ_STORAGE_KEY));
      if (stored) cached = data = stored;
    } catch {}

    // Any page with a show id (title screen, melody list, question screens,
    // shared link, catalog) fetches fresh. The cache used to be trusted for
    // a matching id - and deep screens such as the melody list never
    // refreshed it - so edits made in the generator (new/changed tunes,
    // audio, text) didn't show up. The cache is only the offline fallback.
    if (expectedId) data = null;

    // Stale cache from a different show/link — discard, force a fresh fetch.
    if (expectedId && data && data.id && data.id !== expectedId) {
      data = null;
    }

    // Cached data for the RIGHT id but with no actual screens in it —
    // a previously-poisoned cache (see hasScreenData above). Discard and
    // force a fresh fetch instead of reusing it.
    if (data && !hasScreenData(data)) {
      data = null;
    }

    if (!data && expectedId) {
      try {
        const r = await fetchWithTimeout(
          `${AQ_PLAY_API}/${expectedId}${playKeyQuery(expectedId)}`
        );
        if (!r.ok) window._aqErr = "API HTTP " + r.status;
        if (r.ok) {
          const json = await r.json();
          const mapped = quizFormsArrayToScreenMap(json.quizForms, json.quizName);
          mapped.id = json.id || expectedId;
          if (hasScreenData(mapped)) {
            data = mapped;
            try {
              localStorage.setItem(AQ_STORAGE_KEY, JSON.stringify(data));
            } catch {}
          } else {
            // Don't cache an empty result — let the next load retry the
            // API instead of getting stuck on this forever.
            window._aqErr =
              "API returned no screens for " + expectedId +
              " (quizForms: " + JSON.stringify(json.quizForms) + ")";
          }
        }
      } catch (err) {
        console.warn("Audio quiz API fetch failed/timed out:", err);
        window._aqErr = "API " + (err && err.name) + ": " + (err && err.message);
      }
    }

    // Fresh fetch failed (offline / timeout): fall back to the cached copy
    // of the SAME show rather than the static file.
    if (!data && cached && hasScreenData(cached) && (!expectedId || !cached.id || cached.id === expectedId)) {
      data = cached;
    }

    if (!data) {
      try {
        const r = await fetchWithTimeout(getAudioQuizJsonPath());
        if (r.ok) data = await r.json();
      } catch (err) {
        console.warn("Audio quiz static content.json fetch failed:", err);
        window._aqErr = (window._aqErr || "") + " | static " + (err && err.name) + ": " + (err && err.message);
      }
    }

    return data || {};
  })();

  return _audioQuizDataPromise;
}

// Plain <a href="..."> links (not driven by navigateToScreen()) don't
// automatically carry the current ?show=<id> forward — e.g. screen.html's
// "Start quiz" link. Rewrite any same-origin, relative .html link on load
// to include the current query string, so a shared-link session survives
// navigation through links as well as onclick handlers, without having
// to edit every individual screen file's markup.
document.addEventListener("DOMContentLoaded", () => {
  const search = window.location.search;
  if (!search) return; // nothing to preserve (normal in-app flow)

  document.querySelectorAll('a[href$=".html"]').forEach((a) => {
    const href = a.getAttribute("href");
    if (href && !href.includes("?") && !href.startsWith("http")) {
      a.setAttribute("href", href + search);
    }
  });
});

// Same reasoning as navigateToScreen()'s markInternalNav — a plain <a>
// click is also a legitimate in-quiz hop, not a fresh external entry, so
// it needs to set the same flag before the browser follows the link.
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[href$=".html"]');
  if (!a) return;
  try {
    sessionStorage.setItem("aq_internal_nav", "1");
  } catch {}
});

document.addEventListener("DOMContentLoaded", async function () {
  // ---------------------- Intro Overlay Logic -------------------------
  window.addEventListener("load", () => {
    const overlay = document.getElementById("introOverlay");
    setTimeout(() => {
      if (overlay) overlay.style.display = "none";
    }, 3000); // 3 seconds
  });

  // ---------------------- Fetch JSON Data and Initialize Screen -------------------------
  loadAudioQuizData()
    .then((data) => {
      console.log("JSON Data Loaded:", data);

      // Get the current screen ID (assuming it's in the body `id`)
      const screenId = document.body.id; // e.g., "screen1", "screen2"
      const screenData = data[screenId];

      // ---------------------- Type Label Mapping -------------------------
      // Map form value -> Norwegian label
      const TYPE_LABEL = { Music: "Melodi", Saying: "Stemme", Sound: "Lyd" };

      function labelForType(type) {
        // Accept "music"/"Music" etc, fall back to Melodi
        if (!type) return "Melodi";
        const key = String(type).trim().toLowerCase();
        if (key === "music") return TYPE_LABEL.Music;
        if (key === "saying") return TYPE_LABEL.Saying;
        if (key === "sound") return TYPE_LABEL.Sound;
        return "Melodi";
      }

      function screenIndexFromId(screenId) {
        // "screen12" -> 12 ; default 1
        const m = /screen(\d+)/i.exec(screenId || "");
        return m ? parseInt(m[1], 10) || 1 : 1;
      }

      console.log(screenId, screenData);

      if (screenData) {
        // ---------------------- Update Music Type Element -------------------------
        const musicTypeElement = document.getElementById("music-type-name");
        const typeLabel = labelForType(screenData.firmNaming);
        if (musicTypeElement) {
          musicTypeElement.textContent = typeLabel; // "Melodi"/"Stemme"/"Lyd"
        }

        // --- Dynamic "Spill av ..." line under the big play button ---
        function definiteFor(label) {
          // Convert the type label to a definite form for the sentence
          switch (label) {
            case "Melodi":
              return "melodien";
            case "Stemme":
              return "stemmen";
            case "Lyd":
              return "lyden";
            default:
              // safe fallback: lowercase the label
              return String(label || "").toLowerCase();
          }
        }

        const playInstructionEl = document.getElementById("play-instruction");
        if (playInstructionEl) {
          // Example: "Spill av melodien" | "Spill av stemmen" | "Spill av lyden"
          playInstructionEl.textContent = `Spill av ${definiteFor(typeLabel)}`;
        }

        // ---------------------- MUSIC Playback Logic -------------------------
        const musicUrl = screenData.musicFileUrl;
        const musicBtn = document.getElementById("playBtn1");
        const musicImg = document.getElementById("playImg1");
        const seekBar1 = document.getElementById("seekBar1");
        const musicAudio = new Audio(musicUrl);
        let musicPlaying = false;
        // Set only when the speaker (voice) interrupts music that was
        // actually playing — so music resumes automatically once the voice
        // stops, but a music track that was never playing doesn't start
        // itself just because the voice happened to play.
        let musicPausedForSpeaker = false;

        if (seekBar1) seekBar1.value = 0;

        // ---------------------- SPEAKER (Voice) Playback Logic -------------------------
        const speakerUrl = screenData.audioFileUrl;
        const speakerBtn = document.querySelector(".speaker-btn");
        const speakerImg = document.querySelector(".speaker-btn img");
        const speakerAudio = new Audio(speakerUrl);
        let speakerPlayedOnce = false;
        let speakerMuted = true;

        function playMusic() {
          safePlay(musicAudio);
          musicPlaying = true;
          if (musicImg) musicImg.src = "../assets/play-red2.png";
        }

        function pauseMusic() {
          safePause(musicAudio);
          musicPlaying = false;
          if (musicImg) musicImg.src = "../assets/play-red1.png";
        }

        // Music and voice are mutually exclusive and this is enforced via
        // the audio elements' own play/pause events (not just inside the
        // click handlers), so it holds regardless of which one triggers
        // playback. Voice always wins immediately; music resumes on its own
        // once the voice stops, whether it finished naturally or was paused.
        musicAudio.addEventListener("play", () => {
          if (speakerAudio && !speakerAudio.paused) {
            safePause(speakerAudio);
          }
        });

        speakerAudio.addEventListener("play", () => {
          if (musicPlaying) {
            musicPausedForSpeaker = true;
            pauseMusic();
          }
        });

        function resumeMusicIfInterruptedBySpeaker() {
          if (musicPausedForSpeaker) {
            musicPausedForSpeaker = false;
            playMusic();
          }
        }
        speakerAudio.addEventListener("pause", resumeMusicIfInterruptedBySpeaker);
        speakerAudio.addEventListener("ended", resumeMusicIfInterruptedBySpeaker);

        // ---------------------- Music Button Event Handler -------------------------
        if (musicBtn && musicImg) {
          musicBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            // A deliberate tap on music always means "play this", so don't
            // let it auto-resume itself again once the voice next stops.
            musicPausedForSpeaker = false;
            if (musicPlaying) {
              pauseMusic();
            } else {
              playMusic();
            }
          });

          // Music audio event listeners
          musicAudio.addEventListener("timeupdate", () => {
            if (seekBar1 && musicAudio.duration) {
              seekBar1.value =
                (musicAudio.currentTime / musicAudio.duration) * 100;
            }
          });

          musicAudio.addEventListener("ended", () => {
            musicImg.src = "../assets/play-red1.png";
            musicPlaying = false;
            if (seekBar1) seekBar1.value = 0;
          });

          if (seekBar1) {
            seekBar1.addEventListener("input", () => {
              musicAudio.currentTime =
                (seekBar1.value / 100) * musicAudio.duration;
            });
          }
        }

        // ---------------------- Speaker Button Event Handler -------------------------
        if (speakerBtn && speakerImg) {
          speakerBtn.addEventListener("click", (e) => {
            e.stopPropagation();

            // Pause music immediately and synchronously on the click itself
            // — don't rely solely on speakerAudio's own 'play' event below.
            // If audioFileUrl is missing/invalid (e.g. no real quiz loaded),
            // speakerAudio.play() fails and that event never fires at all,
            // which used to mean music kept playing right through it.
            if (musicPlaying) {
              musicPausedForSpeaker = true;
              pauseMusic();
            }

            // First play or toggle
            if (!speakerPlayedOnce) {
              safePlay(speakerAudio);
              speakerImg.style.opacity = "1";
              speakerPlayedOnce = true;
              speakerMuted = false;
            } else {
              speakerMuted = !speakerMuted;
              if (speakerMuted) {
                safePause(speakerAudio);
                speakerImg.style.opacity = "0.7";
              } else {
                safePlay(speakerAudio);
                speakerImg.style.opacity = "1";
              }
            }
          });

          speakerAudio.addEventListener("ended", () => {
            speakerImg.style.opacity = "0.7";
            speakerMuted = true;
          });
        }

        // ---------------------- Update Quiz Name -------------------------
        const quizNameElement = document.getElementById("quizName");
        console.log(quizNameElement);
        if (quizNameElement) {
          quizNameElement.textContent =
            (data.screen1 && data.screen1.quizName) || data.quizName || "Default Quiz Name";

          // Clicking the quiz name starts the quiz directly (the old
          // instructions screen is dropped per client feedback 17.10 -
          // the dedicated START button now leads to the first question).
          // navigateToScreen() automatically preserves ?show=<id> if
          // present, so a shared-link session keeps resolving correctly.
          quizNameElement.addEventListener("click", (e) => {
            e.stopPropagation();
            const base = window.location.pathname.includes("/data/screens/")
              ? "./show.html?screen=1"
              : "./data/screens/show.html?screen=1";
            navigateToScreen(base);
          });
        }
        console.log(data.screen1 && data.screen1.quizName);

        // ---------------------- Update Question Text -------------------------
        const questionTextElement = document.getElementById("question-text");
        if (questionTextElement) {
          questionTextElement.textContent =
            screenData.question || "Default Question";
        } else {
          console.warn("⚠️ 'question-text' element not found.");
        }

        // ---------------------- Update Answer Text -------------------------
        const answerTextElement = document.getElementById("answer-text");
        if (answerTextElement) {
          answerTextElement.textContent = screenData.answer || "Default Answer";
        } else {
          console.warn("⚠️ 'answer-text' element not found.");
        }

        // ---------------------- Update Artist Name (always visible, not click-to-reveal) ----
        const artistNameDisplayElement = document.getElementById(
          "artist-name-display"
        );
        if (artistNameDisplayElement) {
          const artistName = screenData.artistName || "";
          // Two lines ("Utøver:" / name) per client feedback 18.10 -
          // textContent can't do that, so build it from text nodes instead
          // of innerHTML (artistName comes from the generator, untrusted).
          artistNameDisplayElement.textContent = "";
          if (artistName) {
            artistNameDisplayElement.appendChild(document.createTextNode("Utøver:"));
            artistNameDisplayElement.appendChild(document.createElement("br"));
            artistNameDisplayElement.appendChild(document.createTextNode(artistName));
          }
        }

        // ---------------------- Update Firm Naming -------------------------
        const firmNamingElement = document.querySelector(
          ".title-section h1:nth-child(2)"
        );
        if (firmNamingElement) {
          firmNamingElement.textContent =
            screenData.firmNaming || "Default Firm Naming";
        }

        // ---------------------- Update Fact Info Drawer (Additional Notes) -------------------------
        const factDrawerContent = document.getElementById("factDrawerContent");

        console.log(factDrawerContent, "factDrawerContent");
        console.log(screenData.additionalNotes, " <<<<<<<additionalNotes ");

        if (factDrawerContent) {
          factDrawerContent.innerHTML =
            screenData.additionalNotes ||
            "<p>No additional information available.</p>";
        }
      } else {
        console.warn(`No data found for screen: ${screenId}`);
        // Two different reasons land here, and they need different
        // messages: either the fetch genuinely failed (data has no
        // screens at all), or the fetch succeeded but this quiz simply
        // never had this many pages filled in (e.g. a 1-question quiz
        // still has screen2..screen16 files on disk, each with nothing to
        // show). Content-only fix, deliberately NOT touching navigation -
        // a previous attempt at also redirecting past missing screens
        // caused a cascade of unwanted automatic page changes.
        const hasAnyScreenData = Object.keys(data).some((k) => /^screen\d+$/.test(k));
        if (hasAnyScreenData) {
          const questionTextElement = document.getElementById("question-text");
          if (questionTextElement) questionTextElement.textContent = "";
          const answerTextElement = document.getElementById("answer-text");
          if (answerTextElement) answerTextElement.textContent = "Ingen flere spørsmål.";
        } else {
          // Both the API fetch and the static content.json fallback failed
          // (e.g. a restrictive in-app browser blocking the cross-origin
          // request) — surface that instead of leaving "Loading..." forever
          // with no indication anything went wrong.
          const quizNameElement = document.getElementById("quizName");
          if (quizNameElement) {
            quizNameElement.textContent = "Could not load quiz — check connection" + (window._aqErr ? " (" + window._aqErr + ")" : "");
          }
        }
      }

      // ---------------------- Jump to the end from the last real screen -------------------------
      // Click-only - this only changes where the right-arrow navigates to
      // from here, it never navigates on its own. Without it, clicking past
      // the last screen that was actually filled in in the generator just
      // shows more "Ingen flere spørsmål." screens instead of ending the
      // quiz, since show.html's own inline updateNavigation() always wires
      // the arrow to "next screen number" without knowing which screens
      // have real data (it runs before this fetch even resolves).
      const filledScreenNumbers = Object.keys(data)
        .filter((k) => /^screen\d+$/.test(k))
        .map((k) => parseInt(k.replace("screen", ""), 10));
      const maxFilledScreen = filledScreenNumbers.length
        ? Math.max(...filledScreenNumbers)
        : 0;
      // Restrict to actual quiz question pages under /data/screens/show.html.
      // screenId alone isn't enough: index.html's own <body> also carries
      // id="screen1" (reused for unrelated styling), so a screenId check by
      // itself matched index.html too and hijacked its right arrow - which
      // is meant to go to the first question - straight to screen17.html
      // instead whenever the quiz's last filled screen was 1.
      const isRealQuizScreen =
        /^screen\d+$/.test(screenId || "") &&
        window.location.pathname.includes("/data/screens/");
      const currentScreenNum = screenIndexFromId(screenId);
      if (
        isRealQuizScreen &&
        maxFilledScreen &&
        currentScreenNum === maxFilledScreen
      ) {
        const rightNav = document.getElementById("rightNavigation");
        if (rightNav) {
          const endTarget = window.location.pathname.includes("/data/screens/")
            ? "./screen17.html"
            : "./data/screens/screen17.html";
          rightNav.onclick = () => navigateToScreen(endTarget);
        }
      }

      // ---------------------- Fix screen17's hardcoded "back to 16" -------------------------
      // screen17.html's left-arrow is hardcoded to show.html?screen=16 in
      // its markup, regardless of how many screens the quiz actually has -
      // for a quiz with fewer than 16 filled pages that lands on an empty
      // screen. Same click-only approach: point it at the real last filled
      // screen instead.
      if (maxFilledScreen && window.location.pathname.endsWith("/screen17.html")) {
        const leftNav = document.getElementById("leftNavigation");
        if (leftNav) {
          const lastRealTarget = `./show.html?screen=${maxFilledScreen}`;
          leftNav.onclick = () => navigateToScreen(lastRealTarget);
        }
      }
    })
    .catch((error) => {
      console.error("Error loading JSON file:", error);
      const quizNameElement = document.getElementById("quizName");
      if (quizNameElement) {
        quizNameElement.textContent = "Could not load quiz — check connection (" + (error && error.name) + ": " + (error && error.message) + ")";
      }
    });

  // ---------------------- Screen Number Logic -------------------------
  // Fetch the screen number from the URL or assign manually
  const screenNumber = parseInt(
    (window.location.href.match(/screen(\d+)/) || [])[1] || 1
  ); // Defaults to screen1

  // ---------------------- Dynamic Music Elements Generation -------------------------
  try {
    const data = await loadAudioQuizData();
    console.log("✅ JSON Data Loaded:", data);

    // ✅ Dynamically Generate Music Elements Using JSON Data
    const musicContainer = document.getElementById("musicContainer");
    if (musicContainer) {
      musicContainer.innerHTML = ""; // Clear existing content

      // Only list screens the quiz actually has data for - this used to
      // always loop 1..16, so a quiz with e.g. 1 real question still
      // listed 15 more tracks with placeholder "Music Track N" / "Unknown
      // Artist" text and non-functional play buttons pointing at empty
      // screens. Content-only change: which rows get built, not how
      // clicking an existing row navigates.
      const realScreenNumbers = Object.keys(data)
        .filter((k) => /^screen\d+$/.test(k))
        .map((k) => parseInt(k.replace("screen", ""), 10))
        .sort((a, b) => a - b);

      for (const i of realScreenNumbers) {
        const screenKey = `screen${i}`;
        const screenData = data[screenKey] || {}; // Get screen data (fallback to empty object)
        const musicName = screenData.musicName || `Music Track ${i}`;
        const artistName = screenData.artistName || `Unknown Artist`;
        const formattedNumber = i.toString().padStart(2) + ".";

        // Create music entry dynamically
        const musicElement = document.createElement("div");
        musicElement.className =
          "flex flex-col items-center justify-start bg-black";
        const base = window.location.pathname.includes("/data/screens/")
          ? "./"
          : "./data/screens/";

        musicElement.innerHTML = `


  <div class="w-full cursor-pointer group" data-screen-target="${base}show.html?screen=${i}">
            <p class="sm:text-xl text-xl text-center px-[5%] pt-1 text-yellow-400 font-['Arial_Narrow']">
              ${formattedNumber}
            </p>
            <p class="sm:text-xl text-xl text-center px-[5%] pt-1 text-yellow-400 font-['Arial_Narrow']" id="music-name-${i}">
              ${musicName}
            </p>
            <p class="sm:text-2xl text-2xl text-center px-[5%] pt-1 text-purple-400 font-['Rockwell']" id="artist-name-${i}">
              ${artistName}
            </p>
            
            <div class="flex flex-col items-center pt-1">
              <button
                id="playBtn${i}"
                class="play-btn bg-transparent hover:border-none border-none focus-visible:outline-none focus:outline-none transition-transform duration-300 hover:scale-105"
              >
                <img
                  id="playImg${i}"
                  src="../assets/play-red1.png"
                  alt="Play"
                  class="py-5 sm:py-2 sm:w-17 w-16"
                />
              </button>
              <input
                type="range"
                id="seekBar${i}"
                value="0"
                class="seek-bar w-[80%] h-[3px] my-2 bg-gray-300 accent-gray-500 rounded-lg cursor-pointer focus:outline-none"
              />
            </div>
          </div>
        `;

        // Append to music container
        musicContainer.appendChild(musicElement);
      }
    }

    console.log("✅ Music Elements Generated Successfully!");

    // ✅ Initialize Music Player Logic AFTER Elements Exist
    // Only when this page actually has the generated track list — this used
    // to run unconditionally on every screen. The single-track question
    // screens (show.html/show1.html) have their own dedicated music button
    // with id="playBtn1", which ALSO carries class="play-btn" — so on those
    // pages this was matching that same button via .play-btn, attaching a
    // SECOND, entirely independent click handler and its own separate Audio
    // object to it. One click then started two unrelated Audio instances
    // playing the same track; the dedicated player's mutex-with-the-voice
    // logic only ever knew about its own instance, so pausing it left the
    // second, invisible instance still audibly playing — the "icon shows
    // stopped but sound keeps playing" bug.
    if (musicContainer) {
      initializeMusicControls(data);
    }
  } catch (error) {
    console.error("❌ Error loading JSON file:", error);
  }

  // ---------------------- Music Controls Initialization Function -------------------------
  function initializeMusicControls(data) {
    const playButtons = document.querySelectorAll(".play-btn");
    const playImages = document.querySelectorAll("[id^=playImg]");
    const seekBars = document.querySelectorAll(".seek-bar");

    // iOS Safari enforces a hard cap on how many <audio>/<video> elements a
    // page may create, and simply refuses to play once it's exceeded — no
    // error, play() just does nothing. Creating all 16 tracks' Audio objects
    // up front (as this used to do) hit that cap and silently broke playback
    // on iPhone, while desktop browsers have no such limit and worked fine.
    // Fix: create each track's Audio object lazily, the first time it's
    // actually played, and reuse it after that. Also avoids firing 16
    // simultaneous mp3 downloads on page load, which is wasteful on mobile
    // data.
    const audioFiles = Array(16).fill(null);
    let isPlaying = Array(16).fill(false);

    function getAudio(index) {
      if (!audioFiles[index]) {
        const screenKey = `screen${index + 1}`;
        const screenData = data[screenKey] || {};
        const audio = new Audio(screenData.musicFileUrl);
        const playImage = playImages[index];
        const seekBar = seekBars[index];

        audio.addEventListener("timeupdate", () => {
          if (seekBar && audio.duration) {
            seekBar.value = (audio.currentTime / audio.duration) * 100;
          }
        });

        if (seekBar) {
          seekBar.addEventListener("input", () => {
            audio.currentTime = (seekBar.value / 100) * audio.duration;
          });
        }

        audio.addEventListener("ended", () => {
          if (playImage) playImage.src = "../assets/play-red1.png";
          isPlaying[index] = false;
          if (seekBar) seekBar.value = 0;
        });

        audioFiles[index] = audio;
      }
      return audioFiles[index];
    }

    // Initialize seek bars
    seekBars.forEach((seekBar) => {
      seekBar.value = 0;
    });

    playButtons.forEach((button, index) => {
      const playImage = playImages[index];

      button.addEventListener("click", () => {
        const audio = getAudio(index);

        if (isPlaying[index]) {
          safePause(audio);
          playImage.src = "../assets/play-red1.png";
        } else {
          audioFiles.forEach((otherAudio, i) => {
            if (otherAudio && i !== index) {
              safePause(otherAudio);
              if (playImages[i]) playImages[i].src = "../assets/play-red1.png";
              isPlaying[i] = false;
            }
          });
          safePlay(audio).catch((err) => console.error("Audio play error:", err));
          playImage.src = "../assets/play-red2.png";
        }
        isPlaying[index] = !isPlaying[index];
      });
    });
  }

  // ---------------------- Screen Navigation Logic -------------------------
  document.querySelectorAll("[data-screen-target]").forEach((el) => {
    el.addEventListener("click", (e) => {
      // Allow navigation ONLY if the clicked element is a <p> tag
      // and matches one of the intended elements
      const targetTag = e.target;
      const tagName = targetTag.tagName.toLowerCase();

      const isValidClick =
        tagName === "p" &&
        ((targetTag.id || "").startsWith("music-name-") ||
          (targetTag.id || "").startsWith("artist-name-") ||
          /^[0-9]+\./.test(targetTag.textContent.trim())); // Page number match

      if (!isValidClick) {
        // Prevent navigation if clicked on anything else (seekbar, button, img, etc)
        return;
      }

      let target = el.getAttribute("data-screen-target");
      // Carry ?show=<id> forward, same as every other navigation path in
      // this file. Without this, a shared-link session loses its quiz data
      // on this specific click (it falls back to localStorage alone, which
      // in-app browsers like WhatsApp/Instagram/Messenger — and Safari
      // private mode — often don't persist across this navigation), so the
      // next screen silently shows placeholder content instead of the real
      // quiz, including the real music/speaker URLs.
      if (target && !target.includes("?show=") && !target.includes("&show=") && window.location.search) {
        target += target.includes("?")
          ? "&" + window.location.search.slice(1)
          : window.location.search;
      }
      console.log("🔗 Navigating to quiz screen:", target);
      // Same flag as navigateToScreen() / the <a> click handler above —
      // this is a legitimate in-quiz hop, not a fresh external entry.
      try {
        sessionStorage.setItem("aq_internal_nav", "1");
      } catch {}
      window.location.href = target;
    });
  });

  // ---------------------- Answer Toggle Logic -------------------------
  // The artist name (#artist-name-display) is intentionally NOT part of
  // this - per client feedback 18.10 it's always visible, not click-to-
  // reveal, so it no longer carries the .answer-text class.
  const answerDiv = document.querySelector(".toggle-answer-area");
  const answerText = answerDiv
    ? answerDiv.querySelectorAll(".answer-text")
    : [];

  // Add the click event listener to the parent for toggling
  if (answerDiv) {
    answerDiv.addEventListener("click", (event) => {
      event.stopPropagation(); // Prevent conflicts with other elements

      if (answerText.length > 1) {
        // Toggle between showing and hiding the second paragraph with fade effect
        const secondParagraph = answerText[1];
        if (secondParagraph.classList.contains("opacity-0")) {
          secondParagraph.classList.remove("opacity-0", "pointer-events-none");
        } else {
          secondParagraph.classList.add("opacity-0", "pointer-events-none");
        }
      }
    });
  }

  // Ensure the second paragraph is hidden initially
  if (answerText.length > 1) {
    answerText[1].classList.add("opacity-0", "pointer-events-none");
  }

  // ---------------------- Tooltip Logic -------------------------
  // Select all tooltips for speaker and play buttons
  const tooltips = document.querySelectorAll(".tooltip");

  // Function to handle tooltip visibility with timeout logic
  tooltips.forEach((tooltip) => {
    const parentButton = tooltip.closest(".group");

    parentButton.addEventListener("mouseenter", () => {
      // Show the tooltip
      tooltip.classList.remove("opacity-0");
      tooltip.classList.add("opacity-100");

      // Set a timeout to hide the tooltip after 3 seconds
      setTimeout(() => {
        tooltip.classList.remove("opacity-100");
        tooltip.classList.add("opacity-0");
      }, 3000); // Tooltip disappears after 3 seconds
    });
  });

  // ---------------------- Top Navigation Logic -------------------------
  // Ensure top navigation elements are clickable
  function enableTopNavigation() {
    const leftTopNav = document.getElementById("leftTopNav");
    const rightTopNav = document.getElementById("rightTopNav");
    const fullScreenContainer = document.getElementById("screen2FullScreen");

    if (leftTopNav && rightTopNav && fullScreenContainer) {
      console.log("✅ Ensuring Top Navigation is Clickable");

      // Force pointer events on navigation areas
      leftTopNav.style.pointerEvents = "auto";
      rightTopNav.style.pointerEvents = "auto";

      // Increase z-index to be above fullscreen container
      leftTopNav.style.zIndex = "101";
      rightTopNav.style.zIndex = "101";

      // Ensure fullscreen container does NOT overlap
      fullScreenContainer.style.zIndex = "100";
      fullScreenContainer.style.position = "relative";

      console.log("✅ Navigation areas updated.");
    } else {
      console.warn("⚠️ Navigation elements not found!");
    }
  }

  enableTopNavigation();

  // Attach event listeners for navigation clicks
  var leftTopNavEl = document.getElementById("leftTopNav");
  if (leftTopNavEl) leftTopNavEl.addEventListener("click", function () {
    const base = window.location.pathname.includes("/data/screens/")
      ? "./screen1.html"
      : "./data/screens/screen1.html";
    navigateToScreen(base);
  });
  var rightTopNavEl = document.getElementById("rightTopNav");
  if (rightTopNavEl)
    rightTopNavEl.addEventListener("click", function () {
      // Always navigate to the correct path based on screen number logic
      const currentPath = window.location.pathname;
      let nextScreenPath;

      if (currentPath.includes("/data/screens/")) {
        nextScreenPath = "./screen18.html"; // relative to current screen
      } else {
        nextScreenPath = "./data/screens/screen18.html"; // used when on index.html
      }

      console.log("Navigating to:", nextScreenPath);
      navigateToScreen(nextScreenPath);
    });

  // NOTE: navigateToScreen is intentionally NOT (re)declared here. A local
  // `function navigateToScreen(url) { window.location.href = url; }` used to
  // live in this exact spot, inside this DOMContentLoaded callback. Because
  // function declarations are scoped to their enclosing function, that local
  // definition shadowed the real, global navigateToScreen (declared further
  // down in this file, the one that preserves ?show=<id> across navigation)
  // for every call made from within this callback — which is most of them:
  // the quizName click, the top-nav arrows, etc. That's why a shared-link
  // session kept losing its ?show=<id> on nearly every internal click. Do
  // not add a navigateToScreen definition back in this scope.

  // ---------------------- Fullscreen Logic with Top 10% Interactive Area -------------------------
  function setupDoubleTapListeners(panelId) {
    const panel = document.getElementById(panelId);
    if (!panel) return;

    // Create an interactive top 10% area for fullscreen activation
    const topRegion = document.createElement("div");
    topRegion.style.position = "absolute";
    topRegion.style.top = "0";
    topRegion.style.left = "0";
    topRegion.style.width = "100%";
    topRegion.style.height = "10%";
    topRegion.style.cursor = "pointer";
    topRegion.style.zIndex = "100";

    // Attach double-click event to trigger fullscreen
    topRegion.addEventListener("dblclick", toggleFullScreen);

    // Add hover message
    const hoverMessage = document.createElement("div");
    hoverMessage.style.position = "absolute";
    hoverMessage.style.transform = "translate(-50%, -50%)";
    hoverMessage.style.borderRadius = "8px";
    hoverMessage.style.fontSize = "14px";
    hoverMessage.style.opacity = "0";
    hoverMessage.style.transition = "opacity 0.5s";

    // Show the hover message only on hover
    topRegion.addEventListener("mouseenter", () => {
      hoverMessage.style.opacity = "1";
    });
    topRegion.addEventListener("mouseleave", () => {
      hoverMessage.style.opacity = "0";
    });

    // Add the hover message and top area to the panel
    topRegion.appendChild(hoverMessage);
    panel.style.position = "relative";
    panel.appendChild(topRegion);
  }

  // Function to toggle fullscreen mode
  function toggleFullScreen() {
    const target = getFullscreenDoc(document);
    if (!target.fullscreenElement) {
      target.documentElement.requestFullscreen().catch((err) => {
        console.error("Error entering fullscreen:", err);
      });
    } else {
      target.exitFullscreen();
    }
  }

  // Apply fullscreen listeners to multiple panels
  const panels = [
    "screen2FullScreen",
    "middlePanel",
    "rightPanel",
    "lefttPanel",
    "leftttPanel",
  ];
  panels.forEach((panelId) => setupDoubleTapListeners(panelId));
});

// ---------------------- Interactive Zones Setup -------------------------
// Function to set up top, left, and right zones for each panel
function setupInteractiveZones(panelId) {
  const panel = document.getElementById(panelId);
  if (!panel) return; // Prevent errors if the panel does not exist

  panel.style.position = "relative"; // Ensure relative positioning for absolute child elements

  // ---------------- Top 10% Zone (Fullscreen Toggle) ----------------
  const topRegion = createInteractionZone(
    "0%",
    "0%",
    "100%",
    "10%",
    "Double-click to Maximize"
  );
  topRegion.addEventListener("dblclick", toggleFullScreen);
  panel.appendChild(topRegion);

  // ---------------- Left 10% Zone (Left Navigation) ----------------
  const leftRegion = createInteractionZone(
    "0%",
    "0%",
    "10%",
    "100%",
    "← Navigate Left"
  );
  leftRegion.addEventListener("click", () => navigateLeft(panelId));
  panel.appendChild(leftRegion);

  // ---------------- Right 10% Zone (Right Navigation) ----------------
  const rightRegion = createInteractionZone(
    "90%",
    "0%",
    "10%",
    "100%",
    "→ Navigate Right"
  );
  rightRegion.addEventListener("click", () => navigateRight(panelId));
  panel.appendChild(rightRegion);
}

// Function to create a reusable interactive zone
function createInteractionZone(left, top, width, height, hoverText) {
  const region = document.createElement("div");
  region.style.position = "absolute";
  region.style.left = left;
  region.style.top = top;
  region.style.width = width;
  region.style.height = height;
  region.style.cursor = "pointer";
  region.style.zIndex = "100";

  // Hover Message
  const hoverMessage = document.createElement("div");
  hoverMessage.textContent = hoverText;
  hoverMessage.style.position = "absolute";
  hoverMessage.style.top = "50%";
  hoverMessage.style.left = "50%";
  hoverMessage.style.transform = "translate(-50%, -50%)";
  hoverMessage.style.color = "white";
  hoverMessage.style.backgroundColor = "rgba(0, 0, 0, 0.7)";
  hoverMessage.style.padding = "5px 10px";
  hoverMessage.style.borderRadius = "8px";
  hoverMessage.style.fontSize = "14px";
  hoverMessage.style.opacity = "0";
  hoverMessage.style.transition = "opacity 0.5s";

  // Show message on hover
  region.addEventListener("mouseenter", () => {
    hoverMessage.style.opacity = "1";
  });
  region.addEventListener("mouseleave", () => {
    hoverMessage.style.opacity = "0";
  });

  region.appendChild(hoverMessage);
  return region;
}

// ---------------------- Navigation Functions -------------------------
// ↑ button on the title and question screens: back to the quiz catalog on
// bestefar.no (client, 3 Dec 2026). The screens run inside player.html's
// iframe, so the TOP window has to go there, not just this frame.
const AQ_CATALOG_URL = "/home/sporreleker";
function aqGoToCatalog(event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation(); // not a tap on the previous/next zones under it
  }
  try {
    window.top.location.href = AQ_CATALOG_URL;
  } catch {
    window.location.href = AQ_CATALOG_URL;
  }
}

// (Only one definition now — a duplicate simple version used to sit here
// too; being declared before this one, it was harmless — this one always
// won — but kept two definitions of the same function in one file, which is
// exactly the kind of thing that caused the shadowing bug fixed above.)
function navigateToScreen(url) {
  // Auto-preserve the current ?show=<id> (and any other) query params on
  // every navigation. Targets like show.html?screen=2 already carry their
  // own "?screen=N" - a plain "skip entirely if the url already has a '?'"
  // check (the old behaviour here) silently dropped ?show=<id> on every
  // such hop, which is what sent the player into the generic content.json
  // fallback instead of the real quiz. Merge instead: keep whatever the
  // target already specifies, add anything else from the current URL.
  const [urlPath, urlQuery] = url.split("?");
  const targetParams = new URLSearchParams(urlQuery || "");
  const currentParams = new URLSearchParams(window.location.search);
  currentParams.forEach((value, key) => {
    if (!targetParams.has(key)) targetParams.set(key, value);
  });
  const mergedQuery = targetParams.toString();
  url = mergedQuery ? `${urlPath}?${mergedQuery}` : urlPath;

  // Mark this as a legitimate in-quiz hop so guardDirectDeepLinkEntry()
  // (top of this file) doesn't bounce the next page back to the title
  // screen — see that function for why this exists.
  const markInternalNav = () => {
    try {
      sessionStorage.setItem("aq_internal_nav", "1");
    } catch {}
  };

  const mainContainer = document.getElementById("screen2FullScreen");

  if (mainContainer) {
    // Add Tailwind classes for fade-out effect
    mainContainer.classList.add(
      "opacity-0",
      "transition-opacity",
      "duration-500"
    );

    // Redirect after transition completes
    setTimeout(() => {
      markInternalNav();
      window.location.href = url;
    }, 500); // Matches Tailwind's 500ms duration
  } else {
    // Fallback if container not found
    markInternalNav();
    window.location.href = url;
  }
}

// ── SCREEN REVEAL ───────────────────────────────────────────────────────
// Fade the screen in only when it is complete: the page has loaded AND the
// quiz data is filled in. It used to fade in on load alone, and the data
// usually arrives later, so on every question the audio bar knob jumped back
// to 0 and the texts changed ("Melodi" -> "Stemme", question, artist) while
// the screen was already showing (client, 28 Nov 2026). The filling code is
// attached to the same data promise earlier (on DOMContentLoaded), so it
// always runs before this. Slow or failed data: shown anyway after maxWaitMs,
// so a screen is never left blank.
const AQ_REVEAL_MAX_WAIT_MS = 3000;
function revealScreenWhenReady(container, dataReady, maxWaitMs) {
  if (!container) return;
  let shown = false;
  const reveal = () => {
    if (shown) return;
    shown = true;
    container.classList.remove("opacity-0");
    container.classList.add("opacity-100", "transition-opacity", "duration-500");
  };
  setTimeout(reveal, maxWaitMs);
  Promise.resolve(dataReady).then(reveal, reveal);
}
window.addEventListener("load", () => {
  revealScreenWhenReady(
    document.getElementById("screen2FullScreen"),
    loadAudioQuizData(),
    AQ_REVEAL_MAX_WAIT_MS
  );
});
// ── END SCREEN REVEAL ───────────────────────────────────────────────────

// ---------------------- Drawer Logic -------------------------
document.addEventListener("DOMContentLoaded", () => {
  const showButton = document.querySelector(
    "[data-drawer-show='drawer-bottom-example']"
  );
  const drawer = document.getElementById("drawer-bottom-example");

  if (showButton && drawer) {
    const closeButton = drawer.querySelector(
      "[data-drawer-hide='drawer-bottom-example']"
    );

    // Show drawer when the button is clicked
    showButton.addEventListener("click", () => {
      drawer.classList.remove("transform-none");
      drawer.classList.add("translate-y-0");
    });

    // Hide drawer when the close button is clicked
    if (closeButton) {
      closeButton.addEventListener("click", () => {
        drawer.classList.remove("translate-y-0");
        drawer.classList.add("transform-none");
      });
    }
  }
});

// ---------------------- Fullscreen Button Logic -------------------------
function enterFullscreen() {
  const elem = getFullscreenDoc(document).documentElement; // top doc (shell)

  if (elem.requestFullscreen) {
    elem.requestFullscreen();
  } else if (elem.webkitRequestFullscreen) {
    elem.webkitRequestFullscreen(); // Safari
  } else if (elem.msRequestFullscreen) {
    elem.msRequestFullscreen(); // IE11
  } else {
    alert("Fullscreen not supported on this browser.");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const fullscreenBtn = document.getElementById("fullscreenBtn");
  if (fullscreenBtn) {
    fullscreenBtn.addEventListener("click", () => {
      enterFullscreen();

      const target = document.getElementById("screen2FullScreen");
      if (target) {
        target.classList.remove("opacity-0");
        target.classList.add("opacity-100");
      }
    });
  }
});
