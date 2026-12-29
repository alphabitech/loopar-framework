/** The code editor, for `lazy()`: once its languages are here, so that no code is seen without its colors. */
export async function loadCodeEditor() {
  const [editor, { languages }] = await Promise.all([import("./code-editor.tsx"), import("./monaco.ts")]);
  await languages.catch(() => {});
  return editor;
}
