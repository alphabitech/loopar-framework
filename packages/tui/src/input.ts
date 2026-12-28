/**
 * Keyboard, mouse and pasted text (decoded by keys.ts) → state changes.
 * Mouse uses SGR reporting (ESC [ < b ; x ; y M/m), enabled by term.ts.
 */
import { createDecoder } from "./keys.ts";
import { quit } from "./term.ts";
import { workingModal, hideWorking, allowedWhileWorking } from "./working.ts";
import { closeNotice } from "./notice.ts";
import { state, findButton } from "./state.ts";
import { render } from "./screen.ts";
import { run, submitModal } from "./actions.ts";
import { advanceWizard } from "./wizard.ts";
import { closeLogs } from "./logs.ts";
import {
  openTests, closeTests, runAll, runCore, runOwner, runUnit, runIntegration, runSelection, runFailed,
  stopRun, moveCursor, togglePick, scrollDetail, treeRows, runRow, activateRow, toggleOpen,
} from "./tests.ts";
import { reloadBackups, moveBackup, backupNow, restoreSelected, deleteSelected } from "./backups.ts";
import {
  openCode, setCodePane, scrollCode, consoleKey, requestBuild, requestInstall, requestCheck, requestStop,
  codeState, TASK_KEYS,
} from "./code.ts";
import {
  openServer, closeServer, refreshServer,
  showServerLogs, togglePaneMax, togglePaneScope, scrollPane,
  focusServer, scrollNumbers,
} from "./health.ts";

const DOUBLE_CLICK_MS = 400;
let lastClick = { row: -1, t: 0 };

const TAB_ORDER = ["server", "tenants", "code", "tests"];

/** Tab / Shift+Tab: move through the header tabs in order (wraps around). */
function cycleTab(dir) {
  const cur = Math.max(0, TAB_ORDER.indexOf(state.view));
  for (let step = 1; step < TAB_ORDER.length; step++) {
    const next = TAB_ORDER[(cur + dir * step + TAB_ORDER.length * step) % TAB_ORDER.length];
    handleTabClick(`tab-${next}`);
    return render();
  }
}

function handleTabClick(action) {
  // A status message belongs to the section that wrote it.
  if (/^tab-/.test(action) && action !== `tab-${state.view}`) { state.message = ""; state.messageKind = "info"; }
  if (action === "tab-code") {
    if (state.view === "server") closeServer();
    if (state.view === "tests") closeTests();
    if (state.logs?.embedded) closeLogs();
    if (state.view !== "code") openCode();
    return true;
  }
  if (action === "tab-tenants") {
    if (state.view === "server") closeServer();
    if (state.view === "tests") closeTests();
    state.view = "tenants";
    render();
    return true;
  }
  if (action === "tab-server") {
    if (state.logs?.embedded) closeLogs();
    if (state.view !== "server") openServer();
    return true;
  }
  if (action === "tab-tests") {
    if (state.view === "server") closeServer();
    if (state.logs?.embedded) closeLogs();
    if (state.view !== "tests") openTests();
    return true;
  }
  return false;
}

/** Tenants panel body: "backups" | "logs" (render opens the tenant's log stream). */
function setPanelTab(tab) {
  state.panelTab = tab;
  state.focus = "panel";
  if (tab !== "logs" && state.logs?.embedded) closeLogs();
  return render();
}

/** Scroll the panel's log lines; going up pauses following, End resumes it. */
function scrollPanelLogs(delta) {
  const L = state.logs;
  if (!L?.embedded) return;
  if (delta === Infinity) { L.follow = true; return render(); }
  if (delta < 0) L.follow = false;
  L.scroll = Math.max(0, (L.scroll || 0) + delta); // render clamps and resumes at the bottom
  return render();
}

const GLOBAL_ACTIONS = new Set(["restart", "mode", "supervisor", "new", "quit"]);

const BACKUP_BUTTONS = {
  "backups-new": backupNow,
  "backups-restore": restoreSelected,
  "backups-delete": deleteSelected,
  "backups-reload": reloadBackups,
};

const SERVER_BUTTONS = {
  "server-logs": () => showServerLogs(false),
  "pane-logs": () => {},
  "pane-follow": () => scrollPane(Infinity),
  "pane-max": togglePaneMax,
  "pane-scope": togglePaneScope,
  rollback: () => run("rollback"),
};

const CODE_BUTTONS = {
  "code-build": requestBuild,
  "code-install": requestInstall,
  "code-check": requestCheck,
  "code-stop": requestStop,
  "code-follow": () => scrollCode(Infinity),
  ...Object.fromEntries(TASK_KEYS.map((k) => [`code-pane-${k}`, () => setCodePane(k)])),
};

