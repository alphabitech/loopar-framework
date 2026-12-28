/** A few questions in a modal, one at a time (ui.ts draws it, state.wizard has it). */
import { state } from "./state.ts";
import { render } from "./screen.ts";

/**
 * Open the modal wizard. `opts`: { body, submitLabel, submitColor, border } —
 * explanatory text above the field, the last step's button and the colors
 * (defaults: the New-tenant look).
 */
export function openWizard(title, steps, onDone, opts = {}) {
  state.mode = "create";
  state.message = "";
  state.wizard = { title, steps, idx: 0, onDone, ...opts };
  state.input = steps[0].value || "";
  render();
}

const collectedWizard = (w) =>
  Object.fromEntries(w.steps.map((s) => [s.key, s.value]));

export function advanceWizard() {
  const w = state.wizard;
  if (!w) return;
  const st = w.steps[w.idx];
  const v = state.input.trim();
  const valid = st.validate ? st.validate(v, collectedWizard(w)) : true;
  if (valid !== true) {
    state.message = valid; state.messageKind = "error";
    return render();
  }
  st.value = v;
  state.message = "";
  if (w.idx < w.steps.length - 1) {
    w.idx++;
    const next = w.steps[w.idx];
    if (!next.value && next.default) next.value = next.default(collectedWizard(w));
    state.input = next.value || "";
    return render();
  }
  state.wizard = null;
  state.mode = "list";
  w.onDone(collectedWizard(w));
}
