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
  const completed = learners.filter((u) => u.completed).length;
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
       u.structure.some((x) => x.id === m.id),
     );
     const count = assigned.filter(
       (u) => u.module > u.structure.findIndex((x) => x.id === m.id),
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
    if (u.deadline) add(u.deadline - 604800000, "user-plus", "Enrolled");
    else add(u.addedAt, "user-plus", "Account added");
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
          `<div class="record" data-trainee="${u.id}" onclick="if(!event.target.closest('button'))inspectUser(this.dataset.trainee)"><button class="person" onclick="inspectUser('${u.id}')">${avatar(u.name)}<div>${esc(u.name)}<small>${u.id} · ${esc(u.role)}</small></div></button><div>${tab === "Certificates" ? date(u.completed) : tab === "Access" ? attempts(u).flatMap((a) => a.exits).length + " exits" : doneCount(u) + " / " + total(u) + " passed"}</div>${badge(u)}${tab === "Access" && u.blockedAt ? btn("Unblock", "restore('" + u.id + "')", "lock-open") : mini("View " + u.id, "chevron-right", "inspectUser('" + u.id + "')")}</div>`,
      )
      .join("") || "<p>No matching records.</p>"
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
   <small>${date(a.started)} · Best streak ${a.best} · ${a.exits.length} full-screen exits${a.exits.length ? " (" + a.exits.map(date).join(", ") + ")" : ""}</small>
   ${answers.length ? `<details><summary>Review ${answers.length} answers</summary>${answers.map((t) => `<p>${t.order}. ${esc(t.question)}<br><span class="${t.answer === t.correct ? "right" : "red"}">Selected — ${esc(t.options[t.answer])}</span>${t.answer !== t.correct ? "<br>Correct — " + esc(t.options[t.correct]) : ""}</p>`).join("")}</details>` : "<small>No answers submitted</small>"}
   </div>`;
}
function moduleReport(u, m, i, list) {
  const logs = list.filter((a) => a.module === i);
  const passed =
    i < u.module ? m.lessons.length : i === u.module ? u.segment : 0;
  const resets = logs.filter((a) => a.result === "retry").length;
  const rounds =
    resets + Number(logs.length > 0 && logs.at(-1).result !== "retry");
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
  <summary><span class="symbol">${icon(m.icon)}</span><div class="modName"><small>Module ${i + 1} · ${state}</small><b>${esc(m.title)}</b></div>
  <div class="modProgress"><small>${passed} / ${m.lessons.length} passed</small><div><i style="width:${(passed * 100) / m.lessons.length}%"></i></div></div>
  <small>${rounds} module ${rounds === 1 ? "attempt" : "attempts"}<br>${exitTotal(logs)} full-screen exits</small>${icon("chevron-down")}</summary>
  <div class="segmentLine headings"><span>Segment</span><span>Status</span><span>Latest marks</span><span>Attempts</span><span>Exits</span></div>
  ${m.lessons
    .map((lesson, j) => {
      const entries = logs.filter((a) => a.segment === j);
      const last = entries.at(-1);
      const label =
        j < passed
          ? "Passed"
          : i > u.module
            ? "Locked"
            : j > passed
              ? "Locked"
              : u.blockedAt
                ? "Blocked"
                : last && !last.result
                  ? "In progress"
                  : resets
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
 <a class="button" href="/api/performance.pdf?id=${encodeURIComponent(u.id)}" download>${icon("file-down")} Download PDF</a></div>
 <div class="row rosterTools">${btn("Edit trainee", "traineeForm(selectedId)", "pencil", "light")}${btn("Reset password", "confirmAction(&quot;password&quot;,selectedId)", "key-round", "light")}${btn("Remove trainee", "confirmAction(&quot;remove&quot;,selectedId)", "trash-2", "light red")}</div><section class="card profile"><div class="title"><div class="row">${avatar(u.name)}<div><small class="tag">Trainee report · ${u.id}</small><h1>${esc(u.name)}</h1><small>${esc(u.role)} · ${u.years} years of experience</small></div></div>
 <div>${badge(u)}<small>${u.completed ? "Submitted " + date(u.completed) : u.deadline ? "Due " + date(u.deadline) : "Training not started"}</small></div></div>
 ${u.blockedAt ? '<div class="warning">Blocked ' + date(u.blockedAt) + btn("Unblock", "restore('" + u.id + "')", "lock-open") + "</div>" : ""}
 ${u.shortage ? "<p>Question bank exhausted</p>" : ""}
 ${u.cert ? "<small>Certificate ID · " + esc(u.cert) + "</small>" : ""}
 ${(u.restorations || []).map((r) => "<small>Blocked " + date(r.blocked) + " · Restored by ADMIN " + date(r.restored) + "</small>").join("")}
 <div class="metrics">${metrics.map(([label, value, ic], i) => `<div class="tone${i}">${icon(ic)}<b>${value}</b><small>${label}</small></div>`).join("")}</div></section>
 <h3>Module progress</h3><p>Expand a segment to review each attempt. Marks show correct answers out of questions answered. Active and interrupted attempts show partial marks.</p>
 ${u.structure.map((m, i) => moduleReport(u, m, i, logs)).join("")}</div>`;
}
function closeReport() {
  const id = selectedId;
  selectedId = null;
  renderAdmin();
  document.querySelector('[data-trainee="' + id + '"] .person')?.focus();
}

