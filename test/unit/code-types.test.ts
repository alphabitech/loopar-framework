/**
 * The types sent to the designer's code editor
 * (packages/loopar/core/document/code-types.ts), over the framework's own sources.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { codeTypes, projectOf } from "loopar/core/document/code-types";

const root = process.cwd();
const FILE = "apps/loopar/modules/auth/entities/user/client/user-form.tsx";
const types = (content: string, known = {}) => codeTypes(root, FILE, content, { known });
const paths = (r: ReturnType<typeof types>) => r.files.map((f) => f.path);

test("the framework's modules and a package resolve to the files they are", () => {
  const { modules, files } = types(`import { useForm } from '@loopar/form';\nimport { Store } from 'lucide-react';\nimport type definition from '../user.def.ts';`);
  assert.equal(modules["@loopar/form"], "packages/loopar/src/document/form/index.ts");
  assert.match(modules["lucide-react"], /^node_modules\/lucide-react\/.*\.d\.[mc]?ts$/);
  assert.match(modules["react/jsx-runtime"], /jsx-runtime/);
  const sent = files.map((f) => f.path);
  for (const file of ["apps/loopar/modules/auth/entities/user/user.def.ts", "packages/loopar/types/globals.d.ts", ...Object.values(modules)]) {
    assert.ok(sent.includes(file), file);
  }
});

test("what a component's props are built from is sent; what only its insides use is not", () => {
  const sent = paths(types("import { Button } from '@cn/components/ui/button';\nimport { useForm } from '@loopar/form';"));
  assert.ok(sent.some((f) => f.includes("class-variance-authority")), "Button takes its `variant` from it");
  assert.ok(!sent.some((f) => f.includes("node_modules/date-fns/")));
  // …unless the app's own code asks for it.
  assert.ok(paths(types("import { format } from 'date-fns';")).some((f) => f.includes("node_modules/date-fns/")));
});

test("a file the editor has is sent again only when it changed", () => {
  const content = "import { useForm } from '@loopar/form';";
  const first = types(content);
  const known = Object.fromEntries(first.files.map((f) => [f.path, f.hash]));
  assert.deepEqual(types(content, known).files, []);
  const [file] = first.files;
  assert.deepEqual(paths(types(content, { ...known, [file.path]: "old" })), [file.path]);
});

test("only code of the project is read", () => {
  const up = "../".repeat(12);
  const { files } = types([
    `import a from '${up}etc/passwd';`,
    "import b from '../../../../../../../package.json';",
    "import c from '../../../../../../../config/core.json';",
    "import d from '../../../../../../../vite.config.ts';",
    "import e from 'no-such-package';",
  ].join("\n"));
  for (const f of files) {
    assert.match(f.path, /^(apps|packages|app|node_modules)\/.*\.(ts|tsx|mts|cts)$|^node-globals\.d\.ts$/);
    if (f.path !== "node-globals.d.ts") assert.ok(fs.existsSync(path.join(root, f.path)));
  }
});

test("server code is another project: `loopar` is the server's, with Node's and Bun's globals", () => {
  const file = "apps/loopar/modules/auth/entities/user/user.ts";
  const { modules, files } = codeTypes(root, file, "import { BaseDocument } from 'loopar';\nimport { createHash } from 'node:crypto';", { project: "server" });
  assert.equal(modules.loopar, "packages/loopar/index.ts");
  const sent = files.map((f) => f.path);
  for (const path of ["packages/loopar/types/definitions.d.ts", "node_modules/@types/node/index.d.ts", "node_modules/@types/node/crypto.d.ts", "node_modules/bun-types/index.d.ts"]) {
    assert.ok(sent.includes(path), path);
  }
  assert.ok(!sent.includes("node-globals.d.ts") && !sent.includes("packages/loopar/src/client.d.ts"));
});

test("the model of an entity the server names is sent, and only of those", () => {
  const file = "apps/loopar/modules/auth/service.ts";
  const sent = (content: string) => codeTypes(root, file, content, { project: "server" }).files.map((f) => f.path);
  const model = "apps/loopar/modules/auth/entities/user/user.ts";
  assert.ok(sent("export const one = () => loopar.getDocument('User');").includes(model));
  assert.ok(!sent("// The User is asked.\nexport const one = 1;").includes(model));
});

test("a package written in JavaScript is declared; one that isn't there is not", () => {
  const { files } = codeTypes(root, "apps/loopar/modules/auth/service.ts", "import jwt from 'jsonwebtoken';\nimport no from 'no-such-package';", { project: "server" });
  const made = files.filter((f) => f.path.startsWith("without-types/"));
  assert.deepEqual(made.map((f) => [f.path, f.content]), [["without-types/jsonwebtoken.d.ts", 'declare module "jsonwebtoken";\n']]);
});

test("each file is of the project that checks it", () => {
  for (const file of ["apps/a/modules/b/entities/c/client/c-form.tsx", "apps/a/modules/b/totals-bar.tsx", "apps/a/elements/plans.ts", "packages/loopar/services/icon-manager/icon-manager.ts", "app/entry-client.tsx"]) assert.equal(projectOf(file), "client", file);
  for (const file of ["apps/a/modules/b/service.ts", "apps/a/modules/b/entities/c/c.ts", "packages/loopar/core/loopar.ts"]) assert.equal(projectOf(file), "server", file);
});
