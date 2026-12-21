let catalog,
  moduleIndex = 0,
  lessonIndex = 0;
function resource(f) {
  const url = "/api/material?id=" + f.id;
  const preview =
    f.ext === "mp4"
      ? '<video controls preload="metadata" src="' + url + '"></video>'
      : f.ext === "mp3"
        ? '<audio controls preload="metadata" src="' + url + '"></audio>'
        : f.ext === "pdf"
          ? '<iframe title="Training PDF" src="' + url + '"></iframe>'
          : ["jpg", "jpeg", "png"].includes(f.ext)
            ? '<img alt="' + esc(f.name) + '" src="' + url + '">'
            : "";
  return `<div class="card resource"><div class="title"><b>${esc(f.name)}</b><a href="${url}&download=1" download>${icon("download")} Download</a></div>${preview}</div>`;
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
    `<div class="title"><div><small class="tag">Published version ${version} · ${dirty ? "Draft saved" : "Up to date"}</small><h1>Course editor</h1></div><div class="row rosterTools">${dirty ? btn("Discard draft", "confirmCourse('discard')", "undo-2", "light") + btn("Publish course", "confirmCourse('publish')", "send") : ""}</div></div>
 <p>Changes save as a draft. Publishing updates the course for trainees who haven’t started yet. Current trainees keep their version and scores.</p>
 ${!valid ? '<div class="warning">Each module needs a segment. Add slides or a file and a question bank to every segment before publishing.</div>' : ""}
 <div class="builder"><section class="card tree"><div class="title"><h3>Modules</h3>${mini("Add module", "plus", "moduleForm(false)")}</div>
 ${editor.map((x, i) => `<button class="treeItem ${i === moduleIndex ? "live" : ""}" onclick="selectCourse(${i})"><span>${i + 1}</span><div>${esc(x.title)}<small>${x.lessons.length} segments</small></div>${icon("chevron-right")}</button>`).join("")}
 ${btn("Add module", "moduleForm(false)", "plus", "light")}</section>
 <section class="editBody">${
   m
     ? `<section class="card"><div class="title"><h3>${esc(m.title)}</h3><div class="row">${mini("Edit module", "pencil", "moduleForm(true)")}${mini("Remove module", "trash-2", "confirmCourse('removeModule')")}</div></div>
 <div class="chips">${m.lessons.map((s, j) => `<button class="${j === lessonIndex ? "" : "light"}" onclick="selectCourse(${moduleIndex},${j})">${j + 1}. ${esc(s.name)}${!s.count || (!s.topics.length && !s.files.length) ? icon("circle-alert") : ""}</button>`).join("")}${btn("Add segment", "lessonForm(false)", "plus", "light")}</div></section>
 ${
   l
     ? `<section class="card"><small class="tag">Segment ${lessonIndex + 1}</small><div class="title"><h3>${esc(l.name)}</h3><div class="row">${btn("Edit segment", "lessonForm(true)", "pencil", "light")}${mini("Remove segment", "trash-2", "confirmCourse('removeLesson')")}</div></div>
 <h4>Training material</h4>
 <details><summary>${l.topics.length} slides and lesson notes</summary>${l.topics.map((t) => "<h4>" + esc(t.label) + "</h4><p>" + esc(t.body) + "</p>").join("") || "<p>Use Edit segment to add slides.</p>"}</details>
 ${l.files.map((f, k) => `<div class="title fileRow"><a href="/api/material?id=${f.id}" target="_blank" rel="noopener">${icon("file-text")}${esc(f.name)}</a>${mini("Remove file", "trash-2", "confirmCourse('removeFile'," + k + ")")}</div>`).join("")}
 ${btn("Upload material", "uploadDialog(false)", "upload", "light")}
 <hr><h4>Assignment questions</h4>
 <p>${l.count ? l.count + " questions · " + (l.custom ? "Uploaded bank" : "Sample bank") : "No questions uploaded"}</p>
 <div class="row rosterTools">${btn("Upload questions", "uploadDialog(true)", "file-up")}<a href="/api/course/template" download>${icon("sheet")} Excel template</a></div>
 <small>Each puzzle draws 16 matching questions. Include at least 32 per trainee for one full retake.</small>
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
function slideFields(t = { label: "", body: "" }) {
  return `<fieldset><label>Slide title<span><input required maxlength="100" value="${esc(t.label)}"></span></label><label>Lesson text<textarea maxlength="4000" required rows="4">${esc(t.body)}</textarea></label>${btn("Remove slide", "this.closest('fieldset').remove()", "minus", "bare")}</fieldset>`;
}
function lessonForm(edit) {
  const l = edit ? currentLesson() : null;
  const dialog = managementDialog(
    edit ? "Edit segment" : "Add segment",
    `<form><label>Segment name<span><input name="name" required maxlength="65" value="${esc(l?.name || "")}"></span></label>
 <p>Write slides here, or save the segment and upload a file. The slide text also appears in lesson notes and read-aloud mode.</p><div class="slideFields">${(l?.topics || []).map(slideFields).join("")}</div>
 <button type="button" class="light addSlide">Add slide</button><button>Save segment</button></form>`,
    true,
  );
  dialog.querySelector(".addSlide").onclick = () => {
    dialog
      .querySelector(".slideFields")
      .insertAdjacentHTML("beforeend", slideFields());
    lucide.createIcons();
    dialog.querySelector("fieldset:last-child input").focus();
  };
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const topics = [...dialog.querySelectorAll("fieldset")].map((f) => ({
      label: f.querySelector("input").value,
      body: f.querySelector("textarea").value,
    }));
    manage(() =>
      commitCourse("lesson", {
        lesson: l?.id || null,
        name: e.target.elements.name.value,
        topics,
      }),
    );
  };
}
function confirmCourse(action, k) {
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
  const modal = managementDialog(
    title,
    `<p>${esc(description)}</p><div class="row">${btn("Cancel", "dismissManager()", "x", "light")}<button class="confirm ${action === "publish" ? "" : "danger"}">${button}</button></div>`,
  );
  modal.querySelector(".confirm").onclick = () =>
    manage(() => commitCourse(action, { id: file?.id }));
}
function uploadDialog(bank) {
  const ext = bank
    ? ".xlsx"
    : ".pdf,.pptx,.docx,.txt,.mp4,.mp3,.jpg,.jpeg,.png";
  const dialog = managementDialog(
    bank ? "Upload questions" : "Upload material",
    `<p>${esc(currentLesson().name)}</p>
 ${bank ? '<a href="/api/course/template" download>Download the Excel template</a><p>Enter four options and the correct letter A–D. Role and experience limits are optional. Confirming replaces this segment’s draft question bank.</p>' : "<p>PDF, MP4, MP3 and images appear in the lesson. Trainees can download PowerPoint, Word and text files.</p>"}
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
