# 4. Design system

[AI agent instructions](03-ai-agent-instructions.md) · Next: [User flows and screens](05-user-flows-and-screens.md)

These values come from the stylesheets in [`frontend/public/`](../frontend/public/): `style.css`, `features.css`, `sidebar.css` and `learning.css`. Dark mode is the default. The person can switch to light mode after signing in, and the browser remembers it.

## Colours

### Theme colours

Use the CSS name, not the hex code, so both themes work.

| Name | Dark | Light | Use |
| --- | --- | --- | --- |
| `--bg` | `#10121b` | `#f2f5fb` | Page background |
| `--ink` | `#f6f7fb` | `#172340` | Main text |
| `--muted` | `#a5aec2` | `#52617c` | Secondary text |
| `--line` | `#ffffff17` | `#21345623` | Borders and dividers |
| `--blue` | `#4264ff` | `#3456df` | Main buttons and selected items |
| `--mint` | `#59e6b2` | `#087658` | Success and active status |

### Surfaces

| Surface | Dark | Light |
| --- | --- | --- |
| Card | `#191c28` at 85%, with a faint highlight | `#ffffff` |
| Dialog | `#181e30` | `#ffffff` |
| Sign-in page | `#0a0f1d` | `#ffffff85` behind the form |

### Status colours

| Meaning | Colour | Where |
| --- | --- | --- |
| Error or blocked | `#ff8499` text, `#ff92a8` in dialogs | Status labels, form errors |
| Dangerous action | `#b7314d` | Remove buttons in dialogs |
| Warning | `#ffc471` text, `#ffae50` tint | Status labels, warning boxes |
| Full-screen warning glow | `#ffbf47` | First exit |
| Account blocked glow | `#ff777e` | Second exit |

### Module and chart colours

| Tone | Dark | Tone | Dark |
| --- | --- | --- | --- |
| `tone0` | `#7195ff` | `tone3` | `#bc96ff` |
| `tone1` | `#56dbb3` | `tone4` | `#f489bc` |
| `tone2` | `#ffac6b` | `tone5` | `#66dff1` |

Light mode replaces some of these with darker shades so text stays readable. The certificate has its own colours: navy `#0d1325` on cream `#fffdf7`, with a gold border `#d8c9a8`.

## Typography

The font is **Manrope**, served by the portal, with Arial as the fallback. Certificates use Times.

| Style | Size | Weight | Use |
| --- | --- | --- | --- |
| Welcome title | 55 to 110 px | Browser bold | Sign-in page |
| H1 | 31 to 46 px | Browser bold | Page title |
| H2 | 27 to 39 px | Browser bold | Main card title |
| H3 | 20 px | 750 | Card and dialog title |
| Lesson heading (H4) | 18 px | Browser bold | Lesson notes |
| Answer option | 16 px | 750 | Test answers |
| Body | 15 px, line height 1.55 | 500 | Default text |
| Button and form label | 14 px | 750 and 700 | Controls |
| Small | 13 px | 500 | Dates and details |
| Tag | 11 px, capitals, wide spacing | 800 | Label above a title |

Headings use tight letter spacing (−0.04 em). Paragraphs use a line height of 1.7. **Larger text** in the profile menu increases reading sizes.

## Spacing and corners

The stylesheets use many nearby values. **For new work, choose from this shorter scale**, which covers the most common ones.

| Spacing | Use |
| --- | --- |
| 6 px | Icon and label |
| 8 px | Small groups |
| 12 px | Standard gap |
| 14 px | Rows |
| 18 px | Between cards |
| 26 px | Inside a card |

| Corner | Use |
| --- | --- |
| 9 to 10 px | Compact inputs and small controls |
| 12 to 14 px | Buttons, fields and warning boxes |
| 22 to 24 px | Dialogs and cards |
| 50% | Avatars |

## Layout

- Content is up to 1,240 px wide, with a sidebar on the left.
- At 1,080 px and below, the sidebar becomes a drawer.
- Other main changes happen at 1,020, 900, 760 and 600 px.
- Standard dialogs are up to 480 px wide. Wide dialogs are up to 920 px.

## Core components

### Buttons

Created with `btn()` in `app.js`. Icons come from Lucide.

| Type | Look | Use |
| --- | --- | --- |
| Main | Blue fill | The one main action |
| `light` | Faint fill and border | Other actions |
| `bare` | Text only | Back, cancel and sign out |
| `mini` | 42 px square icon | Refresh, close and arrows |
| `danger` | Red fill | Confirming a removal |

