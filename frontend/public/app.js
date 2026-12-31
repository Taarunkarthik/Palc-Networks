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
  picks = {},
  busy = false,
  exitPending = false,
  twoStepOn = false,
  twoStepRequired = false,
  trainingDays = 7;
const esc = (value) => html.escape(String(value));
const icon = (n) => '<i data-lucide="' + n + '"></i>';
const brand =
  '<img class="brand" src="/palc-logo-white.svg" alt="PalC Networks">';
function homeLogo(isAdmin) {
  const label = isAdmin ? "Admin overview" : "Training home";
  const action = isAdmin
    ? "preview ? endPreview(true) : adminTab('Overview')"
    : "home()";
  return `<button type="button" class="homeLogo" aria-label="PalC Networks — ${label}" title="${label}" onclick="${action}">${brand}</button>`;
}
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
  speech = null;
  window.speechSynthesis?.cancel();
}
function paint(html) {
  stop();
  main.innerHTML = html;
  main.dataset.access = identity?.access || "";
  tick();
  const heading = main.querySelector(".question h3,.result h2");
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  lucide.createIcons();
  window.scrollTo(0, 0);
}
async function api(path, data) {
  const body = await request(path, data);

  if (body.admin) {
    hasDirectory = !!body.directory;
    twoStepOn = body.twoStep;
    twoStepRequired = body.twoStepRequired;
  }
  if (body.managers) managers = body.managers;
  if (body.user) {
    user = body.user;
    armDeadline();
  }
  if (body.outline) outline = body.outline;
  if (body.settings) roleConfigs = body.settings;
  if (body.roles) roles = body.roles;
  if (body.trainingDays) trainingDays = body.trainingDays;
  return body;
}
window.onunhandledrejection = (e) => toast(e.reason.message);
async function init() {
  try {
    const data = await api("state");
    accountReady(data);
    if (
      !identity &&
      queued().length &&
      !retrying &&
      user?.deadline > Date.now()
    )
      return restorePending();
    if (data.setUpTwoStep) await twoStepSetup(true);
    else if (data.admin) admin(data.learners);
    else if (user.deadline) home();
    else if (!Object.values(profileGaps()).includes(true))
      welcome(
        `<h1>Welcome, ${esc(user.name)}</h1><p>${esc(user.role)} · ${user.years} years of experience</p><p>${daysNotice()}</p>${btn("Begin training", "beginEnrolled()")}${btn("Sign out", "logout()", "log-out", "bare")}`,
      );
    else enroll();
  } catch (e) {
    if (e.message !== "Please sign in.") return toast(e.message);
    // The page was reloaded or reopened in this tab after a second exit.
    if (sessionStorage.getItem("palc-left")) showAssessmentBlocked();
  }
}
async function beginEnrolled() {
  await api("enroll", {});
  home();
}
function welcome(form) {
  paint(
    '<div class="welcome"><aside>' +
      brand +
      '<div><span class="pill">Learning portal</span><h1>Inside PalC<br>Networks<span>.</span></h1><p>Explore open networking, cloud platforms and the people behind our infrastructure.</p></div><a href="https://palcnetworks.com/" target="_blank" rel="noopener">Explore PalC Networks ' +
      icon("arrow-up-right") +
      '</a></aside><section><div class="form">' +
      brand +
      '<small class="tag">Employee onboarding</small>' +
      form +
      "</div></section></div>",
  );
}
function login() {
  clearAccount();
  preview = null;
  quiz = false;
  welcome(`<h1>Welcome back</h1><p>Sign in to continue your training.</p>
  <form onsubmit="signIn(event)"><label>Employee ID<span>${icon("badge")}<input name="id" placeholder="Enter your employee ID" autocomplete="username" required></span></label>
  <label>Password<span>${icon("lock-keyhole")}<input name="password" placeholder="Enter your password" type="password" autocomplete="current-password" required><button type="button" aria-label="Show or hide password" class="bare" onclick="const p=this.previousElementSibling;p.type=p.type==='text'?'password':'text'">${icon("eye")}</button></span></label>
  <button>Sign in ${icon("arrow-right")}</button></form>
  <a class="button light ssoButton" href="/api/sso/start" hidden></a>
  <button class="bare" onclick="firstRegistration()">First time? Register here</button><button class="bare" onclick="recoverAccount()">Forgot password?</button><div class="demo" hidden><b>Trainee demo</b><small>Default password is <strong>demo</strong> unless changed.</small>
  <div class="row">${["DEMO01", "DEMO02"].map((id) => '<button class="light" onclick="fill(this)">' + id + "</button>").join("")}</div><small>Admins sign in with their own ID and password.</small></div>`);
  const demoBox = document.querySelector(".demo");
  api("config").then((cfg) => {
    demoBox.hidden = !cfg.demo;
    const link = document.querySelector(".ssoButton");
    if (link && cfg.sso) {
      link.textContent = "Sign in with " + cfg.sso;
      link.hidden = false;
    }
  });
}
function fill(el) {
  const f = document.forms[0].elements;
  f.namedItem("id").value = el.textContent;
  f.password.value = "demo";
}
async function signIn(e) {
  e.preventDefault();
  const { ticket } = await api(
    "login",
    Object.fromEntries(new FormData(e.target)),
  );
  if (ticket) return codePage(ticket);
  init();
}
async function logout() {
  await api("logout", {});
  login();
}
const dayCount = (n) => n + (n === 1 ? " day" : " days");
const daysNotice = () =>
  "You have " + dayCount(trainingDays) + " to finish, starting when you begin training.";
