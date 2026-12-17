import { createRouter } from "@@tools/router/router";
import { readNavTrace } from "@@tools/router/nav-trace";
import * as dateUtils from "@global/date-utils";
import * as Helpers from "@global/helper";
import scriptManager from "@@tools/script-manager";
import { elementsDict, AIPrompt, AIStructureSchema, sanitizeAIStructure } from "@global/element-definition";
import Emitter from '@services/emitter/emitter';
import { versionWatch } from "@@tools/version/version-watch";
import animation from "./loopar/animation.ts";
import { __, currentLanguage } from "@global/i18n";
import { ClientDatabase } from "./loopar/ClientDatabase.ts";

/** Rendered JSX (a DOM node, a list of them or a lazy child), not an options object. */
const isRendered = (value: unknown) =>
  (typeof Node !== "undefined" && value instanceof Node) || Array.isArray(value) || typeof value === "function";

const ALERT_TYPES = ["info", "success", "warning", "error"];
const ALERT_TITLES = { info: "Information", success: "Done", warning: "Warning", error: "Error" };
export { useRealtime } from "./loopar/useRealtime.ts";

let promptSeq = 0;

class Loopar {
  // Set in the constructor.
  declare utils: typeof Helpers;
  declare cookie: typeof Helpers.cookie;
  declare dateUtils: typeof dateUtils;
  declare db: ClientDatabase;
  declare animation: typeof animation;

  scriptManager = scriptManager;
  currentPageName = "";
  sidebarOption = "preview";
  Components = {};
  #loadedMeta = {};
  generatedColors = {};

  /** The router instance — reachable directly as `loopar.router`. */
  router = createRouter();

  constructor() {
    this.utils = Helpers;
    this.cookie = Helpers.cookie;
    this.dateUtils = dateUtils;
    this.db = new ClientDatabase(this);
    this.animation = animation;

    // UI adapter: the router is UI-agnostic; Loopar plugs its own effects.
    this.router.bindUI({
      freeze: (state?) => this.freeze(state),
      notify: (payload?) => this.notify(payload),
      refresh: () => this.refresh(),
      error: (err?) => this.throw(err),
      build: (id?) => versionWatch.observe(id),
    });
  }

  call(Document?, action?, options?): Promise<any> { return this.router.call(Document, action, options); }
  fetchDocument(path?, options?) { return this.router.fetchDocument(path, options); }
  navigate(to?, options?) { return this.router.navigate(to, options); }
  get workspace() { return this.router.workspace; }
  get user() { return this.router.user; }
  isLoggedIn() { return this.router.isLoggedIn(); }

  /** Port pass-throughs for <RouterBridge/> and <WorkspaceProvider/>. */
  _bindRouter(binding?) { this.router._bindRouter(binding); }
  _unbindRouter() { this.router._unbindRouter(); }
  _bindWorkspace(workspace?) { this.router._bindWorkspace(workspace); }
  _bindSession(user?) { this.router._bindSession(user); }

  dialog(dialog?, callback?) {
    if (typeof dialog.title === "string") dialog.title = __(dialog.title);
    if (typeof dialog.content === "string") dialog.content = __(dialog.content);
    if (typeof dialog.message === "string") dialog.message = __(dialog.message);
    const content = dialog.content || dialog.message;
    dialog.id ??= typeof content === "string" ? dialog.content : dialog.title;
    dialog.open = dialog.open !== false;
    dialog.ok ??= callback;
    this.emit('dialog', dialog);
  }

  /**
   * Asks for a value, or several with `fields` (a small form) — see Prompt in
   * components/dialog. Each call gets its own dialog, so a prompt opened from
   * another prompt's OK is not closed with it.
   */
  prompt(dialog?) {
    dialog.id ??= `prompt-${++promptSeq}`;
    dialog.open = true;
    dialog.type = "prompt";
    dialog.content = null
    this.emit('dialog', dialog);
  }

  confirm(message?, callback?, onCancel?) {
    let settled = false;
    const settle = (fn?) => (...args) => {
      if (settled) return;
      settled = true;
      fn?.(...args);
    };

    const ok = settle(callback);
    const cancel = settle(onCancel);

    this.emit('dialog', {
      icon: null,
      type: "confirm",
      title: __("Confirm"),
      content: typeof message === "string" ? __(message) : message,
      ok,
      cancel,
      onClose: () => setTimeout(cancel, 0),
      ...(typeof message == 'object' ? message : {})
    });
  }

  /**
   * An informative message with a single OK button.
   *   loopar.alert("Saved");                                 // info
   *   loopar.alert("Done", () => next());                    // ok callback
   *   loopar.alert("Disk is full", { type: "error" });       // info | success | warning | error
   *   loopar.alert({ title, content, type, ok, size });      // full form
   */
  alert(message?, options?) {
    const opts = typeof options === "function" ? { ok: options } : { ...(options || {}) };
    const dialog = typeof message === "object" && message !== null && !isRendered(message)
      ? { ...message, ...opts }
      : { content: message, ...opts };

    const type = ALERT_TYPES.includes(dialog.type) ? dialog.type : "info";
    let done = false;
    const ok = () => {
      if (done) return;
      done = true;
      dialog.ok?.();
    };

    this.dialog({
      ...dialog,
      type,
      title: dialog.title ?? ALERT_TITLES[type],
      ok,
      onClose: () => setTimeout(ok, 0),
    });
  }

