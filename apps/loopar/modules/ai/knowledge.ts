/**
 * What the assistant knows of Loopar itself, for who uses it and who manages
 * the site: topics (core/document/assistant-actions.ts), told only when they
 * are asked about. How each screen of an app works it reads from the screen.
 */
import { loopar, PermissionManager, __ } from "loopar";
import type { AssistantAgent, AssistantTopic } from "loopar/core/document/assistant-actions";

const manages = () => ["User", "Role", "System Settings", "App Manager"].some((d) => !!loopar.getRef(d) && (PermissionManager.can(d, "list") || PermissionManager.can(d, "view")));

export const topics: AssistantTopic[] = [
  {
    name: "records", title: () => __("Adding records and importing"), actions: ["record", "import"], files: ["sheet"],
    when: "add one record of any kind (a customer, a product, a task) from what the user says, a photo or a PDF; or a whole list of them from an Excel or CSV file.",
  },
  {
    name: "desk", title: () => __("Using the desk"),
    when: "how to find, filter, sort, save a view, export, import, print, change or delete many at once; the views of a list (calendar, board, map, report); the user's own profile, password and language.",
    guide: `- Finding: the search of the top bar finds anything; the one at the top of a list looks in that list, and its filter button narrows it by any field. Clicking a column's title sorts; Shift+click adds another to the sort.
- Views of a list: list, grid, and, when it has what they need, calendar, board (by the steps of its workflow), map and tree. The report view groups and adds up, and can be downloaded as CSV.
- Saved views: a list with its filters, sort and view is saved with a name, for oneself or shared with everyone who can open that list. A saved view can be sent by email on a schedule to the addresses written in it: the table, and the whole of it as CSV.
- Many at once: select rows, and change a field of all of them, or delete them. Each one is checked as if it were edited in its form.
- Import: from the list, a CSV whose first row has the names of the columns; an empty file with them can be downloaded there. It can create, or create and update the ones whose Name exists. It says which rows have errors, and they can be downloaded.
- Print: from the record, with the formats there are for it, also as PDF. A list or a report prints from its own menu.
- The user's own: the profile, from their name at the top right: password, language of the desk and two-factor authentication.
- A button or an option the user doesn't see usually needs a permission: whoever manages the site gives it.`,
  },
  {
    name: "administration", title: () => __("Managing the site"), available: manages, entities: ["User", "Role", "Role Permission Manager", "System Settings", "Company", "Email Settings", "Email Account", "Backup Settings", "Workflow", "AI", "AI Agent", "AI Topic", "AI Model", "AI Provider"],
    when: "users, roles and permissions; the company's data and brand; email; backups; numbering; approval steps (workflow); printing formats; installing and updating apps; setting up this assistant, its agents and what it knows.",
    guide: `Look at how_it_works of the screen before giving steps. Where each thing is:
- People: [User](/desk/User/list). Leaving the password empty emails an invitation, and they choose their own.
- What each one can do: roles. A [Role](/desk/Role/list) can include others and have their permissions. [Role Permission Manager](/desk/Role Permission Manager/view) says what each role, or one user, can do with each kind of record: each action, on all the records or only on their own. To let somebody do something, give the permission to their role; denying it to one user alone is also done there.
- The company: [Company](/desk/Company/view): name, tax ID, address, logos and colors; it goes on documents and emails. [System Settings](/desk/System Settings/view): time zone, language, theme, files, sign-in rules.
- Email: [Email Settings](/desk/Email Settings/view) and [Email Account](/desk/Email Account/list); texts, in [Email Template](/desk/Email Template/list). What was sent, or failed, in [Email Queue](/desk/Email Queue/list).
- Backups: [Backups](/desk/Backups/view) and [Backup Settings](/desk/Backup Settings/view). One is made by itself before installing, updating or uninstalling an app.
- Numbering of documents: [Naming Series](/desk/Naming Series/list): the last number issued of each one.
- Steps and approvals of a kind of record: [Workflow](/desk/Workflow/list): its states, and for each button from which state to which, and what roles may press it.
- What is printed: Print Format Builder, and [Letterhead](/desk/Letterhead/list).
- Apps: [App Manager](/desk/App Manager/list): install, update and uninstall.
- This assistant: [AI](/desk/AI/update) says which model answers and how many questions each person has a day. [AI Agent](/desk/AI Agent/list): who answers, with what instructions, what it may do, for which roles and with which model. [AI Topic](/desk/AI Topic/list): what it should know of this business (policies, how things are done here), told only when it is needed. What is written there is sent to the AI provider: no passwords nor people's private data.`,
  },
];

export const agents: AssistantAgent[] = [
  { name: "assistant", title: () => __("Assistant"), description: () => __("Reports, how things are done, and what the apps can prepare.") },
  { name: "builder", kind: "build", title: () => __("Builder"), description: () => __("Creates and changes apps, entities, pages and code.") },
];
