let catalog,
  moduleIndex = 0,
  lessonIndex = 0;
function resource(f) {
  const url = "/api/material?id=" + f.id;
  const preview =
    f.ext === "mp4"
      ? '<video controls controlsList="nodownload" preload="metadata" src="' + url + '"></video>'
      : f.ext === "mp3"
        ? '<audio controls controlsList="nodownload" preload="metadata" src="' + url + '"></audio>'
        : f.ext === "pdf"
          ? '<div class="inlinePdf" data-url="' + url + '"><p role="status">Loading document…</p></div>'
          : ["jpg", "jpeg", "png"].includes(f.ext)
            ? '<img loading="lazy" decoding="async" alt="' + esc(f.name) + '" src="' + url + '">'
            : "";
  if (f.slides?.length) {
    return `<section class="card resource presentationViewer" aria-label="Presentation">
      <h3>${esc(f.name)}</h3>
      ${f.slides.map((slide, index) => `<figure ${index ? "hidden" : ""}>
        <img src="/api/material?id=${encodeURIComponent(slide.id)}" width="${slide.width}" height="${slide.height}" loading="lazy" alt="Slide ${slide.number}: ${esc(slide.text)}">
        <figcaption>Slide ${index + 1} of ${f.slides.length}</figcaption>
      </figure>`).join("")}
      <div class="row"><button class="light" type="button" onclick="turnPresentation(this,-1)" disabled>Previous slide</button><button class="light" type="button" onclick="turnPresentation(this,1)" ${f.slides.length < 2 ? "disabled" : ""}>Next slide</button></div>
    </section>`;
  }
  return `<div class="card resource"><div class="title"><b>${esc(f.name)}</b></div>${preview || '<p>This file needs an in-portal preview. Ask the administrator to upload a PowerPoint, PDF, image or media file.</p>'}</div>`;
}
function turnPresentation(button, direction) {
  const viewer = button.closest(".presentationViewer");
  const slides = [...viewer.querySelectorAll("figure")];
  const next = slides.findIndex((slide) => !slide.hidden) + direction;
  if (next < 0 || next >= slides.length) return;
  showPresentationSlide(viewer, next);
  narrateFrom([...document.querySelectorAll(".presentationViewer figure")].indexOf(slides[next]));
}
function showPresentationSlide(viewer, next) {
  const slides = [...viewer.querySelectorAll("figure")];
  slides.forEach((slide, index) => { slide.hidden = index !== next; });
  const buttons = viewer.querySelectorAll("button");
  buttons[0].disabled = next === 0;
  buttons[1].disabled = next === slides.length - 1;
}
async function loadEditor() {
  const data = await api("course");
  if (tab === "Course editor") {
    catalog = data;
    drawEditor();
  }
}
function selectCourse(i, j = 0) {
  moduleIndex = i;
  lessonIndex = j;
  drawEditor();
}
function currentModule() {
  return catalog.editor[moduleIndex];
}
function currentLesson() {
  return currentModule()?.lessons[lessonIndex];
}
function drawEditor() {
  const { editor, version, dirty } = catalog;
  moduleIndex = Math.max(0, Math.min(moduleIndex, editor.length - 1));
  const m = currentModule();
  lessonIndex = Math.max(
    0,
    Math.min(lessonIndex, (m?.lessons.length || 0) - 1),
  );
  const l = currentLesson();
  const valid =
    editor.length &&
    editor.every(
      (x) =>
        x.lessons.length &&
        x.lessons.every(
          (s) => (s.files.length || s.topics.length) && s.count >= 16,
        ),
    );
  shell(
    `<div class="title"><div><small class="tag">Published version ${version} · ${dirty ? "Draft saved" : "Up to date"}</small><h1>Course editor</h1></div><div class="row rosterTools">${btn("Import training module", "importTraining()", "file-up", "light")}${btn("Compare versions", "compareVersions()", "git-compare", "light")}${btn("Course trash", "trashPanel(true)", "trash-2", "light")}${btn("Check coverage", "showCoverage()", "list-checks", "light")}${dirty ? btn("Discard draft", "confirmCourse('discard')", "undo-2", "light") + btn("Publish course", "confirmCourse('publish')", "send") : ""}</div></div>
 <p>Changes save as a draft. Publishing updates the course for trainees who haven’t started yet. Current trainees keep their version and scores.</p>
 ${!valid ? '<div class="warning">Each module needs a segment. Add slides or a file and a question bank to every segment before publishing.</div>' : ""}
 <div class="builder"><section class="card tree"><div class="title"><h3>Modules</h3>${mini("Add module", "plus", "moduleForm(false)")}</div>
 ${editor.map((x, i) => `<button class="treeItem ${i === moduleIndex ? "live" : ""}" onclick="selectCourse(${i})"><span>${i + 1}</span><div>${esc(x.title)}<small>${x.lessons.length} segments</small></div>${icon("chevron-right")}</button>`).join("")}
 ${btn("Add module", "moduleForm(false)", "plus", "light")}</section>
 <section class="editBody">${
   m
     ? `<section class="card"><div class="title"><h3>${esc(m.title)}</h3><div class="row">${btn("Preview module", "openPreview(0)", "eye", "light")}${mini("Edit module", "pencil", "moduleForm(true)")}${mini("Remove module", "trash-2", "confirmCourse('removeModule')")}</div></div>
 <div class="chips">${m.lessons.map((s, j) => `<button class="${j === lessonIndex ? "" : "light"}" onclick="selectCourse(${moduleIndex},${j})">${j + 1}. ${esc(s.name)}${!s.count || (!s.topics.length && !s.files.length) ? icon("circle-alert") : ""}</button>`).join("")}${btn("Add segment", "lessonForm(false)", "plus", "light")}</div></section>
 ${
   l
     ? `<section class="card"><small class="tag">Segment ${lessonIndex + 1}</small><div class="title"><h3>${esc(l.name)}</h3><div class="row">${btn("Preview segment", "openPreview(lessonIndex)", "eye", "light")}${btn("Edit segment", "lessonForm(true)", "pencil", "light")}${mini("Remove segment", "trash-2", "confirmCourse('removeLesson')")}</div></div>
 <h4>Training material</h4>
 <details><summary>${l.topics.length} slides and lesson notes</summary>${l.topics.map((t) => "<h4>" + esc(t.label) + "</h4><p>" + esc(t.body) + "</p>" + richText(t.detail)).join("") || "<p>Use Edit segment to add slides.</p>"}</details>
 ${l.files.map((f, k) => `<div class="title fileRow"><button class="bare" onclick="openPreview(lessonIndex,false)">${icon("file-text")}${esc(f.name)}</button>${mini("Remove file", "trash-2", "confirmCourse('removeFile'," + k + ")")}</div>`).join("")}
 ${btn("Upload material", "uploadDialog(false)", "upload", "light")}
 <hr><h4>Assignment questions</h4>
 <p>${l.count} questions · ${l.count < 16 ? 16 - l.count + " more needed to publish" : l.custom ? "Custom bank" : "Sample bank"}</p>
 <div class="row rosterTools">${btn("Try test", "openPreview(lessonIndex,true)", "list-checks", "light")}${btn("Manage questions", "questionList()", "list-checks")}${btn("Add question", "questionForm()", "plus", "light")}${btn("Upload questions", "uploadDialog(true)", "file-up", "light")}<a href="/api/course/template" download>${icon("sheet")} Excel template</a></div>
 <small>Each test draws 16 matching questions. Provide 32 for a full standalone retake. Later retakes can pair different questions.</small>
 </section>`
     : '<section class="card"><p>Add the first segment to start building this module.</p></section>'
 }`
     : '<section class="card">Add a module to get started.</section>'
 }</section></div>`,
    "Course editor",
    true,
  );
}
const requestCourse = (action, data = {}) =>
  api("course", {
    module: currentModule()?.id,
    lesson: currentLesson()?.id,
    revision: catalog.revision,
    action,
    ...data,
  });
