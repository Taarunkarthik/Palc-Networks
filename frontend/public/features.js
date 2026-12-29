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
      ? `<p>${(rows.reduce((s, u) => s + u.feedback.rating, 0) / rows.length).toFixed(1)} / 5 average · ${rows.length} responses</p><div class="timeline">${rows.map((u) => `<section><strong>${esc(u.name)} · ${stars(u.feedback.rating)}</strong><small>${esc(u.role || "Role not set")} · ${date(u.feedback.at)}</small><p>${esc(u.feedback.comment)}</p></section>`).join("")}</div>`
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
  const d = managementDialog("First-time registration", '<form><label>Employee ID<input name="id" placeholder="Enter your employee ID" required maxlength="64"></label><label>Email address<input name="email" placeholder="you@example.com" type="email" required></label><label>Phone number<input name="phone" placeholder="+91 98765 43210" type="tel" autocomplete="tel" required maxlength="20"></label><button>Send code</button></form>');
  d.classList.add("registrationDialog");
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
        form.innerHTML = `<p>If your employee record is eligible, a code will arrive in your inbox. Enter it within 10 minutes. If nothing arrives, check your spam folder, then contact your administrator.</p><label>Email code<input name="code" placeholder="6-digit code" inputmode="numeric" maxlength="6" required pattern="[0-9]{6}" autocomplete="one-time-code"></label><label>Create password<input name="password" placeholder="At least 8 characters" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label><button>Request approval</button>`;
        form.elements.code.focus();
      } else {
        await request("register-submit",{...data,ticket});
        form.replaceWith(document.createTextNode("Registration submitted. Once your administrator approves your identity, sign in with your employee ID and chosen password."));
      }
    } catch(error) { d.querySelector(".formError").textContent = error.message; }
    finally { button.disabled = false; }
  };
}
async function registrationRequests() {
  const d = managementDialog("Registration requests", "");
  const body = d.querySelector(".dialogBody"), error = d.querySelector(".formError");
  async function refresh() {
    const {items, limit, used} = await request("registration-admin");
    body.innerHTML = "";
    const summary = document.createElement("div");
    summary.className = "approvalInfo";
    summary.innerHTML = "<p>Confirm the employee ID and phone with the employee before approving access.</p><div class=\"approvalLimit\"><span><strong>"+used+"</strong> of "+(limit ? limit : "unlimited")+" approvals used</span><label>Limit<input type=\"number\" min=\"0\" max=\"10000\" value=\""+limit+"\"></label><button type=\"button\" class=\"light\">Save</button></div>";
    const limitInput = summary.querySelector("input");
    summary.querySelector("button").onclick = async () => {
      error.textContent = "";
      try {
        await request("registration-admin",{action:"limit",limit:Number(limitInput.value)});
        toast("Approval limit updated.");
        await refresh();
      } catch(e) { error.textContent = e.message; }
    };
    body.append(summary);
    if (!items.length) {
      body.insertAdjacentHTML("beforeend", "<p>No pending registrations.</p>");
      return;
    }
    const reachedLimit = limit > 0 && used >= limit;
    for (const r of items) {
      const row = document.createElement("div");
      row.className = "card";
      row.innerHTML = "<strong>"+esc(r.name || r.id)+"</strong><p>"+esc(r.id)+" · "+esc(r.email)+(r.phone ? " · "+esc(r.phone) : "")+"</p>";
      const actions = document.createElement("div");
      actions.className = "row";
      for (const action of ["approve","reject"]) {
        const button = document.createElement("button");
        button.textContent = action==="approve" ? "Approve" : "Reject";
        if (action === "reject") button.className = "light red";
        if (action === "approve" && reachedLimit) {
          button.disabled = true;
          button.title = "Approval limit reached. Raise the limit to approve more.";
        }
        button.onclick = async () => {
          button.disabled = true;
          error.textContent = "";
          try {
            await request("registration-admin",{ticket:r.ticket,action});
            toast(action === "approve" ? "Registration approved. The employee can sign in." : "Registration rejected.");
            await refresh();
          } catch(e) { error.textContent = e.message; button.disabled = false; }
        };
        actions.append(button);
      }
      row.append(actions);
      body.append(row);
    }
  }
  await refresh();
}

/* -------------------------------- Events -------------------------------- */

const sessionTime = (ts) =>
  new Date(ts).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
const dayStamp = (d) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");