const TEST_BUTTONS = {
  "tests-all": runAll,
  "tests-unit": runUnit,
  "tests-integration": runIntegration,
  "tests-selected": runSelection,
  "tests-failed": runFailed,
  "tests-stop": stopRun,
};

/** Which buttons may be pressed right now (modal modes narrow it down). */
function buttonLive(btn) {
  if (workingModal()) return false;
  if (state.notice) return btn.action === "notice-ok";
  if (state.help) return false; // any click closes it (handleMouse)
  if (state.working && !allowedWhileWorking(btn.action)) return false;
  if (state.mode === "confirm") return btn.action === "confirm-yes" || btn.action === "confirm-no";
  if (state.mode === "create" || state.mode === "destroy") return btn.action === "modal-submit" || btn.action === "modal-cancel";
  if (state.mode !== "list") return false;
  if (btn.disabled) return false; // drawn dimmed (e.g. Start on a tenant that is on)
  if (state.busy && btn.action.startsWith("backups-")) return false;
  return true;
}

/** Run a button/tab after a completed click (press + release on it). */
function activateButton(btn) {
  if (btn.action === "notice-ok") { closeNotice(); return render(); }
  if (state.mode === "confirm") {
    const c = state.confirm;
    state.mode = "list"; state.confirm = null;
    if (btn.action === "confirm-yes") return c?.onYes?.();
    return c?.onNo ? c.onNo() : render();
  }
  if (btn.action === "modal-submit") return state.mode === "create" ? advanceWizard() : submitModal();
  if (btn.action === "modal-cancel") {
    state.mode = "list"; state.input = ""; state.wizard = null; state.danger = null;
    state.message = "cancelled"; state.messageKind = "info";
    return render();
  }
  if (btn.action === "help") return toggleHelp();
  if (handleTabClick(btn.action)) return;
  // Server-wide actions (tab row): the same from every view.
  if (GLOBAL_ACTIONS.has(btn.action)) return run(btn.action);
  if (btn.action === "panel-backups") return setPanelTab("backups");
  if (btn.action === "panel-logs") return setPanelTab("logs");
  if (btn.action === "panel-logs-follow") return scrollPanelLogs(Infinity);
  if (BACKUP_BUTTONS[btn.action]) { state.focus = "panel"; return BACKUP_BUTTONS[btn.action](); }
  if (SERVER_BUTTONS[btn.action]) return SERVER_BUTTONS[btn.action]();
  if (CODE_BUTTONS[btn.action]) return CODE_BUTTONS[btn.action]();
  if (state.view === "code") return;
  if (state.view === "tests") return TEST_BUTTONS[btn.action]?.();
  if (state.view === "server") return;
  return run(btn.action);
}

