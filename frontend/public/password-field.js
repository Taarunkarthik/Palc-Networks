// The one box used wherever someone chooses a password: an invitation, registration,
// a reset and My profile.
function newPasswordBox(name = "next") {
  return `<div class="newPassword"><label>New password<span>${icon("lock-keyhole")}<input type="password" name="${name}" aria-label="New password" autocomplete="new-password" aria-describedby="passwordHint" autocapitalize="none" spellcheck="false" required></span></label>
 <div class="passwordMeter" aria-hidden="true"><i></i></div><p id="passwordHint"></p><small class="srOnly" role="status"></small>
 <div class="row"><button type="button" class="bare suggestPassword">${icon("wand-sparkles")}Use a strong password</button><button type="button" class="bare copyPassword" hidden>${icon("copy")}<b>Copy</b></button></div></div>`;
}
// Loaded once, when a password box first opens. If this fails, the server still checks.
let passwordHelp;
function loadPasswordHelp() {
  const words = async (file) => {
    const response = await fetch("/passwords/" + file);
    if (!response.ok) throw Error("Word list unavailable.");
    return response.text();
  };
  passwordHelp ||= Promise.all([
    import("/password-rules.js"),
    words("common-passwords.txt"),
    words("words.txt"),
  ])
    .then(([rules, common, list]) => ({
      ...rules,
      common: new Set(rules.readWords(common)),
      words: rules.readWords(list),
    }))
    .catch(() => {
      passwordHelp = null;
      return null;
    });
  return passwordHelp;
}
// Four words and a digit, such as Velvet-Moth-Arcade-Tulip-9.
function strongPassword(words) {
  const pick = (count) => {
    // Skip the uneven end of the range, so every word is equally likely.
    const limit = Math.floor(2 ** 32 / count) * count;
    const [n] = crypto.getRandomValues(new Uint32Array(1));
    return n < limit ? n % count : pick(count);
  };
  const chosen = Array.from({ length: 4 }, () => words[pick(words.length)]);
  return [...chosen.map((w) => w[0].toUpperCase() + w.slice(1)), pick(10)].join("-");
}
async function copyText(input) {
  try {
    await navigator.clipboard.writeText(input.value);
    return true;
  } catch {
    // Browsers offer the clipboard only over HTTPS, and a local portal may use HTTP.
    input.focus();
    input.select();
    return document.execCommand("copy");
  }
}
function newPasswordField(form, id = "") {
  const box = form.querySelector(".newPassword"),
    input = box.querySelector("input"),
    hint = box.querySelector("#passwordHint"),
    spoken = box.querySelector("[role=status]"),
    copy = box.querySelector(".copyPassword"),
    submit = form.querySelector(":scope > button");
  passwordButtons(box);
  // Lets a password manager save the password under the right ID. It has no name, so it
  // is not sent.
  if (id) {
    const account = document.createElement("input");
    Object.assign(account, { hidden: true, autocomplete: "username", value: id });
    box.append(account);
  }
  let help = null,
    pause,
    generated = "";
  const count = (n, end) => n + " more " + (n === 1 ? "character" : "characters") + end;
  function look() {
    const value = input.value,
      size = value.trim().length;
    const shortest = help?.shortest || 8,
      longest = help?.longest || 128;
    let problem = size < shortest ? "short" : value.length > longest ? "long" : undefined;
    if (!problem && help) problem = help.passwordProblem(value, help.common, id);
    const strong = size >= 12 || /[^\p{L}\p{N}\s]/u.test(value);
    const text = !value
      ? `Use at least ${shortest} characters. A few unrelated words work well.`
      : {
          short: count(shortest - size, ""),
          long: `The most is ${longest} characters. Remove ${value.length - longest}.`,
          common: "This password is too common. Try a few unrelated words.",
          personal: "This is easy to guess from your ID or the company name. Try other words.",
        }[problem] ||
        (value === generated
          ? "Strong password ready. Copy it, or let your browser save it."
          : strong
            ? "Good password."
            : "Long enough. Add a symbol or a few more letters to make it stronger.");
    return { problem, text, size, shortest };
  }
  function show({ problem, text, size, shortest }) {
    hint.textContent = text;
    box.dataset.state = !input.value
      ? "empty"
      : problem === "short"
        ? "typing"
        : problem
          ? "change"
          : "ready";
    box.style.setProperty("--filled", Math.min(1, size / shortest));
  }
  function check(settled) {
    clearTimeout(pause);
    copy.hidden = !generated || input.value !== generated;
    const now = look();
    submit.disabled = !!now.problem || !form.matches(":valid");
    // Progress shows at once. A reason to change something waits for a pause in typing.
    const wait = !settled && ["common", "personal"].includes(now.problem);
    show(wait ? { ...now, problem: undefined, text: "Checking…" } : now);
    if (wait) box.dataset.state = "typing";
    pause = setTimeout(() => {
      show(now);
      if (spoken.textContent !== now.text && input.value) spoken.textContent = now.text;
    }, 600);
  }
  form.addEventListener("input", (e) => check(e.target !== input));
  // The button is off until the form is ready. This covers a form sent some other way.
  form.addEventListener(
    "submit",
    (e) => {
      if (!submit.disabled) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true },
  );
  box.querySelector(".suggestPassword").onclick = async () => {
    help = await loadPasswordHelp();
    if (!help) return void (hint.textContent = "A password could not be suggested. Check your connection and try again.");
    input.value = generated = strongPassword(help.words);
    if (input.type === "password") input.parentElement.querySelector("button").click();
    check(true);
  };
  copy.onclick = async () => {
    const done = await copyText(input);
    const label = copy.querySelector("b");
    label.textContent = done ? "Copied" : "Press Ctrl+C";
    spoken.textContent = done ? "Password copied" : "Password selected. Press Ctrl+C to copy it.";
    setTimeout(() => (label.textContent = "Copy"), 2500);
  };
  check(true);
  lucide.createIcons();
  loadPasswordHelp().then((loaded) => {
    help = loaded;
    if (help && form.isConnected) check(true);
  });
}
// Shows that the form is being sent, and puts the button back if it fails.
async function whileSaving(form, label, task) {
  const button = form.querySelector(":scope > button"),
    before = button.innerHTML;
  button.textContent = label;
  button.disabled = true;
  button.classList.add("saving");
  form.setAttribute("aria-busy", "true");
  try {
    return await task();
  } finally {
    button.innerHTML = before;
    button.disabled = false;
    button.classList.remove("saving");
    form.removeAttribute("aria-busy");
  }
}
