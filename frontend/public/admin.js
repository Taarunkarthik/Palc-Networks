let hasDirectory = false;
let learners = [],
  tab = "Overview",
  query = "",
  selectedId,
  // The open report. Lists hold summaries, so a report loads its full record.
  record = null,
  recordTicket = 0,
  managers = [],
  shown = 100;
function admin(list) {
  resetFilters();
  selectedTrainees.clear();
  learners = list;
  tab = "Overview";
  query = "";
  selectedId = null;
  renderAdmin();
}
function adminTab(next) {
  resetFilters();
  tab = next;
  selectedTrainees.clear();
  query = "";
  shown = 100;
  selectedId = null;
  renderAdmin();
}
async function refreshAdmin() {
  const data = await api("state");
  if (!data.admin) return init();
  learners = data.learners;
  managers = data.managers;
  renderAdmin();
}
async function restore(id) {
  const r = await api("unblock", { id });
  learners = r.learners;
  renderAdmin();
  toast("Access restored for " + id);
}
const attempts = (u) => [
  ...(u.archived || []).map((r) => ({ ...r.attempt, module: -1 })),
  ...u.history,
  ...(u.active ? [u.active] : []),
];
const readOnly = () => ["viewer", "manager"].includes(identity.access);
const status = (u) =>
  u.blockedAt
    ? "Blocked"
    : u.completed
      ? "Submitted"
      : !u.deadline
        ? "Not started"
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
  const completed = learners.filter((u) => u.cert).length;
  const avg = percent(
    learners.reduce((n, u) => n + doneCount(u) / total(u), 0),
  );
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
 <section class="card spotlight" ${art(0)}><small class="tag">PalC Networks</small><h2>Employee onboarding</h2><p>${outline.length} modules &nbsp; / &nbsp; ${total()} assignments</p>${btn("View trainees", "adminTab('Trainees')", "arrow-up-right", "glass")}</section>
 <button class="card tile access" onclick="adminTab('Access')"><div>${icon("shield-check")}Account access</div><b>${blocked} blocked</b><small>${warnings} with a warning</small>${icon("arrow-up-right")}</button>
 <button class="card tile earned" onclick="adminTab('Certificates')"><div>${icon("award")}Certificates</div><b>${completed} issued</b><small>${passes} assignments passed</small>${icon("arrow-up-right")}</button></div>
 <div class="panels"><section class="card"><div class="title"><h3>Module completion</h3>${icon("chart-no-axes-column")}</div>
 ${outline
   .map((m, i) => {
     const assigned = learners.filter((u) =>
       u.modules.some(([id]) => id === m.id),
     );
     const count = assigned.filter((u) =>
       u.modules.some(([id, passed]) => id === m.id && passed),
     ).length;
     return `<div class="barrow"><span>${esc(m.title)}</span><div><i class="tone${i}" style="width:${assigned.length ? (100 * count) / assigned.length : 0}%"></i></div><small>${count}/${assigned.length}</small></div>`;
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
    if (u.deadline)
      add(
        // Records without a start date always had seven days.
        u.startedAt ?? (u.extensions?.[0]?.from || u.deadline) - 604800000,
        "user-plus",
        "Enrolled",
      );
    else add(u.addedAt, "user-plus", "Account added");
    if (u.completed) add(u.completed, "award", "Certificate issued");
    for (const [at, kind] of u.recent)
      add(
        at,
        kind === "exit" ? "monitor-off" : "grid-2x2",
        {
          exit: "Full-screen exit",
          passed: "Assignment passed",
          retry: "Test not passed",
        }[kind] || "Attempt interrupted",
      );
    if (u.blockedAt) add(u.blockedAt, "lock", "Account blocked");
    for (const r of u.restorations || [])
      add(r.restored, "lock-open", "Access restored");
  }
  return list.sort((a, b) => b.time - a.time).map((e) => e.html);
}
async function inspectUser(id) {
  selectedId = id;
  await openReport();
}
async function openReport() {
  const id = selectedId,
    ticket = ++recordTicket;
  const { trainee } = await api("trainee?id=" + encodeURIComponent(id));
  // Ignore a slow answer when another page or report is already open.
  if (ticket !== recordTicket || selectedId !== id) return;
  record = trainee;
  shell(detail(trainee), tab, true);
}
function filteredLearners() {
  return learners
    .filter(
      (u) =>
        matchesReport(u) &&
        (tab !== "Certificates" || u.cert || u.revoked) &&
        [
          u.name,
          u.id,
          u.role,
          status(u),
          u.cert || u.revoked?.cert || "",
          u.feedback?.comment || "",
          u.manager || "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort(sortReport);
}
function showMore() {
  shown += 100;
  document.querySelector("#records").innerHTML = records();
  lucide.createIcons();
}
function records() {
  const filtered = filteredLearners();
  return (
    filtered
      .slice(0, shown)
      .map(
        (u) =>
          `<div class="record ${tab === "Certificates" ? "" : "selectable"}" data-trainee="${u.id}" onclick="if(!event.target.closest('button,input'))inspectUser(this.dataset.trainee)">${rowSelection(u)}<button class="person" onclick="inspectUser('${u.id}')">${avatar(u.name)}<div>${esc(u.name)}<small>${u.id} · ${esc(u.role || "Role not set")}</small></div></button><div>${tab === "Certificates" ? date(u.completed) : tab === "Access" ? u.exits + " exits" : doneCount(u) + " / " + total(u) + " passed"}</div>${u.revoked ? '<span class="badge red">Revoked</span>' : badge(u)}${tab === "Certificates" && u.revoked ? (readOnly() ? "" : btn("Reissue", "inspectUser('" + u.id + "').then(certificateChange)", "award", "light")) : tab === "Certificates" ? btn("Preview", "previewCertificate('" + u.id + "')", "eye", "light") : tab === "Access" && u.blockedAt && !readOnly() ? btn("Unblock", "restore('" + u.id + "')", "lock-open") : mini("View " + u.id, "chevron-right", "inspectUser('" + u.id + "')")}</div>`,
      )
      .join("") +
      (filtered.length > shown
        ? `<div class="row moreRows"><small>Showing ${shown} of ${filtered.length}</small>${btn("Show 100 more", "showMore()", "chevron-down", "light")}</div>`
        : "") || "<p>No matching records.</p>"
  );
}
function exitTotal(list) {
  return list.reduce((sum, attempt) => sum + attempt.exits.length, 0);
}
function marks(a) {
  return a?.count
    ? a.correct +
        "/" +
        a.count +
        " · " +
        Math.round((100 * a.correct) / a.count) +
        "%"
    : "—";
}
const outcome = (a) =>
  ({ passed: "Passed", retry: "Retry required", interrupted: "Interrupted" })[
    a.result
  ] || "In progress";
function attemptLog(a, index) {
  const answers = a.tiles
    .filter((t) => t.order)
    .sort((x, y) => x.order - y.order);
  return `<div class="attemptLog">
   <div class="title"><b>Attempt ${index + 1} · ${outcome(a)}</b><strong>${marks(a)}</strong></div>
   <small>${date(a.started)}${a.ended ? " · Took " + Math.max(1, Math.round((a.ended - a.started) / 60000)) + " min" : ""}${a.timedOut ? " · Time ran out, " + a.unanswered + " not answered" : ""} · Best streak ${a.best} · ${a.exits.length} full-screen exits${a.exits.length ? " (" + a.exits.map(date).join(", ") + ")" : ""}</small>
   ${answers.length ? `<details><summary>Review ${answers.length} answers</summary>${answers.map((t) => `<p>${t.order}. ${esc(t.question)}<br><span class="${t.answer === t.correct ? "right" : "red"}">Selected — ${esc(t.options[t.answer])}</span>${t.answer !== t.correct ? "<br>Correct — " + esc(t.options[t.correct]) : ""}</p>`).join("")}</details>` : "<small>No answers submitted</small>"}
   </div>`;
}
function moduleReport(u, m, i, list) {
  const logs = list.filter((a) => a.module === i);
  const prefix =
    i < u.module ? m.lessons.length : i === u.module ? u.segment : 0;
  const passed =
    prefix + m.lessons.filter((l) => u.credits?.includes(l.id)).length;
  const failed = logs.filter((a) => a.result === "retry").length;
  const state =
    passed === m.lessons.length
      ? "Complete"
      : i > u.module
        ? "Locked"
        : u.blockedAt
          ? "Blocked"
          : logs.at(-1)?.result === "retry"
            ? "Retry required"
            : logs.length
              ? "In progress"
              : "Not started";
  return `<details class="card moduleReport tone${i}" ${i === Math.min(u.module, u.structure.length - 1) ? "open" : ""}>
  <summary><span class="symbol">${icon(m.icon || "book-open")}</span><div class="modName"><small>Module ${i + 1} · ${state}</small><b>${esc(m.title)}</b></div>
  <div class="modProgress"><small>${passed} / ${m.lessons.length} passed</small><div><i style="width:${(passed * 100) / m.lessons.length}%"></i></div></div>
  <small>${failed} failed ${failed === 1 ? "test" : "tests"}<br>${exitTotal(logs)} full-screen exits</small>${icon("chevron-down")}</summary>
  <div class="segmentLine headings"><span>Segment</span><span>Status</span><span>Latest marks</span><span>Attempts</span><span>Exits</span></div>
  ${m.lessons
    .map((lesson, j) => {
      const entries = logs.filter((a) => a.segment === j);
      const last = entries.at(-1);
      const label =
        j < prefix || u.credits?.includes(lesson.id)
          ? "Passed"
          : i > u.module
            ? "Locked"
            : j > prefix
              ? "Locked"
              : u.blockedAt
                ? "Blocked"
                : last && !last.result
                  ? "In progress"
                  : last?.result === "retry"
                    ? "Retry required"
                    : last
                      ? "Interrupted"
                      : "Not started";
      const row = `<span>${j + 1}. ${esc(lesson.name)}</span><span class="${label === "Passed" ? "right" : label === "Blocked" ? "red" : ""}">${label}</span><span>${marks(last)}</span><span>${entries.length}</span><span>${exitTotal(entries)}</span>`;
      return entries.length
        ? `<details class="segmentReport"><summary class="segmentLine">${row}${icon("chevron-down")}</summary>${entries.map(attemptLog).reverse().join("")}</details>`
        : `<div class="segmentLine empty">${row}</div>`;
    })
    .join("")}</details>`;
}
function detail(u) {
  const logs = attempts(u);
  const metrics = [
    ["Modules passed", u.module + " / " + u.structure.length, "layers"],
    ["Segments passed", doneCount(u) + " / " + total(u), "circle-check"],
    ["Assignment attempts", logs.length, "grid-2x2"],
    ["Full-screen exits", exitTotal(logs), "monitor-off"],
  ];
  return `<div class="report">
 <div class="title">${btn("Back to " + tab, "closeReport()", "arrow-left", "bare")}
 ${u.cert ? btn("Preview certificate", "previewCertificate(selectedId)", "eye", "light") + '<a class="button light" href="/api/certificate?id=' + encodeURIComponent(u.id) + '" download>Download certificate</a>' : ""} <a class="button" href="/api/performance.pdf?id=${encodeURIComponent(u.id)}" download>${icon("file-down")} Download PDF</a></div>
 <div class="row rosterTools">${u.deadline && !u.completed ? btn("Extend deadline", "extendDeadline()", "calendar-plus", "light") : ""}${btn("Edit trainee", "traineeForm(selectedId)", "pencil", "light")}${btn(u.invitation ? "Resend invitation" : "Email invitation", "inviteForm()", "mail", "light")}${btn("Reset password", "confirmAction(&quot;password&quot;,selectedId)", "key-round", "light")}${btn("Remove trainee", "confirmAction(&quot;remove&quot;,selectedId)", "trash-2", "light red")}</div><section class="card profile"><div class="title"><div class="row">${avatar(u.name)}<div><small class="tag">Trainee report · ${u.id}</small><h1>${esc(u.name)}</h1><small>${esc(u.role || "Role not set")} · ${u.years ?? "—"} years of experience${u.manager ? " · Manager " + esc(u.manager) : ""}</small><small>${esc(inviteStatus(u))}</small></div></div>
 <div>${badge(u)}<small>${u.completed ? "Submitted " + date(u.completed) : u.deadline ? "Due " + date(u.deadline) : "Training not started"}</small></div></div>
 ${u.blockedAt ? '<div class="warning">Blocked ' + date(u.blockedAt) + btn("Unblock", "restore('" + u.id + "')", "lock-open") + "</div>" : ""}
 ${readOnly() ? "" : reportActions(u)}${extraDetails(u)}${u.shortage ? "<p>Last attempt needed more questions. Retry after updating the bank.</p>" : ""}
 ${u.cert ? "<small>Certificate ID · " + esc(u.cert) + "</small>" : ""}
 ${(u.restorations || []).map((r) => "<small>Blocked " + date(r.blocked) + " · Restored by " + esc(r.admin || "ADMIN") + " " + date(r.restored) + "</small>").join("")}
 <div class="metrics">${metrics.map(([label, value, ic], i) => `<div class="tone${i}">${icon(ic)}<b>${value}</b><small>${label}</small></div>`).join("")}</div></section>
 <h3>Module progress</h3><p>Expand a segment to review each attempt. Marks show correct answers out of questions answered. Active and interrupted attempts show partial marks.</p>
 ${u.structure.map((m, i) => moduleReport(u, m, i, logs)).join("")}</div>`;
}
function inviteStatus(u) {
  if (u.email) return "Email " + u.email;
  const i = u.invitation;
  if (!i) return "No email on file";
  return i.failed
    ? "Invitation to " + i.email + " could not be delivered"
    : !i.sent
      ? "Sending an invitation to " + i.email
      : i.until < Date.now()
      ? "Invitation to " + i.email + " expired"
      : "Invited at " + i.email + " on " + date(i.sent);
}
function inviteForm() {
  const u = record;
  featureForm(
    "Email invitation",
    `<strong>${esc(u.name)} · ${esc(u.id)}</strong><p>We’ll email a link for choosing a password. It works once and expires after seven days. The current password keeps working until the link is used.</p>
 <label>Email address<span><input type="email" name="email" required value="${esc(u.email || u.invitation?.email || "")}"></span></label>`,
    "Send invitation",
    async ({ email }, dialog) => {
      await api("invite", { id: u.id, email });
      dialog.close();
      renderAdmin();
      toast("Invitation sent to " + email + ".");
    },
  );
}
function closeReport() {
  const id = selectedId;
  selectedId = null;
  record = null;
  renderAdmin();
  document.querySelector('[data-trainee="' + id + '"] .person')?.focus();
}

function renderAdmin() {
  if (identity.access === "editor") tab = "Course editor";
  if (tab === "Analytics") return analytics();
  if (tab === "Roles") return rolesPage();
  if (tab === "Events") return eventsPage();
  if (tab === "Course editor") return loadEditor();
  if (selectedId) return openReport();
  shell(
    `<div class="title"><div><small class="tag">Training management</small><h1>${tab === "Overview" ? "Overview" : tab === "Access" ? "Account access" : tab}</h1></div><a class="button" href="/api/trainees.xlsx" download>${icon("sheet")} Export all trainees (.xlsx)</a><span class="pill">${icon("calendar-days")}${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</span></div>
 ${!readOnly() && (tab === "Overview" || tab === "Trainees") ? `<div class="row rosterTools">${btn("Analytics", "adminTab(&quot;Analytics&quot;)", "chart-column", "light")}${btn("Course editor", "adminTab(&quot;Course editor&quot;)", "book-open", "light")}${btn("Roles & difficulty", "adminTab(&quot;Roles&quot;)", "sliders-horizontal", "light")}${identity.access === "full" ? btn("Training days", "trainingDaysForm()", "calendar-clock", "light") : ""}${btn("Add trainee", "traineeForm()", "user-plus")}${hasDirectory ? btn("Employee directory", "importDirectory()", "building", "light") : ""}${btn("Upload employee list", "importTrainees()", "file-up", "light")}${btn("Activity log", "showActivity()", "history", "light")}${identity.id === "ADMIN" ? btn("Registration requests", "registrationRequests()", "user-check") : ""}${identity.id === "ADMIN" ? btn("Administrators", "administrators()", "shield-check", "light") : ""}${btn("Feedback", "feedbackList()", "messages-square", "light")}${identity.access === "full" ? btn("Trash", "trashPanel(false)", "trash-2", "light") : ""}</div>` : ""} ${tab === "Overview" ? overview() : ""}
 
 <section class="card roster"><div class="title"><h3>${tab === "Certificates" ? "Issued certificates" : "Trainee directory"}</h3><label class="search">${icon("search")}<input aria-label="Search trainees" placeholder="Search trainees" value="${esc(query)}" oninput="query=this.value;shown=100;document.querySelector('#records').innerHTML=records();lucide.createIcons()"></label></div>
 ${reportOptions()}${selectionBar()}<div id="records">${records()}</div></section>`,
    tab,
    true,
  );
}

// Account management is available from both the directory and the individual report.
function managementDialog(title, body, wide = false) {
  document.querySelector("#management")?.remove();
  const dialog = document.createElement("dialog");
  dialog.id = "management";
  if (wide) dialog.className = "wide";
  dialog.innerHTML = `<div class="title"><h3 id="dialogTitle">${title}</h3>${mini("Close", "x", "dismissManager()")}</div><div class="dialogBody">${body}</div><p class="formError" role="alert"></p>`;
  dialog.setAttribute("aria-labelledby", "dialogTitle");
  passwordButtons(dialog);
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.showModal();
  lucide.createIcons();
  return dialog;
}
function dismissManager() {
  document.querySelector("#management")?.close();
}
async function manage(task) {
  const modal = document.querySelector("#management");
  const err = modal.querySelector(".formError");
  err.textContent = "";
  const buttons = modal.querySelectorAll("button:enabled");
  modal.setAttribute("aria-busy", "true");
  err.textContent = "Working…";
  buttons.forEach((b) => (b.disabled = true));
  try {
    await task();
  } catch (e) {
    err.textContent = e.message;
  } finally {
    modal.removeAttribute("aria-busy");
    if (err.textContent === "Working…") err.textContent = "";
    buttons.forEach((b) => (b.disabled = false));
  }
}
function traineeForm(id) {
  const u = learners.find((x) => x.id === id);
  const dialog = managementDialog(
    u ? "Edit trainee" : "Add trainee",
    `<form>
 <label>Employee ID<span><input name="id" maxlength="64" required value="${esc(u?.id || "")}" placeholder="EMP001"></span></label>
 <label>Full name<span><input name="name" maxlength="50" required value="${esc(u?.name || "")}"></span></label>
 <label>Role<span><input name="role" required maxlength="60" list="jobRoles" value="${esc(u?.role || "")}" placeholder="Choose or type a role"></span></label>
 <datalist id="jobRoles">${roles.map((r) => '<option value="' + esc(r) + '"></option>').join("")}</datalist>
 <label>Years of experience<span><input name="years" type="number" required min="0" max="80" step="any" value="${u?.years ?? ""}"></span></label>
 ${u ? "" : `<label>Email (optional)<span><input name="email" type="email" maxlength="254" placeholder="Sends an invitation to choose a password"></span></label>`}
 <label>Manager (optional)<span><select name="manager"><option value="">No manager</option>${managers.map((m) => `<option value="${esc(m.id)}" ${u?.manager === m.id ? "selected" : ""}>${esc(m.name)} · ${esc(m.id)}</option>`).join("")}</select></span></label>
 <p>${u ? "Saving signs the trainee out and keeps their training history." : "With an email address, the trainee receives a link for choosing a password. Without one, you’ll see a generated password to pass on. The deadline starts when the trainee begins."}</p>
 <button>${u ? "Save changes" : "Create account"}</button></form>`,
  );
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const row = Object.fromEntries(new FormData(e.target));
    manage(() =>
      saveAccounts(u ? "edit" : "add", { original: id, rows: [row] }),
    );
  };
}
function confirmAction(action, id) {
  const u = learners.find((x) => x.id === id);
  const remove = action === "remove";
  managementDialog(
    remove ? "Remove trainee?" : "Reset password?",
    `<p><strong>${esc(u.name)} · ${u.id}</strong></p>
 <p>${remove ? "This moves the account and history to Trash. Restoring it issues a new password." : "This signs the trainee out and generates a new password. Any account block stays in place."}</p>
 <div class="row">${btn("Cancel", "dismissManager()", "x", "light")}${btn(remove ? "Remove trainee" : "Reset password", "manage(()=>saveAccounts('" + action + "',{original:'" + id + "'}))", remove ? "trash-2" : "key-round", remove ? "danger" : "")}</div>`,
  );
}
async function saveAccounts(action, payload) {
  const { learners: list, issued, invited = [] } = await api(
    "trainees/" + action,
    payload,
  );
  learners = list;
  if (action === "remove" || action === "add") {
    selectedId = null;
    query = "";
    selectedTrainees.clear();
    tab = "Trainees";
  }
  if (action === "edit" && selectedId)
    selectedId = payload.rows[0].id.trim().toUpperCase();
  dismissManager();
  renderAdmin();
  if (!issued.length)
    return toast(
      action === "remove"
        ? "Trainee removed."
        : invited.length
          ? "Sending " +
            invited.length +
            (invited.length === 1 ? " invitation." : " invitations.")
          : "Trainee updated.",
    );
  const dialog = managementDialog(
    "Save sign-in details",
    `${invited.length ? `<p>${invited.length} other ${invited.length === 1 ? "trainee was" : "trainees were"} emailed an invitation.</p>` : ""}<p>Passwords appear here once. You can reset them later from a trainee’s report.</p>
 <div class="importRows"><table><thead><tr><th>Employee ID</th><th>Name</th><th>Password</th></tr></thead><tbody>${issued.map((r) => `<tr><td>${r.id}</td><td>${esc(list.find((u) => u.id === r.id).name)}</td><td><code>${r.password}</code></td></tr>`).join("")}</tbody></table></div>
 <div class="row"><button id="saveLogins">${icon("download")} Save passwords (.txt)</button>${btn("Done", "dismissManager()", "check", "light")}</div>`,
    true,
  );
  dialog.querySelector("#saveLogins").onclick = () => savePasswords(issued);
}
function savePasswords(issued) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [
        "Employee ID\tPassword\r\n" +
          issued.map((r) => r.id + "\t" + r.password).join("\r\n"),
      ],
      { type: "text/plain" },
    ),
  );
  a.download = "PalC-login-details.txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function importTrainees() {
  const dialog = managementDialog(
    "Upload employee list",
    `<p>Choose your company’s employee file. The portal looks for the employee ID and email columns, whatever their order. It also uses names, roles and years of experience if they’re there.</p>
 <div class="warning">Accounts are created and emails are sent as soon as you upload. Remove anyone who shouldn’t get training, such as people who have left.</div>
 <form><label>Excel, CSV or SQLite file · up to 20 MB and 5,000 people<span><input name="sheet" type="file" required accept=".xlsx,.csv,.txt,.sqlite,.sqlite3,.db"></span></label><button>Create accounts and send emails</button></form>
 <a href="/api/trainees/template" download>${icon("file-spreadsheet")} Need a starting point? Download the Excel template</a>`,
  );
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const file = e.target.elements.sheet.files[0];
    manage(async () => {
      if (
        !file || file.size > 20 * 1024 * 1024
      )
        throw Error("Choose a file up to 20 MB.");
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(Error("Unable to read the file."));
        reader.readAsDataURL(file);
      });
      showCreated(await api("trainees/upload", { file: data }));
    });
  };
}
function importDirectory() {
  const dialog = managementDialog(
    "Import the employee directory?",
    `<div class="warning">Accounts are created and emails are sent as soon as you confirm.</div>
 <div class="row">${btn("Cancel", "dismissManager()", "x", "light")}<button class="confirm">Create accounts and send emails</button></div>`,
  );
  dialog.querySelector(".confirm").onclick = () =>
    manage(async () => showCreated(await api("trainees/directory", {})));
}
function showCreated(r) {
  learners = r.learners;
  selectedId = null;
  query = "";
  selectedTrainees.clear();
  tab = "Trainees";
  dismissManager();
  renderAdmin();
  const count = (n, one, many) => n + " " + (n === 1 ? one : many);
  const table = (heads, rows) =>
    `<div class="importRows"><table><thead><tr>${heads.map((h) => "<th>" + h + "</th>").join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  const { issued, skipped } = r;
  const notes = [
    r.invited &&
      count(r.invited, "person is", "people are") +
        " being emailed a link to create their password.",
    r.invitedAgain &&
      count(r.invitedAgain, "person", "people") +
        " who hadn’t set a password yet " +
        (r.invitedAgain === 1 ? "is" : "are") +
        " being sent a new link.",
    (r.invited || r.invitedAgain) &&
      (r.localMail
        ? "Email isn’t set up on this portal yet, so the messages are saved in its local-mail folder and nobody receives them."
        : "You’ll get a notification if an email can’t be delivered. Upload the list again to resend it."),
    r.existed &&
      count(r.existed, "person", "people") +
        " already had an account. Their details and progress haven’t changed.",
    "Employee IDs came from the “" +
      r.columns.id +
      "” column. " +
      (r.columns.email
        ? "Emails came from “" + r.columns.email + "”."
        : "No email column was found."),
  ].filter(Boolean);
  const dialog = managementDialog(
    r.created
      ? count(r.created, "account created", "accounts created")
      : "No new accounts",
    `${notes.map((n) => "<p>" + esc(n) + "</p>").join("")}
 ${issued.length ? "<h4>" + count(issued.length, "person has", "people have") + " no email address</h4><p>Save these temporary passwords now and pass them on. They’re shown only once.</p>" + table(["Employee ID", "Name", "Password"], issued.map((p) => `<tr><td>${esc(p.id)}</td><td>${esc(p.name)}</td><td><code>${p.password}</code></td></tr>`)) : ""}
 ${skipped.length ? "<h4>" + count(skipped.length, "row", "rows") + " skipped</h4><p>Correct these in your file and upload it again. Nobody is added twice.</p>" + table(["Row", "Employee ID", "Name", "Problem"], skipped.map((p) => `<tr><td>${p.line}</td><td>${esc(p.id || "—")}</td><td>${esc(p.name || "—")}</td><td class="red">${esc(p.errors.join(". "))}</td></tr>`)) : ""}
 <div class="row">${issued.length ? `<button id="saveLogins">${icon("download")} Save passwords (.txt)</button>` : ""}${btn("Done", "dismissManager()", "check", "light")}</div>`,
    true,
  );
  if (issued.length)
    dialog.querySelector("#saveLogins").onclick = () => savePasswords(issued);
}
let roleConfigs = [];
const levels = ["Easy", "Medium", "Hard"];
function difficultyLabel(role, years) {
  const entry = roleConfigs.find((r) =>
    r.names.some((n) => n.toLowerCase() === role.trim().toLowerCase()),
  );
  return levels[
    entry?.bands.findLast((b) => years >= b.from)?.level ??
      (years < 2 ? 0 : years < 5 ? 1 : 2)
  ];
}
function rolesPage() {
  const cards = roleConfigs
    .slice()
    .sort(
      (a, b) =>
        Number(a.removed) - Number(b.removed) || a.name.localeCompare(b.name),
    )
    .map((r) => {
      const count = learners.filter((u) => u.role === r.name).length;
      return `<section class="card roleCard"><div class="title"><div><small>${r.removed ? "Removed · " : ""}${count} trainees</small><h3>${esc(r.name)}</h3></div><div class="row">
 ${r.removed ? btn("Restore", "changeRole('restore','" + r.id + "')", "undo-2", "light") : btn("Edit", "roleForm('" + r.id + "')", "pencil", "light") + mini("Remove " + esc(r.name), "trash-2", "removeRole('" + r.id + "')")}</div></div>
 ${r.bands.map((b, i) => `<div class="title bandLine"><span>${b.from}${r.bands[i + 1] ? " to under " + r.bands[i + 1].from : "+"} years</span><strong class="tone${[1, 0, 2][b.level]}">${levels[b.level]}</strong></div>`).join("")}</section>`;
    })
    .join("");
  shell(
    `<div class="title"><div><small class="tag">Training settings</small><h1>Roles & difficulty</h1></div>${btn("Add role", "roleForm()", "plus")}</div>
 <p>Choose the question difficulty for each experience range. Changes apply when the next assignment starts. Existing attempts keep their questions.</p>
 <div class="roleList">${cards}</div>`,
    "Roles",
    true,
  );
}
async function trainingDaysForm() {
  const { days } = await api("training-days");
  featureForm(
    "Training days",
    `<p>How long trainees get to finish the course, counted from the moment they begin.</p>
 <label>Number of days<span><input name="days" type="number" required min="1" max="365" value="${days}"></span></label>
 <p>This applies to everyone who has not started yet. People already in training keep their deadline. To give them more time, select them in Trainees and choose Manage selected, then Extend deadlines.</p>`,
    "Save",
    async (data, dialog) => {
      const saved = await api("training-days", { days: Number(data.days) });
      dialog.close();
      toast("New trainees now get " + dayCount(saved.days) + ".");
    },
  );
}
async function changeRole(action, id, data = {}) {
  const result = await api("roles", { action, id, ...data });
  learners = result.learners;
  dismissManager();
  rolesPage();
  toast("Role settings saved.");
}
function removeRole(id) {
  const r = roleConfigs.find((x) => x.id === id);
  const dialog = managementDialog(
    "Remove role?",
    `<p>${esc(r.name)} will be hidden for new trainees. Existing trainees keep the role and its difficulty settings. You can restore it later.</p><div class="row">${btn("Cancel", "dismissManager()", "x", "light")}<button class="danger">Remove role</button></div>`,
  );
  dialog.querySelector(".danger").onclick = () =>
    manage(() => changeRole("remove", id));
}
function roleForm(id) {
  const r = roleConfigs.find((x) => x.id === id);
  const bands = r
    ? r.bands.map((b) => ({ ...b }))
    : [
        { from: 0, level: 0 },
        { from: 2, level: 1 },
        { from: 5, level: 2 },
      ];
  const dialog = managementDialog(
    r ? "Edit role" : "Add role",
    `<form><label>Role name<span><input name="roleName" maxlength="60" required value="${esc(r?.name || "")}"></span></label>
 <h4>Experience ranges</h4><small>Enter the first year for each range. Each ends just before the next starts. Decimal years are supported.</small>
 <div id="bands"></div><button type="button" class="addBand light">Add range</button>
 <p>Easy uses single cases. Medium adds applied questions. Hard adds paired decisions. Custom banks use matching difficulty tags and untagged questions.</p>
 <button>Save role</button></form>`,
    true,
  );
  const container = dialog.querySelector("#bands");
  function render() {
    container.innerHTML = bands
      .map(
        (
          b,
          i,
        ) => `<div class="bandInput"><label>From (years)<span><input type="number" min="0" max="80" step="any" required value="${b.from}" ${i ? "" : "readonly"}></span></label><label>Difficulty<span><select>${levels.map((name, k) => '<option value="' + k + '" ' + (k === b.level ? "selected" : "") + ">" + name + "</option>").join("")}</select></span></label>
  ${i ? '<button type="button" class="mini" aria-label="Remove range">' + icon("minus") + "</button>" : "<div></div>"}</div>`,
      )
      .join("");
    container.querySelectorAll(".bandInput").forEach((el, i) => {
      el.querySelector("input").oninput = (e) =>
        (bands[i].from = e.target.valueAsNumber);
      el.querySelector("select").onchange = (e) =>
        (bands[i].level = Number(e.target.value));
      if (i)
        el.querySelector("button").onclick = () => {
          bands.splice(i, 1);
          render();
        };
    });
    lucide.createIcons();
  }
  dialog.querySelector(".addBand").onclick = () => {
    bands.push({ from: Math.min(80, bands.at(-1).from + 1), level: 2 });
    render();
  };
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const name = e.target.elements.roleName.value;
    manage(() => changeRole("save", id, { name, bands }));
  };
  render();
}
async function previewCertificate(id) {
  const u = learners.find((x) => x.id === id);
  if (!u?.cert) return;
  const dialog = managementDialog(
    "Certificate preview",
    `
 <div class="certLayout">
 <div class="certStage" aria-live="polite">Loading preview…</div>
 <div class="certControls">
 <strong>${esc(u.name)}</strong><small>${esc(u.cert)}</small>
 <a class="button light" href="/api/certificate?id=${encodeURIComponent(id)}" download>Download PDF</a>
 </div></div>`,
    true,
  );
  dialog.classList.add("certificateViewer");
  const stage = dialog.querySelector(".certStage"),
    error = dialog.querySelector(".formError");
  const controller = new AbortController();
  dialog.addEventListener("close", () => controller.abort());
  try {
    const pdfjs = await import("/pdfjs/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.mjs";

    const response = await fetch(
      "/api/certificate?id=" + encodeURIComponent(id) + "&preview=1",
      { signal: controller.signal },
    );
    if (!response.ok)
      throw Error("Certificate unavailable. Refresh the dashboard.");
    const task = pdfjs.getDocument({
      data: await response.arrayBuffer(),
      standardFontDataUrl: "/pdf-fonts/",
    });
    try {
      const page = await (await task.promise).getPage(1);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", "Certificate for " + u.name);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport })
        .promise;
      if (!dialog.open) return;
      stage.replaceChildren(canvas);
    } finally {
      await task.destroy();
    }
  } catch (e) {
    if (!dialog.open) return;
    stage.textContent = "Preview unavailable";
    error.textContent = "Please reopen the preview.";
    console.error(e);
  }
}