async function eventsPage() {
  const { items } = await request("events");
  shell(
    `<div class="title"><div><small class="tag">Training management</small><h1>Events</h1></div>${btn("New event", "eventForm()", "calendar-plus")}</div>
  <div class="eventList">${
    items
      .map(
        (e) => `<section class="card eventCard"><div class="title"><div><small class="tag">${esc(sessionTime(e.startsAt))}</small><h3>${esc(e.title)}</h3></div><span class="pill">${e.attendees.length} registered${e.capacity ? " / " + e.capacity : ""}</span></div>${e.place ? `<p>${esc(e.place)}</p>` : ""}${e.details ? `<p>${esc(e.details)}</p>` : ""}<div class="row">${btn("Edit", `eventForm('${e.id}')`, "pencil", "light")}${btn("Remove", `removeEvent('${e.id}')`, "trash-2", "light red")}</div>${e.attendees.length ? `<details><summary>${e.attendees.length} registered</summary>${e.attendees.map((a) => `<div class="statLine"><div><span>${esc(a.name)}</span><strong>${esc(a.id)}</strong></div></div>`).join("")}</details>` : ""}</section>`,
      )
      .join("") || "<p>No events scheduled yet.</p>"
  }</div>`,
    "Events",
    true,
  );
}

async function eventForm(id) {
  const { items } = await request("events");
  const e = items.find((x) => x.id === id);
  const d = new Date(e ? e.startsAt : Date.now());
  const dateValue = dayStamp(d), timeValue = d.toTimeString().slice(0, 5);
  const dialog = managementDialog(
    id ? "Edit event" : "New event",
    `<form><label>Title<input name="title" required maxlength="120" value="${esc(e?.title || "")}"></label>
  <div class="row"><label>Date<input name="date" type="date" required value="${dateValue}"></label><label>Time<input name="time" type="time" value="${timeValue}"></label></div>
  <label>Place<input name="place" maxlength="120" value="${esc(e?.place || "")}"></label>
  <label>Capacity (0 = no limit)<input name="capacity" type="number" min="0" max="10000" value="${e?.capacity || 0}"></label>
  <label>Details<textarea name="details" rows="3" maxlength="2000">${esc(e?.details || "")}</textarea></label>
  <button>${id ? "Save event" : "Create event"}</button></form>`,
  );
  dialog.classList.add("eventDialog");
  dialog.querySelector("form").onsubmit = (ev) => {
    ev.preventDefault();
    manage(async () => {
      const f = Object.fromEntries(new FormData(ev.target));
      await request("events", {
        action: id ? "update" : "create",
        id,
        title: f.title,
        details: f.details,
        place: f.place,
        capacity: Number(f.capacity),
        startsAt: new Date(f.date + "T" + (f.time || "09:00")).getTime(),
      });
      dialog.close();
      eventsPage();
    });
  };
}

async function removeEvent(id) {
  if (!confirm("Remove this event and its registrations?")) return;
  await request("events", { action: "remove", id });
  eventsPage();
}

/* ------------------------------- Calendar ------------------------------- */

const calendarView = { month: null, day: null, items: [] };

async function calendar() {
  const { items } = await request("events");
  const now = new Date();
  calendarView.items = items;
  calendarView.month ??= new Date(now.getFullYear(), now.getMonth(), 1);
  calendarView.day ??= new Date(now.getFullYear(), now.getMonth(), now.getDate());
  drawCalendar();
}

function calendarMove(step) {
  calendarView.month = new Date(calendarView.month.getFullYear(), calendarView.month.getMonth() + step, 1);
  drawCalendar();
}

function calendarPick(year, month, day) {
  calendarView.day = new Date(year, month, day);
  drawCalendar();
}

async function eventSignup(id) {
  try {
    const r = await request("events/signup", { id });
    toast(r.registered ? "Registered for this session." : "Registration cancelled.");
  } catch (e) {
    toast(e.message);
  }
  await refreshEventsViews();
}

