let learners = [],
  tab = "Overview",
  query = "",
  selectedId;
function admin(list) {
  learners = list;
  tab = "Overview";
  query = "";
  selectedId = null;
  renderAdmin();
}
function adminTab(next) {
  tab = next;
  query = "";
  selectedId = null;
  renderAdmin();
}
async function refreshAdmin() {
  const data = await api("state");
  if (!data.admin) return init();
  learners = data.learners;
  renderAdmin();
}
async function restore(id) {
  const r = await api("unblock", { id });
  learners = r.learners;
  renderAdmin();
  toast("Access restored for " + id);
}
const attempts = (u) => (u.active ? [...u.history, u.active] : u.history);
const status = (u) =>
  u.blockedAt
    ? "Blocked"
    : u.completed
      ? "Submitted"
      : u.deadline < Date.now()
        ? "Overdue"
        : u.warningAt
          ? "Warned"
          : u.active
            ? "In assignment"
            : "In progress";
const badge = (u) =>
  '<span class="badge ' +
  (u.blockedAt ? "red" : u.warningAt ? "amber" : "") +
  '">' +
  status(u) +
  "</span>";
const percent = (n) =>
  learners.length ? Math.round((100 * n) / learners.length) : 0;
function overview() {
  const blocked = learners.filter((u) => u.blockedAt).length,
    warnings = learners.filter((u) => u.warningAt && !u.blockedAt).length;
  const completed = learners.filter((u) => u.completed).length;
  const avg = percent(learners.reduce((n, u) => n + doneCount(u), 0) / total());
  const passes = learners.reduce((n, u) => n + doneCount(u), 0);
  return `<div class="bento">
 <section class="card cohort"><div class="title"><h3>Course progress</h3><span class="dot">Cohort</span></div>${ring(avg, "Average progress")}
 <div class="switches">${[
   ["Trainees", learners.length],
   ["Access", blocked],
   ["Certificates", completed],
 ]
   .map(
     ([label, n], i) =>
       `<button onclick="adminTab('${label}')"><b>${n}</b>${i === 1 ? "Blocked" : label}</button>`,
   )
   .join("")}</div></section>
 <section class="card spotlight" ${art(0)}><small class="tag">PalC Networks</small><h2>Employee onboarding</h2><p>6 modules &nbsp; / &nbsp; 30 assignments</p>${btn("View trainees", "adminTab('Trainees')", "arrow-up-right", "glass")}</section>
 <button class="card tile access" onclick="adminTab('Access')"><div>${icon("shield-check")}Account access</div><b>${blocked} blocked</b><small>${warnings} with a warning</small>${icon("arrow-up-right")}</button>
 <button class="card tile earned" onclick="adminTab('Certificates')"><div>${icon("award")}Certificates</div><b>${completed} issued</b><small>${passes} assignments passed</small>${icon("arrow-up-right")}</button></div>
 <div class="panels"><section class="card"><div class="title"><h3>Module completion</h3>${icon("chart-no-axes-column")}</div>
 ${outline
   .map((m, i) => {
     const count = learners.filter((u) => u.module > i).length;
     return `<div class="barrow"><span>${m.title}</span><div><i class="tone${i}" style="width:${percent(count)}%"></i></div><small>${count}/${learners.length}</small></div>`;
   })
   .join("")}</section>
 <section class="card"><div class="title"><h3>Recent activity</h3>${mini("Review access", "arrow-up-right", "adminTab('Access')")}</div>${events().slice(0, 5).join("") || "<p>Activity will appear when trainees enrol.</p>"}</section></div>`;
}
function events() {
  let list = [];
  for (const u of learners) {
    const add = (time, ic, label) =>
      list.push({
        time,
        html: `<button class="event" onclick="inspectUser('${u.id}')">${icon(ic)}<div>${esc(u.name)}<small>${label}</small></div><span class="spacer"></span><small>${date(time)}</small></button>`,
      });
    add(u.deadline - 604800000, "user-plus", "Enrolled");
    if (u.completed) add(u.completed, "award", "Certificate issued");
    for (const a of attempts(u)) {
      for (const t of a.exits) add(t, "monitor-off", "Full-screen exit");
      if (a.ended)
        add(
          a.ended,
          "grid-2x2",
          a.result === "passed"
            ? "Assignment passed"
            : a.result === "retry"
              ? "Module restart"
              : "Attempt interrupted",
        );
    }
    if (u.blockedAt) add(u.blockedAt, "lock", "Account blocked");
    for (const r of u.restorations || [])
      add(r.restored, "lock-open", "Access restored");
  }
  return list.sort((a, b) => b.time - a.time).map((e) => e.html);
}
function inspectUser(id) {
  selectedId = id;
  if (tab === "Overview") tab = "Trainees";
  query = "";
  renderAdmin();
}
function records() {
  const filtered = learners
    .filter(
      (u) =>
        (tab !== "Certificates" || u.cert) &&
        (u.name + " " + u.id + " " + u.role + " " + status(u))
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) => (b.blockedAt || 0) - (a.blockedAt || 0));
  return (
    filtered
      .map(
        (u) =>
          `<div class="record"><button class="person" onclick="inspectUser('${u.id}')">${avatar(u.name)}<div>${esc(u.name)}<small>${u.id} · ${esc(u.role)}</small></div></button><div>${tab === "Certificates" ? date(u.completed) : tab === "Access" ? attempts(u).flatMap((a) => a.exits).length + " exits" : doneCount(u) + " / 30 passed"}</div>${badge(u)}${tab === "Access" && u.blockedAt ? btn("Unblock", "restore('" + u.id + "')", "lock-open") : mini("View " + u.id, "chevron-right", "inspectUser('" + u.id + "')")}</div>`,
      )
      .join("") || "<p>No matching records.</p>"
  );
}
function detail(u) {
  return `<article class="card detail"><div class="title"><h3>${esc(u.name)} · ${u.id}</h3>${mini("Close details", "x", "adminTab('" + tab + "')")}</div>
 <p>${esc(u.role)} · ${u.years} years · Due ${date(u.deadline)}</p>
 ${u.blockedAt ? '<div class="warning">Blocked ' + date(u.blockedAt) + btn("Unblock", "restore('" + u.id + "')", "lock-open") + "</div>" : badge(u)}
 ${u.shortage ? "<p>Question bank exhausted</p>" : ""}${u.cert ? "<p>Certificate ID " + u.cert + "</p>" : ""}
 ${(u.restorations || []).map((r) => "<p>Blocked " + date(r.blocked) + " · Restored by ADMIN " + date(r.restored) + "</p>").join("")}
 <h3>Assignment history</h3>${
   attempts(u)
     .reverse()
     .map(
       (
         a,
       ) => `<details><summary>${outline[a.module].lessons[a.segment].name} · ${a.result || "Active"} · ${a.correct}/${a.count} correct · Best streak ${a.best}</summary>
 <p>Started ${date(a.started)} · Full-screen exits ${a.exits.map(date).join(", ") || "none"}</p>
 ${a.tiles
   .filter((t) => t.order)
   .sort((x, y) => x.order - y.order)
   .map(
     (t) =>
       "<p>" +
       t.order +
       ". " +
       esc(t.question) +
       "<br>Selected answer — " +
       esc(t.options[t.answer]) +
       "<br>Correct answer — " +
       esc(t.options[t.correct]) +
       "</p>",
   )
   .join("")}</details>`,
     )
     .join("") || "<p>No attempts yet.</p>"
 }</article>`;
}
function renderAdmin() {
  const selected = learners.find((u) => u.id === selectedId);
  shell(
    `<div class="title"><div><small class="tag">Training management</small><h1>${tab === "Overview" ? "Overview" : tab === "Access" ? "Account access" : tab}</h1></div><span class="pill">${icon("calendar-days")}${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</span></div>
 ${tab === "Overview" ? overview() : ""}
 ${selected ? detail(selected) : ""}
 <section class="card roster"><div class="title"><h3>${tab === "Certificates" ? "Issued certificates" : "Trainee directory"}</h3><label class="search">${icon("search")}<input aria-label="Search trainees" placeholder="Search trainees" value="${esc(query)}" oninput="query=this.value;document.querySelector('#records').innerHTML=records();lucide.createIcons()"></label></div>
 <div id="records">${records()}</div></section>`,
    tab,
    true,
  );
}
