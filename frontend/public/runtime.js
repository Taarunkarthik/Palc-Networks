const assessmentTab = crypto.randomUUID();
let identity = null,
  currentAccount = "",
  unreadCount = 0,
  pendingLoads = 0,
  deadlineTimer,
  pulseTimer,
  pulseBusy = false,
  foreground = false,
  expiredScreen = false,
  retrying = false,
  refreshNeeded = false;
function loading(delta) {
  pendingLoads = Math.max(0, pendingLoads + delta);
  document.body.classList.toggle("loading", pendingLoads > 0);
  main.setAttribute("aria-busy", String(pendingLoads > 0));
  document.querySelector("#loadStatus").textContent = pendingLoads
    ? "Loading…"
    : "";
}
function accountReady(body) {
  identity = body.identity || null;
  currentAccount = identity?.id || body.user?.id || "";
  unreadCount = body.unread || 0;
  refreshNeeded = false;
  clearInterval(pulseTimer);
  pulseTimer = setInterval(pulse, 5000);
  armDeadline();
}
function clearAccount() {
  clearInterval(pulseTimer);
  clearTimeout(deadlineTimer);
  currentAccount = "";
  identity = null;
  expiredScreen = false;
  foreground = false;
  quiz = false;
  exitPending = false;
  user = null;
  busy = false;
  document.getElementById("management")?.remove();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
function armDeadline() {
  clearTimeout(deadlineTimer);
  if (identity || !user?.deadline || user.completed) return;
  const left = user.deadline - Date.now();
  if (left > 0)
    deadlineTimer = setTimeout(checkDeadline, Math.min(left + 40, 2147480000));
}
async function checkDeadline() {
  if (!currentAccount || identity || !user?.deadline || user.completed) return;
  if (user.deadline > Date.now()) return armDeadline();
  await pulse();
  if (
    !identity &&
    user?.deadline &&
    user.deadline <= Date.now() &&
    !user.completed
  )
    pauseExpired();
}
function pauseExpired() {
  if (expiredScreen || !currentAccount || identity || user?.completed) return;
  quiz = false;
  exitPending = false;
  expiredScreen = true;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  dismissManager();
  shell(
    `<article class="card result">${icon("calendar-clock")}<h2>Training deadline passed</h2><p>Your confirmed progress is saved. Ask your administrator for an extension. This page will update automatically.</p>${btn("Check deadline", "pulse()", "refresh-cw", "light")}${btn("My training", "home()", "house", "bare")}</article>`,
  );
}
function connection(lost) {
  document.body.classList.toggle("disconnected", lost);
  const banner = document.getElementById("connection");
  banner.hidden = !lost;
  banner.textContent = lost
    ? quiz
      ? "Connection interrupted. Assessment paused. Stay in full screen while we reconnect."
      : "Connection interrupted. Waiting to reconnect…"
    : "";
}
async function request(path, data, silent = false) {
  if (!silent) loading(1);
  try {
    const signal = AbortSignal.timeout(
      path === "pulse"
        ? 4500
        : path === "course" ||
            path.startsWith("trainees/") ||
            path === "replenish"
          ? 150000
          : 20000,
    );
    const response = await fetch("/api/" + path, {
      signal,
      ...(data === undefined
        ? {}
        : {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Portal-Tab": assessmentTab,
            },
            body: JSON.stringify(data),
          }),
    });
    const type = response.headers.get("content-type") || "";
    if (response.status >= 500 && !type.includes("application/json"))
      throw Object.assign(Error("Server unavailable. Try again shortly."), {
        status: response.status,
      });
    if (!type.includes("application/json"))
      throw Error(
        response.status === 413
          ? "File is too large."
          : "Could not complete this request. Please try again.",
      );
    const body = await response.json();
    connection(false);
    if (!response.ok) {
      if (response.status === 401) {
        login();
        if (path === "pulse") toast(body.error);
      }
      if (body.expired && user) {
        user.deadline = body.deadline;
        pauseExpired();
      }
      throw Object.assign(Error(body.error || "Request failed."), {
        status: response.status,
      });
    }
    return body;
  } catch (e) {
    if (
      e.name === "TimeoutError" ||
      e instanceof TypeError ||
      e.name === "AbortError"
    ) {
      connection(true);
      throw Object.assign(
        Error("Connection interrupted. Please try again when connected."),
        { network: true },
      );
    }
    throw e;
  } finally {
    if (!silent) loading(-1);
  }
}
function notificationButton() {
  return (
    '<button class="mini bell" title="Notifications" aria-label="Notifications" onclick="notifications()">' +
    icon("bell") +
    "<span " +
    (unreadCount ? "" : "hidden") +
    ">" +
    unreadCount +
    "</span></button>"
  );
}
function updateBell(n) {
  unreadCount = n;
  const badge = document.querySelector(".bell span");
  if (badge) {
    badge.hidden = !n;
    badge.textContent = n > 99 ? "99+" : n;
  }
}
async function notifications() {
  const { items } = await api("notifications", {});
  managementDialog(
    "Notifications",
    items.length
      ? '<div class="timeline">' +
          items
            .map(
              (item) =>
                `<section class="${item.seen ? "" : "unread"}"><small>${new Date(item.at).toLocaleString()}</small>${esc(item.body)}</section>`,
            )
            .join("") +
          "</div>"
      : "<p>You’re all caught up.</p>",
  );
  if (items.length)
    updateBell((await api("notifications", { mark: items[0].seq })).unread);
}
function pendingKey() {
  return "palc-assessment:" + currentAccount;
}
function queued() {
  return JSON.parse(sessionStorage.getItem(pendingKey()) || "[]");
}
function saveQueue(items) {
  if (items.length) sessionStorage.setItem(pendingKey(), JSON.stringify(items));
  else sessionStorage.removeItem(pendingKey());
}
const assessmentEntry = (path, data) => ({
  path,
  data: {
    ...data,
    request: crypto.randomUUID(),
    attempt: user.active.attempt,
  },
});
async function assessmentRequest(path, data) {
  const entry = assessmentEntry(path, data);
  const list = queued();
  list.push(entry);
  saveQueue(list);
  if (list.length > 1) {
    connection(true);
    throw Object.assign(Error("Waiting for connection."), { network: true });
  }
  return drain(entry);
}
async function sendQueued(entry) {
  try {
    const r = await api(entry.path, entry.data);
    if (r.logout) {
      saveQueue([]);
      showAssessmentBlocked();
    }
    return r;
  } catch (e) {
    if (e.network || e.status >= 500) {
      connection(true);
      e.keep = true;
      e.network = true;
    }
    throw e;
  }
}
async function drain(entry) {
  const account = currentAccount;
  let keep = false;
  try {
    return await sendQueued(entry);
  } catch (e) {
    keep = e.network || e.keep;
    throw e;
  } finally {
    if (account === currentAccount && !keep)
      saveQueue(queued().filter((x) => x.data.request !== entry.data.request));
  }
}
async function restorePending() {
  if (!currentAccount || identity || busy || retrying || !queued().length)
    return;
  retrying = true;
  let left = false;
  try {
    while (currentAccount && queued().length) {
      const entry = queued()[0];
      if (!user?.active || entry.data.attempt !== user.active.attempt) {
        saveQueue([]);
        break;
      }
      if (user.deadline <= Date.now()) return;
      const r = await drain(entry);
      if (r.logout || !currentAccount) return;
      left ||= entry.path === "exit";
    }
    if (!currentAccount) return;
    if (quiz && user.active && document.fullscreenElement) testPage();
    else {
      quiz = false;
      if (document.fullscreenElement) await document.exitFullscreen();
      if (left && user.active) return showExitWarning();
      await init();
    }
    toast("Connection restored. Your progress is synced.");
  } catch (e) {
    if (!e.network && currentAccount && !expiredScreen) {
      quiz = false;
      if (document.fullscreenElement) await document.exitFullscreen();
      await init();
      toast(e.message);
    }
  } finally {
    retrying = false;
  }
}
async function pulse() {
  if (!currentAccount || pulseBusy || retrying) return;
  const account = currentAccount;
  pulseBusy = true;
  try {
    const r = await request(
      "pulse",
      { active: foreground, exam: quiz && !!document.fullscreenElement },
      true,
    );
    if (currentAccount !== account) return;
    if (r.id !== account) return location.reload();
    foreground = false;
    updateBell(r.unread);
    if (identity) return;
    if (!user) return;
    const changed = (user.deadline || 0) !== (r.deadline || 0);
    const stale =
      (user.updatedAt || 0) !== (r.stamp || 0) ||
      !!user.revoked !== r.revoked ||
      (user.cert || null) !== r.cert;
    if (changed) {
      user.deadline = r.deadline;
      armDeadline();
    }
    if (user.deadline && !user.completed && user.deadline <= r.now) {
      pauseExpired();
      return;
    }
    if (busy) return;
    if (queued().length) {
      await restorePending();
      return;
    }
    if (!quiz && (stale || changed || expiredScreen || refreshNeeded)) {
      if (document.querySelector("dialog[open]")) {
        refreshNeeded = true;
        return;
      }
      expiredScreen = false;
      await init();
      if (changed) toast("Your training deadline was updated.");
    } else if (changed && quiz) toast("Your training deadline was extended.");
  } catch (e) {
    if (!e.network && e.status !== 401) toast(e.message);
  } finally {
    pulseBusy = false;
  }
}
for (const name of [
  "pointerdown",
  "keydown",
  "wheel",
  "touchstart",
  "pointermove",
])
  document.addEventListener(
    name,
    () => {
      foreground = true;
    },
    { passive: true },
  );