// Registering shows everything the administrator scheduled before confirming.
async function eventConfirm(id) {
  const { items } = await request("events");
  const e = items.find((x) => x.id === id);
  if (!e) return toast("This session no longer exists.");
  const dialog = managementDialog(
    "Register for this session?",
    `<div class="sessionDetails"><h3>${esc(e.title)}</h3>
  <div class="statLine"><div><span>When</span><strong>${sessionTime(e.startsAt)}</strong></div></div>
  ${e.place ? `<div class="statLine"><div><span>Where</span><strong>${esc(e.place)}</strong></div></div>` : ""}
  <div class="statLine"><div><span>Seats</span><strong>${e.capacity ? e.seatsLeft + " of " + e.capacity + " left" : "No limit"}</strong></div></div>
  ${e.details ? `<p>${esc(e.details)}</p>` : ""}</div>
  <div class="row"><button onclick="eventSignup('${e.id}');dismissManager()">Yes, register</button><button class="light" onclick="dismissManager()">Not now</button></div>`,
  );
  return dialog;
}

async function refreshEventsViews() {
  if (document.querySelector(".calendarCard")) return calendar();
  if (document.querySelector("#upcomingList")) return loadUpcoming();
}

// The dashboard card points trainees at the calendar without hunting for it.
async function loadUpcoming() {
  const card = document.querySelector("#upcomingCard"), box = document.querySelector("#upcomingList");
  if (!card || !box) return;
  const { items } = await request("events");
  const next = items.filter((e) => e.startsAt >= Date.now() - 3600000).slice(0, 3);
  if (!next.length) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  box.innerHTML = next
    .map(
      (e) => `<div class="session compact"><strong>${esc(e.title)}</strong><small>${sessionTime(e.startsAt)}${e.place ? " · " + esc(e.place) : ""}${e.capacity ? " · " + (e.seatsLeft === 0 ? "Full" : e.seatsLeft + " seats left") : ""}</small><button class="${e.registered ? "light" : ""}" onclick="${e.registered ? `eventSignup('${e.id}')` : `eventConfirm('${e.id}')`}" ${e.seatsLeft === 0 && !e.registered ? "disabled" : ""}>${e.registered ? "Registered ✓ · Cancel" : e.seatsLeft === 0 ? "Full" : "Register"}</button></div>`,
    )
    .join("");
}

function drawCalendar() {
  const { month, day, items } = calendarView, today = new Date();
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const offset = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const byDay = new Map();
  for (const e of items) {
    const stamp = dayStamp(new Date(e.startsAt));
    byDay.set(stamp, [...(byDay.get(stamp) || []), e]);
  }
  const cells = Array.from({ length: offset }, () => '<span class="calendarDay muted"></span>');
  for (let d = 1; d <= days; d++) {
    const stamp = dayStamp(new Date(month.getFullYear(), month.getMonth(), d));
    cells.push(`<button class="calendarDay ${dayStamp(day) === stamp ? "selected" : ""} ${dayStamp(today) === stamp ? "today" : ""}" onclick="calendarPick(${month.getFullYear()},${month.getMonth()},${d})">${d}${byDay.has(stamp) ? "<i></i>" : ""}</button>`);
  }
  const sessions = byDay.get(dayStamp(day)) || [];
  shell(
    `<div class="title"><div><small class="tag">Sessions and events</small><h1>Calendar</h1></div><span class="pill">${icon("calendar-days")}${items.filter((e) => e.startsAt >= Date.now()).length} upcoming</span></div>
  <div class="calendarLayout">
  <section class="card calendarCard"><div class="calendarHead"><h3>${month.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</h3><div class="row">${mini("Previous month", "chevron-left", "calendarMove(-1)")}${mini("Next month", "chevron-right", "calendarMove(1)")}</div></div>
  <div class="calendarGrid">${["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => `<small>${d}</small>`).join("")}${cells.join("")}</div>
  <small class="calendarHint">${icon("info")} Days with a session show a dot. Select a day to see and register for its sessions.</small></section>
  <section class="card"><h3>${day.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</h3>
  ${sessions.map((e) => `<div class="session"><strong>${esc(e.title)}</strong><small>${new Date(e.startsAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}${e.place ? " · " + esc(e.place) : ""}${e.capacity ? " · " + (e.seatsLeft === 0 ? "Full" : e.seatsLeft + " seats left") : ""}</small>${e.details ? `<p>${esc(e.details)}</p>` : ""}<button class="${e.registered ? "light" : ""}" onclick="${e.registered ? `eventSignup('${e.id}')` : `eventConfirm('${e.id}')`}" ${e.seatsLeft === 0 && !e.registered ? "disabled" : ""}>${e.registered ? "Registered ✓ · Cancel" : e.seatsLeft === 0 ? "Full" : "Register"}</button></div>`).join("") || "<p>No sessions on this day.</p>"}</section>
  </div>`,
    "Calendar",
  );
}
