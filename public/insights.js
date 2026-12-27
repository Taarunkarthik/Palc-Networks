const accessNames = {
  full: "Full administrator",
  editor: "Course editor only",
  viewer: "Report viewer only",
  manager: "Team manager (own trainees only)",
};
function accessOptions(selected) {
  return (
    '<label>Access level<select name="access">' +
    Object.entries(accessNames)
      .map(
        ([v, label]) =>
          '<option value="' +
          v +
          '" ' +
          (selected === v ? "selected" : "") +
          ">" +
          label +
          "</option>",
      )
      .join("") +
    "</select></label><p>Only the owner manages administrators. Changing permissions signs the administrator out.</p>"
  );
}
function accessForm(id, access) {
  featureForm(
    "Permissions · " + esc(id),
    accessOptions(access),
    "Save access",
    (data) => changeAdmin({ action: "access", id, ...data }),
  );
}
async function trashPanel(course) {
  const { items } = course ? await requestCourse("trash") : await api("trash");
  const dialog = managementDialog(
    course ? "Course trash" : "Trainee trash",
    "<p>" +
      (course
        ? "Restore items into the current draft, then publish when ready."
        : "Restoring an account generates a new password. The original deadline stays in place.") +
      "</p>" +
      (items
        .map(
          (item, i) =>
            '<div class="trashEntry"><div><small>' +
            esc(item.kind) +
            " · " +
            date(item.at) +
            "</small><br>" +
            esc(item.label) +
            '</div><button data-recover="' +
            i +
            '">Restore</button></div>',
        )
        .join("") || "<p>Trash is empty.</p>"),
  );
  dialog.querySelectorAll("[data-recover]").forEach(
    (button) =>
      (button.onclick = () =>
        manage(async () => {
          const token = items[button.dataset.recover].token;
          if (course) return commitCourse("restore", { token });
          const result = await api("trash", { token });
          learners = result.learners;
          renderAdmin();
          managementDialog(
            "Account restored",
            "<p>Save this temporary password now.</p><strong>" +
              esc(result.login.id) +
              "</strong><p class='passwordCopy'>" +
              esc(result.login.password) +
              "</p>",
          );
        })),
  );
}
function compareVersions() {
  const options =
    Array.from(
      { length: catalog.version },
      (_, i) =>
        '<option value="' + (i + 1) + '">Version ' + (i + 1) + "</option>",
    ).join("") +
    (catalog.dirty ? '<option value="draft">Current draft</option>' : "");
  const dialog = managementDialog(
    "Compare course versions",
    '<div class="row"><label>From <select>' +
      options +
      "</select></label><label>To <select>" +
      options +
      '</select></label></div><div class="diff" aria-live="polite"></div>',
    true,
  );
  const [from, to] = dialog.querySelectorAll("select");
  to.selectedIndex = to.options.length - 1;
  from.selectedIndex = Math.max(0, to.selectedIndex - 1);
  const output = dialog.querySelector(".diff");
  let serial = 0;
  const update = async () => {
    const ticket = ++serial;
    output.textContent = "Comparing versions…";
    try {
      const { changes } = await requestCourse("compare", {
        from: +from.value || "draft",
        to: +to.value || "draft",
      });
      if (ticket === serial)
        output.innerHTML =
          changes
            .map(
              ([action, type, line]) =>
                "<p><strong>" +
                esc(action + " · " + type) +
                "</strong><br>" +
                esc(line) +
                "</p>",
            )
            .join("") || "No changes between these versions.";
    } catch (e) {
      output.textContent = e.message;
    }
  };
  from.onchange = to.onchange = update;
  update();
}
function autosaveForm(dialog, kind, id) {
  const form = dialog.querySelector("form");
  const key = JSON.stringify([
    "palc-editor",
    identity.id,
    catalog.revision,
    currentModule()?.id,
    kind,
    id,
  ]);
  const status = document.createElement("small");
  status.role = "status";
  form.prepend(status);
  const controls = () => [...form.querySelectorAll("input,textarea,select")];
  const saved = sessionStorage.getItem(key);
  if (saved) {
    const { slides, fields } = JSON.parse(saved);
    if (kind === "lesson")
      form.querySelector(".slideFields").replaceChildren(
        ...Array.from({ length: Math.min(slides, 40) }, () => slideFields()),
      );
    controls().forEach((el, i) => {
      if (el.type === "radio") el.checked = fields[i];
      else el.value = fields[i] ?? "";
    });
    status.textContent = "Recovered unsaved edits in this tab.";
    lucide.createIcons();
  }
  const save = () => {
    if (!dialog.open) return;
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({
          slides: form.querySelectorAll("fieldset").length,
          fields: controls().map((el) =>
            el.type === "radio" ? el.checked : el.value,
          ),
        }),
      );
      status.textContent =
        "Autosaved in this tab · Save to update the course draft.";
    } catch {
      status.textContent =
        "Autosave unavailable. Save the draft before leaving.";
    }
  };
  form.addEventListener("input", save);
  form.addEventListener(
    "click",
    (e) => {
      if (e.target.closest(".addSlide,fieldset button")) queueMicrotask(save);
    },
    true,
  );
  dialog.clearDraft = () => sessionStorage.removeItem(key);
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "bare";
  reset.textContent = "Discard local edits";
  reset.onclick = () => {
    dialog.clearDraft();
    dialog.close();
  };
  form.append(reset);
}
function analytics() {
  shell(
    `<div class="title"><div><small class="tag">Training management</small><h1>Analytics</h1></div>${btn("Refresh", "refreshAdmin()", "refresh-cw", "light")}</div>
 <div class="row insightDates"><label>Period<select id="period"><option value="all">All dates</option><option value="today">Today</option><option value="week">Last 7 days</option><option value="month">This month</option><option value="custom">Custom dates</option></select></label><label>From<input type="date" id="since"></label><label>Through<input type="date" id="until"></label></div><div id="insights"></div>`,
    "Analytics",
    true,
  );
  const [range, start, end] = document.querySelectorAll(
    ".insightDates select,.insightDates input",
  );
  const iso = (d) =>
    [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-");
  range.onchange = () => {
    const d = new Date();
    if (range.value !== "custom") {
      end.value = range.value === "all" ? "" : iso(d);
      if (range.value === "month") d.setDate(1);
      if (range.value === "week") d.setDate(d.getDate() - 6);
      start.value = range.value === "all" ? "" : iso(d);
    }
    draw();
  };
  start.onchange = end.onchange = () => {
    range.value = "custom";
    draw();
  };
  let drawing = 0;
  async function draw() {
    const ticket = ++drawing;
    const box = document.querySelector("#insights");
    if (start.value && end.value && start.value > end.value) {
      box.textContent = "Choose an end date on or after the start date.";
      return;
    }
    const within = (t) =>
      t &&
      (!start.value || iso(new Date(t)) >= start.value) &&
      (!end.value || iso(new Date(t)) <= end.value);
    const cohort = learners.filter((u) => within(u.completed)),
      rated = cohort.filter((u) => u.feedback);
    const startOf = (value, days = 0) => {
      const [y, m, d] = value.split("-").map(Number);
      return new Date(y, m - 1, d + days).getTime();
    };
    const { modules, questions } = await api(
      "analytics?since=" +
        (start.value ? startOf(start.value) : "") +
        "&until=" +
        (end.value ? startOf(end.value, 1) : ""),
    );
    if (ticket !== drawing || !box.isConnected) return;
    const days = new Map();
    for (const u of cohort) {
      const day = iso(new Date(u.completed));
      days.set(day, (days.get(day) || 0) + 1);
    }
    const rate = (n, d) => Math.round((100 * n) / Math.max(1, d));
    const commentRows = rated
      .slice()
      .sort((a, b) => b.feedback.at - a.feedback.at)
      .map((u) => {
        const f = u.feedback,
          note = f.comment?.trim();
        return (
          '<div class="comment ' +
          (f.rating >= 4 ? "pos" : "neg") +
          (note ? " note" : "") +
          '"><div><strong>' +
          esc(u.name) +
          "</strong><small>" +
          esc(u.role || "Role not set") +
          " · " +
          date(f.at) +
          '</small><span class="stars">' +
          stars(f.rating) +
          "</span></div>" +
          (note
            ? "<p>" + esc(note) + "</p>"
            : '<p class="muted">No written comment.</p>') +
          "</div>"
        );
      })
      .join("");
    const bars = (rows, max) =>
      rows
        .map(
          ([label, n, detail]) =>
            '<div class="statLine"><div><span>' +
            esc(label) +
            "</span><strong>" +
            esc(detail ?? n) +
            '</strong></div><progress max="' +
            Math.max(1, max) +
            '" value="' +
            n +
            '"></progress></div>',
        )
        .join("") || "<p>No activity in this period.</p>";
    const card = (title, content) =>
      '<section class="card"><h3>' + title + "</h3>" + content + "</section>";
    const metric = (name, value) =>
      '<section class="card"><small>' +
      name +
      "</small><h2>" +
      value +
      "</h2></section>";
    box.innerHTML =
      '<p>Ratings and certificates are grouped by completion date. Assessment results use the date each attempt ended.</p><div class="insightGrid metricsRow">' +
      metric("Completed", cohort.length) +
      metric(
        "Average rating",
        rated.length
          ? (
              rated.reduce((n, u) => n + u.feedback.rating, 0) / rated.length
            ).toFixed(1) + " / 5"
          : "—",
      ) +
      metric("Pending feedback", cohort.length - rated.length) +
      metric("Downloaded", cohort.filter((u) => u.downloadedAt).length) +
      '</div><div class="insightGrid">' +
      card(
        "Completions by day",
        bars([...days].sort(), Math.max(1, ...days.values())),
      ) +
      card(
        "Feedback · " + rated.length + " ratings",
        bars(
          [5, 4, 3, 2, 1].map((n) => [
            n + " stars",
            rated.filter((u) => u.feedback.rating === n).length,
          ]),
          rated.length,
        ),
      ) +
      card(
        "Feedback comments",
        rated.length
          ? "<p>" +
            rated.filter((u) => u.feedback.comment?.trim()).length +
            " written comments · " +
            rated.filter((u) => u.feedback.rating <= 3).length +
            " ratings of 3 or less.</p>" +
            '<div class="commentFilters">' +
            '<input type="radio" name="commentFilter" id="cf-all" checked><label for="cf-all">All</label>' +
            '<input type="radio" name="commentFilter" id="cf-pos"><label for="cf-pos">Positive 4–5★</label>' +
            '<input type="radio" name="commentFilter" id="cf-neg"><label for="cf-neg">Needs attention 1–3★</label>' +
            '<input type="radio" name="commentFilter" id="cf-note"><label for="cf-note">With comment</label>' +
            '<div class="commentList">' +
            commentRows +
            "</div></div>"
          : "<p>Comments will appear here after trainees submit feedback.</p>",
      ) +
      card(
        "Module failure rates",
        "<p>Share of graded assignments that were not passed. Average attempts per attempted segment and trainee.</p>" +
          bars(
            modules.map((r) => [
              r.title,
              rate(r.failed, r.runs),
              rate(r.failed, r.runs) +
                "% · " +
                (r.runs / r.attempted).toFixed(1) +
                " attempts",
            ]),
            100,
          ),
      ) +
      card(
        "Most missed questions",
        bars(
          questions.map((q) => [
              q.question,
              rate(q.wrong, q.n),
              q.wrong + " of " + q.n + " missed",
            ]),
          100,
        ),
      ) +
      "</div>" +
      card(
        "Certificates · " +
          cohort.filter((u) => u.cert).length +
          " issued · " +
          cohort.filter((u) => u.revoked).length +
          " revoked",
        cohort
          .map(
            (u) =>
              '<div class="trashEntry"><strong>' +
              esc(u.name) +
              " · " +
              esc(u.id) +
              "</strong><span>" +
              (u.revoked
                ? "Revoked"
                : u.downloadedAt
                  ? "Downloaded " + date(u.downloadedAt)
                  : u.feedback
                    ? "Issued · ready"
                    : "Issued · feedback pending") +
              "</span></div>",
          )
          .join("") || "<p>No completions in this period.</p>",
      );
  }
  draw();
}
