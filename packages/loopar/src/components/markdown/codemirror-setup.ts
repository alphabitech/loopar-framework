import { EditorView } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { basicLight } from "cm6-theme-basic-light";
import { languages } from "@codemirror/language-data";

/**
 * CodeMirror for the markdown editor: code blocks, the Markdown view and the
 * HTML dialog (basicSetup + basicLight, colored by codemirror-theme.css).
 */

/** The wrapper class that gives CodeMirror its theme (codemirror-theme.css). */
export const CM_SCOPE = "loopar-cm";

export const baseExtensions = () => [basicSetup, basicLight, EditorView.lineWrapping];

/** The languages offered for code blocks. */
export const codeBlockLanguages: Record<string, string> = {
  js: "JavaScript",
  jsx: "JavaScript (React)",
  ts: "TypeScript",
  tsx: "TypeScript (React)",
  css: "CSS",
  html: "HTML",
  json: "JSON",
  md: "Markdown",
  sql: "SQL",
  bash: "Bash",
  python: "Python",
  "": "Plain Text",
};

/** The language's highlighting, loaded on demand; none for plain text or an unknown one. */
export async function loadLanguage(language?: string) {
  if (!language) return [];
  const lang = language.toLowerCase();
  const data = languages.find((l) => l.name.toLowerCase() === lang || l.alias.includes(lang) || l.extensions.includes(lang));
  if (!data) return [];
  try {
    return [(await data.load()).extension];
  } catch {
    return [];
  }
}
