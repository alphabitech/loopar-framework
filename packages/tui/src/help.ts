/**
 * The keys of each section, for the `?` window. Everything the mouse does has
 * a key: a new button gets its line here too.
 */
import { state } from "./state.ts";
import { BACK } from "./term.ts";

type Keys = [key: string, what: string][];

const GENERAL: Keys = [
  ["Tab ⇧Tab", "next / previous section"],
  ["F5", "read everything again"],
  ["q", BACK ? `back to ${BACK}` : "quit (Ctrl+C: always)"],
];

const SECTIONS: Record<string, { title: string; keys: Keys }> = {
  server: {
    title: "SERVER",
    keys: [
      ["↑ ↓", "scroll the logs"],
      ["PgUp PgDn", "scroll a page"],
      ["End f", "follow the logs"],
      ["Home", "oldest line"],
      ["← →", "↑↓ on numbers / logs"],
      ["z", "expand the logs"],
      ["a", "core / all processes"],
      ["r", "restart the server"],
      ["i", "install the supervisor"],
      ["c", "start the server (down)"],
      ["n", "new tenant"],
    ],
  },
  tenants: {
    title: "TENANTS",
    keys: [
      ["← →", "tenants / its panel"],
      ["↑ ↓", "move, or scroll logs"],
      ["1 2", "backups / logs"],
      ["n", "new tenant"],
      ["o", "open in the browser"],
      ["s t", "start / stop"],
      ["p", "control plane"],
      ["a", "clear data"],
      ["e", "reset"],
      ["d", "destroy"],
      ["b", "back up"],
      ["Enter", "restore (in backups)"],
      ["⌫ Del", "delete the backup"],
      ["l L", "server / all logs"],
      ["r", "restart the server"],
      ["c", "start the server (down)"],
    ],
  },
  code: {
    title: "CODE",
    keys: [
      ["1 2 3 4", "build install check console"],
      ["b", "build a release"],
      ["m", "development / production"],
      ["v", "roll back"],
      ["i", "bun install"],
      ["c", "check the code"],
      ["x", "stop the task"],
      ["↑ ↓", "scroll (console: history)"],
      ["PgUp PgDn", "scroll a page"],
      ["End f", "follow the output"],
      ["Esc", "console: empty the line"],
    ],
  },
  tests: {
    title: "TESTS",
    keys: [
      ["← →", "list / results"],
      ["↑ ↓", "move, or scroll"],
      ["Space", "check the row"],
      ["Enter", "open a group, run a file"],
      ["r", "run the row"],
      ["p", "run the checked"],
      ["a", "run all"],
      ["c", "run the framework's"],
      ["o", "run the row's app"],
      ["u i", "unit / integration"],
      ["f", "run the failed again"],
      ["x", "stop"],
      ["Esc", "back to Tenants"],
    ],
  },
};

export function helpOf(view = state.view) {
  const s = SECTIONS[view] || SECTIONS.server;
  return { title: s.title, keys: [...s.keys, ...GENERAL] };
}
