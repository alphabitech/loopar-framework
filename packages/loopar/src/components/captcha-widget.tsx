import { createEffect, createSignal, onSettled, Show } from 'solid-js';
import loopar from 'loopar';

const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let providerPromise = null;
let turnstileScriptPromise = null;
let altchaImportPromise = null;

function resolveProvider() {
  providerPromise ||= (async () => {
    try {
      const r = await loopar.call('Altcha', 'challenge');
      if (r?.challenge) return { mode: 'altcha', firstChallenge: r.challenge };
    } catch (e) { /* Altcha is not integrated */ }

    try {
      const r = await loopar.call('Turnstile', 'siteKey');
      if (r?.site_key) return { mode: 'turnstile', siteKey: r.site_key };
    } catch (e) { /* Turnstile is no integrated */ }

    return { mode: 'none' };
  })();
  return providerPromise;
}

function loadAltcha() {
  altchaImportPromise ||= import('altcha');
  return altchaImportPromise;
}

function loadTurnstileScript() {
  turnstileScriptPromise ||= new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);

    let script = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SRC}"]`);
    if (!script) {
      script = document.createElement('script');
      script.src = TURNSTILE_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const started = Date.now();
    const poll = setInterval(() => {
      if (window.turnstile) {
        clearInterval(poll);
        resolve(window.turnstile);
      } else if (Date.now() - started > 15000) {
        clearInterval(poll);
        turnstileScriptPromise = null;
        reject(new Error('Turnstile script timeout'));
      }
    }, 100);

    script.addEventListener('error', () => {
      clearInterval(poll);
      turnstileScriptPromise = null;
      reject(new Error('Turnstile script failed to load'));
    });
  });
  return turnstileScriptPromise;
}

/**
 * The page's anti-bot widget (ALTCHA proof of work, else Turnstile, else
 * none). `token`, `required` and `ready` are getters: read them where used.
 */
export function useCaptcha() {
  const [slotEl, setSlotEl] = createSignal<HTMLElement | null>(null);
  let turnstileId: any = null;
  let altchaEl: any = null;
  let firstChallenge: any = null;
  const [mode, setMode] = createSignal<string | null>(null); // null (resolving) | 'none' | 'altcha' | 'turnstile'
  const [siteKey, setSiteKey] = createSignal('');
  const [token, setToken] = createSignal('');

  onSettled(() => {
    let cancelled = false;
    resolveProvider().then((p) => {
      if (cancelled) return;
      if (p.mode === 'altcha') firstChallenge = p.firstChallenge;
      if (p.mode === 'turnstile') setSiteKey(p.siteKey);
      setMode(p.mode);
    });
    return () => { cancelled = true; };
  });

  createEffect(
    () => ({ mode: mode(), slot: slotEl() }),
    ({ mode, slot }) => {
      if (mode !== 'altcha' || !slot) return;

      let cancelled = false;
      let el = null;
      let onState = null;
      setToken('');

      (async () => {
        try {
          await loadAltcha();

          let challenge = firstChallenge;
          firstChallenge = null;
          if (!challenge) {
            const r = await loopar.call('Altcha', 'challenge');
            challenge = r?.challenge;
          }
          if (cancelled || !challenge || !slot.isConnected) return;

          el = document.createElement('altcha-widget');
          el.setAttribute('name', 'altcha');
          el.setAttribute('auto', 'onload');
          el.setAttribute('challenge', JSON.stringify(challenge));
          el.setAttribute('configuration', JSON.stringify({ debug: true }));
          onState = (ev) => {
            const state = ev?.detail?.state;
            if (state === 'verified') {
              const payload = ev?.detail?.payload || el.querySelector('input[name="altcha"]')?.value || '';
              setToken(payload);
            } else if (state === 'error' || state === 'expired' || state === 'unverified') {
              setToken('');
            }
          };
          el.addEventListener('statechange', onState);
          el.addEventListener('verified', onState);
          slot.appendChild(el);
          altchaEl = el;

          if (!window.isSecureContext) {
            console.warn('[captcha-widget] NOT a secure context — ALTCHA requires HTTPS or localhost; verification will always fail here.');
          }
        } catch (err) {
          console.warn('[captcha-widget] altcha init failed:', err.message);
        }
      })();

      return () => {
        cancelled = true;
        if (el) {
          if (onState) {
            el.removeEventListener('statechange', onState);
            el.removeEventListener('verified', onState);
          }
          el.remove();
        }
        altchaEl = null;
      };
    },
  );

  createEffect(
    () => ({ mode: mode(), key: siteKey(), slot: slotEl() }),
    ({ mode, key, slot }) => {
      if (mode !== 'turnstile' || !key || !slot) return;

      let cancelled = false;
      setToken('');
      loadTurnstileScript()
        .then((turnstile: any) => {
          if (cancelled || turnstileId !== null || !slot.isConnected) return;
          turnstileId = turnstile.render(slot, {
            sitekey: key,
            callback: (t?) => setToken(t),
            'expired-callback': () => setToken(''),
            'error-callback': () => setToken(''),
          });
        })
        .catch((err) => console.warn('[captcha-widget]', err.message));

      return () => {
        cancelled = true;
        if (turnstileId !== null && window.turnstile) {
          try { window.turnstile.remove(turnstileId); } catch (e) { /* noop */ }
          turnstileId = null;
        }
      };
    },
  );

  const reset = () => {
    setToken('');

    if (turnstileId !== null && window.turnstile) {
      try { window.turnstile.reset(turnstileId); } catch (e) { /* noop */ }
      return;
    }

    if (altchaEl) {
      loopar.call('Altcha', 'challenge')
        .then((r) => {
          if (!r?.challenge || !altchaEl) return;
          try {
            altchaEl.setAttribute('challenge', JSON.stringify(r.challenge));
            altchaEl.reset?.();
          } catch (e) {}
        })
        .catch(() => {});
    }
  };

  const required = () => mode() === 'altcha' || mode() === 'turnstile';

  return {
    ref: (node: HTMLElement) => setSlotEl(node),
    get token() { return token(); },
    get required() { return required(); },
    get ready() { return !required() || !!token(); },
    reset,
  };
}

export function CaptchaSlot(props: { captcha: ReturnType<typeof useCaptcha>; class?: string }) {
  return (
    <Show when={props.captcha?.required}>
      <div ref={props.captcha.ref} class={`captcha-slot ${props.class || ''}`.trim()} />
    </Show>
  );
}