async function commitCourse(action, data = {}) {
  const response = await requestCourse(action, data);
  document.querySelector("#management")?.clearDraft?.();
  dismissManager();
  catalog = response;
  if (action === "module" && !data.module) {
    moduleIndex = catalog.editor.length - 1;
    lessonIndex = 0;
  }
  if (action === "lesson" && !data.lesson)
    lessonIndex = currentModule().lessons.length - 1;
  if (action === "publish") {
    const updated = await api("state");
    learners = updated.learners;
    // A slow refresh must not replace the page the administrator just opened.
    if (tab !== "Course editor" || catalog !== response || preview) return;
  }
  drawEditor();
  toast(
    action === "publish"
      ? "Course published"
      : action === "discard"
        ? "Draft discarded"
        : "Draft saved",
  );
}
function moduleForm(edit) {
  const m = edit ? currentModule() : null;
  const dialog = managementDialog(
    edit ? "Edit module" : "Add module",
    `<form><label>Module name<span><input name="title" required maxlength="65" value="${esc(m?.title || "")}"></span></label><button>Save module</button></form>`,
  );
  autosaveForm(dialog, "module", m?.id);
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    manage(() =>
      commitCourse("module", {
        module: m?.id || null,
        title: e.target.elements.title.value,
      }),
    );
  };
}
function slideFields(topic = {}) {
  const fieldset = document.createElement("fieldset");
  const field = (caption, element, limit, value, rows) => {
    const label = document.createElement("label");
    label.textContent = caption;
    const input = document.createElement(element);
    input.maxLength = limit;
    input.value = value ?? "";
    if (rows) input.rows = rows;
    if (element === "input") {
      const span = document.createElement("span");
      span.append(input);
      label.append(span);
    } else label.append(input);
    fieldset.append(label);
    return input;
  };
  field("Slide title", "input", 100, topic.label).required = true;
  field("Lesson text", "textarea", 4000, topic.body, 4).required = true;
  const detail = field("Detailed reading (optional)", "textarea", 8000, topic.detail, 6);
  detail.name = "detail";
  detail.placeholder = "Leave a blank line between paragraphs. Start a line with $ for a command.";
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "bare";
  remove.textContent = "Remove slide";
  remove.onclick = () => fieldset.remove();
  fieldset.append(remove);
  return fieldset;
}
function lessonForm(edit) {
  const l = edit ? currentLesson() : null;
  const dialog = managementDialog(
    edit ? "Edit segment" : "Add segment",
    `<form><label>Segment name<span><input name="name" required maxlength="65" value="${esc(l?.name || "")}"></span></label>
 <p>Write slides here, or save the segment and upload a file. The slide text also appears in lesson notes and read-aloud mode.</p><div class="slideFields"></div>
 <button type="button" class="light addSlide">Add slide</button>
 <details><summary>Notes for each role</summary><p>Each trainee sees the note for their own role at the end of the lesson.</p>${[...new Set([...roles, ...Object.keys(l?.roleNotes || {})])].map((role) => `<label>${esc(role)}<textarea class="roleNoteField" data-role="${esc(role)}" maxlength="2000" rows="3">${esc(l?.roleNotes?.[role] || "")}</textarea></label>`).join("")}</details><button>Save segment</button></form>`,
    true,
  );
  dialog.querySelector(".slideFields").append(...(l?.topics || []).map(slideFields));
  autosaveForm(dialog, "lesson", l?.id);
  dialog.querySelector(".addSlide").onclick = () => {
    dialog
      .querySelector(".slideFields")
      .append(slideFields());
    lucide.createIcons();
    dialog.querySelector("fieldset:last-child input").focus();
  };
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const topics = [...dialog.querySelectorAll("fieldset")].map((f) => ({
      label: f.querySelector("input").value,
      body: f.querySelector("textarea").value,
      detail: f.querySelector("textarea[name=detail]").value,
    }));
    const roleNotes = Object.fromEntries(
      [...dialog.querySelectorAll(".roleNoteField")].map((field) => [
        field.dataset.role,
        field.value,
      ]),
    );
    manage(() =>
      commitCourse("lesson", {
        lesson: l?.id || null,
        name: e.target.elements.name.value,
        topics,
        roleNotes,
      }),
    );
  };
}
async function confirmCourse(action, k) {
  const file = currentLesson()?.files[k];
  const [title, description, button] = {
    publish: [
      "Publish this course?",
      "Trainees who start after publication will see this version. Existing attempts and reports stay with their original course.",
      "Publish",
    ],
    discard: [
      "Discard all draft changes?",
      "This restores the latest published course and removes unpublished edits.",
      "Discard changes",
    ],
    removeModule: [
      "Remove module?",
      (currentModule()?.title || "") +
        " and all its segments will be removed from this draft.",
      "Remove module",
    ],
    removeLesson: [
      "Remove segment?",
      (currentLesson()?.name || "") +
        " and its materials and questions will be removed from this draft.",
      "Remove segment",
    ],
    removeFile: [
      "Remove material?",
      file?.name + " will be removed from this draft.",
      "Remove file",
    ],
  }[action];
  const warnings = action === "publish" ? await coverageNotice() : "";
  const modal = managementDialog(
    title,
    `<p>${esc(description)}</p>${warnings}<div class="row">${btn("Cancel", "dismissManager()", "x", "light")}<button class="confirm ${action === "publish" ? "" : "danger"}">${button}</button></div>`,
  );
  const confirm = modal.querySelector(".confirm");
  const shortage = action === "publish" && !!modal.querySelector(".coverage");
  if (shortage) {
    const label = document.createElement("label");
    label.className = "riskCheck";
    label.innerHTML =
      '<input type="checkbox"> I understand that trainees may run out of questions. Publish anyway.';
    confirm.parentNode.before(label);
    confirm.disabled = true;
    label.firstChild.onchange = () =>
      (confirm.disabled = !label.firstChild.checked);
  }
  confirm.onclick = () =>
    manage(() =>
      commitCourse(action, {
        id: file?.id,
        acceptShortage:
          shortage && modal.querySelector(".riskCheck input").checked,
      }),
    );
}
function uploadDialog(bank) {
  const ext = bank
    ? ".xlsx"
    : ".pdf,.pptx,.docx,.txt,.mp4,.mp3,.jpg,.jpeg,.png";
  const dialog = managementDialog(
    bank ? "Upload questions" : "Upload material",
    `<p>${esc(currentLesson().name)}</p>
 ${bank ? '<a href="/api/course/template" download>Download the Excel template</a><p>Enter four options and the correct letter A–D. Role, years and difficulty are optional. Use Easy, Medium or Hard, or leave difficulty blank for all levels. Confirming replaces this segment’s draft question bank.</p>' : "<p>PDF, MP4, MP3 and images appear in the lesson. PowerPoint uploads are converted into slides and replace this segment’s reading text. The previous question bank is cleared so the administrator can add questions matching the new content before publishing. Trainees view material inside the portal.</p>"}
 <form><label>${bank ? "Excel questions" : "Training file"} · up to ${bank ? 5 : 25} MB<span><input name="material" type="file" required accept="${ext}"></span></label><button>${bank ? "Preview questions" : "Upload file"}</button></form>`,
  );
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const item = e.target.elements.material.files[0];
    manage(async () => {
      if (!item?.size || item.size > (bank ? 5 : 25) * 1024 * 1024)
        throw Error("Check the file size.");
      const file = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(Error("Unable to read file."));
        reader.readAsDataURL(item);
      });
      if (!dialog.open) return;
      if (!bank) return commitCourse("file", { file, name: item.name });
      const { count, preview, general } = await requestCourse("preview", {
        file,
      });
      if (!dialog.open) return;
      const modal = managementDialog(
        "Review question bank",
        `<p>${count} questions · ${general} available to every trainee. Showing the first ${preview.length}.</p>
   ${general < 32 ? '<div class="warning">Check coverage for each role and experience level. A trainee needs 16 eligible questions per attempt.</div>' : ""}
   <div class="importRows">${preview.map((q, i) => `<b>${i + 1}. ${esc(q.question)}</b><ol type="A">${q.options.map((v, k) => '<li class="' + (k === q.correct ? "right" : "") + '">' + esc(v) + (k === q.correct ? " ✓" : "") + "</li>").join("")}</ol>`).join("")}</div>
   <div class="row">${btn("Cancel", "dismissManager()", "x", "light")}<button class="confirm">Use these questions</button></div>`,
        true,
      );
      modal.querySelector(".confirm").onclick = () =>
        manage(() => commitCourse("bank", { file }));
    });
  };
}
async function questionList(search = "", page = 0) {
  const lesson = currentLesson();
  const { questions } = await requestCourse("questions");
  if (tab !== "Course editor" || lesson !== currentLesson()) return;
  const modal = managementDialog(
    "Manage questions",
    `<p>${esc(lesson.name)} · ${questions.length} questions</p>
 <div class="title"><label class="search">${icon("search")}<input placeholder="Search questions or roles" aria-label="Search questions" value="${esc(search)}"></label>
 <button type="button" class="create">${icon("plus")}Add question</button></div>
 <div class="questionRows"></div><div class="title pages"></div>`,
    true,
  );
  const container = modal.querySelector(".questionRows");
  const field = modal.querySelector("input");
  const back = () => questionList(search, page);
  modal.querySelector(".create").onclick = () =>
    questionForm(
      null,
      () => questionList("", Math.floor(questions.length / 10)),
      back,
    );
  field.oninput = () => {
    search = field.value;
    page = 0;
    render();
  };
  function render() {
    const results = questions.filter((q) =>
      [q.question, q.role, ...q.options]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
    );
    const pages = Math.max(1, Math.ceil(results.length / 10));
    page = Math.max(0, Math.min(page, pages - 1));
    const shown = results.slice(page * 10, page * 10 + 10);
    container.innerHTML =
      shown
        .map(
          (
            q,
            i,
          ) => `<div class="questionRow"><details><summary>${page * 10 + i + 1}. ${esc(q.question)}</summary>
  <ol type="A">${q.options.map((o, j) => '<li class="' + (q.correct === j ? "right" : "") + '">' + esc(o) + (q.correct === j ? " ✓" : "") + "</li>").join("")}</ol></details>
  <div class="row"><button class="mini edit" title="Edit question" aria-label="Edit question">${icon("pencil")}</button><button class="mini remove red" title="Remove question" aria-label="Remove question">${icon("trash-2")}</button></div>
  <small>${esc(q.role || "All roles")} · ${!q.min && q.max === 80 ? "All experience levels" : q.min + "–" + q.max + " years"} · ${q.difficulty || "All levels"} · Correct answer ${"ABCD"[q.correct]}</small></div>`,
        )
        .join("") || "<p>No matching questions.</p>";
    container.querySelectorAll(".questionRow").forEach((row, i) => {
      row.querySelector(".edit").onclick = () =>
        questionForm(shown[i], back, back);
      row.querySelector(".remove").onclick = () => {
        const q = shown[i];
        const dialog = managementDialog(
          "Remove question?",
          `<p>${esc(q.question)}</p><small>${questions.length - 1} questions will remain in this draft.${questions.length <= 16 ? " Add more before publishing." : ""}</small><div class="row rosterTools"><button class="light cancel">Cancel</button><button class="danger">Remove question</button></div>`,
        );
        dialog.querySelector(".cancel").onclick = back;
        dialog.querySelector(".danger").onclick = () =>
          manage(async () => {
            await commitCourse("removeQuestion", { id: q.id });
            await back();
          });
      };
    });
    const footer = modal.querySelector(".pages");
    footer.innerHTML = `<button class="light" ${page === 0 ? "disabled" : ""}>Previous</button><small>${results.length} results · Page ${page + 1} of ${pages}</small><button class="light" ${page + 1 >= pages ? "disabled" : ""}>Next</button>`;
    footer.firstElementChild.onclick = () => {
      page--;
      render();
    };
    footer.lastElementChild.onclick = () => {
      page++;
      render();
    };
    container.scrollTop = 0;
    lucide.createIcons();
  }
  render();
}
function questionForm(q = null, after = null, cancel = null) {
  const modal = managementDialog(
    q ? "Edit question" : "Add question",
    `<p>${esc(currentLesson().name)}</p>
 <form class="questionForm">
 <label>Question<textarea name="question" maxlength="600" rows="3" required>${esc(q?.question || "")}</textarea></label>
 <h4>Answer options</h4><small>Select the circle beside the correct answer. Use {role}, {years}, {task}, {team}, {tool} or {project} in the question to personalize it.</small>
 ${[..."ABCD"].map((letter, i) => `<div class="answerField"><label><input type="radio" name="correct" value="${i}" aria-label="Mark ${letter} correct" required ${q?.correct === i ? "checked" : ""}>${letter}</label><input name="option" aria-label="Option ${letter}" placeholder="Option ${letter}" required maxlength="240" value="${esc(q?.options[i] || "")}"></div>`).join("")}
 <label>Question difficulty<span><select name="difficulty"><option value="">All levels</option>${levels.map((x) => "<option " + (q?.difficulty === x ? "selected" : "") + ">" + x + "</option>").join("")}</select></span></label><label>Topic (optional)<span><input name="topic" list="questionTopics" maxlength="100" placeholder="Shown in the trainee’s results" value="${esc(q?.topic || "")}"></span></label><datalist id="questionTopics">${currentLesson().topics.map((t) => '<option value="' + esc(t.label) + '"></option>').join("")}</datalist><div class="targeting"><label>Role (optional)<span><input name="role" list="questionRoles" maxlength="60" placeholder="All roles" value="${esc(q?.role || "")}"></span></label>
 <datalist id="questionRoles">${[...new Set([...roles, ...learners.map((u) => u.role).filter(Boolean)])].map((role) => '<option value="' + esc(role) + '"></option>').join("")}</datalist>
 <label>Min years<span><input name="min" type="number" step="any" min="0" max="80" placeholder="0" value="${q?.min ?? ""}"></span></label>
 <label>Max years<span><input name="max" type="number" step="any" min="0" max="80" placeholder="80" value="${q?.max ?? ""}"></span></label></div>
 <div class="row rosterTools"><button type="button" class="light cancel">Cancel</button><button>Save question</button></div></form>`,
    true,
  );
  autosaveForm(modal, "question", [currentLesson()?.id, q?.id]);
  modal.querySelector(".cancel").onclick = cancel || dismissManager;
  modal.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const item = {
      question: form.get("question"),
      options: form.getAll("option"),
      correct: Number(form.get("correct")),
      role: form.get("role"),
      difficulty: form.get("difficulty"),
      topic: form.get("topic"),
      min: form.get("min"),
      max: form.get("max"),
    };
    manage(async () => {
      await commitCourse(q ? "editQuestion" : "addQuestion", {
        id: q?.id,
        item,
      });
      if (after) await after();
    });
  };
}

