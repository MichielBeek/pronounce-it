// Practice screen: listen, record yourself, compare and rate.

"use strict";

const MAX_RECORDING_MS = 8000;
const SLOW_RATE = 0.7;
const EXTRA_PRACTICE_SIZE = 20;
const AGAIN_GAP = 3; // "Opnieuw" brings a card back after this many other cards
const PROGRESS_KEY = "pronounce-it.progress.pl";

const $ = (id) => document.getElementById(id);
const player = new Audio(); // one shared player, so sounds never overlap

let deck = null;          // the word list (data/pl.json)
let queue = [];           // cards still to do; the first one is on screen
let card = null;          // the card on screen
let practising = false;   // extra practice: ratings don't change the schedule
let seen = new Set();     // cards rated since the app was opened
let saved = { cards: {}, newDay: "", newCount: 0 }; // your progress
let queueDay = "";        // the day the queue was made
let recorder = null;      // active MediaRecorder, if recording
let recordingUrl = null;  // your last recording (kept in memory only)
let turn = 0;             // goes up when playback or the card changes, to cancel old work

/* ---------- Saving progress (on this device only) ---------- */

function loadProgress() {
  try {
    const data = JSON.parse(localStorage.getItem(PROGRESS_KEY));
    if (data && data.cards) saved = data;
  } catch (error) {
    $("save-error").hidden = false;
  }
}

function saveProgress() {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(saved));
    $("save-error").hidden = true;
  } catch (error) {
    $("save-error").hidden = false;
  }
}

function newDoneToday() {
  return saved.newDay === SRS.day() ? saved.newCount : 0;
}

/* ---------- Sessions ---------- */

// Today's session: first the cards that are due, then today's new cards.
function startSession() {
  queueDay = SRS.day();
  practising = false;
  queue = [
    ...SRS.dueCards(deck.cards, saved.cards, queueDay),
    ...SRS.newCards(deck.cards, saved.cards, SRS.NEW_PER_DAY - newDoneToday()),
  ];
  showCard();
}

function moreNewCards() {
  practising = false;
  queue = SRS.newCards(deck.cards, saved.cards, SRS.NEW_PER_DAY);
  showCard();
}

// A random selection of cards you already know.
function extraPractice() {
  practising = true;
  queue = deck.cards
    .filter((c) => saved.cards[c.id])
    .map((c) => ({ c, order: Math.random() }))
    .sort((a, b) => a.order - b.order)
    .slice(0, EXTRA_PRACTICE_SIZE)
    .map((x) => x.c);
  showCard();
}

function rate(rating) {
  if (!card) return;
  if (!practising) {
    const today = SRS.day();
    if (!saved.cards[card.id]) {
      saved.newCount = newDoneToday() + 1;
      saved.newDay = today;
    }
    saved.cards[card.id] = SRS.schedule(saved.cards[card.id], rating, today);
    saveProgress();
  }
  seen.add(card.id);
  queue.shift();
  if (rating === "again") queue.splice(AGAIN_GAP, 0, card);
  showCard();
}

function describeNext() {
  const dates = Object.values(saved.cards).map((c) => c.due).sort();
  if (!dates.length) return "";
  const today = SRS.day();
  const tomorrow = SRS.addDays(today, 1);
  const first = dates[0] <= tomorrow ? tomorrow : dates[0];
  const count = dates.filter((d) => d <= first).length;
  const when = first === tomorrow
    ? "Morgen"
    : new Date(`${first}T12:00`).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" });
  return `${when}: ${count} ${count === 1 ? "kaart" : "kaarten"} te herhalen.`;
}

function showDone() {
  const unseen = SRS.newCards(deck.cards, saved.cards, SRS.NEW_PER_DAY).length;
  $("done-title").textContent = "Klaar voor nu!";
  $("done-count").textContent = seen.size
    ? `Je hebt ${seen.size} ${seen.size === 1 ? "kaart" : "kaarten"} geoefend.`
    : "Er staat nu niets klaar.";
  $("done-next").textContent = describeNext();
  $("more-new").hidden = unseen === 0;
  $("more-new").textContent = `Nog ${unseen} nieuwe ${unseen === 1 ? "kaart" : "kaarten"}`;
  $("practice").hidden = Object.keys(saved.cards).length === 0;
}

/* ---------- Showing cards ---------- */

function showCard() {
  resetCard();
  card = queue[0] || null;
  $("card").hidden = !card;
  $("done").hidden = Boolean(card);
  $("remaining").textContent = card ? `${practising ? "Extra · " : ""}nog ${queue.length}` : "";
  if (!card) {
    showDone();
    return;
  }

  $("category").textContent = card.category;
  $("nl").textContent = card.nl;
  $("target").textContent = card.target;
  $("hint").textContent = card.hint;
  $("hint").hidden = !card.hint;
  $("source").textContent = card.audio ? "Echte opname" : "Stem van je apparaat";
}

function resetCard() {
  stopPlayback();
  if (recorder) {
    recorder.discard = true;
    recorder.stop();
    recorder = null;
  }
  if (recordingUrl) URL.revokeObjectURL(recordingUrl);
  recordingUrl = null;
  setRecordingButton(false);
  $("play-mine").disabled = true;
  $("compare").disabled = true;
  $("message").textContent = "";
}

/* ---------- Playing sound ---------- */