// An uploaded employee list may not include everything the course needs.
const profileGaps = () => ({
  name: !user.name || user.name === user.id,
  role: !user.role,
  years: !Number.isFinite(user.years),
});
function enroll() {
  const gaps = profileGaps();
  welcome(`<h1>${gaps.name ? "Set up your profile" : "Welcome, " + esc(user.name)}</h1><p>${gaps.name ? "" : "Complete your profile to begin. "}${daysNotice()}</p>
  <form onsubmit="startCourse(event)">${gaps.name ? '<label>Full name for certificate<span><input name="name" required maxlength="50"></span></label>' : ""}
  ${gaps.role ? `<label>Your role<span><select name="role">${roles.map((r) => "<option>" + esc(r) + "</option>").join("")}</select></span></label>` : ""}
  ${gaps.years ? '<label>Years of experience<span><input name="years" type="number" min="0" max="80" required placeholder="0 for a fresher"></span></label>' : ""}
  <button>Begin training ${icon("arrow-right")}</button></form>${btn("Sign out", "logout()", "log-out", "bare")}`);
}
async function startCourse(e) {
  e.preventDefault();
  const b = Object.fromEntries(new FormData(e.target));
  if (b.years) b.years = Number(b.years);
  await api("enroll", b);
  home();
}
// Administrator lists carry totals. A trainee's own page works from the outline.
const total = (u) =>
  u?.total ??
  (u?.structure || outline).reduce((n, m) => n + m.lessons.length, 0);
const doneCount = (u) =>
  u.done ??
  (u.structure || outline)
    .slice(0, u.module)
    .reduce((n, m) => n + m.lessons.length, 0) +
  u.segment +
  (u.credits?.length || 0);
const progress = (u) => Math.round((100 * doneCount(u)) / total());
const current = () => outline[user.module]?.lessons[user.segment];
const photo = [
  "netfabric",
  "sonic-expert",
  "data-center-modernization",
  "ai-infrastructure",
  "sonic-expert",
  "netfabric",
];
const art = (i) => 'style="--art:url(/slider-' + photo[i % 6] + '.webp)"';
const avatar = (name) =>
  '<strong class="avatar">' +
  esc(
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((x) => x[0])
      .join("")
      .toUpperCase(),
  ) +
  "</strong>";
const mini = (label, ic, fn, active = false) =>
  `<button aria-label="${label}" title="${label}" class="mini ${active ? "selected" : ""}" onclick="${fn}">${icon(ic)}</button>`;
const ring = (percent, caption) =>
  `<div class="meter"><svg viewBox="0 0 120 120"><defs><linearGradient id="spectrum"><stop stop-color="#617aff"/><stop offset=".55" stop-color="#48edca"/><stop offset="1" stop-color="#ffbc66"/></linearGradient></defs><circle cx="60" cy="60" r="51" pathLength="100"/><circle class="arc" cx="60" cy="60" r="51" pathLength="100" stroke-dasharray="${percent * 0.8} 100"/></svg><div><b>${percent}%</b><small>${caption}</small></div></div>`;
