"use strict";

const MAX_RECORDING_MS = 8000;
const SLOW_RATE = 0.7;

const $ = (id) => document.getElementById(id);
const player = new Audio(); // one shared player, so sounds never overlap

let deck = null;          // the word list (data/pl.json)
let index = 0;            // which card is on screen
let recorder = null;      // active MediaRecorder, if recording
let recordingUrl = null;  // your last recording (kept in memory only)
let turn = 0;             // goes up when playback or the card changes, to cancel old work

/* ---------- Showing cards ---------- */

function showCard() {
  resetCard();
  const done = index >= deck.cards.length;
  $("card").hidden = done;
  $("done").hidden = !done;
  $("progress").textContent = done ? "" : `${index + 1} / ${deck.cards.length}`;
  if (done) return;

  const card = deck.cards[index];
  $("category").textContent = card.category;
  $("nl").textContent = card.nl;
  $("target").textContent = card.target;
  $("hint").textContent = card.hint;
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
  const card = deck.cards[index];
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

// For now every rating just moves on; spaced repetition comes in step 4.
document.querySelectorAll("[data-rating]").forEach((button) => {
  button.addEventListener("click", () => {
    index++;
    showCard();
  });
});

$("restart").addEventListener("click", () => {
  index = 0;
  showCard();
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
  showCard();
  showCredits().catch(() => {});
}

start();