function stopPlayback() {
  turn++;
  player.pause();
  if ("speechSynthesis" in window) speechSynthesis.cancel();
}

function playUrl(url, rate = 1) {
  return new Promise((resolve, reject) => {
    player.onended = resolve;
    player.onerror = reject;
    player.src = url;
    player.defaultPlaybackRate = rate;
    player.playbackRate = rate;
    player.preservesPitch = true;
    player.play().catch(reject);
  });
}

function polishVoice() {
  if (!("speechSynthesis" in window)) return null;
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("pl"));
  // Prefer a better-quality voice if the device has one.
  return voices.find((v) => /enhanced|premium|natural/i.test(v.name)) || voices[0] || null;
}

function speak(text, rate) {
  return new Promise((resolve, reject) => {
    const voice = polishVoice();
    if (!voice) {
      reject(new Error("no-voice"));
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text.replace("…", ""));
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = rate;
    utterance.onend = resolve;
    utterance.onerror = reject;
    speechSynthesis.speak(utterance);
  });
}

// Plays the example for the current card: the recording, or else the device voice.
function playExample(slow = false) {
  if (card.audio) return playUrl(card.audio, slow ? SLOW_RATE : 1);
  return speak(card.target, slow ? 0.6 : 0.95);
}

function showPlaybackError(error, myTurn) {
  if (myTurn !== turn) return; // interrupted on purpose, not a real problem
  $("message").textContent = error && error.message === "no-voice"
    ? "Geen Poolse stem gevonden op dit apparaat. Installeer de Poolse stem in de instellingen."
    : "Afspelen is niet gelukt. Probeer het nog eens.";
}

async function listen(action) {
  if (recorder) return; // don't play into your own recording
  stopPlayback();
  const myTurn = turn;
  $("message").textContent = "";
  try {
    await action(myTurn);
  } catch (error) {
    showPlaybackError(error, myTurn);
  }
}

async function compare(myTurn) {
  await playExample();
  await new Promise((r) => setTimeout(r, 400));
  if (myTurn === turn) await playUrl(recordingUrl);
}

/* ---------- Recording ---------- */

function setRecordingButton(isRecording) {
  $("record").textContent = isRecording ? "⏹ Stop" : "🎙 Neem op";
  $("record").classList.toggle("recording", isRecording);
}

async function toggleRecording() {
  if (recorder) {
    recorder.stop();
    return;
  }
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    $("message").textContent = "Opnemen kan hier niet. Open de app via een beveiligd adres (https).";
    return;
  }

  stopPlayback();
  const myTurn = turn;
  $("message").textContent = "";
  $("record").disabled = true;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    if (myTurn === turn) {
      $("message").textContent = "Geen toegang tot de microfoon. Sta de microfoon toe en probeer opnieuw.";
    }
    return;
  } finally {
    $("record").disabled = false;
  }

  // The card changed while we waited for permission: release the microphone.
  if (myTurn !== turn) {
    stream.getTracks().forEach((t) => t.stop());
    return;
  }

  const chunks = [];
  const mine = new MediaRecorder(stream);
  const timeout = setTimeout(() => mine.state === "recording" && mine.stop(), MAX_RECORDING_MS);

  mine.ondataavailable = (event) => chunks.push(event.data);
  mine.onstop = () => {
    clearTimeout(timeout);
    stream.getTracks().forEach((t) => t.stop());
    if (mine.discard) return;
    recorder = null;
    setRecordingButton(false);
    if (recordingUrl) URL.revokeObjectURL(recordingUrl);
    recordingUrl = URL.createObjectURL(new Blob(chunks, { type: mine.mimeType }));
    $("play-mine").disabled = false;
    $("compare").disabled = false;
  };

  mine.start();
  recorder = mine;
  setRecordingButton(true);
}

/* ---------- Buttons ---------- */

$("play").addEventListener("click", () => listen(() => playExample()));
$("play-slow").addEventListener("click", () => listen(() => playExample(true)));
$("play-mine").addEventListener("click", () => listen(() => playUrl(recordingUrl)));
$("compare").addEventListener("click", () => listen(compare));
$("record").addEventListener("click", toggleRecording);

document.querySelectorAll("[data-rating]").forEach((button) => {
  button.addEventListener("click", () => rate(button.dataset.rating));
});

$("more-new").addEventListener("click", moreNewCards);
$("practice").addEventListener("click", extraPractice);

// A phone keeps the app open for days: start a new session when the date has changed.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && deck && $("words").hidden && queueDay !== SRS.day()) {
    seen = new Set();
    startSession();
  }
});

/* ---------- Start ---------- */

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}

async function showCredits() {
  const credits = await loadJson("audio/pl/credits.json");
  for (const credit of credits) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = credit.source;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = credit.file;
    item.append(link, ` – ${credit.author} (${credit.license})`);
    $("credit-list").append(item);
  }
}

async function start() {
  if ("speechSynthesis" in window) speechSynthesis.getVoices(); // voices load in the background
  try {
    deck = await loadJson("data/pl.json");
  } catch (error) {
    $("load-error").hidden = false;
    return;
  }
  loadProgress();
  loadOwnWords();
  deck.baseCards = deck.cards;
  deck.cards = [...ownWords, ...deck.baseCards];
  startSession();
  showCredits().catch(() => {});
}

// Offline support (only works on https or on your own PC).
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