function shell(content, section = "Training", isAdmin = false) {
  if (preview && !isAdmin) return previewShell(content);
  const name = isAdmin ? identity.name : user.name;
  const navigation = portalSidebar(section, isAdmin);
  paint(`<div class="workspace">${navigation}
 <div class="workspaceBody"><header><button class="railOpen" aria-label="Open navigation" onclick="openDrawer()">${icon("menu")}</button>${homeLogo(isAdmin)}<span class="divider"></span><span>${isAdmin ? "Admin dashboard" : "Learning portal"}</span><div class="spacer"></div>${isAdmin ? mini("Refresh", "refresh-cw", "refreshAdmin()") : ""}${notificationButton()}${mini("Toggle light or dark mode", "sun-moon", "toggleTheme()")}${accountMenu(name, isAdmin)}</header>
 <div class="wrap">${content}</div></div></div>`);
}
function action() {
  if (user.revoked) return "Certificate revoked. Contact your administrator.";
  if (user.completed && !user.feedback)
    return btn("Rate training to unlock certificate", "feedbackForm()", "star");
  if (user.completed)
    return (
      '<a class="button" href="/api/certificate">Download certificate ' +
      icon("download") +
      "</a>"
    );
  if (Date.now() > user.deadline) return "Deadline passed";
  if (!current()) return btn("Submit training", "submitCourse()", "send");
  return btn(
    user.active
      ? "Resume assignment"
      : user.round > 1
        ? "Retake test"
        : doneCount(user)
          ? "Continue learning"
          : "Start learning",
    user.active || user.round > 1 ? "rules()" : "lesson()",
  );
}
const scoreLine = (r) =>
  r.correct + " of " + r.count + " correct · " +
  Math.round((100 * r.correct) / r.count) + "%";
