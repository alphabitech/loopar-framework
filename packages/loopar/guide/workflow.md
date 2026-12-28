# States, approvals and submitting
> A record that goes through states (draft, approved, paid), who may move it, or that is locked once issued.

**A state with rules is a Workflow** (Desk › Workflow: states, transitions, roles), not a select that anybody changes. It gives the buttons, the board, who may do each one and the history. With one active, the state field changes only by a transition: a value sent by a form is ignored.

In code: `import { applyTransition } from 'loopar'; await applyTransition(doc, 'Approve', values, { system: true })`: `system` when it isn't the person who does it. Never `doc.status = 'Approved'`.

In the model:
- `async beforeTransition(transition, from)`: may refuse with `loopar.throw`; `transition.action`, `transition.to`.
- `async afterTransition(transition, from)`: what comes next. Its errors are only noted in the log.
- `static workflowMethods = ['sendIt']`: the methods a transition may run.

A simple state that only the code changes (Open → Closed, with one button) doesn't need a workflow: a select with `write_policy: "readonly"` and an action.

**What isn't touched once issued** (an invoice, a contract) is submittable: `is_submittable: 1`. Draft → Submitted (locked) → Cancelled; `amend` makes a new version. `await doc.submit()`, `doc.cancel()`, `doc.amend()`. Only the fields with `allow_on_submit: 1` change afterwards, and neither a submitted nor a cancelled one is deleted. Hooks: `beforeSubmit`, `afterSubmit`, `beforeCancel`, `afterCancel`. Entries it makes elsewhere (stock, accounting) are made in `afterSubmit` and reversed in `afterCancel`, not on every save.
