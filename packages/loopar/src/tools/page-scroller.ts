/**
 * What scrolls the page the user sees: the window, or the element shown full
 * screen over it (it marks itself with `data-full-screen`).
 */
export const pageScroller = (): Window | Element => document.querySelector("[data-full-screen]") ?? window;