function handleMouse(seq) {
  // SGR: ESC [ < b ; x ; y (M=press, m=release)
  const m = seq.match(/^\x1b\[<(\d+);(\d+);(\d+)([Mm])$/);
  if (!m) return;
  const [, bStr, xStr, yStr, kind] = m;
  const b = Number(bStr), x = Number(xStr), y = Number(yStr);
  const isClick = kind === "M" && b === 0;
  const isRelease = kind === "m" && (b & 3) === 0;
  if (workingModal()) { state.pressed = null; return; } // the working modal owns the mouse
  if (state.help && !state.notice) return isClick ? toggleHelp() : undefined;

  // Buttons fire on RELEASE over the same button (like a GUI): the press only
  // arms + highlights it, so a click that slips off cancels instead of
  // landing on a neighbour.
  if (isClick) {
    const btn = findButton(x, y);
    if (btn) {
      if (!buttonLive(btn)) return;
      state.pressed = btn.action;
      return render();
    }
  }
  if (isRelease) {
    if (!state.pressed) return;
    const armed = state.pressed;
    state.pressed = null;
    const btn = findButton(x, y);
    if (btn && btn.action === armed && buttonLive(btn)) return activateButton(btn);
    return render();
  }

  if (state.notice || state.mode !== "list") return; // modals: buttons/keyboard only
  if (x < (state.contentX || 1)) return; // the navigation rail: only its buttons

  // Tests tab: wheel moves the cursor, clicks pick files.
  if (state.view === "tests") {
    const T = state.tests;
    const inDetail = T && T.splitX && x >= T.splitX;
    if (b === 64 || b === 65) {
      if (T) T.focus = inDetail ? "detail" : "list";
      if (inDetail) return scrollDetail(b === 64 ? -3 : 3);
      return moveCursor(b === 64 ? -1 : 1);
    }
    if (!isClick) return;
    if (inDetail) { T.focus = "detail"; return render(); }
    if (T) T.focus = "list";
    const idx = y - (state.testRowStart || 0) + (T?.scroll || 0);
    const rows = T ? treeRows() : [];
    if (T && y >= state.testRowStart && idx >= 0 && idx < rows.length && idx - T.scroll < T.listH) {
      T.cursor = idx;
      // The check on the left, the ▶ on the right; the rest of a group
      // opens/closes it, and a double click runs a file.
      const checkX = (T.checkX0 || 0) + 2 * rows[idx].depth;
      if (T.checkX0 && x >= checkX && x <= checkX + 2) return togglePick(idx);
      if (T.playX && x === T.playX) return runRow(idx);
      if (rows[idx].kind === "group") return toggleOpen(idx);
      const now = Date.now();
      const isDouble = lastClick.row === idx && now - lastClick.t < DOUBLE_CLICK_MS;
      lastClick = { row: idx, t: isDouble ? 0 : now };
      if (isDouble) return runRow(idx);
      return render();
    }
    return;
  }

  // Project: the wheel scrolls the task's output.
  if (state.view === "code") {
    if (b === 64) return scrollCode(-3);
    if (b === 65) return scrollCode(3);
    return;
  }

  // Server tab: the wheel scrolls the logs.
  if (state.view === "server") {
    const overNumbers = !state.serverMax && state.numbersMax > 0 && y <= state.numbersEndY;
    if (b === 64 || b === 65) return (overNumbers ? scrollNumbers : scrollPane)(b === 64 ? -3 : 3);
    return;
  }

  // Tenants: the sidebar (tenants) and the panel (the selected tenant's
  // backups) each answer the wheel and clicks in their own area.
  const inPanel = state.panelX && x >= state.panelX - 1;
  if (b === 64 || b === 65) {
    state.focus = inPanel ? "panel" : "sidebar";
    if (inPanel) return state.panelTab === "logs" ? scrollPanelLogs(b === 64 ? -3 : 3) : moveBackup(b === 64 ? -1 : 1);
    return moveTenant(b === 64 ? -1 : 1);
  }
  if (!isClick) return; // left-button press only

  if (inPanel) {
    state.focus = "panel";
    if (state.panelTab === "logs") return render();
    const B = state.backups;
    const node = B && y >= state.backupRowStart && y - state.backupRowStart < B.listH
      ? B.tree?.nodes[y - state.backupRowStart + B.scroll] : null;
    const idx = node?.row ? B.rows.findIndex((r) => r.file === node.row.file) : -1;
    if (idx >= 0) B.cursor = idx;
    return render();
  }

  // Sidebar row: a click only selects. Opening the desk is the panel's URL
  // and its Open button (a double-click here opened tenants by accident).
  state.focus = "sidebar";
  const offset = y - state.rowRegionStart;
  const rowIndex = offset + state.scroll;
  if (offset >= 0 && offset < state.tableH && rowIndex < state.rows.length) state.selected = rowIndex;
  return render();
}

function moveTenant(delta) {
  state.selected = Math.min(Math.max(0, state.selected + delta), Math.max(0, state.rows.length - 1));
  return render();
}

function toggleHelp() {
  state.help = !state.help;
  state.pressed = null;
  return render();
}

/** Pasted text goes to the text field that is open, if any; it never runs actions. */
function handlePaste(raw) {
  const text = raw.replace(/[\r\n\t]+/g, " ").replace(/[^\x20-\x7e]/g, "").trim();
  if (!text || workingModal() || state.notice || state.help) return;
  if (state.mode === "create" || state.mode === "destroy") {
    const st = state.wizard?.steps[state.wizard.idx];
    state.input += st?.mask ? text : text.toLowerCase();
    return render();
  }
  if (state.mode !== "list") return;
  const P = state.view === "code" ? codeState() : null;
  if (P?.pane === "cmd") { P.input += text; P.histIdx = null; return render(); } // Enter runs it
  state.message = "pasted text ignored: there is no field open here"; state.messageKind = "info";
  return render();
}

function handleKey(ch, seq) {
  // Working modal: nothing but quitting, and Esc once it stops answering.
  if (workingModal()) {
    if (ch === "\x03" || seq === "\x03") return quit();
    if (seq === "\x1b") hideWorking();
    return;
  }
  // Notice: Enter / Esc / Space / O close it; nothing else gets past it.
  if (state.notice) {
    if (ch === "\x03") return quit();
    if (seq === "\x1b" || ch === "\r" || ch === " " || ch?.toLowerCase() === "o") { closeNotice(); return render(); }
    return;
  }
  if (state.help) {
    if (ch === "\x03") return quit();
    if (seq === "\x1b" || ch === "\r" || ch === " " || ch === "?" || ch?.toLowerCase() === "q") return toggleHelp();
    return;
  }
  if (state.mode === "confirm") {
    const c = state.confirm;
    const k = (ch || "").toLowerCase();
    if (seq === "\x1b" || ch === "\x03") { // Esc / Ctrl+C → abort
      state.mode = "list"; state.confirm = null;
      state.message = "cancelled"; state.messageKind = "info";
      return render();
    }
    if (k === "y" || ch === "\r") {
      state.mode = "list"; state.confirm = null;
      return c?.onYes?.();
    }
    if (k === "n") {
      state.mode = "list"; state.confirm = null;
      return c?.onNo ? c.onNo() : render();
    }
    return;
  }

  if (state.mode === "create" || state.mode === "destroy") {
    if (seq === "\x1b" || seq === "\x03") { // Esc / Ctrl+C
      state.mode = "list"; state.input = ""; state.wizard = null;
      return render();
    }
    if (ch === "\r") return state.mode === "create" ? advanceWizard() : submitModal();
    if (ch === "\x7f" || ch === "\b") {
      state.input = state.input.slice(0, -1);
      return render();
    }
    if (ch && /^[\x20-\x7e]$/.test(ch)) {
      // Passwords keep their case/symbols; identifiers are lowercased.
      const st = state.wizard?.steps[state.wizard.idx];
      state.input += st?.mask ? ch : ch.toLowerCase();
      return render();
    }
    return;
  }

  // Tab / Shift+Tab cycle through ALL header tabs, from any view.
  if (ch === "\t") return cycleTab(1);
  if (seq === "\x1b[Z") return cycleTab(-1);
  // ? lists the section's keys (typed as text once the console has some).
  if (ch === "?" && !(state.view === "code" && codeState()?.pane === "cmd" && codeState()?.input)) return toggleHelp();

  // Tests tab
  if (state.view === "tests") {
    if (seq === "\x1b") { closeTests(); return render(); }
    const T = state.tests;
    const detail = T?.focus === "detail";
    if (seq === "\x1b[D") { if (T) T.focus = "list"; return render(); }   // ← list pane
    if (seq === "\x1b[C") { if (T) T.focus = "detail"; return render(); } // → results pane
    if (seq === "\x1b[A") return detail ? scrollDetail(-1) : moveCursor(-1);
    if (seq === "\x1b[B") return detail ? scrollDetail(1) : moveCursor(1);
    if (seq === "\x1b[H") return detail ? scrollDetail(-1e9) : moveCursor(-1e9);
    if (seq === "\x1b[F") return detail ? scrollDetail(1e9) : moveCursor(1e9);
    if (seq === "\x1b[5~") return scrollDetail(-(state.tests?.listH || 10));
    if (seq === "\x1b[6~") return scrollDetail(state.tests?.listH || 10);
    if (seq === "\x1b[15~") return openTests(); // F5: re-scan test files
    if (ch === " ") return togglePick();
    if (ch === "\r") return activateRow();
    switch (ch?.toLowerCase()) {
      case "q": return quit();
      case "\x03": return quit();
      case "j": return detail ? scrollDetail(1) : moveCursor(1);
      case "k": return detail ? scrollDetail(-1) : moveCursor(-1);
      case "r": return runRow();
      case "p": return runSelection();
      case "a": return runAll();
      case "c": return runCore();
      case "o": return runOwner();
      case "u": return runUnit();
      case "i": return runIntegration();
      case "f": return runFailed();
      case "x": return stopRun();
    }
    return;
  }

  // Project: the console's input gets the typing; otherwise the keys are the actions.
  if (state.view === "code") {
    const P = codeState();
    const inConsole = P?.pane === "cmd";
    if (seq === "\x1b[5~") return scrollCode(-10);
    if (seq === "\x1b[6~") return scrollCode(10);
    if (seq === "\x1b[H") return scrollCode(-Infinity);
    if (seq === "\x1b[F") return scrollCode(Infinity); // End: follow
    if (inConsole) {
      if (ch === "\x03") return quit();
      // An empty input lets 1-3 switch panes; anything else is typing.
      if (!P.input && ch && /^[1-3]$/.test(ch)) return setCodePane(TASK_KEYS[Number(ch) - 1]);
      if (consoleKey(ch, seq)) return;
      return;
    }
    if (seq === "\x1b[A") return scrollCode(-1);
    if (seq === "\x1b[B") return scrollCode(1);
    if (ch && /^[1-4]$/.test(ch)) return setCodePane(TASK_KEYS[Number(ch) - 1]);
    switch (ch?.toLowerCase()) {
      case "q": return quit();
      case "\x03": return quit();
      case "f": return scrollCode(Infinity);
      case "b": return requestBuild();
      case "i": return requestInstall();
      case "c": return requestCheck();
      case "x": return requestStop();
      case "v": return run("rollback");
      case "m": return run("mode");
    }
    return;
  }

  // Server tab: the logs pane answers the arrows.
  if (state.view === "server") {
    const numbers = state.serverFocus === "numbers";
    const page = (numbers ? state.numbersH : state.logs?.viewH) || 10;
    const scroll = numbers ? scrollNumbers : scrollPane;
    if (seq === "\x1b[D") return focusServer("numbers");
    if (seq === "\x1b[C") return focusServer("logs");
    if (seq === "\x1b") { if (state.serverMax) return togglePaneMax(); return focusServer("logs"); }
    if (seq === "\x1b[A") return scroll(-1);
    if (seq === "\x1b[B") return scroll(1);
    if (seq === "\x1b[5~") return scroll(-page);
    if (seq === "\x1b[6~") return scroll(page);
    if (seq === "\x1b[H") return scroll(-Infinity); // Home: oldest
    if (seq === "\x1b[F") return scroll(Infinity);  // End: follow
    if (seq === "\x1b[15~") return refreshServer(); // F5
    switch (ch?.toLowerCase()) {
      case "q": return quit();
      case "\x03": return quit();
      case "f": return scrollPane(Infinity);
      case "z": return togglePaneMax();
      case "a": return togglePaneScope();
      case "r": return run("restart");
      case "i": return run("supervisor");
      case "n": return run("new");
      case "c": return run("core");
    }
    return;
  }

  // Tenants view: ←/→ move the focus between the sidebar (tenants) and the
  // panel (the selected tenant's backups); ↑↓ and friends follow the focus.
  const panel = state.focus === "panel";
  const logsTab = state.panelTab === "logs";
  const page = panel ? ((logsTab ? state.logs?.viewH : state.backups?.listH) || 10) : (state.tableH || 10);
  const move = (d) => {
    if (!panel) return moveTenant(d);
    if (logsTab) return scrollPanelLogs(d >= 1e9 ? Infinity : d);
    return moveBackup(d);
  };
  if (ch === "1") return setPanelTab("backups");
  if (ch === "2") return setPanelTab("logs");
  switch (seq) {
    case "\x1b[D": state.focus = "sidebar"; return render();
    case "\x1b[C": state.focus = "panel"; return render();
    case "\x1b": if (panel) { state.focus = "sidebar"; return render(); } return;
    case "\x1b[A": return move(-1);
    case "\x1b[B": return move(1);
    case "\x1b[5~": return move(-page); // PgUp
    case "\x1b[6~": return move(page);  // PgDn
    case "\x1b[H": return move(-1e9); // Home
    case "\x1b[F": return move(1e9);  // End
    case "\x1b[3~": return state.busy || logsTab ? undefined : deleteSelected(); // Delete → delete the selected backup
    case "\x1b[15~": return Promise.all([run("refresh"), reloadBackups()]); // F5
  }
  if (panel && !logsTab && ch === "\r") return state.busy ? undefined : restoreSelected();
  if (panel && !logsTab && (ch === "\x7f" || ch === "\b")) return state.busy ? undefined : deleteSelected();
  if (ch === "b" || ch === "B") { if (state.busy) return; state.focus = "panel"; return backupNow(); }
  if (ch === "L") return run("logs-all"); // shift+L → merged stream of ALL processes
  if (ch === "T") return openTests(); // shift+T → tests tab (t = stop)
  switch (ch?.toLowerCase()) {
    case "q": return quit();
    case "\x03": return quit(); // Ctrl+C
    case "j": return move(1);
    case "k": return move(-1);
    case "s": return run("start");
    case "t": return run("stop");
    case "r": return run("restart");
    case "o": return run("open");
    case "l": return run("logs");
    case "c": return run("core");
    case "n": return run("new");
    case "d": return run("destroy");
    case "a": return run("clear");
    case "e": return run("reset");
    case "p": return run("control-plane");
    case "\r": return run("refresh");
  }
}

export const onData = createDecoder((e) => {
  if (e.type === "mouse") return handleMouse(e.seq);
  if (e.type === "paste") return handlePaste(e.text);
  return handleKey(e.ch, e.seq);
});
