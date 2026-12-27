import { randomInt } from "node:crypto";
// Only authored scenarios are transformed. The topic index is the answer key.
const profiles = [
  [
    "Software engineering",
    /^software (engineer|developer)s?$|^(backend|frontend|full stack) developer$/,
    "release notes",
    "code review",
    "build dashboard",
    "developers",
    "release",
    "repository",
    "test suite",
    "deploy a build",
  ],
  [
    "Network operations",
    /^network (engineer|administrator|technician)s?$|^noc( engineer)?$/,
    "network diagrams",
    "change review",
    "network monitor",
    "network engineers",
    "site migration",
    "switch inventory",
    "connectivity check",
    "connect a branch",
  ],
  [
    "Customer support",
    /^customer (service|support executive)|^support (agent|engineer)$/,
    "case notes",
    "support handover",
    "ticket queue",
    "support agents",
    "service restoration",
    "case archive",
    "ticket audit",
    "resolve a ticket",
  ],
  [
    "Human resources",
    /^hr( executive| manager| associate)?$|^recruiter$/,
    "onboarding guides",
    "hiring review",
    "HR portal",
    "recruiters",
    "induction",
    "candidate directory",
    "onboarding check",
    "onboard an employee",
  ],
  [
    "Sales",
    /^sales (executive|manager|representative|engineer)$/,
    "proposals",
    "deal review",
    "sales dashboard",
    "account managers",
    "product demo",
    "sales pipeline",
    "proposal review",
    "prepare a quote",
  ],
];
export function profileFor(u) {
  const normalized = u.role.trim().toLowerCase().replace(/\s+/g, " ");
  const match = profiles.find(
    ([role, re]) => role.toLowerCase() === normalized || re.test(normalized),
  );
  const [role, , docs, meeting, tool, team, project, records, check, task] =
    match || [
      u.role,
      null,
      u.role + " reports",
      u.role + " review",
      u.role + " workspace",
      u.role + " colleagues",
      u.role + " project",
      u.role + " files",
      u.role + " quality check",
      "complete a " + u.role + " task",
    ];
  return {
    role,
    docs,
    meeting,
    tool,
    team,
    project,
    records,
    check,
    task,
    level: u.years < 2 ? 0 : u.years < 5 ? 1 : 2,
    years: u.years,
  };
}
export function priority(q, p) {
  if (q.difficulty && q.difficulty !== ["Easy", "Medium", "Hard"][p.level])
    return -1;
  if (q.min > p.years || q.max < p.years) return -1;
  if (
    q.role &&
    (p.matches
      ? !p.matches(q.role)
      : profileFor({ role: q.role, years: p.years }).role.toLowerCase() !==
        p.role.toLowerCase())
  )
    return -1;
  return (
    (q.role ? 400 : 0) +
    (q.difficulty ? 200 : 0) +
    (q.min > 0 || q.max < 80 ? 100 + 80 - (q.max - q.min) : 0)
  );
}
export function authored(q, p) {
  return q.question.replace(
    /\{(role|years|task|tool|project|team)\}/g,
    (_, key) => String(p[key]),
  );
}
function scenarios(p) {
  const {
    docs: d,
    meeting: m,
    tool: t,
    team: g,
    project: j,
    records: r,
    check: c,
    task: a,
  } = p;
  return [
    [
      `which PalC services to describe in the ${d}`,
      `who leads the ${g}`,
      `when your ${p.role} training is due`,
      `a login fault in the ${t}`,
    ],
    [
      `two competing deadlines for the ${j}`,
      `an incorrect job title in your employment record`,
      `the ${t} crashing repeatedly`,
      `where the ${g} usually meet for coffee`,
    ],
    [
      `an open operating system for the switches used by the ${g}`,
      `a fabric blueprint for the ${j}`,
      `a pre-deployment SONiC test for the ${j}`,
      `filtered copies of traffic from the ${t} for analysis`,
    ],
    [
      `connecting GPUs for a model used by the ${g}`,
      `linking an on-site ${t} to a public cloud`,
      `a banking client's card transaction platform`,
      `processing local readings near remote devices for the ${j}`,
    ],
    [
      `routing traffic to the ${t} between subnets`,
      `automating software delivery for the ${t}`,
      `reviewing who can access the ${r}`,
      `charting network delays affecting the ${t}`,
    ],
    [
      `a request for ${d} with no audience specified`,
      `a stakeholder waiting to hear how the ${j} is going`,
      `a verbal decision at the ${m} to change scope`,
      `a personal concern raised in a public ${m}`,
    ],
    [
      `a new colleague repeatedly cut off during the ${m}`,
      `a teammate's ${d} attributed to you`,
      `repeated harassment during the ${j}`,
      `a recording of the ${m} without captions`,
    ],
    [
      `proposed topics for the next ${m}`,
      `inviting quieter ${g} to speak`,
      `why the team chose a particular ${j} date`,
      `who will send the updated ${d} tomorrow`,
    ],
    [
      `During our last ${m}`,
      `The ${d} omitted a date`,
      `The ${g} lost an hour as a result`,
      `Please run the ${c} again tomorrow`,
    ],
    [
      `an informal lunch poll for ${g}`,
      `a reusable guide to the ${t}`,
      `confidential feedback for a colleague after the ${m}`,
      `a tracked repair request for the ${t}`,
    ],
    [
      `an unexpected email demanding a login code for the ${t}`,
      `leaving an open ${t} to get coffee`,
      `forgetting the password for the ${t}`,
      `the official ${t} offering a second sign-in factor`,
    ],
    [
      `two recipients with identical names before sending ${d}`,
      `a read-only reviewer with edit rights to the ${r}`,
      `unnecessary personal numbers in the ${d}`,
      `private ${d} already sent outside the team by mistake`,
    ],
    [
      `published ${d} approved for public release`,
      `a staff-only invitation to the ${m}`,
      `an employee's home address in the ${r}`,
      `a one-time code for the ${t}`,
    ],
    [
      `passengers able to read the ${t} on your laptop`,
      `bystanders overhearing a confidential ${m}`,
      `a laptop left unattended after the ${m}`,
      `unknown Wi-Fi offered at the ${j} venue`,
    ],
    [
      `At 9 am on the day of the ${j}`,
      `The ${t}`,
      `The ${d} disappeared unexpectedly`,
      `I reported the fault to the ${g}`,
    ],
    [
      `an untouched request to ${a}`,
      `a ${c} currently underway`,
      `work halted by missing access to the ${r}`,
      `final ${d} delivered and accepted`,
    ],
    [
      `no record of which parts of the ${c} are complete`,
      `no instructions on how to resume the ${j}`,
      `no named owner for the ${d}`,
      `no link to the ${r}`,
    ],
    [
      `The ${t} should load`,
      `The ${t} displayed a blank page`,
      `The mobile version of the ${t}`,
      `Open the ${t}, then click Refresh`,
    ],
    [
      `the list of ${g} included in the change`,
      `the start time for the ${j}`,
      `confirming the ${t} works after the update`,
      `restoring the previous ${t} settings`,
    ],
    [
      `how long a request to the ${t} takes to return`,
      `the amount of data downloaded from the ${r} per second`,
      `packets never arriving during a remote ${m}`,
      `irregular packet arrival times on the ${m} call`,
    ],
    [
      `no description of what the ${g} must produce`,
      `no indication of who will read the ${d}`,
      `no delivery time for the ${d}`,
      `no agreed quality standard for the ${j}`,
    ],
    [
      `a total in the ${d} that differs from its source`,
      `a mandatory section missing from the ${d}`,
      `unexplained acronyms in the ${d}`,
      `two conflicting copies of the final ${d}`,
    ],
    [
      `linking local wired devices used by ${g}`,
      `routing traffic between the office and a remote subnet`,
      `providing Wi-Fi in the ${m} room`,
      `looking up the IP address of the ${t} by name`,
    ],
    [
      `implementing a new feature in the ${t}`,
      `writing a regression test for the ${t}`,
      `monitoring the live availability of the ${t}`,
      `guiding a caller through the ${t}`,
    ],
    [
      `interviewing ${g} about their needs`,
      `sketching a layout for the ${t}`,
      `coding the new ${t} interface`,
      `rolling out the approved version to ${g}`,
    ],
    [
      `a vague complaint about the ${t}`,
      `a customer upset about time lost during the ${j}`,
      `a caller asking when to expect news on the ${j}`,
      `a fix to the ${t} awaiting customer verification`,
    ],
    [
      `a persistent technical fault in the ${t}`,
      `a proposed expansion of the ${j} scope`,
      `an incorrect charge for the ${j}`,
      `a suspected leak from the ${r}`,
    ],
    [
      `all ${g} are affected`,
      `the team cannot ${a}`,
      `a deadline before the ${m} in ten minutes`,
      `a temporary approved way to ${a}`,
    ],
    [
      `The ${t} is unavailable`,
      `Staff cannot ${a}`,
      `Engineers are checking the ${t}`,
      `We will send an update after the ${m}`,
    ],
    [
      `The ${g} reported missing records`,
      `A broken connection caused the ${t} outage`,
      `We restored the ${r} from backup`,
      `The ${g} verified that the fix worked`,
    ],
  ];
}
export function scenarioBuilder(p, segment, lesson) {
  const [m, s] = segment.source;
  const cases = scenarios(p)[m * 5 + s];
  const labels = lesson.topics.map((t) => t.label);
  const clean = (v) => v.replace(/[.?!]+$/, "");
  const contexts = [
    p.meeting,
    p.project,
    p.check,
    p.tool,
    p.records,
    p.meeting,
    p.project,
    p.check,
  ];
  return function build(i, j, reverse = false) {
    const example = (k, n) => clean(lesson.topics[k].cases[n]);
    const topic = labels[i],
      context = contexts[j];
    const scenario = j === 0 ? cases[i] : example(i, j);
    const intro = p.role + " training. Consider this example";
    // Use distinct scenarios and labels for the two parts of a senior decision.
    const other = (i + 1 + (j % 3)) % 4;
    if (reverse) {
      const options = lesson.topics.map((_, k) => example(k, j));
      return {
        question:
          "For the " +
          context +
          ", which example best illustrates “" +
          topic +
          "”?",
        options,
        correct: i,
        topics: [topic],
      };
    }
    if (p.level === 0 || j % 4 === 3) {
      const lead =
        j === 0
          ? intro
          : "Your team is working on the " +
            context +
            ". Consider this example";
      return {
        question: lead + " — “" + scenario + "”. " + lesson.prompt,
        options: labels,
        correct: i,
        topics: [topic],
      };
    }
    if (p.level === 1 || j % 4 === 2) {
      // Reverse the decision: choose the application of a principle.
      const options = lesson.topics.map((_, k) =>
        j === 0 ? cases[k] : example(k, j),
      );
      return {
        question:
          "You are reviewing examples for the " +
          context +
          ". Which one belongs under “" +
          topic +
          "”?",
        options,
        correct: i,
        topics: [topic],
      };
    }
    const second =
      j === 0 ? example(other, 6) : j === 1 ? cases[other] : example(other, 2);
    // Every half appears in exactly two options, so the wording never reveals the answer.
    const remaining = [0, 1, 2, 3].filter((n) => n !== i && n !== other);
    if (randomInt(2)) remaining.reverse();
    const pairs = [
      [i, other],
      [remaining[0], other],
      [i, remaining[1]],
      remaining,
    ];
    return {
      question:
        "Your team flagged two items related to the " +
        context +
        ". (1) " +
        scenario +
        ". (2) " +
        second +
        ". Which pair correctly classifies both?",
      options: pairs.map(([x, y]) => labels[x] + " / " + labels[y]),
      correct: 0,
      topics: [topic, labels[other]],
    };
  };
}