function renderAdmin() {
  if (tab === "Course editor") return loadEditor();
  const selected = learners.find((u) => u.id === selectedId);
  if (selected) return shell(detail(selected), tab, true);
  shell(
    `<div class="title"><div><small class="tag">Training management</small><h1>${tab === "Overview" ? "Overview" : tab === "Access" ? "Account access" : tab}</h1></div><a class="button" href="/api/trainees.xlsx" download>${icon("sheet")} Export all trainees (.xlsx)</a><span class="pill">${icon("calendar-days")}${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</span></div>
 ${tab === "Overview" || tab === "Trainees" ? `<div class="row rosterTools">${btn("Course editor", "adminTab(&quot;Course editor&quot;)", "book-open", "light")}${btn("Add trainee", "traineeForm()", "user-plus")}${btn("Import Excel", "importTrainees()", "file-up", "light")}</div>` : ""} ${tab === "Overview" ? overview() : ""}
 
 <section class="card roster"><div class="title"><h3>${tab === "Certificates" ? "Issued certificates" : "Trainee directory"}</h3><label class="search">${icon("search")}<input aria-label="Search trainees" placeholder="Search trainees" value="${esc(query)}" oninput="query=this.value;document.querySelector('#records').innerHTML=records();lucide.createIcons()"></label></div>
 <div id="records">${records()}</div></section>`,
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
  const buttons = modal.querySelectorAll("button");
  buttons.forEach((b) => (b.disabled = true));
  try {
    await task();
  } catch (e) {
    err.textContent = e.message;
  } finally {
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
 <p>${u ? "Saving signs the trainee out and keeps their training history." : "A password will be generated. The deadline starts when the trainee begins."}</p>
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
 <p>${remove ? "This permanently deletes the account, training history and certificate record." : "This signs the trainee out and generates a new password. Any account block stays in place."}</p>
 <div class="row">${btn("Cancel", "dismissManager()", "x", "light")}${btn(remove ? "Remove trainee" : "Reset password", "manage(()=>saveAccounts('" + action + "',{original:'" + id + "'}))", remove ? "trash-2" : "key-round", remove ? "danger" : "")}</div>`,
  );
}
async function saveAccounts(action, payload) {
  const { learners: list, issued } = await api("trainees/" + action, payload);
  learners = list;
  if (action === "remove" || action === "add") {
    selectedId = null;
    query = "";
    tab = "Trainees";
  }
  if (action === "edit" && selectedId)
    selectedId = payload.rows[0].id.trim().toUpperCase();
  dismissManager();
  renderAdmin();
  if (!issued.length)
    return toast(action === "remove" ? "Trainee removed." : "Trainee updated.");
  const dialog = managementDialog(
    "Save sign-in details",
    `<p>Passwords appear here once. You can reset them later from a trainee’s report.</p>
 <div class="importRows"><table><thead><tr><th>Employee ID</th><th>Name</th><th>Password</th></tr></thead><tbody>${issued.map((r) => `<tr><td>${r.id}</td><td>${esc(list.find((u) => u.id === r.id).name)}</td><td><code>${r.password}</code></td></tr>`).join("")}</tbody></table></div>
 <div class="row"><button id="saveLogins">${icon("download")} Save passwords (.txt)</button>${btn("Done", "dismissManager()", "check", "light")}</div>`,
    true,
  );
  dialog.querySelector("#saveLogins").onclick = () => {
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
  };
}
function importTrainees() {
  const dialog = managementDialog(
    "Import trainees",
    `<p>Use the first sheet with Employee ID, Name, Role and Years of experience. Format IDs as text to keep leading zeros.</p>
 <a href="/api/trainees/template" download>${icon("file-spreadsheet")} Download Excel template</a>
 <form><label>Excel workbook · up to 5 MB and 1,000 trainees<span><input name="sheet" type="file" required accept=".xlsx"></span></label><button>Preview import</button></form>`,
  );
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const file = e.target.elements.sheet.files[0];
    manage(async () => {
      if (
        !file ||
        file.size > 5 * 1024 * 1024 ||
        !file.name.toLowerCase().endsWith(".xlsx")
      )
        throw Error("Choose an .xlsx file up to 5 MB.");
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(Error("Unable to read the file."));
        reader.readAsDataURL(file);
      });
      const { rows } = await api("trainees/preview", { file: data });
      if (!dialog.open) return;
      const issues = rows.filter((r) => r.errors.length).length;
      const preview = managementDialog(
        "Review import",
        `<p>${rows.length} trainees · ${issues ? issues + " rows need corrections. Fix the workbook and upload it again." : "All rows are ready. Each trainee will receive a unique login password."}</p>
   <div class="importRows"><table><thead><tr><th>Row</th><th>Employee ID</th><th>Name</th><th>Role</th><th>Years</th><th>Check</th></tr></thead>
   <tbody>${rows.map((r) => `<tr><td>${r.line}</td><td>${esc(r.id)}</td><td>${esc(r.name)}</td><td>${esc(r.role)}</td><td>${r.years ?? "—"}</td><td class="${r.errors.length ? "red" : "right"}">${r.errors.join(", ") || "Ready"}</td></tr>`).join("")}</tbody></table></div>
   <div class="row">${btn("Choose another file", "importTrainees()", "upload", "light")}${issues ? "" : '<button id="commitImport">Import ' + rows.length + " trainees</button>"}</div>`,
        true,
      );
      if (!issues)
        preview.querySelector("#commitImport").onclick = () =>
          manage(() => saveAccounts("add", { rows }));
    });
  };
}
