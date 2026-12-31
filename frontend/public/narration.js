// Reads a segment aloud. Every slide or topic is one part: the slide first, then its notes.
// The recordings in backend/content/narration are named after the text they speak. A lesson
// that was edited or added later has no recording, so a voice on the device reads it.

// How to say what a voice would otherwise read wrongly, such as IT as the word "it".
const sayings = [
  [/\bPalC\b/gi, "Pal C"],
  [/\bPOSH\b/g, "posh"],
  [/\bSONiC\b/g, "Sonic"],
  [/\bVLAN(s?)\b/g, "V lan$1"],
  [/\bPINs\b/g, "pins"],
  [/\bresumes\b/g, "résumés"],
  [/\bMs (?=[A-Z])/g, "Miz "],
  [/(\d) ms\b/g, "$1 milliseconds"],
  [/(\d) ?% ?/g, "$1 percent "],
  [/(\d) ([ap])m\b/g, (_, digit, half) => digit + " " + half.toUpperCase() + "M"],
  [/\b(\d+)\.(\d+)\.(\d+)\.(\d+)\/(\d+)/g, "$1 dot $2 dot $3 dot $4 slash $5"],
  [/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, (_, hour, minute) =>
    [hour % 12 || 12, minute === "00" ? "" : minute.replace(/^0/, "oh "), hour > 12 ? "PM" : minute === "00" ? "AM" : ""]
      .filter(Boolean)
      .join(" ")],
  [/\b(IT|IC|PII|IST|IDTA|CPRA)\b/g, (word) => word.split("").join(" ")],
  // A separate letter A in the middle would be read as the article.
  [/\b(ATS|DSAR)\b/g, (word) => word.split("").join(".")],
  [/\buk\b/g, "UK"],
];
function spoken(text) {
  let line = text
    .replace(/[[\]]/g, "")
    .replace(/\s*(→|->)\s*/g, ", then ")
    .replace(/\s*\|\s*/g, ", ")
    .replace(/&/g, "and")
    .replace(/\s+\/\s+/g, ", ")
    .replace(/(\D)\/(?=\D)/g, "$1 or ")
    .replace(/[–—]/g, ", ")
    .replace(/_/g, " ")
    // Capital letters are a slide style. A voice may spell them out.
    .replace(/\b(?!POSH\b|HRMS\b|GDPR\b|DPDP\b|CCPA\b|CPRA\b|DSAR\b|IDTA\b)[A-Z]{4,}\b/g, (word) => word.toLowerCase());
  for (const [pattern, words] of sayings) line = line.replace(pattern, words);
  line = line.replace(/\s+([,.;:?!])/g, "$1").replace(/,\s*,/g, ",").replace(/\s+/g, " ").trim();
  return line.charAt(0).toUpperCase() + line.slice(1);
}
// Lines of a slide or a note, without page numbers, footers, bullets and commands.
function readableLines(text) {
  const lines = [];
  let open = false; // The last line continues: broken in the middle, or a title in capitals.
  for (const raw of (text || "").split(/[\r\n\v]+/)) {
    const line = raw.replace(/^\s*[•·▪*-]\s+/, "").trim();
    const skip =
      !line ||
      line.startsWith("$ ") ||
      /^\d{1,2}$/.test(line) ||
      /^\d{1,2}\s*\|/.test(line) ||
      /^PALC (LEARN|NETWORKS)\s*\|/i.test(line);
    if (skip) {
      open = false;
      continue;
    }
    // A slide breaks long lines and titles. The pieces belong to one sentence.
    const capitals = /^[A-Z]{2,12}$/.test(line);
    if (
      lines.length &&
      !/^\s*[•▪]/.test(raw) &&
      (open === "line" || (open === "capitals" && capitals) || /^[a-z&]/.test(line))
    )
      lines[lines.length - 1] += " " + line;
    else lines.push(line);
    open = /[^.!?:]\s$/.test(raw) ? "line" : capitals ? "capitals" : false;
  }
  return lines;
}
const sentencesOf = (line) =>
  line
    .replace(/([a-z0-9)\]]) (In this case, record )/g, "$1. $2")
    .split(/(?<=[.!?][”’")]?)\s+(?=[“‘"([]?[A-Z0-9])/)
    .filter((s) => /[a-z0-9]/i.test(s));
const plainWords = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

// Paragraphs to read. A slide is read in full. Its notes leave out what this segment has
// already said, because they often repeat the slide, sometimes behind an opening such as
// "In practice:".
function paragraphsOf(text, heard, full = false) {
  return readableLines(text)
    .map((line) =>
      sentencesOf(line)
        .filter((sentence) => {
          const whole = plainWords(sentence),
            after = plainWords(sentence.replace(/^[^:]{3,60}:\s+/, "")),
            key = after.split(" ").length > 3 ? after : whole;
          const repeated = heard.has(key);
          heard.add(key);
          return full || !repeated;
        })
        .map((s) => spoken(s).replace(/([^.!?:,;”’"])$/, "$1."))
        .join(" "),
    )
    .filter(Boolean);
}
const topicTitle = (label) =>
  (label || "").replace(/^(slide|reading)\s+\d+\b[\s\u00b7:\u2013\u2014-]*/i, "");

// One part for each slide with the notes about it, then the note for the trainee's role.
function narrationParts(l) {
  const heard = new Set(),
    slides = (l.files || []).flatMap((file) => file.slides || []);
  const read = (...texts) => texts.flatMap((text) => paragraphsOf(text, heard));
  const parts = [];
  if (slides.length) {
    const notes = slides.map(() => []);
    l.topics.forEach((t, i) => {
      const number = Number(/^slide\s+(\d+)/i.exec(t.label || "")?.[1]);
      let at = slides.findIndex((s) => s.number === number);
      if (at < 0)
        at = slides.findIndex((s) => readableLines(s.text)[0] === t.label);
      if (at < 0) at = l.topics.length === slides.length ? i : slides.length - 1;
      notes[at].push(t);
    });
    slides.forEach((s, i) =>
      parts.push({
        slide: i,
        paragraphs: [
          ...paragraphsOf(s.text, heard, true),
          ...notes[i].flatMap((t) => read(topicTitle(t.label), t.body, t.detail)),
        ],
      }),
    );
  } else
    l.topics.forEach((t, i) =>
      parts.push({ slide: i, paragraphs: read(topicTitle(t.label), t.body, t.detail) }),
    );
  if (l.roleNote)
    parts.push({ slide: null, paragraphs: ["In your role.", ...read(l.roleNote)] });
  return parts
    .filter((part) => part.paragraphs.length)
    .map((part) => ({ ...part, key: narrationKey(part.paragraphs.join("\n")) }));
}
// A short fingerprint of the text. The browser's own hashing needs HTTPS, so it is not used.
function narrationKey(text) {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, "0") + (a >>> 0).toString(16).padStart(8, "0");
}

// The lesson being read. It stays until another page opens, so Listen can continue.
let narrator = null;
const narrationBar = () =>
  `<div class="listenBar">${btn("Listen", "listen()", "headphones", "light")}<small role="status"></small></div>`;
function openNarrator() {
  if (narrator?.lesson === reading) return narrator;
  const parts = narrationParts(reading);
  narrator = {
    lesson: reading,
    parts,
    at: Math.min(position(reading, "narration"), parts.length - 1),
    from: position(reading, "narrationTime"),
    playing: false,
    audio: new Audio(),
  };
  return narrator;
}
function listen() {
  const n = openNarrator();
  if (!n.parts.length) return toast("This segment has no text to read aloud.");
  if (n.playing) return pauseNarration();
  playPart(n, n.at, n.from);
}
function pauseNarration() {
  if (!narrator?.playing) return;
  narrator.playing = false;
  narrator.audio.pause();
  window.speechSynthesis?.cancel();
  showNarration(narrator);
}
function stopNarration() {
  pauseNarration();
  narrator = null;
}
// The trainee turned to another slide, so reading continues, or later starts, from there.
function narrateFrom(slide) {
  const n = openNarrator(),
    at = n.parts.findIndex((part) => part.slide === slide);
  if (at < 0) return;
  if (n.playing) return playPart(n, at);
  savePlace(n, at);
  showNarration(n);
}
// For a recording, from is in seconds. For a voice on the device, it is a sentence number.
function savePlace(n, at, from = 0) {
  n.at = at;
  n.from = from;
  remember(n.lesson, "narration", at);
  remember(n.lesson, "narrationTime", from);
}
function showNarration(n) {
  const bar = document.querySelector(".listenBar");
  if (!bar) return;
  const { slide } = n.parts[n.at],
    slides = n.parts.filter((part) => part.slide !== null).length,
    place = slide === null ? "the note for your role" : `slide ${slide + 1} of ${slides}`;
  bar.querySelector("button").firstChild.nodeValue = n.playing ? "Pause" : "Listen";
  bar.querySelector("small").textContent = n.playing ? "Reading " + place : "Starts at " + place;
}
function playPart(n, at, from = 0) {
  const part = n.parts[at],
    { audio } = n;
  // A device voice reports the end of a sentence that was cut off. This tells them apart.
  const turn = (n.turn = {}),
    active = () => narrator === n && n.playing && n.turn === turn;
  window.speechSynthesis?.cancel();
  audio.pause();
  n.playing = true;
  savePlace(n, at, from);
  clearInterval(timer);
  timer = null;
  if (part.slide !== null) showNarratedSlide(part.slide);
  showNarration(n);
  audio.onloadedmetadata = () => {
    if (from && from < audio.duration) audio.currentTime = from;
  };
  audio.ontimeupdate = () => {
    if (active() && audio.currentTime) savePlace(n, at, Math.floor(audio.currentTime));
  };
  audio.onended = () => active() && nextPart(n);
  audio.onerror = () => active() && speakPart(n, active);
  audio.src = "/api/narration?key=" + part.key;
  audio.play().catch((e) => {
    // The browser wants another click before it plays sound.
    if (e.name === "NotAllowedError" && active()) pauseNarration();
  });
}
function nextPart(n) {
  if (n.at < n.parts.length - 1) return playPart(n, n.at + 1);
  n.playing = false;
  savePlace(n, 0);
  showNarration(n);
  document.querySelector(".listenBar small").textContent = "Finished";
}
function showNarratedSlide(index) {
  const figure = document.querySelectorAll(".presentationViewer figure")[index];
  if (figure) {
    const viewer = figure.closest(".presentationViewer");
    showPresentationSlide(viewer, [...viewer.querySelectorAll("figure")].indexOf(figure));
  } else {
    slide = index;
    drawSlide();
  }
}
// An English voice that works on the device itself. Other voices send the text to the
// company that made the browser.
function deviceVoice() {
  const score = ({ name, lang }) =>
    (/natural/i.test(name) ? 10 : 0) + ["en-US", "en-GB", "en-IN"].indexOf(lang.replace("_", "-"));
  return speechSynthesis
    .getVoices()
    .filter((voice) => voice.localService && /^en\b/i.test(voice.lang.replace("_", "-")))
    .sort((a, b) => score(b) - score(a))[0];
}
// Browsers stop in the middle of a long text, so each sentence is sent separately.
function speakPart(n, active) {
  if (!window.speechSynthesis) {
    pauseNarration();
    return toast("Audio is unavailable in this browser.");
  }
  const { at } = n,
    pieces = n.parts[at].paragraphs.flatMap((text) => text.split(/(?<=[.!?][”’")]?)\s+/));
  const say = (i) => {
    if (i >= pieces.length) return nextPart(n);
    savePlace(n, at, i);
    const words = (n.words = new SpeechSynthesisUtterance(pieces[i]));
    words.voice = deviceVoice() || null;
    words.lang = words.voice?.lang || "en-GB";
    words.onend = () => active() && say(i + 1);
    words.onerror = () => {
      if (!active()) return;
      pauseNarration();
      toast("Audio is unavailable in this browser.");
    };
    speechSynthesis.speak(words);
  };
  say(n.from < pieces.length ? n.from : 0);
}
// Some browsers load the list of voices only after it is first asked for.
globalThis.speechSynthesis?.getVoices();