window.addEventListener("offline", () => connection(true));
window.addEventListener("online", () => {
  connection(false);
  pulse();
});
window.addEventListener("focus", () => {
  if (currentAccount) pulse();
});
function passwordButtons(root) {
  for (const input of root.querySelectorAll('input[type="password"]')) {
    if (input.parentElement.querySelector("button")) continue;
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "bare";
    toggle.setAttribute("aria-label", "Show password");
    toggle.innerHTML = icon("eye");
    toggle.onclick = () => {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      toggle.setAttribute(
        "aria-label",
        show ? "Hide password" : "Show password",
      );
      toggle.innerHTML = icon(show ? "eye-off" : "eye");
      lucide.createIcons();
    };
    input.after(toggle);
  }
}

function showAssessmentBlocked() {
  sessionStorage.removeItem("palc-left");
  clearAccount();
  quiz = false;
  preview = null;
  document.querySelector("#management")?.remove();
  welcome(`<section class="illuminatedNotice exitBlocked" aria-labelledby="blockedTitle"><h1 id="blockedTitle">Account blocked</h1><div class="warning" role="alert">Your account has been blocked because you left full-screen mode during an assignment a second time after receiving a warning.</div><p>You cannot continue training until an administrator restores your access. Please contact your training administrator and explain that your account was blocked for repeated full-screen exits.</p>${btn("Back to sign in", "login()", "log-in")}</section>`);
}
