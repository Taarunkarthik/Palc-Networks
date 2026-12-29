let reading,
  reviewing = false;
const positionKey = (l, k) =>
  JSON.stringify(["playback", currentAccount, l.id, k]);
const position = (l, k) =>
  preview ? 0 : Number(localStorage.getItem(positionKey(l, k))) || 0;
function remember(l, k, n) {
  if (!preview) localStorage.setItem(positionKey(l, k), String(n));
}
function attachMedia(l) {
  document.querySelectorAll(".inlinePdf").forEach(showInlinePdf);
  for (const el of document.querySelectorAll(
    ".resource audio,.resource video",
  )) {
    const k = el.getAttribute("src");
    const restore = () => {
      const t = position(l, k);
      if (t && t < el.duration) el.currentTime = t;
    };
    if (el.readyState) restore();
    else el.onloadedmetadata = restore;
    el.ontimeupdate = () => remember(l, k, Math.floor(el.currentTime));
    el.onended = () => remember(l, k, 0);
  }
}
function studyControls(l) {
  const data = user.study?.[l.id];
  return `<section class="card journal"><h3>My learning</h3>
 <button class="light" aria-pressed="${!!data?.star}" onclick="saveStudy(true)">${icon("bookmark")}${data?.star ? "Remove bookmark" : "Bookmark segment"}</button>
 <label>Personal notes<textarea id="journalText" rows="5" maxlength="3000" placeholder="What do you want to remember?">${esc(data?.note || "")}</textarea></label>
 <button onclick="saveStudy(false)">Save notes</button><small role="status" id="noteStatus"></small></section>`;
}
async function saveStudy(toggle) {
  const id = reading.id,
    field = document.querySelector("#journalText");
  const star = !!user.study?.[id]?.star !== toggle;
  const note = field.value,
    holder = field.closest(".journal"),
    buttons = holder.querySelectorAll("button"),
    info = holder.querySelector("small");
  if (buttons[0].disabled) return;
  const previousStar = !!user.study?.[id]?.star;
  const showBookmark = (bookmarked) => {
    buttons[0].ariaPressed = String(bookmarked);
    buttons[0].lastChild.nodeValue = bookmarked
      ? "Remove bookmark"
      : "Bookmark segment";
  };
  if (toggle) showBookmark(star);
  buttons.forEach((b) => (b.disabled = true));
  info.textContent = "Saving…";
  try {
    await api("study", { id, star, note });
    if (!holder.isConnected) return;
    (user.study ??= {})[id] = { star, note };
    info.textContent = "Saved to your profile";
  } catch (e) {
    if (toggle) showBookmark(previousStar);
    info.textContent = e.message;
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}
function bookmarks() {
  const links = [];
  outline.forEach((m, i) =>
    m.lessons.forEach((s, j) => {
      if (!user.study?.[s.id]?.star) return;
      const passed =
        i < user.module ||
        (i === user.module && j < user.segment) ||
        user.credits?.includes(s.id);
      if (passed || (i === user.module && j === user.segment))
        links.push(
          btn(
            esc(s.name),
            passed ? "lesson(" + i + "," + j + ")" : "lesson()",
            "bookmark",
            "light",
          ),
        );
    }),
  );
  return links.length
    ? '<section class="card"><h3>Bookmarks</h3><div class="row rosterTools">' +
        links.join("") +
        "</div></section>"
    : "";
}
function tick() {
  const el = document.querySelector("#remaining");
  if (!el || !user?.deadline) return;
  const t = Math.max(0, Math.ceil((user.deadline - Date.now()) / 60000));
  el.textContent = t
    ? Math.floor(t / 1440) +
      "d " +
      Math.floor((t % 1440) / 60) +
      "h " +
      (t % 60) +
      "m left"
    : "Deadline reached";
}
setInterval(tick, 1000);
function celebrate() {
  const box = document.createElement("div");
  box.className = "celebrate";
  box.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 42; i++) {
    const piece = document.createElement("i");
    piece.style.left = Math.random() * 100 + "%";
    piece.style.animationDelay = Math.random() * 0.45 + "s";
    piece.style.background = ["#59e6b2", "#ffce74", "#809cff", "#b095ff"][
      i % 4
    ];
    box.append(piece);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 1900);
}
function applyReadingPrefs() {
  document.documentElement.classList.toggle(
    "largeType",
    localStorage.getItem("palc-large") === "yes",
  );
  document.documentElement.classList.toggle(
    "lessMotion",
    localStorage.getItem("palc-still") === "yes",
  );
}
function readingPrefs() {
  return (
    '<div class="journal"><h3>Accessibility</h3>' +
    [
      ["large", "Larger text"],
      ["still", "Reduce motion"],
    ]
      .map(
        ([key, label]) =>
          `<label><input type="checkbox" ${localStorage.getItem("palc-" + key) === "yes" ? "checked" : ""} onchange="localStorage.setItem('palc-${key}',this.checked?'yes':'no');applyReadingPrefs()"> ${label}</label>`,
      )
      .join("") +
    "</div>"
  );
}
applyReadingPrefs();

// Blank lines separate paragraphs. Lines that start with "$ " are commands.
function richText(text) {
  return (text || "")
    .split(/\n\s*\n/)
    .filter((part) => part.trim())
    .map((part) => {
      const lines = part.trim().split("\n");
      return lines.every((line) => line.startsWith("$ "))
        ? "<pre><code>" +
            lines.map((line) => esc(line.slice(2))).join("\n") +
            "</code></pre>"
        : "<p>" + lines.map(esc).join("<br>") + "</p>";
    })
    .join("");
}
const spokenText = (text) =>
  (text || "")
    .split("\n")
    .filter((line) => !line.startsWith("$ "))
    .join(" ");
function readingMinutes(l) {
  const words = [...l.topics.map((t) => t.body + " " + (t.detail || "")), l.roleNote || ""]
    .join(" ")
    .split(/\s+/).length;
  return Math.max(1, Math.round(words / 200));
}
function roleNote(l) {
  if (preview)
    return Object.entries(l.roleNotes || {})
      .map(
        ([role, note]) =>
          `<aside class="roleNote"><h4>In your role · ${esc(role)}</h4>${richText(note)}</aside>`,
      )
      .join("");
  return l.roleNote
    ? `<aside class="roleNote"><h4>In your role · ${esc(user.role)}</h4>${richText(l.roleNote)}</aside>`
    : "";
}
async function completeLearning() {
  if (!preview) await api("learning-complete", { confirm: true });
  rules();
}


async function showInlinePdf(holder) {
  try {
    const pdfjs = await import("/pdfjs/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.mjs";
    const documentTask = pdfjs.getDocument({ url: holder.dataset.url, standardFontDataUrl: "/pdf-fonts/" });
    const pdf = await documentTask.promise;
    holder.replaceChildren();
    for (let number = 1; number <= pdf.numPages; number++) {
      if (!holder.isConnected) break;
      const page = await pdf.getPage(number);
      const canvas = document.createElement("canvas");
      const viewport = page.getViewport({ scale: 1.2 });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = "100%";
      canvas.style.height = "auto";
      canvas.setAttribute("aria-label", "Document page " + number);
      holder.append(canvas);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      page.cleanup();
    }
    await pdf.destroy();
  } catch {
    holder.textContent = "Unable to show this document. Refresh the lesson or contact the administrator.";
  }
}