const weakTopics = (r) => r.topics.filter((t) => t.missed);
// The score, the topics to revise and each missed question, shown after every test.
function resultDetails(r) {
  const weak = weakTopics(r);
  return `<div class="scoreCard"><strong>${scoreLine(r)}</strong><small>${r.result === "passed" ? (r.best >= 8 && r.count < 16 ? "Passed with 8 correct answers in a row" : "Pass mark: 12 of 16 (75%)") : "Pass mark: 12 of 16 (75%) or 8 correct answers in a row"}</small></div>${r.timedOut ? `<div class="warning">${icon("clock")}The 20 minutes ran out${r.unanswered ? ` with ${r.unanswered} ${r.unanswered === 1 ? "question" : "questions"} not answered. Unanswered questions count as wrong` : ""}.</div>` : ""}
  ${weak.length ? `<section class="weakTopics"><h3>Topics to revise</h3>${weak.map((t) => `<div class="statLine"><div><span>${esc(t.topic)}</span><strong>${t.missed} of ${t.asked} missed</strong></div><progress max="${t.asked}" value="${t.missed}"></progress></div>`).join("")}</section>` : "<p>No missed topics. Well done.</p>"}
  ${r.wrong.length ? `<details class="missedList"><summary>Review ${r.wrong.length} missed ${r.wrong.length === 1 ? "question" : "questions"}</summary>${r.wrong.map((w) => `<div><p>${esc(w.question)}</p><p class="red">Your answer: ${esc(w.selected)}</p><p class="right">Correct answer: ${esc(w.correct)}</p></div>`).join("")}</details>` : ""}`;
}
function resultPage(r) {
  const passed = r.result === "passed";
  shell(
    `<article class="card result testResult">${icon(passed ? "circle-check" : "rotate-ccw")}<h2>${passed ? "You passed this assignment!" : "Not passed yet"}</h2><p>${esc(r.name)}</p>${resultDetails(r)}
    <p>${passed ? (current() ? "Up next: " + esc(current().name) : "All modules passed. Submit your training to finish.") : "You’ll repeat this segment only. The next test uses different questions while they last."}</p>
    <div class="row rosterTools">${action()}${passed ? "" : btn("Review lesson", "lesson()", "book-open", "light")}${btn("My training", "home()", "house", "bare")}</div></article>`,
  );
}
function lastResult() {
  const r = user.lastAttempt;
  if (!r || user.completed || user.active || r.result !== "retry") return "";
  if (r.module !== user.module || r.segment !== user.segment) return "";
  return `<section class="card lastResult"><div class="title"><div><small class="tag">Last test · ${esc(r.name)}</small><h3>${scoreLine(r)}</h3></div>${btn("See results", "resultPage(user.lastAttempt)", "list-checks", "light")}</div><p>${weakTopics(r).length ? "Revise " + weakTopics(r).slice(0, 3).map((t) => esc(t.topic)).join(", ") + " before you retake it." : ""}</p></section>`;
}
function certificate() {
  shell(
    `<article class="card result">${icon("award")}<h2>${user.revoked ? "Certificate revoked" : user.completed ? "Certificate of completion" : "Your certificate"}</h2><p>${user.completed ? esc(user.name) + " · " + date(user.completed) : current() ? "Pass all assignments and submit your training to earn your certificate." : "You passed every assignment. Submit your training, then rate it to download your certificate."}</p>${action()}${user.completed && user.feedback ? feedbackAction() : ""}</article>`,
    "Certificate",
  );
}
async function submitCourse() {
  await api("submit", {});
  certificate();
  celebrate();
  setTimeout(() => {
    if (
      user?.completed &&
      !user.feedback &&
      !document.querySelector("dialog[open]") &&
      document.querySelector(".result")
    )
      feedbackForm();
  }, 850);
}
function home(section = "Training") {
  if (preview) return previewLesson(user.segment);
  const u = user;
  shell(
    `<div class="title"><div><small class="tag">Employee onboarding</small><h1>${section === "Modules" ? "Training modules" : "Welcome, " + esc(u.name.split(" ")[0])}</h1></div><span class="pill">${icon("calendar-days")} ${u.completed ? "Submitted " + date(u.completed) : '<span id="remaining"></span> · ' + date(u.deadline)}</span></div>
 ${
   section === "Training"
     ? `<div class="feature"><section class="hero card" ${art(u.module)}><small class="tag">${current() ? "Module 0" + (u.module + 1) + " &nbsp; / &nbsp; Segment " + (u.segment + 1) + " of " + outline[u.module].lessons.length : "Course complete"}</small><h2>${esc(current()?.name || "") || "All modules passed"}</h2><p>${current() ? esc(outline[u.module].title) : u.completed && !u.feedback ? "A rating is required before you can download your certificate." : "Your next step is on the certificate page."}</p>${action()}</section>
 <section class="card progress"><h3>Learning progress</h3>${ring(progress(u), "Completed")}<small>${doneCount(u)} of ${total()} assignments passed</small></section></div>
 ${section === "Training" ? `<section class="card upcomingCard" id="upcomingCard" hidden><div class="title"><div><small class="tag">Calendar</small><h3>Upcoming sessions</h3></div><button class="light" onclick="calendar()">Open calendar</button></div><div id="upcomingList" class="sessionList"></div></section>` : ""}`
     : ""
 }
 ${lastResult()}${bookmarks()}<div class="title"><h3>Your learning path</h3><small>${outline.length} modules · ${total()} assignments</small></div>
 <div class="moduleList">${outline
   .map(
     (
       m,
       i,
     ) => `<details class="card module" ${i === u.module ? "open" : ""}><summary><span class="symbol tone${i}">${icon(m.icon)}</span><div><small>Module 0${i + 1}</small><b>${esc(m.title)}</b></div><span class="spacer"></span><small>${i < u.module ? "Completed" : i === u.module || m.lessons.some((l) => u.credits?.includes(l.id)) ? (i === u.module ? u.segment : 0) + m.lessons.filter((l) => u.credits?.includes(l.id)).length + " / " + m.lessons.length + " passed" : "Locked"}</small>${icon("chevron-down")}</summary>
 ${m.lessons
   .map((s, j) => {
     const live = i === u.module && j === u.segment,
       passed =
         i < u.module ||
         (i === u.module && j < u.segment) ||
         u.credits?.includes(s.id);
     return `<button class="segment ${live ? "live" : ""}" ${passed ? 'onclick="lesson(' + i + "," + j + ')"' : live && u.deadline > Date.now() ? 'onclick="' + (u.active ? "rules()" : "lesson()") + '"' : "disabled"}>${icon(passed ? "circle-check" : live ? "circle-play" : "lock-keyhole")} ${j + 1}. ${esc(s.name)}<span class="spacer"></span><small>${passed ? (u.results?.[s.id]?.count ? scoreLine(u.results[s.id]) + " · " : "") + "Review" : live ? "Open lesson" : "Assignment " + (j + 1)}</small></button>`;
   })
   .join("")}</details>`,
   )
   .join("")}</div>
 <p class="foot">Each segment ends with a test. Pass every segment to unlock the next module. If you fail a test, you repeat that segment only.</p>`,
    section,
  );
  if (section === "Training") loadUpcoming().catch(() => {});
}
function readingHeading(label) {
  return (label || "").replace(/^slide\s+\d+\b[\s\u00b7:\u2013\u2014-]*/i, "");
}

