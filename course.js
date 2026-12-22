// Each row contains a decision, its teaching note and eight independent practice cases.
// Only the teaching notes go to the lesson player. The server selects and grades cases.
const syllabus = [
  [
    "Welcome to PalC Networks",
    "compass",
    [
      "Finding your way",
      "Which resource would help most?",
      "Company overview|PalC Networks designs and operates networks for data centres, AI platforms and cloud environments. The company overview introduces these services and the customers they support.|who our customers are;our main services;what the business does;our mission;which markets we serve;our company history;our product range;our long-term goals",
      "Team directory|Use the directory to find a person, a team or the right reporting line. Check ownership before sending a request.|who leads the design team;who manages your team;how to contact the finance lead;the name of your onboarding buddy;who runs support;which team owns billing;your project lead’s contact details;who covers for your manager",
      "Training dashboard|The dashboard shows your learning path. Return here to continue a lesson or check the seven-day deadline.|when your course is due;which lesson comes next;how to resume your course;which modules you passed;where to get your certificate;whether your training is complete;which assessment to retry;how many modules remain",
      "IT help desk|Contact IT when your work tools stop functioning. Describe the problem and include the error message without sharing private details.|a laptop that will not start;a broken headset;a failed work account login;a printer that keeps disconnecting;a frozen work app;a faulty keyboard;a failed software installation;a screen that keeps flickering",
    ],
    [
      "Who can help?",
      "Who should you contact first?",
      "Your manager|Discuss priorities, workload and expectations with the person responsible for your work. Explain what you need them to decide.|conflicting project deadlines;a change to your responsibilities;unclear performance goals;a workload you cannot finish;which project to prioritise;permission to change your assignment;an unclear project deadline;feedback on your performance",
      "People team|Ask the people team about employment records, benefits and official workplace procedures.|a name correction on your employment record;a benefits question;a missing payslip;a leave balance error;an employment letter;an address change in your personnel file;the holiday policy;how to update your emergency contact",
      "IT support|Ask IT for help with devices, accounts and software. Use the official help channel.|a broken laptop charger;a blocked work account;an app that crashes;a microphone fault;a forgotten work password;a failed system update;a network connection error;a damaged office monitor",
      "Onboarding buddy|Your buddy can explain everyday team habits and help you settle in. Formal decisions belong with the responsible team.|where teammates go for lunch;how colleagues introduce themselves;where to sit at lunch;how the team welcomes new joiners;what to bring to the team social;how to join the informal coffee chat;where the team keeps mugs;who usually hosts the welcome lunch",
    ],
  ],
  [
    "Workplace expectations",
    "messages-square",
    [
      "Clear communication",
      "What should you do next?",
      "Ask a focused question|If a request is vague, ask for the missing detail. For example, ask which date a report should cover before preparing it.|a request with no due date;an unexplained acronym;two possible meanings for a task;an unspecified file format;an unclear audience;an ambiguous timezone;a missing delivery address;an undefined success criterion",
      "Send a progress update|Tell stakeholders what changed, what remains and when you will check in again. Share risks early.|a milestone you just reached;a delay that affects tomorrow’s delivery;a stakeholder waiting for status;a completed first draft ready for review;a resolved blocker the team is tracking;a halfway check-in;a revised estimate your team needs;a scheduled end-of-day report",
      "Record the decision|After a group agrees on a change, write it down where everyone can find it. Include the owner and date.|a verbal agreement on scope;a newly agreed launch date;a final choice between proposals;a meeting vote on priorities;a confirmed change of owner;an approved design change;a verbal sign-off on a plan;a final decision on meeting times",
      "Move to a private channel|Personal feedback and sensitive conversations belong in a private setting with the appropriate people.|personal feedback in a public chat;a colleague’s health details in a group discussion;a private salary question in a team call;a personal dispute in a meeting;a confidential coaching request in an open room;a sensitive family issue in a group chat;individual performance feedback in a public forum;a personal concern raised in front of visitors",
    ],
    [
      "Respect at work",
      "Which response fits best?",
      "Give someone the floor|Invite a colleague to finish speaking. Leave time for people who have not had a chance to contribute.|a teammate cut off mid-sentence;a new joiner waiting to speak;a quiet participant raising a hand;a presenter repeatedly interrupted;a colleague unable to get a turn;a remote participant trying to speak;a speaker drowned out by others;a teammate asking to finish a thought",
      "Credit the contributor|Name the person who did the work when you share an idea, document or result.|a colleague’s idea attributed to you;a missing author on a report;someone else’s chart in your deck;a teammate’s solution you are sharing;a colleague’s research quoted without attribution;a joint result credited to you alone;a missing contributor in the project recap;a colleague’s design presented as yours",
      "Report through the designated channel|Use the official reporting process for serious misconduct. Keep your account factual and share it only with appropriate contacts.|repeated bullying;a threat of retaliation;targeted harassment;repeated discriminatory remarks;deliberate intimidation;a serious ethics violation;repeated abusive messages;a demand to falsify records",
      "Make the material accessible|Adjust the way you share information so everyone can take part. Offer captions, readable files or text alternatives.|a recording without captions;a chart relying only on colour;a document with unreadable contrast;an image missing a description;an inaccessible scanned handout;a training clip needing a transcript;tiny text on a shared screen;a file a screen reader cannot read",
    ],
  ],
  [
    "Security and data handling",
    "shield-check",
    [
      "Account and message safety",
      "What is the safest response?",
      "Report a suspicious message|Unexpected requests for money, passwords or codes can be attempts to trick you. Use the approved reporting channel without following links.|an email asking for a login code;a fake invoice link;a text requesting your work password;a prize link from an unknown sender;a suspicious payroll attachment;a gift card request from an unfamiliar address;a message linking to a lookalike login page;an unexpected QR code asking for credentials",
      "Lock your screen|Lock your workstation whenever you leave it, even for a moment. This protects open documents and signed-in accounts.|leaving your desk for lunch;stepping out to take a call;going to the printer;walking away to refill water;leaving for a meeting without your laptop;stepping away from a shared workstation;leaving your computer to greet a visitor;taking a break away from your desk",
      "Use the account recovery process|Recover access through the official sign-in service or help desk. Never borrow a colleague’s account.|a forgotten password;an expired password;a lost sign-in device;a locked account after typing errors;a replaced authentication phone;an unavailable recovery method;a broken authentication token;a failed password reset",
      "Enable multi-factor authentication|Add a second proof of identity when setting up an account. Follow the official setup instructions.|a new account offering a second sign-in factor;an account protected only by a password;a setup wizard offering an authenticator app;a prompt in account settings to add a second factor;a new service offering two-step sign-in;a security review flagging single-factor access;a request from IT to register a second factor;an onboarding step to set up two-step verification",
    ],
    [
      "Sharing files safely",
      "What is the best next step?",
      "Confirm the recipient|Double-check who needs the file before sending. Similar names and outdated distribution lists can cause mistakes.|two contacts with the same name;an unfamiliar recipient before sending;a mailing list with unknown members;a possible typo in the destination address;a new contact whose identity is unclear;an outdated distribution list;an ambiguous recipient nickname;a suggested address that looks wrong",
      "Limit access to what is needed|Give people the least access required for their task. A reviewer who only needs to read a document can use view access.|a reader with edit rights;a public link for an internal draft;a temporary reviewer with permanent access;a former collaborator still able to edit;a guest with folder-wide access for one file;a viewer with administrator rights;a project file open to the entire company;a contractor with access beyond the assignment",
      "Remove unnecessary data|Share only the information needed. Check hidden columns, comments and extra pages before you send.|extra personal phone numbers in a report;unneeded salary details in a draft;private notes in a customer copy;unused address columns;unrelated account numbers in a screenshot;extra names in a sample dataset;personal comments in a public document;unneeded customer details in a chart",
      "Report the exposure promptly|If information has already reached the wrong person, follow the incident process promptly. Explain what happened and when.|a file already sent to the wrong client;a confidential attachment already posted publicly;a customer record exposed yesterday;a private link already shared outside the team;a document already downloaded by an unintended guest;a lost drive containing customer data;a report accidentally emailed to everyone;a private screenshot already visible to outsiders",
    ],
  ],

  [
    "Tools and daily workflow",
    "list-checks",
    [
      "Managing tasks",
      "Which task status fits?",
      "To do|A task starts here when the work has not begun and nobody needs to clear a blocker.|a new task waiting to start;a scheduled task for next week;an untouched request;a future assignment;a new backlog item;a planned review that has not begun;a queued improvement;a newly assigned checklist",
      "In progress|Move work here when someone is actively doing it. Keep the task updated as the work changes.|a report currently being drafted;an ongoing review;an analysis halfway through;a file being edited;a task you just started;an investigation underway;a presentation being prepared;a checklist partly completed and underway",
      "Blocked|If work cannot move forward, name the obstacle and who can help clear it.|work halted by missing access;a task stuck without an approval;a required file you cannot obtain;a system outage preventing progress;a dependency stopping all work;a missing licence that prevents work;an unavailable device needed to finish;a decision that must arrive before work resumes",
      "Done|Mark work complete after it meets the agreed requirements and any necessary review is complete.|a final report accepted by its owner;a resolved request confirmed by the user;an approved and delivered presentation;a finished checklist signed off by the lead;a completed and verified update;a final document accepted by the client;a fully reviewed and closed case;a delivered task meeting every requirement",
    ],
    [
      "Handing over work",
      "What should you add to the handover?",
      "Current status|Explain what you have already finished and where work stopped. This prevents the next person from repeating it.|no record of work completed;an unclear stopping point;no summary of progress;missing results from yesterday;no indication of what was checked;an outdated progress summary;no record of completed steps;no indication of which stage is finished",
      "Next action|Write down the first concrete step the next person should take. Include any dependency they need to resolve.|no instruction for what to do next;an undefined follow-up step;no plan for tomorrow’s first task;no stated action after approval;no instructions for resuming work;a missing follow-up task;an unclear first step for the next shift;no plan for handling a pending reply",
      "Responsible person|Name the person taking over and confirm that they accept responsibility.|no named owner;two people assuming the other will act;no assigned reviewer;a missing contact responsible for follow-up;an unassigned approval task;no responsible shift lead;an unnamed decision maker;unclear responsibility for delivery",
      "Source link|Point to the working file or task record so the next person can use the latest version.|a missing document location;no link to the project folder;a broken reference to the working file;no way to find the task record;an absent link to the latest draft;no path to the shared notes;a missing reference to the case file;no location for the signed copy",
    ],
  ],
  [
    "Role-specific foundations",
    "briefcase-business",
    [
      "Understanding your brief",
      "What is missing from the brief?",
      "Deliverable|Agree on what you will produce. A short written summary and a live demonstration require different preparation.|no description of the output;uncertainty about whether to make a report or demo;no expected file type;an unspecified final product;no list of items to deliver;no required output format;uncertainty about what to build;no definition of the requested result",
      "Audience|Find out who will use the work so you can choose suitable examples and language.|no intended reader;an unknown group of users;no indication of who will view the demo;uncertainty about who will read the summary;an unspecified target group;no named end user;no details about the intended viewers;no description of who needs the result",
      "Deadline|Confirm when the result is due, including the time zone for teams in different locations.|no due date;a missing delivery time;an unspecified time zone for submission;no handover date;no timeline for completion;an unclear submission window;two conflicting delivery dates;an unspecified cut-off time",
      "Acceptance criteria|Ask what the reviewer will check. Record measurable conditions that show the work meets the request.|no quality checks;an undefined standard of success;missing review requirements;no way to tell if the work is good enough;no agreed accuracy target;an unclear approval standard;no required checks before sign-off;an unspecified tolerance for errors",
    ],
    [
      "Reviewing your work",
      "Which check is most relevant?",
      "Accuracy|Compare details with the original source. Recheck figures, dates and names before sharing the result.|a total that differs from the source;a misspelled client name;two conflicting dates;an incorrect calculation;a number copied incorrectly;an inconsistent unit of measure;a mismatched reference number;a claim that contradicts the source",
      "Completeness|Compare your work with the brief. Make sure every required part is present.|a missing required section;an absent attachment;an unanswered part of the request;a skipped checklist item;a missing appendix;an omitted requirement;an incomplete table;a missing signature page",
      "Readability|Use familiar language and clear headings. Explain technical terms when the audience may be unfamiliar with them.|unexplained jargon;an overly long sentence;unclear headings;a dense paragraph;unfamiliar abbreviations;ambiguous wording;confusing instructions;a hard-to-follow sequence",
      "Version control|Check that everyone is reviewing the same current file. Keep older copies clearly identified.|two conflicting final copies;an outdated draft in circulation;a stale link to an older draft;unclear revision history;an old copy marked final;edits made to a superseded file;duplicate drafts with no dates;an obsolete copy in the review folder",
    ],
  ],
  [
    "Customer and team scenarios",
    "users",
    [
      "Working with customers",
      "How should you respond?",
      "Clarify the problem|Ask for the missing facts. Focus on what happened, what the customer expected and when it started.|a vague report that something is broken;a complaint without examples;a missing description of the error;an unclear request for help;an unspecified affected product;a problem without steps to reproduce it;a report with no expected outcome;an issue with no known start time",
      "Acknowledge the impact|Recognise the inconvenience before discussing next steps. Be specific about how the situation affected the person.|a customer frustrated about lost time;a client upset after repeated delays;a user feeling ignored;a customer expressing disappointment;a client describing disruption to their day;a user distressed by a missed appointment;a customer angry about repeated calls;a client worried about disruption",
      "Agree on the next update|Give a realistic time for the next communication when a resolution time is uncertain.|a customer asking when they will hear back;an unresolved issue needing a check-in;a request for a progress schedule;a client asking for the next call time;a promised follow-up without a date;a request for regular updates;a customer asking when to expect more news;a pending case needing a communication plan",
      "Confirm resolution|Check with the customer that the fix worked before closing a case.|a fix just delivered;a replacement just installed;a corrected file just sent;a change awaiting user confirmation;a restored service awaiting customer feedback;a solution ready for the user to verify;a repair just completed;a workaround awaiting customer confirmation",
    ],
    [
      "Escalation and follow-up",
      "Where should the request go?",
      "Technical specialist|When a problem requires specialist tools or expertise, include symptoms and what you have tried.|an application error beyond your expertise;a recurring system crash;a technical fault after routine checks;a hardware issue requiring a technician;a service error needing engineering help;a persistent syncing fault;a software issue requiring specialist diagnosis;a broken integration needing technical review",
      "Project lead|Bring competing priorities and changes to the agreed scope to the person who owns the project.|a proposed change in project scope;a request to move the launch date;two teams competing for the same project resource;a new feature outside the plan;a conflict between project milestones;a proposal to change project priorities;a change to the delivery schedule;a dispute about project responsibilities",
      "Billing team|Route invoice and payment questions to the people responsible for financial records.|a duplicate charge;a missing invoice;an incorrect invoice amount;a disputed fee;a request for a payment receipt;an unmatched payment;a billing address correction;a question about an invoice number",
      "Security team|Report suspected exposure or unauthorised activity through the designated security process.|a suspected data leak;an unknown sign-in alert;a stolen work laptop;a suspicious login request;an exposed private record;an unexpected change in account permissions;a lost company access badge;an unauthorised download",
    ],
  ],
];
export const roles = {
  "Software engineering": ["a bug report", "a release review"],
  "Network operations": ["a connectivity ticket", "a network change review"],
  "Customer support": ["a customer request", "a customer escalation"],
  "Human resources": ["a new hire checklist", "an onboarding review"],
  Sales: ["a product enquiry", "a proposal review"],
};
import { additions } from "./topics.js";
import { reading } from "./lessons.js";
export const modules = syllabus.map(([title, icon, ...parts], index) => ({
  title,
  icon,
  lessons: [...parts, ...additions[index]].map(
    ([name, prompt, ...rows], segment) => ({
      name,
      direct: segment >= parts.length,
      prompt,
      roleNotes: reading[index][segment].roles,
      topics: rows.map((row, i) => {
        const [label, body, list] = row.split("|");
        return {
          label,
          body,
          detail: reading[index][segment].topics[i],
          cases: list.split(";"),
        };
      }),
    }),
  ),
}));
export const outline = modules.map(({ title, icon, lessons }) => ({
  title,
  icon,
  lessons: lessons.map(({ name, topics }) => ({
    name,
    topics: topics.map(({ label, body }) => ({ label, body })),
  })),
}));
