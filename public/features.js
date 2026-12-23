const themeKey = "palc-theme";
document.documentElement.dataset.theme =
  localStorage.getItem(themeKey) || "dark";
function toggleTheme() {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === "light" ? "dark" : "light";
  localStorage.setItem(themeKey, root.dataset.theme);
}
// Someone who opens an emailed invitation chooses a password here.
async function invitationPage() {
  const token = location.hash.slice(8);
  history.replaceState(null, "", "/");
  let person;
  try {
    person = await api("invitation", { token });
  } catch (e) {
    login();
    return toast(e.message);
  }
  welcome(`<h1>Welcome, ${esc(person.name)}</h1><p>Your employee ID is <strong>${esc(person.id)}</strong>. Choose a password to open your account.</p>
  <form><label>New password<span><input type="password" name="next" autocomplete="new-password" minlength="8" maxlength="128" required></span></label>
  <label>Confirm password<span><input type="password" name="confirm" autocomplete="new-password" minlength="8" maxlength="128" required></span></label>
  <button>Save and sign in ${icon("arrow-right")}</button></form>`);
  passwordButtons(main);
  lucide.createIcons();
  main.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    const { next, confirm } = Object.fromEntries(new FormData(e.target));
    if (next !== confirm) return toast("Passwords don’t match.");
    const { id } = await api("accept-invitation", { token, next });
    await api("login", { id, password: next });
    init();
  };
}
function codePage(ticket) {
  welcome(`<h1>Enter your code</h1><p>Open your authenticator app and enter the six-digit code. You can also use a recovery code.</p>
  <form><label>Code<span>${icon("smartphone")}<input name="code" autocomplete="one-time-code" required maxlength="20"></span></label>
  <button>Continue ${icon("arrow-right")}</button></form><button class="bare" onclick="login()">Back to sign in</button>`);
  const form = main.querySelector("form");
  form.elements.code.focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    await api("login-code", { ticket, code: form.elements.code.value });
    init();
  };
}
function ssoMessage(reason) {
  return (
    {
      unknown:
        "Your company account isn’t linked to a training account. Contact your administrator.",
      blocked: "Account blocked. Ask an administrator to restore access.",
      expired: "The company sign-in took too long. Please try again.",
      busy: "Please wait a minute and try again.",
    }[reason] || "Company sign-in isn’t available right now. Use your employee ID and password."
  );
}
// Two-step sign-in for administrators.
async function twoStepSetup(required, password) {
  const setup = await api("two-step", { action: "begin", password });
  const body = `<ol class="setupSteps"><li>Install an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator.</li><li>Scan this code with the app.</li><li>Enter the six-digit code it shows.</li></ol>
  <img class="setupCode" src="${setup.image}" alt="QR code for your authenticator app"><details><summary>Can’t scan it?</summary><p>Enter this key in the app: <code>${esc(setup.manual)}</code></p></details>
  <label>Six-digit code<span><input name="code" inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code" required></span></label>`;
  const confirm = async ({ code }) => {
    const { recovery } = await api("two-step", { action: "confirm", code });
    const codes = `<p>Two-step sign-in is on. Save these recovery codes somewhere safe. Each one works once if you lose your phone.</p><pre class="recoveryCodes">${recovery.join("\n")}</pre>`;
    if (!required) {
      twoStepOn = true;
      return managementDialog(
        "Save your recovery codes",
        codes + btn("I saved them", "dismissManager()", "check"),
      );
    }
    welcome("<h1>Save your recovery codes</h1>" + codes + btn("I saved them", "init()", "check"));
  };
  if (!required)
    return featureForm("Set up two-step sign-in", body, "Turn on", confirm);
  welcome(`<h1>Set up two-step sign-in</h1><p>Administrator accounts need a second step before they can open the dashboard.</p><form>${body}<button>Turn on ${icon("arrow-right")}</button></form>${btn("Sign out", "logout()", "log-out", "bare")}`);
  main.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    return confirm(Object.fromEntries(new FormData(e.target)));
  };
}
function twoStepForm() {
  const remove = twoStepOn;
  featureForm(
    remove ? "Turn off two-step sign-in" : "Set up two-step sign-in",
    `<p>${remove ? "Your account will only need a password." : "Confirm your password to continue."}</p><label>Current password<span><input type="password" name="password" autocomplete="current-password" required></span></label>`,
    remove ? "Turn off" : "Continue",
    async ({ password }, dialog) => {
      if (!remove) return twoStepSetup(false, password);
      await api("two-step", { action: "remove", password });
      twoStepOn = false;
      dialog.close();
      toast("Two-step sign-in is off.");
    },
  );
}
async function verificationPage() {
  const v = await api(
    "verify?token=" + encodeURIComponent(location.hash.slice(8)),
  );
  welcome(`<h1>${v.revoked ? "Certificate revoked" : v.valid ? (v.sample ? "Sample certificate" : "Certificate verified") : "Certificate not found"}</h1>
 ${v.valid ? `<p>${esc(v.name)} completed the PalC Networks onboarding course on ${new Date(v.completed).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "Asia/Kolkata" })}.</p><strong>${esc(v.cert)}</strong><p>${v.sample ? "This is a demonstration record." : "Check the recipient and certificate ID against the document."}</p>` : "<p>Check the link or contact the training administrator.</p>"}
 <a class="button" href="/">Training portal</a>`);
}
function featureForm(title, body, label, send) {
  const modal = managementDialog(
    title,
    `<form>${body}<button>${label}</button></form>`,
  );
  const form = modal.querySelector("form");
  form.onsubmit = (e) => {
    e.preventDefault();
    manage(async () => {
      await send(Object.fromEntries(new FormData(form)), modal);
    });
  };
  form.querySelector("input,select")?.focus();
  return modal;
}
const codeInput =
  '<label>Six-digit code<span><input name="code" inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code" required></span></label>';
