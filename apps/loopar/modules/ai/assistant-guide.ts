/**
 * What the model is told of how Loopar is written, when it is going to write
 * code or a page. Short on purpose: the rest it reads from the site's own files.
 */
import { elementsDict } from "loopar/core/global/element-definition";
import { pageElements } from "./plan-spec.ts";

export const CODE_GUIDE = `Code of an entity in Loopar (TypeScript, not strict; every save checks syntax and types).
Read the files you change first (read_code), and one of a similar entity to follow its style. Write as little as the request needs. Prefer a field's formula to code for a computed value.
The names below (Night Shift, Guard Post, Shift Report and their fields) are made up to show the form: they are not in the site. Use only entities that find_entities or list_modules gave you.

FILES of "Night Shift" (folder night-shift/):
- night-shift.ts — the model: rules that must always hold, on the server.
- night-shift-controller.ts — actions the browser calls. Child entities have none.
- client/night-shift-form.tsx — the form in the browser. Child entities have none.
The definition (night-shift.def.ts) is not edited as code: fields change with the plan's entities.

MODEL. Keep the two \`declare\`/\`interface\` lines of the file. Its fields are properties of \`this\`. Hooks, all async and optional:
  async beforeSave() { }          // before validating and writing: set and check fields. this.__IS_NEW__ on a new record.
  async afterSave() { }           // written: update other records.
  async delete(options?) { await super.delete(options); }
  loopar.throw("Message for the user");                    // refuses: nothing is written
Rows of a table field: \`const rows = await this.rounds\` (array of plain objects). Number(this.total) || 0 for amounts.
Other records, on the server:
  const doc = await loopar.getDocument("Guard Post", name);  doc.phone = "1"; await doc.save();
  await (await loopar.newDocument("Shift Report", { title: "x" })).save();
  await loopar.db.getAll("Shift Report", ["name", "status"], { shift: this.name });
  await loopar.db.count("Shift Report", { shift: this.name });
  await loopar.db.getValue("Guard Post", "phone", name);
Import from "loopar": \`import { BaseDocument, loopar } from 'loopar';\`. Relative imports carry their extension. Class fields use \`declare\`. Types with \`import type\`.

CONTROLLER. \`async actionClose()\` answers POST/GET /desk/Night Shift/close?name=X. \`this.name\` is the record, \`this.body\` what was sent. What writes is listed in \`static postOnlyActions = ['close'];\`. Returns an object. Each action is a permission by itself.
  async actionClose() { const doc = await loopar.getDocument('Night Shift', this.name); doc.status = 'Closed'; await doc.save(); return { status: doc.status }; }

FORM. A function without props that returns <FormLayout/>, which draws the designed fields:
  import { useForm, useFormEvents, FormLayout } from '@loopar/form';
  import loopar from 'loopar';
  import { Check } from 'lucide-react';
  import type definition from '../night-shift.def.ts';

  export default function NightShiftForm() {
    const { getValue, setValue } = useForm<typeof definition>();   // getValue('field') renders again when it changes
    const name = getValue('name');
    useFormEvents({
      validate: (values) => values.end < values.start && { field: 'end', message: 'End before start' },   // or a text, or a list
      beforeSave: (values) => true,       // false cancels
      afterSave: (r) => { },
    });
    const close = (e?) => { e?.preventDefault?.(); loopar.confirm('Close it?', () => loopar.call('Night Shift', 'close', { query: { name }, success: () => loopar.refresh() })); };
    const actions: Record<string, any> = {};
    if (name) actions.close = { label: 'Close', icon: Check, onClick: close, primary: true };        // buttons of the header
    return <FormLayout actions={actions} status={{ label: String(getValue('status') ?? ''), color: 'green' }} />;
  }
Also: useFieldEvent('post', 'change', (e, ctrl) => …) from '@loopar/document'; loopar.notify('Done', 'success'); loopar.navigate('/desk/Shift Report/list'). Set a field from an effect or an event, never while rendering. A rule that matters goes in the model too: the form is only a help.
Status colors: gray, blue, amber, green, red.`;

export function pageGuide() {
  const texts = pageElements().map((name) => {
    const content = Object.keys(elementsDict[name]?.def?.content ?? {});
    const holds = elementIsDroppable(name);
    return `${name}${holds ? " (holds elements)" : ""}${content.length ? `: ${content.join(", ")}` : ""}`;
  });
  return `A page is a tree: { element, data, elements? }. On an edit, read_page first; send the whole page, keeping the "node" of every element that stays (it keeps its style) and leaving out what goes.
Structure: section > row (data.layout: percentages as text, "[50,50]", "[33,33,33]") > one col per percentage > content. A page starts with a section or a banner.
Texts: "title" main text of a block, "text" body, "label" text of a control, "description" secondary, "items" one entry per line, "value" Markdown. A heading: { text, level: "h1".."h6" }, one h1 per page. A link: { label, to: "/contact-us" (a page: its label in the website's menu, lowercase with dashes) or "https://…", variant: "primary" | "outline" }. A link fills its container: give it a narrow column. A feature_card may take icon (a Lucide name). No HTML.
Real texts for the business, in the language of the user's request; never Lorem ipsum nor invented prices, phones, addresses, reviews or figures: leave a clear placeholder such as [phone].
Elements and their texts:
${texts.join("\n")}`;
}
