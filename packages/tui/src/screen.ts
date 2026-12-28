/**
 * Draw the screen again. Whoever changes what is shown calls render(); what
 * drawing means is said once (render.ts), so the pieces don't load it.
 */
let draw = () => {};

export const setRender = (fn: () => void) => { draw = fn; };
export const render = () => draw();