function verifyEmail() {
  featureForm(
    "Verify email",
    `<p>Use this address for password recovery and training reminders.</p>
 <label>Email address<span><input type="email" name="email" autocomplete="email" required></span></label>
 <label>Current password<span><input type="password" name="password" autocomplete="current-password" required></span></label>`,
    "Send code",
    async (data) => {
      await api("verify-email", data);
      featureForm(
        "Confirm your email",
        "<p>Enter the code sent to " +
          esc(data.email) +
          ". It expires in 10 minutes.</p>" +
          codeInput,
        "Verify",
        async (body, modal) => {
          await api("confirm-email", body);
          modal.close();
          toast("Email verified.");
        },
      );
    },
  );
}
function recoverAccount() {
  featureForm(
    "Forgot password?",
    `<p>Enter the ID linked to your verified email. If you haven’t verified an address, contact your administrator.</p>
 <label>Employee or admin ID<span><input name="id" autocomplete="username" required maxlength="64"></span></label>`,
    "Send reset code",
    async ({ id }) => {
      await api("forgot", { id });
      featureForm(
        "Reset password",
        `<p>If this account has a verified email, a code is on its way. It expires in 10 minutes.</p>${codeInput}
 <label>New password<span><input type="password" name="next" autocomplete="new-password" minlength="8" maxlength="128" required></span></label>
 <label>Confirm password<span><input type="password" name="confirm" autocomplete="new-password" required></span></label>`,
        "Reset password",
        async ({ code, next, confirm }, modal) => {
          if (next !== confirm) throw Error("Passwords don’t match.");
          await api("reset", { id, code, next });
          modal.close();
          login();
          toast("Password reset. Sign in with your new password.");
        },
      );
    },
  );
}
function extendDeadline() {
  const u = learners.find((x) => x.id === selectedId);
  const modal = featureForm(
    "Extend deadline",
    `<strong>${esc(u.name)}</strong><p>Current deadline · ${new Date(u.deadline).toLocaleString()}<br>Extra days start from the current deadline or today if overdue.</p><label>Extra days<span><input type="number" name="days" value="3" min="1" max="365" required></span></label><p id="newDate"></p>`,
    "Apply extension",
    async ({ days }, dialog) => {
      learners = (await api("extend", { id: u.id, days: Number(days) }))
        .learners;
      dialog.close();
      renderAdmin();
      toast("Deadline extended.");
    },
  );
  const input = modal.querySelector("input");
  input.oninput = () =>
    (modal.querySelector("#newDate").textContent = input.checkValidity()
      ? "New deadline · " +
        new Date(
          Math.max(Date.now(), u.deadline) + Number(input.value) * 86400000,
        ).toLocaleString()
      : "");
  input.oninput();
}
const stars = (n) => "★".repeat(n) + "☆".repeat(5 - n);
function feedbackAction() {
  return `<p>Thank you for your rating · ${stars(user.feedback.rating)}</p>`;
}
function feedbackForm() {
  featureForm(
    "How was your training?",
    `<p>Choose a rating to unlock your certificate download. Written comments are optional. Your name is shown with your feedback.</p>
 <label>Rating<span><select name="rating" required><option value="">Choose a rating</option>${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${stars(n)} · ${n} / 5</option>`).join("")}</select></span></label>
 <label>What worked well? What could improve?<textarea rows="4" maxlength="1500" name="comment" placeholder="Optional feedback"></textarea></label>`,
    "Send feedback",
    async ({ rating, comment }, modal) => {
      const r = await api("feedback", { rating: Number(rating), comment });
      user.feedback = r.feedback;
      modal.close();
      certificate();
    },
  );
}
function feedbackList() {
  const rows = learners
    .filter((u) => u.feedback)
    .sort((a, b) => b.feedback.at - a.feedback.at);
  managementDialog(
    "Training feedback",
    rows.length
      ? `<p>${(rows.reduce((s, u) => s + u.feedback.rating, 0) / rows.length).toFixed(1)} / 5 average · ${rows.length} responses</p><div class="timeline">${rows.map((u) => `<section><strong>${esc(u.name)} · ${stars(u.feedback.rating)}</strong><small>${esc(u.role)} · ${date(u.feedback.at)}</small><p>${esc(u.feedback.comment)}</p></section>`).join("")}</div>`
      : "<p>Ratings will appear here after trainees submit feedback.</p>",
    true,
  );
}
function extraDetails(u) {
  return (
    (u.extensions || [])
      .map(
        (e) =>
          `<small>Extended by ${e.days} days on ${date(e.at)} · ${date(e.from)} → ${date(e.to)}</small>`,
      )
      .join("") +
    (u.feedback
      ? `<p>Training feedback · ${stars(u.feedback.rating)}<br>${esc(u.feedback.comment)}</p>`
      : u.completed
        ? "<p>Training feedback pending</p>"
        : "") +
    (u.downloadedAt
      ? "<p>Last trainee download · " + date(u.downloadedAt) + "</p>"
      : "")
  );
}
async function showActivity() {
  const { events, local } = await api("activity");
  const dialog = managementDialog(
    "Activity log",
    `<small>Latest 1,000 events · ${local ? "Local mail preview" : "SMTP email"}</small>
 <label class="search">${icon("search")}<input type="search" placeholder="Find an action or employee ID"></label><div class="timeline"></div>`,
    true,
  );
  const input = dialog.querySelector("input");
  input.oninput = () =>
    (dialog.querySelector(".timeline").innerHTML =
      events
        .filter((e) =>
          [e.actor, e.event, e.target]
            .join(" ")
            .toLowerCase()
            .includes(input.value.trim().toLowerCase()),
        )
        .map(
          (e) =>
            `<section><small>${new Date(e.at).toLocaleString()} · ${esc(e.actor)}</small><strong>${esc(e.event.replaceAll("/", " › "))}</strong> ${esc(e.target)}</section>`,
        )
        .join("") || "<p>No matching activity.</p>");
  input.oninput();
}
let filters = {};
function resetFilters() {
  filters = { status: "", role: "", sort: "priority" };
}
function matchesReport(u) {
  return (
    (!(tab === "Access" && !filters.status && !filters.everyone) ||
      u.blockedAt ||
      u.warningAt) &&
    (!filters.status || status(u) === filters.status) &&
    (!filters.role || u.role === filters.role)
  );
}
function sortReport(a, b) {
  switch (filters.sort) {
    case "name":
      return a.name.localeCompare(b.name);
    case "id":
      return a.id.localeCompare(b.id);
    case "progress":
      return doneCount(b) / total(b) - doneCount(a) / total(a);
    case "deadline":
      return (a.deadline || Infinity) - (b.deadline || Infinity);
    case "attempts":
      return b.attempts - a.attempts;
    case "exits":
      return b.exits - a.exits;
    case "rating":
      return (b.feedback?.rating || 0) - (a.feedback?.rating || 0);
    case "recent":
      return (b.completed || 0) - (a.completed || 0);
    default:
      return (b.blockedAt || 0) - (a.blockedAt || 0);
  }
}
function reportOptions() {
  const options = (key, items) =>
    Object.entries(items)
      .map(
        ([id, label]) =>
          `<option value="${esc(id)}" ${filters[key] === id ? "selected" : ""}>${esc(label)}</option>`,
      )
      .join("");
  const choices = (key, label, fn) =>
    options(
      key,
      Object.fromEntries([
        ["", label],
        ...[...new Set(learners.map(fn).filter(Boolean))].sort().map((s) => [s, s]),
      ]),
    );
  return `<div class="reportTools">${tab === "Access" ? `<label><input type="checkbox" ${filters.everyone ? "checked" : ""} onchange="filterReport('everyone',this.checked)"> Show everyone</label>` : ""}<select aria-label="Filter by role" onchange="filterReport('role',this.value)">${choices("role", "All roles", (u) => u.role)}</select>
 <select aria-label="Filter by status" onchange="filterReport('status',this.value)">${choices("status", "All statuses", status)}</select>
 <select aria-label="Sort reports" onchange="filterReport('sort',this.value)">${options("sort", { priority: "Blocked first", name: "Name A–Z", id: "Employee ID", progress: "Most progress", deadline: "Earliest deadline", attempts: "Most attempts", exits: "Most exits", recent: "Recently completed", rating: "Highest rating" })}</select>
 ${btn("Reset", "resetFilters();query='';renderAdmin()", "rotate-ccw", "bare")}</div>`;
}
function filterReport(key, value) {
  filters[key] = value;
  shown = 100;
  document.getElementById("records").innerHTML = records();
  lucide.createIcons();
}
async function coverageNotice() {
  const { alerts } = await requestCourse("coverage");
  if (!alerts.length)
    return "<p>Every active role and experience range has enough questions for two full attempts.</p>";
  return `<div class="warning">${alerts.length} question coverage warnings. Fewer than 16 questions prevent an attempt. Fewer than 32 can require paired questions on a retake.</div><div class="timeline coverage">${alerts.map((a) => `<section><strong>${esc(a.segment)}</strong><small>${esc(a.role)} · ${esc(a.where)} · ${a.level} · ${a.min} eligible</small></section>`).join("")}</div>`;
}
async function showCoverage() {
  managementDialog("Question coverage", await coverageNotice(), true);
}
function firstRegistration() {
  const d = managementDialog("First-time registration", '<form><label>Employee ID<input name="id" required maxlength="64"></label><label>Email address<input name="email" type="email" required></label><button>Send code</button></form>');
  const form = d.querySelector("form");
  let ticket;
  form.onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      d.querySelector(".formError").textContent = "";
      if (!ticket) {
        ({ticket} = await request("register-code",data));
        form.innerHTML = '<p>If your employee record is eligible, a code will arrive in your inbox. Enter it within 10 minutes.</p><label>Email code<input name="code" required pattern="[0-9]{6}" autocomplete="one-time-code"></label><label>Create password<input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label><button>Request approval</button>';
      } else {
        await request("register-submit",{...data,ticket});
        form.replaceWith(document.createTextNode("Registration submitted. Once your administrator approves your identity, sign in with your employee ID and chosen password."));
      }
    } catch(error) { d.querySelector(".formError").textContent = error.message; }
    finally { button.disabled = false; }
  };
}
async function registrationRequests() {
  const {items} = await request("registration-admin");
  const d = managementDialog("Registration requests",items.length ? "<p>Confirm the employee ID and email with HR before approving access.</p>" : "<p>No pending registrations.</p>");
  for (const r of items) {
    const row = document.createElement("div");
    row.className = "card";
    row.innerHTML = "<strong>"+esc(r.name || r.id)+"</strong><p>"+esc(r.id)+" · "+esc(r.email)+"</p>";
    for (const action of ["approve","reject"]) {
      const button = document.createElement("button");
      button.textContent = action==="approve" ? "Approve" : "Reject";
      button.onclick = async () => {
        try {
          await request("registration-admin",{ticket:r.ticket,action});
          await registrationRequests();
        } catch(error) { d.querySelector(".formError").textContent = error.message; }
      };
      row.append(button);
    }
    d.querySelector(".dialogBody").append(row);
  }
}
