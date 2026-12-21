const main = document.querySelector("main"),
  notice = document.querySelector("#notice");
let user,
  outline,
  roles,
  slide = 0,
  timer,
  speech,
  quiz = false,
  opened = null,
  busy = false,
  exitPending = false;
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (n) => '<i data-lucide="' + n + '"></i>';
const brand = '<div class="brand">' + icon("layers-3") + "Palc Networks</div>";
const btn = (label, fn, ic = "arrow-right", cls = "") =>
  '<button type="button" class="' +
  cls +
  '" onclick="' +
  fn +
  '">' +
  label +
  icon(ic) +
  "</button>";
const date = (n) =>
  new Date(n).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
function toast(s) {
  notice.textContent = s;
  setTimeout(() => {
    if (notice.textContent === s) notice.textContent = "";
  }, 5000);
}
function stop() {
  clearInterval(timer);
  timer = null;
  window.speechSynthesis?.cancel();
}
function paint(html) {
  stop();
  main.innerHTML = html;
  lucide.createIcons();
  window.scrollTo(0, 0);
}
async function api(path, data) {
  const response = await fetch(
    "/api/" + path,
    data === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
  );
  const body = await response.json();
  if (!response.ok) {
    if (response.status === 401) login();
    throw Error(body.error);
  }
  if (body.user) user = body.user;
  if (body.outline) outline = body.outline;
  if (body.roles) roles = body.roles;
  return body;
}
window.onunhandledrejection = (e) => toast(e.reason.message);
async function init() {
  try {
    const data = await api("state");
    if (data.admin) admin(data.learners);
    else if (user.name) home();
    else enroll();
  } catch (e) {
    if (e.message !== "Please sign in.") toast(e.message);
  }
}
function welcome(form) {
  paint(
    '<div class="welcome"><section>' +
      brand +
      '<div class="form">' +
      form +
      '</div><small>© Palc Networks &nbsp; · &nbsp; Learning portal</small></section><aside><div class="eyebrow">New hire onboarding</div><h2>Your first week<br>at Palc Networks</h2><p>Explore six modules at your own pace and earn your certificate in seven days.</p></aside></div>',
  );
}
function login() {
  quiz = false;
  welcome(`<h1>Welcome back</h1><p>Sign in to continue your training.</p>
  <form onsubmit="signIn(event)"><label>Employee ID<span>${icon("badge")}<input name="id" placeholder="Enter your employee ID" autocomplete="username" required></span></label>
  <label>Password<span>${icon("lock-keyhole")}<input name="password" placeholder="Enter your password" type="password" autocomplete="current-password" required><button type="button" aria-label="Show or hide password" class="bare" onclick="const p=this.previousElementSibling;p.type=p.type==='text'?'password':'text'">${icon("eye")}</button></span></label>
  <button>Sign in ${icon("arrow-right")}</button></form>
  <div class="demo"><b>Demo access</b><small>Use password <strong>demo</strong> with any sample ID.</small>
  <div class="row">${["DEMO01", "DEMO02", "ADMIN"].map((id) => '<button class="light" onclick="fill(this)">' + id + "</button>").join("")}</div></div>`);
}
function fill(el) {
  const f = document.forms[0].elements;
  f.namedItem("id").value = el.textContent;
  f.password.value = "demo";
}
async function signIn(e) {
  e.preventDefault();
  await api("login", Object.fromEntries(new FormData(e.target)));
  init();
}
async function logout() {
  await api("logout", {});
  login();
}
function enroll() {
  welcome(`<h1>Set up your profile</h1><p>Your seven days start when you begin.</p>
  <form onsubmit="startCourse(event)"><label>Full name for certificate<span><input name="name" required maxlength="50"></span></label>
  <label>Role applied for<span><select name="role">${roles.map((r) => "<option>" + r + "</option>").join("")}</select></span></label>
  <label>Years of experience<span><input name="years" type="number" min="0" max="80" required placeholder="0 for a fresher"></span></label>
  <button>Begin training ${icon("arrow-right")}</button></form>${btn("Sign out", "logout()", "log-out", "bare")}`);
}
async function startCourse(e) {
  e.preventDefault();
  const b = Object.fromEntries(new FormData(e.target));
  b.years = Number(b.years);
  await api("enroll", b);
  home();
}
function shell(content, label = user?.id) {
  paint(
    "<header>" +
      brand +
      '<div class="row"><b>' +
      esc(label) +
      "</b>" +
      btn("Sign out", "logout()", "log-out", "bare") +
      '</div></header><div class="wrap">' +
      content +
      "</div>",
  );
}
const current = () => outline[user.module].lessons[user.segment];
function home() {
  const u = user,
    done = u.module === outline.length,
    expired = !u.completed && Date.now() > u.deadline;
  const action = u.completed
    ? '<a class="button" href="/api/certificate">Download certificate ' +
      icon("download") +
      "</a>"
    : expired
      ? "Deadline passed"
      : done
        ? btn("Submit training", "submitCourse()", "send")
        : btn(
            u.active
              ? "Resume assessment"
              : u.round > 1 && !u.segment
                ? "Restart module"
                : u.module || u.segment
                  ? "Continue learning"
                  : "Start learning",
            u.active ? "rules()" : "lesson()",
          );
  shell(`<div class="eyebrow">Sample course &nbsp; / &nbsp; ${esc(u.role)}</div><h1>Welcome, ${esc(u.name.split(" ")[0])}</h1>
  <section class="hero"><div class="eyebrow">${done ? "All modules passed" : "Module 0" + (u.module + 1) + " &nbsp; / &nbsp; Segment " + (u.segment + 1)}</div>
  <h2>${u.completed ? "Certificate earned" : done ? "Ready to submit" : current().name}</h2>${action}</section>
  <div class="stats"><b>${u.module} of 6 modules complete</b><progress value="${2 * u.module + u.segment}" max="12"></progress>
  <span>${icon("calendar-days")} ${u.completed ? "Submitted " + date(u.completed) : "Due " + date(u.deadline)}</span></div>
  <h3>Your learning path</h3>${outline.map((m, i) => `<button class="module" ${i !== u.module || expired ? "disabled" : ""} onclick="${u.active ? "rules()" : "lesson()"}"><span class="symbol">${icon(m.icon)}</span><div><small>Module 0${i + 1}</small>${m.title}<small>${m.lessons.map((s) => s.name).join(" · ")}</small></div>${icon(i < u.module ? "circle-check" : i === u.module ? "arrow-right" : "lock")}</button>`).join("")}
  <p>Pass both segment puzzles to unlock the next module. If you need to retry a module, start again from its first lesson. Submit all six modules within seven days.</p>`);
}
async function submitCourse() {
  await api("submit", {});
  home();
}
const intros = [
  [
    "Your first week",
    "You have seven days to finish six modules and submit your training. Your dashboard keeps your place between visits.",
    "Finding support",
    "A quick question can save hours. Choose the right person by identifying whether you need a decision, a record or technical help.",
  ],
  [
    "Set expectations",
    "When a task changes, tell the people doing the work and those waiting for it. A short update can prevent duplicate work.",
    "Working together",
    "Make room for different voices in a meeting. Pay attention to who gets credit and who may need help taking part.",
  ],
  [
    "Protect your account",
    "Your account connects you to shared resources. Protect it when you sign in, read messages and step away.",
    "Protect shared information",
    "Once a document leaves your control it can be hard to retrieve. Check the audience and the contents before sending it.",
  ],
  [
    "Make work visible",
    "A task record should tell a teammate whether work can proceed. Change the status whenever the situation changes.",
    "Keep work moving",
    "Imagine a teammate taking over tomorrow morning. Leave enough detail for them to start without waiting for you.",
  ],
  [
    "Agree on the task",
    "Before you begin, find out what the recipient expects. Ask how they will decide whether the result meets their needs.",
    "Check the result",
    "Compare the finished work with the request. Review it once more from the perspective of the person who will use it.",
  ],
  [
    "Hear the customer",
    "Give the customer a chance to explain what happened. Check your understanding before you suggest a solution.",
    "Bring in the right help",
    "When a request needs another team, explain what you know and what decision or action you need from them.",
  ],
];
let playing;
function lesson(intro = user.segment === 0) {
  const m = outline[user.module],
    a = intros[user.module];
  const l = (playing = intro
    ? {
        name: m.title,
        topics: [
          { label: a[0], body: a[1] },
          { label: m.lessons[0].name, body: m.lessons[0].topics[0].body },
          { label: a[2], body: a[3] },
          { label: m.lessons[1].name, body: m.lessons[1].topics[0].body },
        ],
      }
    : current());
  shell(`${btn("My training", "home()", "house", "bare")}<div class="eyebrow">${intro ? "Module " + (user.module + 1) + " overview" : m.title + " / Segment " + (user.segment + 1)}</div><h1>${l.name}</h1>
  <section id="show"></section><div class="row controls">${btn("Back", "move(-1)", "chevron-left", "light")}${btn("Play", "playSlides()", "play", "light")}${btn("Next", "move(1)", "chevron-right", "light")}</div>
  <div class="reading"><div class="row"><h3>Lesson notes</h3>${btn("Listen", "listen()", "headphones", "bare")}</div>
  ${l.topics.map((t) => "<h4>" + t.label + "</h4><p>" + t.body + "</p>").join("")}
  ${intro ? btn("Start first segment", "lesson(false)") : btn("Go to assessment", "rules()")}</div>`);
  slide = 0;
  drawSlide();
  playSlides();
}
function drawSlide() {
  const t = playing.topics[slide];
  document.querySelector("#show").innerHTML =
    `<div class="bar" style="width:${(slide + 1) * 25}%"></div><div><div class="eyebrow">Slide 0${slide + 1} / 04</div><h2>${t.label}</h2><p>${t.body}</p></div><section><b>${playing.name}</b>${playing.topics.map((v, i) => '<div class="' + (i === slide ? "highlight" : "") + '">' + v.label + "</div>").join("")}</section>`;
}
function pauseSlides() {
  clearInterval(timer);
  timer = null;
  document.querySelector(".controls button:nth-child(2)").firstChild.nodeValue =
    "Play";
}
function move(delta) {
  pauseSlides();
  slide = (slide + delta + 4) % 4;
  drawSlide();
}
function playSlides() {
  if (timer) return pauseSlides();
  if (slide === 3) {
    slide = 0;
    drawSlide();
  }
  document.querySelector(".controls button:nth-child(2)").firstChild.nodeValue =
    "Pause";
  timer = setInterval(() => {
    if (slide === 3) return pauseSlides();
    slide++;
    drawSlide();
  }, 5000);
}
function listen() {
  if (!window.speechSynthesis)
    return toast("Read aloud is unavailable in this browser.");
  pauseSlides();
  const b = document.querySelector(".reading button");
  if (speechSynthesis.speaking) {
    speechSynthesis.cancel();
    b.firstChild.nodeValue = "Listen";
    return;
  }
  speech = new SpeechSynthesisUtterance(
    playing.topics.map((t) => t.label + ". " + t.body).join(" "),
  );
  b.firstChild.nodeValue = "Stop";
  speech.onend = () => (b.firstChild.nodeValue = "Listen");
  speechSynthesis.speak(speech);
}
function rules() {
  shell(`${btn("Dashboard", "home()", "house", "bare")}<article><div class="eyebrow">Segment puzzle</div><h1>${current().name}</h1>
  <p>Choose any tile and select one answer. Each answer is final. The puzzle ends automatically when you pass or use all 16 tiles.</p>
  <p>Stay in full screen. We record each exit. You’ll get two warnings. On the third exit you’ll be signed out and this attempt will end.</p>
  <p>If you need to retry after a failed puzzle, you’ll repeat the whole module with fresh questions.</p>
  ${btn(user.active ? "Resume assessment" : "Start assessment", "begin()", "maximize")}</article>`);
}
async function begin() {
  if (!document.fullscreenEnabled || !("onfullscreenchange" in document))
    return toast("Use a browser that supports full-screen assessments.");
  try {
    await document.documentElement.requestFullscreen();
    await api("start", {});
    quiz = true;
    opened = null;
    if (document.fullscreenElement) grid();
    else await onExit();
  } catch (e) {
    if (document.fullscreenElement) await document.exitFullscreen();
    toast(e.message);
  }
}
function grid() {
  if (!quiz || !document.fullscreenElement) return;
  paint(`<div class="exam"><div class="eyebrow">Segment puzzle</div><h2>${current().name}</h2><p>Choose any available tile.</p>
  <div class="grid">${user.active.tiles.map((t, i) => "<button " + (!t ? "disabled" : "") + ' onclick="flip(' + i + ')">' + (t ? String(i + 1).padStart(2, "0") : icon("check")) + "</button>").join("")}</div></div>`);
}
function flip(i) {
  opened = i;
  const t = user.active.tiles[i];
  paint(
    `<article class="question"><div class="eyebrow">Tile ${i + 1}</div><h3>${esc(t.question)}</h3>${t.options.map((s, k) => '<button class="option" onclick="answer(' + k + ')">' + String.fromCharCode(65 + k) + ". &nbsp; " + esc(s) + "</button>").join("")}${btn("Choose another tile", "grid()", "grid-2x2", "bare")}</article>`,
  );
}
async function answer(k) {
  if (busy || !quiz || !document.fullscreenElement) return;
  busy = true;
  try {
    const { result } = await api("answer", { tile: opened, answer: k });
    if (result) {
      quiz = false;
      if (document.fullscreenElement) await document.exitFullscreen();
      shell(
        "<article><h2>" +
          (result === "passed"
            ? "You passed this assignment!"
            : "Please retry this module.") +
          "</h2>" +
          btn("Back to training", "home()") +
          "</article>",
      );
    } else grid();
  } finally {
    busy = false;
    if (exitPending) {
      exitPending = false;
      onExit();
    }
  }
}
async function onExit() {
  if (!quiz || document.fullscreenElement) return;
  paint("<article>Assessment paused</article>");
  if (busy) {
    exitPending = true;
    return;
  }
  // Disarm until a successful re-entry. Browsers can queue multiple change events.
  quiz = false;
  const r = await api("exit", {});
  if (r.logout) {
    login();
    return toast("You were signed out after three full-screen exits.");
  }
  paint(
    "<article><h2>You exited full-screen mode.</h2><p>" +
      (user.active.exits === 2
        ? "One more exit will log you out."
        : "Please return to the assessment.") +
      "</p>" +
      btn("Return to full screen", "begin()", "maximize") +
      "</article>",
  );
}
document.addEventListener("fullscreenchange", onExit);
function admin(list) {
  shell(
    '<div class="eyebrow">Administrator</div><h1>Training records</h1>' +
      btn("Refresh", "init()", "refresh-cw", "light") +
      (list.length ? "" : "<p>No trainees have enrolled yet.</p>") +
      list
        .map(
          (u) => `<article><h3>${esc(u.name)} · ${u.id}</h3>
  <p>${esc(u.role)} · ${u.years} years · ${u.module}/6 modules · Due ${date(u.deadline)}</p>
  ${u.shortage ? "<b>More questions required</b>" : ""}${u.cert ? "Certificate ID " + u.cert : ""}
  ${[...u.history, ...(u.active ? [u.active] : [])]
    .map(
      (
        a,
      ) => `<details><summary>${outline[a.module].lessons[a.segment].name} · ${a.result || "Active"} · ${a.correct}/${a.count} correct · Best streak ${a.best} · Exits ${a.exits.length}</summary>
  <p>Started ${date(a.started)}. Full-screen exits ${a.exits.map(date).join(", ") || "none"}.</p>
  ${a.tiles
    .filter((t) => t.order)
    .sort((x, y) => x.order - y.order)
    .map(
      (t) =>
        "<p>" +
        t.order +
        ". " +
        esc(t.question) +
        "<br>Selected " +
        esc(t.options[t.answer]) +
        " · Correct " +
        esc(t.options[t.correct]) +
        "</p>",
    )
    .join("")}</details>`,
    )
    .join("")}</article>`,
        )
        .join(""),
    "ADMIN",
  );
}
init();
