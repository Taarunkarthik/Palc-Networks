const selectedTrainees = new Set();
function rowSelection(u) {
  if (readOnly()) return "";
  if (tab === "Certificates") return "";
  return `<input type="checkbox" class="pick" aria-label="Select ${esc(u.name)}" ${selectedTrainees.has(u.id) ? "checked" : ""} onchange="pickTrainee(this)">`;
}
function pickTrainee(input) {
  const id = input.closest("[data-trainee]").dataset.trainee;
  if (input.checked) selectedTrainees.add(id);
  else selectedTrainees.delete(id);
  updateSelection();
}
function updateSelection() {
  const action = document.getElementById("bulkAction");
  if (action) {
    action.disabled = !selectedTrainees.size;
    action.firstChild.textContent =
      "Manage selected (" + selectedTrainees.size + ")";
  }
}
function pickAll(select) {
  if (!select) selectedTrainees.clear();
  // Include matches that are not on screen yet.
  else for (const u of filteredLearners()) selectedTrainees.add(u.id);
  for (const input of document.querySelectorAll(".record .pick")) {
    input.checked = select;
  }
  updateSelection();
}
function selectionBar() {
  if (readOnly()) return "";
  return tab === "Certificates"
    ? ""
    : `<div class="row rosterTools bulkBar">${btn("Select filtered", "pickAll(true)", "list-checks", "bare")}${btn("Clear selection", "pickAll(false)", "x", "bare")}<button id="bulkAction" ${!selectedTrainees.size ? "disabled" : ""} onclick="bulkDialog()">Manage selected (${selectedTrainees.size})${icon("users")}</button></div>`;
}
function bulkDialog() {
  const ids = [...selectedTrainees],
    rows = learners.filter((u) => selectedTrainees.has(u.id));
  const modal = featureForm(
    "Manage " + ids.length + " trainees",
    `<details><summary>Review selected people, including hidden rows</summary><div class="timeline">${rows.map((u) => esc(u.name + " · " + u.id + " · " + status(u))).join("<br>")}</div></details>
 <label>Action<span><select name="action"><option value="extend">Extend deadlines</option><option value="unblock">Restore blocked accounts</option><option value="role">Change role</option><option value="manager">Assign a manager</option><option value="remove">Remove trainees permanently</option></select></span></label>
 <div id="bulkFields"></div>`,
    "Apply changes",
    async (data, d) => {
      const r = await api("bulk", { ...data, days: Number(data.days), ids });
      learners = r.learners;
      selectedTrainees.clear();
      d.close();
      renderAdmin();
      toast("Updated " + ids.length + " trainees.");
    },
  );
  const input = modal.querySelector("select");
  input.onchange = () => {
    modal.querySelector("#bulkFields").innerHTML = {
      extend:
        '<label>Extra days<span><input name="days" type="number" required min="1" max="365" value="3"></span></label><p>Select only unfinished trainees who have started. Overdue extensions start today.</p>',
      unblock:
        "<p>Select blocked accounts only. This clears their full-screen warnings.</p>",
      role: `<label>New role<span><select name="role">${roles.map((r) => "<option>" + esc(r) + "</option>").join("")}</select></span></label><p>Select unfinished trainees with no open puzzle.</p>`,
      manager: `<label>Manager<span><select name="manager"><option value="">No manager</option>${managers.map((m) => `<option value="${esc(m.id)}">${esc(m.name)} · ${esc(m.id)}</option>`).join("")}</select></span></label><p>A team manager sees reports and overdue alerts for their own trainees only.</p>`,
      remove: `<div class="warning">Move ${ids.length} accounts to Trash. Their certificates will be inactive until restored.</div><label>Type REMOVE to confirm<span><input required pattern="REMOVE" name="confirm" autocomplete="off"></span></label>`,
    }[input.value];
  };
  input.onchange();
}
async function administrators(data) {
  const { admins } = data || (await api("admins", {}));
  const dialog = managementDialog(
    "Administrators",
    `<p>Each administrator has an individual login and appears by ID in the activity log. Only ADMIN can manage access here.</p>
 ${btn("Add administrator", "addAdmin()", "user-plus")}
 <div class="timeline">${admins
   .map(
     (
       a,
     ) => `<section class="title"><div><strong>${esc(a.name)}</strong><small>${esc(a.id)} · ${a.disabled ? "Disabled" : "Active"} · ${accessNames[a.access]} · Two-step sign-in ${a.twoStep ? "on" : "off"}</small></div>
 ${a.id === "ADMIN" ? "Owner" : `<div class="row">${btn("Permissions", "accessForm('" + a.id + "','" + a.access + "')", "settings", "light")}${btn("Reset password", "adminChange('reset','" + a.id + "')", "key-round", "light")}${a.twoStep ? btn("Reset two-step", "adminChange('resetTwoStep','" + a.id + "')", "smartphone", "light") : ""}${btn(a.disabled ? "Enable" : "Disable", "adminChange('" + (a.disabled ? "enable" : "disable") + "','" + a.id + "')", a.disabled ? "user-check" : "user-x", "light")}</div>`}</section>`,
   )
   .join("")}</div>`,
    true,
  );
  return dialog;
}
function addAdmin() {
  featureForm(
    "Add administrator",
    `${accessOptions("full")}<label>Full name<span><input name="name" required maxlength="60"></span></label><label>Admin ID<span><input name="id" required maxlength="64"></span></label>`,
    "Create administrator",
    (data) => changeAdmin({ action: "create", ...data }),
  );
}
function adminChange(action, id) {
  featureForm(
    "Confirm administrator change",
    `<p>${action === "reset" ? "Reset the password for" : action === "resetTwoStep" ? "Remove two-step sign-in for" : action === "enable" ? "Restore access for" : "Disable access for"} ${esc(id)}? Existing sessions will close.</p>`,
    "Confirm",
    () => changeAdmin({ action, id }),
  );
}
async function changeAdmin(params) {
  const data = await api("admins", params);
  if (!data.login) return administrators(data);
  managementDialog(
    "Save sign-in details",
    `<p>Save this password now. It is shown only once.</p><strong>${esc(data.login.id)}</strong><p class="passwordCopy">${esc(data.login.password)}</p>${btn("Done", "administrators()", "check")}`,
  );
}
function reportActions(u) {
  const open = u.deadline && !u.completed && !u.active;
  return `<div class="row rosterTools">
 ${u.deadline ? "<small>Course version " + u.enrolledVersion + "</small>" : ""}
 ${open && u.structure[u.module]?.lessons[u.segment] ? btn("Add questions", "topUp()", "list-plus", "light") : ""}
 ${u.deadline && !u.completed && u.enrolledVersion < u.latestVersion ? btn("Migrate course", "migrateCourse()", "git-pull-request", "light") : ""}
 ${u.cert ? btn("Revoke certificate", "certificateChange()", "ban", "light red") : u.revoked ? btn("Reissue certificate", "certificateChange()", "award", "light") : ""}</div>
 ${u.revoked ? '<p class="warning">Revoked · ' + esc(u.revoked.cert) + " · " + date(u.revoked.at) + "</p>" : ""}
 ${(u.migrations || []).map((m) => "<small>Course " + m.from + " → " + m.to + " · " + m.retained + " passes retained · " + date(m.at) + "</small>").join("")}
 ${u.archived?.length ? `<details><summary>Archived attempts from removed segments (${u.archived.length})</summary>${u.archived.map((a, i) => "<h3>" + esc(a.title + " / " + a.name) + "</h3>" + attemptLog(a.attempt, i)).join("")}</details>` : ""}`;
}
const reportTarget = () => record;
async function reportUpdate(path, data) {
  const r = await api(path, data);
  learners = r.learners;
  dismissManager();
  renderAdmin();
  toast(r.message);
}
async function migrateCourse() {
  const u = reportTarget();
  if (u.active) return toast("Finish the current assignment before migration.");
  const { plan } = await api("migrate", { id: u.id });
  featureForm(
    "Move to version " + plan.to + "?",
    `<strong>${esc(u.name)} · Version ${plan.from}</strong>
 <p>${plan.retained} completed segments carry over by segment ID. ${plan.remaining} segments remain. ${plan.removed} earlier passes are for removed segments. Removed attempts stay in the report archive.</p>
 <p>The deadline stays the same. The trainee resumes at the first outstanding segment. A migration cannot be undone.</p>`,
    "Migrate course",
    () => reportUpdate("migrate", { id: u.id, plan, confirm: true }),
  );
}
function certificateChange() {
  const u = reportTarget();
  const revoke = !!u.cert;
  featureForm(
    revoke ? "Revoke certificate?" : "Issue a replacement?",
    `<strong>${esc(u.name)}</strong><p>${revoke ? "The current download and QR verification will stop working. Previously saved PDF files remain on the recipient’s device." : "A new ID and QR code will replace the revoked certificate. The completion date and design stay the same."}</p>`,
    revoke ? "Revoke certificate" : "Issue replacement",
    () =>
      reportUpdate("credential", {
        id: u.id,
        cert: u.cert,
        action: revoke ? "revoke" : "reissue",
      }),
  );
}
function topUp() {
  const u = reportTarget(),
    lesson = u.structure[u.module].lessons[u.segment];
  featureForm(
    "Add questions for " + esc(u.name),
    `<strong>${esc(lesson.name)}</strong>
 <p>Append unused questions to this trainee’s current segment. Course version and progress stay the same. Leave the file blank to use the latest published bank.</p>
 <a href="/api/course/template" download>Download question template</a>
 <label>Optional Excel workbook · 16–2,000 questions<span><input type="file" name="sheet" accept=".xlsx"></span></label>`,
    "Add matching questions",
    async ({ sheet }) => {
      if (sheet.size > 5 * 1024 * 1024)
        throw Error("Choose a workbook up to 5 MB.");
      const file = sheet.size
        ? await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(",")[1]);
            reader.onerror = () => reject(Error("Could not read file."));
            reader.readAsDataURL(sheet);
          })
        : undefined;
      await reportUpdate("replenish", {
        id: u.id,
        version: u.enrolledVersion,
        module: u.module,
        segment: u.segment,
        file,
      });
    },
  );
}