// Keep the published outline and the editor selection intact while rendering the draft.
let preview = null;
function openPreview(index, practice = false) {
  const m = currentModule();
  if (!m.lessons.length) return toast("Add a segment to preview this module.");
  preview = {
    published: outline,
    previous: user,
    role: roles[0],
    years: 0,
    token: null,
  };
  outline = catalog.editor;
  user = { module: moduleIndex, segment: index };
  if (practice) previewRules();
  else previewLesson(index);
}
function previewShell(content) {
  paint(
    `<div class="wrap practiceWrap"><header>${homeLogo(true)}<span class="pill">${icon("eye")} ${catalog.dirty ? "Draft" : "Course"} preview</span><span class="spacer"></span>${btn("Exit preview", "endPreview()", "x", "light")}</header>${content}</div>`,
  );
}
function previewSteps(m) {
  return m.lessons
    .map(
      (s, i) =>
        `<button class="step ${i === user.segment ? "live" : ""}" onclick="previewLesson(${i})">${icon(i === user.segment ? "circle-play" : "book-open")}<div>${esc(s.name)}<small>Segment ${i + 1}</small></div></button>`,
    )
    .join("");
}
function previewLesson(i) {
  user.segment = i;
  user.active = null;
  const l = current();
  if (!l.files.length && !l.topics.length)
    return previewShell(
      `<article><h2>${esc(l.name)}</h2><p>This draft segment has no slides or files yet.</p>${previewSteps(outline[user.module])}${btn("Try test", "rules()")}</article>`,
    );
  lesson();
}
function previewRules() {
  const l = current();
  const choices = [...new Set([...roles, ...learners.map((u) => u.role).filter(Boolean)])];
  previewShell(`<article class="card result"><small class="tag">Practice assignment · ${l.count} questions in bank</small>
 <h2>${esc(l.name)}</h2><p>Choose a trainee profile to try the 16-question test. Difficulty follows the selected role’s experience ranges. You have 20 minutes, as in the real test. Practice scores and full-screen exits won’t affect any accounts.</p>
 <form id="profileTest"><label>Role<span><input name="role" required maxlength="60" list="testRoles" value="${esc(preview.role)}"></span></label>
 <datalist id="testRoles">${choices.map((r) => '<option value="' + esc(r) + '"></option>').join("")}</datalist>
 <label>Years of experience<span><input name="years" type="number" min="0" max="80" step="any" required value="${preview.years}"></span></label>
 <p id="levelPreview"></p><button>Start practice test ${icon("maximize")}</button></form>
 ${btn("Back to segment", "previewLesson(user.segment)", "arrow-left", "bare")}</article>`);
  const form = document.querySelector("#profileTest");
  form.oninput = () => {
    document.querySelector("#levelPreview").textContent =
      "Difficulty · " +
      difficultyLabel(
        form.elements.role.value,
        Number(form.elements.years.value),
      );
  };
  form.oninput();
  document.querySelector("#profileTest").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const ctx = preview;
    ctx.role = f.elements.role.value.trim();
    ctx.years = Number(f.elements.years.value);
    const start = f.querySelector("button");
    start.disabled = true;
    try {
      if (!document.fullscreenEnabled)
        throw Error("Use a browser that supports full-screen assignments.");
      await document.documentElement.requestFullscreen();
      const r = await requestCourse("practice", {
        module: outline[user.module].id,
        lesson: current().id,
        role: ctx.role,
        years: ctx.years,
      });
      if (ctx !== preview) return;
      ctx.token = r.token;
      ctx.warned = false;
      ctx.exits = [];
      user.active = r.active;
      quiz = true;
      opened = null;
      picks = {};
      if (document.fullscreenElement) testPage();
      else onExit();
    } catch (e) {
      if (document.fullscreenElement) await document.exitFullscreen();
      toast(e.message);
    } finally {
      start.disabled = false;
    }
  };
}
function practiceStop() {
  return (
    '<div class="practiceStop">' +
    btn("End practice", "cancelPractice()", "x", "light") +
    "</div>"
  );
}
async function clearPractice() {
  quiz = false;
  const token = preview.token;
  preview.token = null;
  user.active = null;
  if (document.fullscreenElement) await document.exitFullscreen();
  if (token) await api("practice", { token, stop: true }).catch(() => {});
}
async function cancelPractice() {
  if (busy) return;
  await clearPractice();
  if (preview) previewRules();
}
async function endPreview(goHome = false) {
  if (!preview || busy) return;
  const context = preview;
  await clearPractice();
  if (!preview) return;
  outline = context.published;
  user = context.previous;
  preview = null;
  if (goHome) return adminTab("Overview");
  drawEditor();
}
async function previewExit() {
  if (preview.warned) {
    await clearPractice();
    return previewShell(
      `<article class="card result"><h2>Practice ended</h2><p>A trainee’s account would be blocked after the second exit. Your admin account is unaffected.</p>${btn("Try again", "previewRules()")}</article>`,
    );
  }
  preview.warned = true;
  preview.exits.push(Date.now());
  previewShell(
    `<article class="card result"><h2>You exited full-screen mode.</h2><p>Another exit will end this practice attempt. A trainee would be blocked.</p>${btn("Return to full screen", "begin()", "maximize")}${btn("End practice", "cancelPractice()", "x", "bare")}</article>`,
  );
}
function previewResult(a, result) {
  preview.token = null;
  user.active = null;
  const m = outline[user.module],
    next = user.segment + 1;
  previewShell(`<article class="card result"><small class="tag">Practice result · ${esc(current().name)}</small>
 <h2>${result === "passed" ? "You passed this assignment!" : "A trainee would repeat this segment."}</h2>
 <p>${esc(preview.role)} · ${preview.years} years of experience</p>
 <div class="row rosterTools">${btn("Try again", "previewRules()", "rotate-ccw", "light")}${next < m.lessons.length ? btn("Next segment", "previewLesson(" + next + ")") : btn("Back to editor", "endPreview()")}${btn("Review lesson", "previewLesson(user.segment)", "book-open", "bare")}</div>
 ${attemptLog({ ...a, result, exits: preview.exits }, 0)}</article>`);
}

function importTraining() {
  const dialog = managementDialog("Import training module",
    `<p>Create five draft segments and questions from a PowerPoint, PDF or text file. For video or audio, include a transcript. Review the generated questions before publishing.</p>
    <form><label>Module title<input name="title" maxlength="65" required></label>
    <label>Training file<input type="file" name="material" accept=".pptx,.pdf,.txt,.mp4,.mp3" required></label>
    <label>Video or audio transcript<textarea name="transcript" rows="5"></textarea></label>
    <button>Create draft module</button></form>`);
  dialog.querySelector("form").onsubmit = (event) => {
    event.preventDefault();
    const form = event.target;
    const file = form.elements.material.files[0];
    manage(async () => {
      if (!file || file.size > 25 * 1024 * 1024) throw Error("Choose a file up to 25 MB.");
      const encoded = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(Error("Unable to read file."));
        reader.readAsDataURL(file);
      });
      await commitCourse("importMaterial", {
        name: file.name, file: encoded, title: form.elements.title.value,
        transcript: form.elements.transcript.value,
      });
      moduleIndex = catalog.editor.length - 1;
      lessonIndex = 0;
      drawEditor();
    });
  };
}