| State | Behaviour |
| --- | --- |
| Hover | Slightly brighter and moves up 2 px |
| Keyboard focus | 3 px blue outline with a 3 px gap |
| Disabled | 55% opacity, no hover effect |
| Loading | Disabled, with the moving bar at the top of the page |
| Error | Active again, with the reason shown in the dialog or a message |

### Form fields

| State | Behaviour |
| --- | --- |
| Default | 50 px high, thin border, label above |
| Focus | Blue border with a 3 px glow |
| Disabled | The form's buttons are disabled while it is being sent |
| Loading | “Working…” appears at the bottom of the dialog |
| Error | Browser check for the field, then the server's message at the bottom |

Password fields have a show and hide button.

### New password box

Created with `newPasswordBox()` and `newPasswordField()` in `password-field.js`, wherever someone chooses a password. There is one field, with no second field to confirm it. The text is monospace.

| State | Behaviour |
| --- | --- |
| Empty | “Use at least 8 characters. A few unrelated words work well.” |
| Typing | Blue bar that fills up, with “6 more characters” |
| Too common or easy to guess | Amber bar and a suggestion, shown after a short pause in typing. Never red. |
| Ready | Green bar. A shorter password gets a tip for making it stronger. |
| Suggested | **Use a strong password** fills in and shows a password, with a **Copy** button |
| Sending | The main button shows a spinner and “Saving…” |

The main button stays disabled until the form is complete. Screen readers hear the hint after a pause, not after every key.

### Cards

| State | Behaviour |
| --- | --- |
| Default | 24 px corners, thin border, soft shadow |
| Clickable tile | Brighter and raised on hover |
| Empty | One sentence that says what will appear there |

### Dialogs

Created with `managementDialog()` or `featureForm()`.

| State | Behaviour |
| --- | --- |
| Open | Dims and blurs the page. Focus moves inside. |
| Loading | Buttons disabled, “Working…” shown |
| Error | Message at the bottom. What the person typed is kept. |
| Closing | Close button or **Esc** |

### Test screen

Drawn by `testPage()` in `app.js`: one question card, and 16 numbered boxes on the right. At 760 px and below, the boxes move under the question.

| Part | State | Look |
| --- | --- | --- |
| Question box | Not opened | Faint fill with its number. Opens the question. |
| Question box | Current | Blue fill |
| Question box | Opened, not answered | Red `#c93552` with white text. Opens the question again, and turns green once answered. |
| Question box | Answered | Green (`--mint`) with a tick. It cannot be opened again. |
| Option | Chosen | Blue border and letter. It can still be changed. |
| Clock | More than 5 minutes left | Neutral label with the time |
| Clock | 5 minutes left | Amber, with a short message |
| Clock | 1 minute left | Red fill, with a short message |
| Clock | Zero | The test ends and the result opens |
| Submit answer | No choice yet | Disabled |
| Whole screen | Saving | A second click is ignored |
| Whole screen | Connection lost | Dimmed. The answer is kept in the tab and sent again after reconnecting. |

Green means answered, not correct. The screen never shows whether an answer was right until the test ends.

### Status label

A coloured dot with text, so the meaning does not depend on colour alone. Labels are: Not started, In progress, In assignment, Warned, Overdue, Submitted, Blocked and Revoked.

### Page messages

| Message | Look | When |
| --- | --- | --- |
| Loading bar | 3 px moving line at the top | Any request |
| Short message | Cream box at the bottom for 5 seconds | A result or an error |
| Connection banner | Fixed box at the top | The server cannot be reached |
| Warning box | Amber tint and border | Important consequences |
| Full-screen warning | Amber glow over a blurred page | First exit |
| Account blocked | Red glow | Second exit. Stays until dismissed. |

### Sidebar

Shows the current page, counts for trainees and blocked accounts, page search (**Ctrl + K**), the theme switch and the profile. It can collapse to icons, and each icon then shows its name on hover or focus.

## Accessibility

- Every icon-only button has a label for screen readers.
- Errors and connection messages are announced.
- Motion stops when the device asks for less motion, or when **Reduce motion** is on.
- New colours need a contrast of at least 4.5 to 1 for normal text. This is a rule for new work. The full site has not had an accessibility audit.

## Writing style

- **Plain and direct.** “Check your employee ID and password.”
- **Say what happens next.** “Ask your administrator for an extension.”
- **Buttons say what they do.** “Send reset code”, not “Submit”.
- **Be calm about failure.** “Not passed yet”, not “Failed”.
- **Warn before anything permanent**, and name the person affected.
- Use sentence case, and no exclamation marks except to celebrate a pass.

| Use | Avoid |
| --- | --- |
| Trainee | User, learner |
| Segment | Lesson (when you mean the unit), chapter |
| Assignment or test | Exam, quiz |
| Blocked, restore access | Banned, unban |