function lesson(mi = user.module, si = user.segment) {
  reviewing = !preview && (mi !== user.module || si !== user.segment);
  if (!reviewing && user.active) return rules();
  const m = outline[mi],
    l = m.lessons[si];
  reading = l;
  const hasPresentation = (l.files || []).some((file) => file.slides?.length);
  shell(`<div class="crumb">${preview ? btn("Back to editor", "endPreview()", "arrow-left", "bare") : btn("My training", "home()", "arrow-left", "bare")} / ${esc(m.title)}</div>
 <div class="lessonLayout"><section><small class="tag">${reviewing ? "Revision · " : ""}Segment ${si + 1} of ${m.lessons.length}</small><h1>${esc(l.name)}</h1>
 ${(l.files || []).map(resource).join("")}<div ${l.topics.length && !hasPresentation ? "" : "hidden"} class="card player" ${art(mi)}><div id="slide"></div><div id="controls"></div></div>
 <div class="card notes"><div class="title" ${l.topics.length ? "" : "hidden"}><h3>Lesson notes</h3>${btn("Listen", "listen()", "headphones", "light")}</div>
 ${l.topics.length ? `<small>About ${readingMinutes(l)} min read</small>` : ""}
 ${l.topics.map((t) => { const heading = readingHeading(t.label); return (heading ? "<h4>" + esc(heading) + "</h4>" : "") + "<p>" + esc(t.body) + "</p>" + richText(t.detail); }).join("")}
 ${roleNote(l)}
 ${mi === 0 ? '<a href="https://palcnetworks.com/" target="_blank" rel="noopener">Explore PalC Networks ↗</a>' : ""}
 ${reviewing ? btn("Back to training", "home()") : btn("I have completed this lesson", "completeLearning()")}</div>${preview ? "" : studyControls(l)}</section>
 <aside class="card steps"><small class="tag">Module 0${mi + 1}</small><h3>${esc(m.title)}</h3>${reviewing ? "<p>Revision only. Your progress and assessment results stay unchanged.</p>" : preview ? previewSteps(m) : m.lessons.map((s, i) => `<div class="step ${i === user.segment ? "live" : ""}">${icon(i < user.segment ? "circle-check" : i === user.segment ? "circle-play" : "lock-keyhole")}<div>${esc(s.name)}<small>Assignment ${i + 1} · ${i < user.segment ? "Passed" : i === user.segment ? "Current" : "Locked"}</small></div></div>`).join("")}</aside></div>`);
  attachMedia(l);
  slide = Math.max(0, Math.min(position(l, "slide"), l.topics.length - 1));
  if (l.topics.length && !hasPresentation) {
    if (slide || reviewing) drawSlide();
    else playSlides();
  }
}
function drawSlide() {
  remember(reading, "slide", slide);
  const t = reading.topics[slide],
    last = slide === reading.topics.length - 1;
  document.querySelector("#slide").innerHTML =
    `<div class="ticks">${reading.topics
      .map((_, i) => '<i class="' + (i <= slide ? "on" : "") + '"></i>')
      .join(
        "",
      )}</div><small>Slide ${slide + 1} of ${reading.topics.length}</small><h2>${esc(t.label)}</h2><p>${esc(t.body)}</p>`;
  document.querySelector("#controls").innerHTML =
    (slide ? mini("Previous slide", "chevron-left", "move(-1)") : "") +
    mini(
      timer ? "Pause" : last ? "Replay" : "Play",
      timer ? "pause" : last ? "rotate-ccw" : "play",
      "playSlides()",
    ) +
    '<span class="spacer"></span>' +
    (last && reviewing
      ? btn("Back to training", "home()")
      : btn(
          last ? "Go to assignment" : "Next slide",
          last ? "completeLearning()" : "move(1)",
        ));
  lucide.createIcons();
}
function move(delta) {
  clearInterval(timer);
  timer = null;
  slide = Math.min(reading.topics.length - 1, Math.max(0, slide + delta));
  drawSlide();
}
function playSlides() {
  if (timer) return move(0);
  if (slide === reading.topics.length - 1) slide = 0;
  timer = setInterval(() => {
    if (slide === reading.topics.length - 1) return move(0);
    slide++;
    drawSlide();
  }, 5000);
  drawSlide();
}
function listen() {
  if (!window.speechSynthesis)
    return toast("Audio is unavailable in this browser.");
  move(0);
  const b = document.querySelector(".notes button");
  if (speechSynthesis.speaking) {
    speech = null;
    speechSynthesis.cancel();
    b.firstChild.nodeValue = "Listen";
    return;
  }
  const l = reading;
  const text = l.topics
    .map((t) => readingHeading(t.label) + ". " + t.body + " " + spokenText(t.detail))
    .concat(l.roleNote ? "In your role. " + l.roleNote : [])
    .join(" ");
  const start = Math.min(position(l, "speech"), text.length - 1);
  const utterance = (speech = new SpeechSynthesisUtterance(text.slice(start)));
  utterance.onboundary = (e) => {
    if (b.isConnected) remember(l, "speech", start + e.charIndex);
  };
  utterance.onend = (e) => {
    if (b.isConnected && speech === utterance) {
      remember(l, "speech", 0);
      b.firstChild.nodeValue = "Listen";
    }
  };
  b.firstChild.nodeValue = "Stop";
  speechSynthesis.speak(speech);
}
function rules() {
  if (preview) return previewRules();
  shell(`<article class="card result">${icon("list-checks")}<small class="tag">Assignment ${user.segment + 1} of ${outline[user.module].lessons.length}</small><h2>${esc(current().name)}</h2>
 <p>Answer 16 multiple-choice questions in any order. Use the numbered boxes to move between them. Each submitted answer is final. You have 20 minutes. When the time runs out, the test ends and unanswered questions count as wrong. Pass early with 8 correct answers in a row. If your streak breaks, keep going. You can still pass with 12 correct answers out of 16 (75%). You’ll see your score and the topics to revise afterwards. If you fail, you’ll repeat this segment only.</p>
 <div class="warning">${icon("shield-alert")}${user.warningAt ? "You’ve used your warning. Leaving full screen again will block your account." : "Your first full-screen exit gives you one warning for the entire course. A second exit blocks your account."} Reloading or closing this page during the test counts as leaving, and the clock keeps running. Only an administrator can restore access.</div>
 ${btn(user.active ? "Resume assignment" : "Start assignment", "begin()", "maximize")}${btn("Back to lesson", "lesson()", "arrow-left", "bare")}</article>`);
}

