// Screen to add, edit and delete your own words.

"use strict";

// The "Woord toevoegen" screen: your own words, saved on this device only.
// Uses helpers from app.js, so this file is loaded after it.

const WORDS_KEY = "pronounce-it.words.pl";
const OWN_CATEGORY = "Eigen woorden";

let ownWords = [];     // [{ id, category, nl, target, hint }]
let editingId = null;  // id of the word being edited, or null for a new one
let wordsChanged = false;

function loadOwnWords() {
  try {
    const data = JSON.parse(localStorage.getItem(WORDS_KEY));
    if (Array.isArray(data)) ownWords = data;
  } catch (error) {
    $("save-error").hidden = false;
  }
}

// Saves the new list; only if that works does the app start using it.
function storeOwnWords(words) {
  try {
    localStorage.setItem(WORDS_KEY, JSON.stringify(words));
  } catch (error) {
    $("word-message").textContent = "Opslaan is niet gelukt in deze browser.";
    return false;
  }
  ownWords = words;
  // Own words go first, so they're offered before unseen words from the list.
  deck.cards = [...ownWords, ...deck.baseCards];
  wordsChanged = true;
  return true;
}

function renderOwnWords() {
  const list = $("own-list");
  list.textContent = "";
  $("own-empty").hidden = ownWords.length > 0;

  for (const word of ownWords) {
    const item = document.createElement("li");
    const text = document.createElement("div");
    const target = document.createElement("strong");
    target.lang = "pl";
    target.textContent = word.target;
    text.append(target, document.createElement("br"), word.nl);

    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "Wijzig";
    edit.setAttribute("aria-label", `Wijzig ${word.target}`);
    edit.addEventListener("click", () => editWord(word));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Verwijder";
    remove.setAttribute("aria-label", `Verwijder ${word.target}`);
    remove.addEventListener("click", () => removeWord(word));

    item.append(text, edit, remove);
    list.append(item);
  }
}

function clearForm() {
  editingId = null;
  $("word-form").reset();
  $("word-save").textContent = "Bewaar";
  $("word-cancel").hidden = true;
}

function editWord(word) {
  editingId = word.id;
  $("word-nl").value = word.nl;
  $("word-target").value = word.target;
  $("word-hint").value = word.hint;
  $("word-save").textContent = "Bewaar wijziging";
  $("word-cancel").hidden = false;
  $("word-message").textContent = "";
  $("word-nl").focus();
}

function removeWord(word) {
  if (!confirm(`"${word.target}" verwijderen?`)) return;
  if (!storeOwnWords(ownWords.filter((w) => w.id !== word.id))) return;
  delete saved.cards[word.id];
  saveProgress();
  if (editingId === word.id) clearForm();
  $("word-message").textContent = "Verwijderd.";
  renderOwnWords();
}

function submitWord(event) {
  event.preventDefault();
  const word = {
    id: editingId || `own-${Date.now()}`,
    category: OWN_CATEGORY,
    nl: $("word-nl").value.trim(),
    target: $("word-target").value.trim(),
    hint: $("word-hint").value.trim(),
  };
  if (!word.nl || !word.target) {
    $("word-message").textContent = "Vul de Nederlandse betekenis en het Poolse woord in.";
    return;
  }
  const words = editingId
    ? ownWords.map((w) => (w.id === editingId ? word : w))
    : [...ownWords, word];
  if (!storeOwnWords(words)) return;
  clearForm();
  $("word-message").textContent = `"${word.target}" is bewaard.`;
  renderOwnWords();
}

async function testVoice() {
  const text = $("word-target").value.trim();
  if (!text) {
    $("word-message").textContent = "Typ eerst het Poolse woord.";
    return;
  }
  stopPlayback();
  const myTurn = turn;
  $("word-message").textContent = "";
  try {
    await speak(text, 0.95);
  } catch (error) {
    if (myTurn !== turn) return;
    $("word-message").textContent = error.message === "no-voice"
      ? "Geen Poolse stem gevonden op dit apparaat."
      : "Afspelen is niet gelukt. Probeer het nog eens.";
  }
}

function openWords() {
  if (!deck) return;
  resetCard(); // stops sound and any recording
  wordsChanged = false;
  clearForm();
  renderOwnWords();
  $("word-message").textContent = "";
  $("card").hidden = true;
  $("done").hidden = true;
  $("remaining").textContent = "";
  $("open-words").hidden = true;
  $("words").hidden = false;
}

function closeWords() {
  stopPlayback();
  $("words").hidden = true;
  $("open-words").hidden = false;
  if (wordsChanged) startSession(); // rebuild, so changes show up
  else showCard();
}

$("open-words").addEventListener("click", openWords);
$("close-words").addEventListener("click", closeWords);
$("word-form").addEventListener("submit", submitWord);
$("word-test").addEventListener("click", testVoice);
$("word-cancel").addEventListener("click", () => {
  clearForm();
  $("word-message").textContent = "";
});

start(); // app.js defines start(); it runs here, once both files are loaded
