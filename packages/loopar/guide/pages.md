# Website pages, dashboards and reports
> A page of the website or of the desk that isn't a record, figures on a dashboard, printing.

**A page** is `pages/<page>/`: its `.def.ts` has the elements (sections, headings, images, forms), written with the designer. Of the website when its link is in the app's menu; `/desk/<Page>/view` in the desk. If it needs data or code:
- `<page>-controller.ts`: `extends PageController`, with its actions like any other. `publicAction…` for visitors.
- `client/<page>-page.tsx`: a function that returns `<PageLayout>…</PageLayout>` (`@loopar/page`), and asks with `loopar.call('<Page>', '<action>')`.

Before writing one, see if an element does it: `collection` (records of an entity as cards, each with its page), `form` (writes a record of an entity from the website), `contact_form`, `booking`, `pricing_plan`.

- The website is kept in memory in production for visitors, and for all of them alike: what is of one person is asked from the browser, never drawn by the server.
- Titles and descriptions for search engines are in the page's `seo`.

**A dashboard** is `dashboards/<name>/`: `number_card`, `chart`, `quick_list`, `report_card`, `shortcut`, designed in the desk. Each one counts what the person who looks may see. A figure no element gives is a small action and a component.

**A report** almost never needs code: any list can be grouped and added up (its Report view), and a Data Report crosses entities. Write one only when neither can say it.

**Printing**: every record prints. Its paper is a Print Format (designed in the desk), or `client/<entity>-print.tsx` with `PrintLayout`, `PrintHeader` and `PrintStructure` of `@loopar/print`.
