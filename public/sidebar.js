const smallDashboard = matchMedia("(max-width: 1080px)");
const sidebarKey = "palc-sidebar";
function adminSidebar(section) {
  const compact = localStorage.getItem(sidebarKey) === "compact";
  const previous = document.querySelector(
    "#adminRail [aria-current]",
  )?.offsetTop;
  const blocked = learners.filter((u) => u.blockedAt).length;
  const item = (page, symbol, label = page, count, action) =>
    (identity.access === "editor" && page !== "Course editor") ||
    (identity.access === "viewer" && ["Roles", "Course editor"].includes(page))
      ? ""
      : `<button class="railLink" aria-label="${label}" ${page === section ? 'aria-current="page"' : ""} onclick="closeDrawer();${action || "adminTab('" + page + "')"}">
      ${icon(symbol)}<span>${label}</span>${count ? "<b>" + count + "</b>" : ""}</button>`;
  requestAnimationFrame(() => {
    const rail = document.querySelector("#adminRail");
    if (!rail) return;
    const active = rail.querySelector("[aria-current]");
    const marker = document.createElement("i");
    marker.className = "railMarker";
    active?.prepend(marker);
    if (
      active &&
      previous != null &&
      !smallDashboard.matches &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      marker.animate(
        [
          { transform: "translateY(" + (previous - active.offsetTop) + "px)" },
          { transform: "translateY(0)" },
        ],
        { duration: 380, easing: "cubic-bezier(.22,.85,.3,1.08)" },
      );
    }
    const tip = rail.querySelector(".railTip");
    for (const button of rail.querySelectorAll("button[aria-label]")) {
      const show = () => {
        const r = button.getBoundingClientRect();
        tip.textContent = button.getAttribute("aria-label");
        tip.style.top =
          r.top + r.height / 2 - rail.getBoundingClientRect().top + "px";
        tip.hidden = false;
      };
      button.onmouseenter = button.onfocus = show;
      button.onmouseleave = button.onblur = () => (tip.hidden = true);
    }
    rail.querySelector(".railScroll").onscroll = () => (tip.hidden = true);
  });
  return `
    <div class="railShade" onclick="closeDrawer()"></div>
    <nav id="adminRail" aria-label="Admin navigation" class="${compact ? "compact" : ""}">
    <button class="railToggle" aria-expanded="${!compact}" aria-label="${compact ? "Expand" : "Collapse"} navigation" onclick="toggleRail()">${icon("chevron-left")}</button>
    <button class="railClose" aria-label="Close navigation" onclick="closeDrawer()">${icon("x")}</button>
    <button class="railBrand" aria-label="PalC Networks home" onclick="adminTab('Overview')"><i></i><span>PalC Networks<small>Training portal</small></span></button>
    <label class="railFind">${icon("search")}<input type="search" placeholder="Search pages" aria-label="Search pages" oninput="filterRail(this.value)"><kbd>Ctrl K</kbd></label>
    <button class="railSearch" aria-label="Search pages" onclick="searchRail()">${icon("search")}</button>
    <div class="railScroll">
    <div class="railGroup"><small>Main</small>
    ${item("Overview", "layout-dashboard")}
    ${item("Analytics", "chart-column")}
    ${item("Trainees", "users", "Trainees", learners.length)}
    ${item("Access", "shield-alert", "Account access", blocked)}
    ${item("Certificates", "award")}
    </div>
    <div class="railGroup"><small>Workspace</small>
    ${item("Course editor", "book-open")}
    ${item("Roles", "sliders-horizontal", "Roles & difficulty")}
    ${item(null, "history", "Activity log", 0, "showActivity()")}
    ${item(null, "messages-square", "Feedback", 0, "feedbackList()")}
    ${identity.id === "ADMIN" ? item(null, "shield-check", "Administrators", 0, "administrators()") : ""}
    </div><small class="railEmpty" hidden>No matching pages</small></div>
    <div class="railFoot">
    <button class="railMode" aria-label="Toggle dark mode" onclick="toggleTheme()">${icon("sun")}<span>Dark mode</span><i></i></button>
    <button class="railProfile" aria-label="My profile" onclick="closeDrawer();showProfile(true)"><i>${esc(identity.name[0])}</i><span>${esc(identity.name)}<small>${esc(identity.id)}</small></span>${icon("chevrons-up-down")}</button>
    </div><span class="railTip" aria-hidden="true" hidden></span></nav>`;
}
function filterRail(value) {
  const rail = document.querySelector("#adminRail");
  for (const link of rail.querySelectorAll(".railLink"))
    link.hidden = !link.ariaLabel
      .toLowerCase()
      .includes(value.trim().toLowerCase());
  rail.querySelector(".railEmpty").hidden = !!rail.querySelector(
    ".railLink:not([hidden])",
  );
}
function toggleRail() {
  const rail = document.querySelector("#adminRail");
  rail.querySelector("input").value = "";
  filterRail("");
  const compact = rail.classList.toggle("compact");
  localStorage.setItem(sidebarKey, compact ? "compact" : "expanded");
  const toggle = rail.querySelector(".railToggle");
  toggle.ariaExpanded = String(!compact);
  toggle.ariaLabel = (compact ? "Expand" : "Collapse") + " navigation";
  rail.querySelector(".railTip").hidden = true;
}
function openDrawer() {
  const rail = document.querySelector("#adminRail");
  rail.classList.add("opened");
  rail.nextElementSibling.inert = true;
  rail.querySelector(".railClose").focus();
}
function closeDrawer() {
  const rail = document.querySelector("#adminRail");
  if (!rail?.classList.contains("opened")) return;
  rail.classList.remove("opened");
  rail.nextElementSibling.inert = false;
  if (smallDashboard.matches) document.querySelector(".railOpen").focus();
}
smallDashboard.addEventListener("change", closeDrawer);
function searchRail() {
  const rail = document.querySelector("#adminRail");
  if (smallDashboard.matches) openDrawer();
  else if (rail.classList.contains("compact")) toggleRail();
  rail.querySelector("input").focus();
}
document.addEventListener("keydown", (e) => {
  const rail = document.querySelector("#adminRail");
  if (!rail || document.querySelector("dialog[open]")) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    searchRail();
  } else if (e.key === "Escape") closeDrawer();
  else if (e.target === rail.querySelector("input") && e.key === "Enter")
    rail.querySelector(".railLink:not([hidden])")?.click();
});