async function begin() {
  if (!document.fullscreenEnabled || !("onfullscreenchange" in document))
    return toast("Use a browser that supports full-screen assessments.");
  try {
    await document.documentElement.requestFullscreen();
    if (!preview) {
      if (queued().length) {
        await restorePending();
        return;
      }
      await api("start", user.active ? { attempt: user.active.attempt } : {});
      if (!user.active) {
        // The time ran out before the trainee came back.
        await document.exitFullscreen();
        return resultPage(user.lastAttempt);
      }
    }
    quiz = true;
    opened = null;
    picks = {};
    if (document.fullscreenElement) testPage();
    else await onExit();
  } catch (e) {
    if (document.fullscreenElement) await document.exitFullscreen();
    if (!preview && e.message.includes("Complete the lesson and confirm")) await lesson();
    toast(e.message);
  }
}
// Which questions have been opened in this attempt. Kept in the tab, so a warning or a
// reload does not clear the red boxes.
function visit(i) {
  const { attempt } = user.active,
    saved = JSON.parse(sessionStorage.getItem("palc-visited") || "{}"),
    seen = saved.attempt === attempt ? saved.seen : [];
  if (!seen.includes(i)) seen.push(i);
  sessionStorage.setItem("palc-visited", JSON.stringify({ attempt, seen }));
  return seen;
}
// One question at a time, with a numbered box for each question beside it.
function testPage(i = opened) {
  if (!quiz || !document.fullscreenElement) return;
  const { tiles } = user.active,
    open = tiles.flatMap((t, n) => (t ? [n] : []));
  // The server sends answered questions as empty, so they cannot be shown again.
  if (!tiles[i]) i = open.find((n) => n > (i ?? -1)) ?? open[0];
  opened = i;
  const t = tiles[i],
    seen = visit(i),
    states = tiles.map((q, n) =>
      !q
        ? ["done", "answered"]
        : n === i
          ? ["now", "current"]
          : seen.includes(n)
            ? ["skipped", "opened but not answered"]
            : ["light", "not opened"],
    );
  paint(`<div class="exam"><div class="examBar"><span class="homeLogo">${brand}</span><div><small class="tag">Assignment ${user.segment + 1} of ${outline[user.module].lessons.length}</small><h1>${esc(current().name)}</h1></div><span class="spacer"></span><span class="pill testClock" role="timer">${icon("clock")}<b></b></span><span class="pill">${icon("list-checks")}${16 - open.length} of 16 answered</span>${preview ? practiceStop() : ""}</div>
  <div class="lessonLayout"><section class="card question"><small class="tag">Question ${i + 1} of 16</small><h3 id="questionText">${esc(t.question)}</h3>
  <div role="radiogroup" aria-labelledby="questionText">${t.options.map((s, k) => `<label class="option"><input type="radio" name="choice" value="${k}" ${picks[i] === k ? "checked" : ""} onchange="pick(${k})"><b>${String.fromCharCode(65 + k)}</b><span>${esc(s)}</span></label>`).join("")}</div>
  <div class="submitAnswer"><button type="button" ${picks[i] == null ? "disabled" : ""} onclick="answer(picks[opened])">Submit answer${icon("arrow-right")}</button><small>You can’t change or reopen a question after you submit it.</small></div></section>
  <aside class="card questionNav"><h3>Questions</h3><div class="questionBoxes">${tiles.map((q, n) => `<button type="button" class="${states[n][0]}" ${q ? `onclick="openQuestion(${n})"` : "disabled"} ${n === i ? 'aria-current="true"' : ""} aria-label="Question ${n + 1}, ${states[n][1]}">${n + 1}${q ? "" : icon("check")}</button>`).join("")}</div>
  <div class="boxKey"><span><i class="done"></i>Answered</span><span><i class="now"></i>Current</span><span><i class="skipped"></i>Not answered</span><span><i></i>Not opened</span></div></aside></div></div>`);
  testClock();
}
function testClock() {
  const clock = document.querySelector(".testClock"),
    active = user?.active;
  if (!clock || !quiz || active?.left == null) return;
  active.endsAt ??= Date.now() + active.left;
  const left = Math.max(0, Math.ceil((active.endsAt - Date.now()) / 1000));
  clock.querySelector("b").textContent =
    Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
  clock.classList.toggle("low", left <= 300);
  clock.classList.toggle("last", left <= 60);
  if (left === 300) toast("5 minutes left.");
  if (left === 60) toast("1 minute left. Only submitted answers count.");
  if (!left) endTest();
}
setInterval(testClock, 1000);
// The server closes the test. This only fetches the result, and tries again after a lost connection.
async function endTest() {
  if (
    busy ||
    retrying ||
    document.body.classList.contains("disconnected") ||
    (!preview && queued().length)
  )
    return;
  busy = true;
  try {
    const { review, result } = preview
      ? await api("practice", { token: preview.token })
      : await api("state");
    if (!preview && user.active) return;
    quiz = false;
    if (document.fullscreenElement) await document.exitFullscreen();
    if (preview) previewResult(review, result);
    else resultPage(user.lastAttempt);
  } catch (e) {
    toast(e.message);
  } finally {
    busy = false;
    if (exitPending) {
      exitPending = false;
      onExit();
    }
  }
}
function openQuestion(i) {
  if (
    !quiz ||
    retrying ||
    busy ||
    document.body.classList.contains("disconnected")
  )
    return;
  testPage(i);
}
// A choice is kept while the trainee looks at other questions. Only Submit answer sends it.
function pick(k) {
  picks[opened] = k;
  main.querySelector(".submitAnswer button").disabled = false;
}
async function answer(k) {
  if (
    document.body.classList.contains("disconnected") ||
    busy ||
    retrying ||
    !quiz ||
    !document.fullscreenElement ||
    (!preview && queued().length)
  )
    return;
  busy = true;
  try {
    const response = preview
      ? await api("practice", { token: preview.token, tile: opened, answer: k })
      : await assessmentRequest("answer", { tile: opened, answer: k });
    const { result } = response;
    if (preview) user.active = response.active;
    if (result) {
      quiz = false;
      if (document.fullscreenElement) await document.exitFullscreen();
      if (preview) return previewResult(response.review, result);
      resultPage(response.review);
    } else testPage();
  } catch (e) {
    if (!e.network && !expiredScreen && currentAccount && !preview) {
      quiz = false;
      if (document.fullscreenElement) await document.exitFullscreen();
      await init();
    }
    toast(e.message);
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
  if (preview) return previewExit();
  let r;
  try {
    r = await assessmentRequest("exit", {});
  } catch (e) {
    if (!e.network && !expiredScreen && currentAccount) await init();
    return;
  }
  if (r.logout) return;
  showExitWarning();
}
function showExitWarning() {
  paint(
    '<article class="card result">' +
      icon("shield-alert") +
      "<h2>Warning 1 of 1</h2><p>You exited full-screen mode during the assignment. If you exit again, your account will be blocked. Only an administrator can restore your access.</p>" +
      btn("Return to full screen", "begin()", "maximize") +
      "</article>",
  );
  const warningPopup = managementDialog("Warning 1 of 1", `<div class="warning" role="alert">You exited full-screen mode during the assignment. If you exit one more time, your account will be blocked.</div><p>The 20-minute clock is still running.</p><p>This warning applies to the entire training course. Only an administrator can restore a blocked account.</p>${btn("I understand, return to assignment", "dismissManager();begin()", "maximize")}`);
  warningPopup.classList.add("illuminatedNotice", "exitWarning");
}
document.addEventListener("fullscreenchange", onExit);
// Reloading or closing the page also leaves full screen, but the browser reports no
// full-screen change. A crash or power cut does not run this, so it is not counted.
window.addEventListener("pagehide", () => {
  if (!quiz || preview || !user?.active) return;
  quiz = false;
  if (user.warningAt) sessionStorage.setItem("palc-left", "yes");
  // Keep the same request in the queue in case this one does not arrive.
  const entry = assessmentEntry("exit", {});
  saveQueue([...queued(), entry]);
  fetch("/api/exit", {
    method: "POST",
    keepalive: true,
    headers: {
      "Content-Type": "application/json",
      "X-Portal-Tab": assessmentTab,
    },
    body: JSON.stringify(entry.data),
  }).catch(() => {});
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
const [, page, value] = location.hash.match(/^#(\w+)\/(.+)$/) || [];
if (page === "verify") verificationPage();
else if (page === "invite") invitationPage();
else {
  if (page) history.replaceState(null, "", "/");
  if (page === "code" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)) codePage(value);
  else
    init().then(() => {
      if (page === "sso") toast(ssoMessage(value));
    });
}
function accountMenu(name, isAdmin) {
  const id = isAdmin ? identity.id : user.id;
  return `<div class="account">
 <button type="button" class="identity" aria-label="Account options for ${esc(name)}" aria-expanded="false" aria-controls="accountOptions" onclick="toggleAccount(this)">
 ${avatar(name)}<div>${esc(name)}<small>${esc(id)}</small></div>${icon("chevron-down")}</button>
 <div id="accountOptions" hidden>
 <button type="button" onclick="closeAccount();showProfile(${isAdmin})">${icon("user-round")}My profile</button>
 <button type="button" onclick="closeAccount();changePassword()">${icon("key-round")}Change password</button>
 <button type="button" onclick="closeAccount();logout()">${icon("log-out")}Logout</button>
 </div></div>`;
}
function toggleAccount(button) {
  const list = document.getElementById("accountOptions");
  list.hidden = !list.hidden;
  button.setAttribute("aria-expanded", String(!list.hidden));
}
function closeAccount(focus = true) {
  const button = document.querySelector(
    '.account .identity[aria-expanded="true"]',
  );
  if (!button) return;
  toggleAccount(button);
  if (focus) button.focus();
}
for (const type of ["click", "focusin"])
  document.addEventListener(type, (e) => {
    if (!e.target.closest(".account")) closeAccount(false);
  });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeAccount();
});
async function showProfile(isAdmin) {
  const account = await api("account");
  const name = isAdmin ? identity.name : user.name;
  const fields = isAdmin
    ? [
        ["Account ID", identity.id],
        [
          "Access",
          identity.id === "ADMIN"
            ? "Owner"
            : {
                editor: "Course editor",
                viewer: "Report viewer",
                manager: "Team manager",
                full: "Full administrator",
              }[identity.access],
        ],
      ]
    : [
        ["Employee ID", user.id],
        ["Role", user.role],
        ["Experience", user.years + (user.years === 1 ? " year" : " years")],
        [
          "Training",
          user.completed
            ? "Completed"
            : Date.now() > user.deadline
              ? "Deadline passed"
              : "In progress",
        ],
        [
          user.completed ? "Completed on" : "Due by",
          new Date(user.completed || user.deadline).toLocaleString("en-IN", {
            dateStyle: "medium",
            timeStyle: "short",
          }),
        ],
      ];
  managementDialog(
    "My profile",
    `<div class="accountName row">${avatar(name)}<strong>${esc(name)}</strong></div>
 ${readingPrefs()}<dl class="accountFields">${fields.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("")}<div><dt>Verified email</dt><dd>${esc(account.email || "None yet")}</dd></div><div><dt>Phone</dt><dd>${esc(account.phone || "None yet")}</dd></div></dl>${btn(account.email ? "Change email" : "Verify email", "verifyEmail()", "mail", "light")}${isAdmin ? (twoStepOn && twoStepRequired ? "<p>Two-step sign-in is on.</p>" : btn(twoStepOn ? "Turn off two-step sign-in" : "Set up two-step sign-in", "twoStepForm()", "smartphone", "light")) : ""}${account.local ? "<p>Local demo • Messages appear in the project’s local-mail folder.</p>" : ""}`,
  );
}
function changePassword() {
  const dialog = managementDialog(
    "Change password",
    `<p>Other sessions will be signed out.</p>
 <form><label>Current password<span>${icon("lock-keyhole")}<input type="password" name="current" autocomplete="current-password" required></span></label>${newPasswordBox()}
 <button type="submit">Save password</button></form>`,
  );
  const form = dialog.querySelector("form");
  newPasswordField(form, currentAccount);
  form.elements.current.focus();
  form.onsubmit = (e) => {
    e.preventDefault();
    const { current, next } = Object.fromEntries(new FormData(form));
    manage(async () => {
      await whileSaving(form, "Saving…", () => api("password", { current, next }));
      dialog.close();
      toast("Password changed. Other sessions have been signed out.");
    });
  };
}