  closeDialog(id?) {
    this.handleOpenCloseDialog(id, false);
  }

  handleOpenCloseDialog(id?, open?) {
    this.emit('handle-open-close-dialog', id, open);
  }

  throw(error?, m?, throwError = true) {
    this.emit('freeze', false);

    let normalized;
    if (typeof error === "object" && error !== null) {
      normalized = error;
    } else if (typeof m === "string") {
      normalized = { title: error, message: m };
    } else {
      normalized = { title: "Error", message: error };
    }

    const { type = "error" } = normalized;
    const title = __(normalized.title || "Error");
    const message = __(normalized.message);

    this.emit('dialog', {
      ...normalized,
      type,
      title,
      message,
    });

    if (throwError) {
      throw new Error(message);
    } else {
      console.error("LOOPAR: uncaughtException", message);
    }
  }

  notify(...args) {
    const { message, type = "success", title } = loopar.utils.args(["message", "type", "title"], args);
    // Default title follows the type — a hardcoded "success" mislabeled error toasts.
    const resolvedTitle = __(title || (type.charAt(0).toUpperCase() + type.slice(1)));
    this.emit('notify', { message: __(message), type, title: resolvedTitle });
  }

  emit(event?, ...args) {
    Emitter.emit(event, ...args);
  }

  bgColor(name?, alpha = 0.8) {
    name ??= "Loopar"
    function hashCode(str?) {
      let hash = 0;
      for (let i = 0; i < str.length; i++) {
        hash = (hash << 5) - hash + str.charCodeAt(i);
        hash |= 0;
      }
      return hash;
    }

    function stringToColor(str?) {
      const hash = hashCode(str);
      let color = "#";

      for (let i = 0; i < 3; i++) {
        const value = (hash >> (i * 8)) & 0xff;
        color += ("00" + value.toString(16)).substr(-2);
      }

      return color;
    }

    const getColorForWord = (word?) => {
      if (!this.generatedColors[word]) {
        this.generatedColors[word] = stringToColor(word);
      }
      return this.generatedColors[word];
    };

    function mixColors(colors?) {
      let avgRed = 0,
        avgGreen = 0,
        avgBlue = 0;

      colors.forEach((color) => {
        avgRed += parseInt(color.slice(1, 3), 16);
        avgGreen += parseInt(color.slice(3, 5), 16);
        avgBlue += parseInt(color.slice(5, 7), 16);
      });

      avgRed = Math.round(avgRed / colors.length);
      avgGreen = Math.round(avgGreen / colors.length);
      avgBlue = Math.round(avgBlue / colors.length);

      const minColorValue = 50;
      const maxColorValue = 205;

      avgRed = Math.min(Math.max(avgRed, minColorValue), maxColorValue);
      avgGreen = Math.min(Math.max(avgGreen, minColorValue), maxColorValue);
      avgBlue = Math.min(Math.max(avgBlue, minColorValue), maxColorValue);

      return `rgba(${avgRed}, ${avgGreen}, ${avgBlue}, ${alpha})`;
    }
    const words = name.split(/\s+/);
    const colors = words.map(getColorForWord);
    return mixColors(colors);
  }

  reload() {
    this.#loadedMeta = {};
    this.emit('refresh', { force: true });
  }

  /** Re-fetch the active document. `{ freeze: false }`: in the background, no loading overlay. */
  refresh({ freeze }: Record<string, any> = {}) {
    this.emit('refresh', freeze === false ? { freeze: false } : undefined);
  }

  /**
   * Debug: last navigations / redirects / document swaps with their call
   * site. Run `loopar.navTrace()` in the console right after an unexpected
   * redirect (before reloading) and share the table.
   */
  navTrace() {
    const trace = readNavTrace();
    console.table(trace.map(({ stack, ...row }: Record<string, any>) => row));
    return trace;
  }

  freeze(freeze = true) {
    Emitter.emit('freeze', freeze);
  }

  async getMeta(Document?, action?, query: Record<string, any> = {}) {
    if (!this.#loadedMeta[Document + action]) {
      const loadMeta = async () => {
        return new Promise<void>((resolve) => {
          this.call(Document, action, {
            query,
            success: (data?) => {
              this.#loadedMeta[Document + action] = data;
              resolve();
            },
          });
        });
      };

      await loadMeta();
    }

    return this.#loadedMeta[Document + action];
  }

  require(src?, callback?, options = { async: true }) {
    const loadScript = (currentSrc?, currentCallback?, currentOptions?) =>
      this.scriptManager.loadScript(currentSrc, currentCallback, currentOptions);

    if (Array.isArray(src)) {
      return Promise.all(src.map((s) => loadScript(s, callback, options)));
    } else {
      return loadScript(src, callback, options);
    }
  }

  /** Translates `text` into the page's language (see core/global/i18n.ts). */
  __(text?, args?) {
    return __(text, args);
  }

  /** Language the page renders in ("en", "es", …). */
  get language() {
    return currentLanguage();
  }

  includeCSS(src?, callback?) {
    return this.scriptManager.loadStylesheet(src, { callback });
  }
}

const loopar = new Loopar();
export default loopar;
export { loopar, elementsDict, AIPrompt, AIStructureSchema, sanitizeAIStructure, __ };
