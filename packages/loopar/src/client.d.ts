/// <reference types="vite/client" />
import '@solidjs/web';

declare module '@solidjs/web' {
  namespace JSX {
    // `disabled` on any element: the client sets it on wrappers (divs) that
    // style themselves by [disabled].
    interface HTMLAttributes<T> {
      disabled?: boolean;
    }

    // CSS custom properties in style objects (style={{ "--lp-cols": 2 }}).
    interface CSSProperties {
      [key: `--${string}`]: string | number | undefined;
    }
  }
}

declare global {
  // Globals the client code reads from `window` (set by the SSR payload, third-party
  // widgets or the browser itself).
  interface Window {
    /** Signed-in user of the SSR payload. */
    __user__?: any;
    __looparNavTrace?: any;
    __looparPageId?: string;
    /** Cloudflare Turnstile widget API. */
    turnstile?: any;
    /** Chrome's built-in AI (Prompt API), when present. */
    LanguageModel?: any;
    /** Scroll bookkeeping of the header (last Y position and direction). */
    lastY?: number;
    verticalDirection?: string;
  }

  /** Chrome's built-in AI (Prompt API), read as a global where present. */
  var LanguageModel: any;
}
