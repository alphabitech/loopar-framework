import { createSignal, For, onSettled } from "solid-js";

const LINE_REM = 4;

const SCAN_CSS = `
        .scan-container {
          --scan-duration: 5000ms;
          --scan-line: 4rem;
          
          --total-travel: calc(var(--content-height) + var(--scan-line));
        }

        .scan-mask {
          -webkit-mask-image: linear-gradient(
            to bottom, 
            transparent 0%, 
            transparent 30%, 
            black 40%, 
            black 60%, 
            transparent 70%, 
            transparent 100%
          );
          mask-image: linear-gradient(
            to bottom, 
            transparent 0%, 
            transparent 30%, 
            black 40%, 
            black 60%, 
            transparent 70%, 
            transparent 100%
          );
          -webkit-mask-repeat: no-repeat;
          mask-repeat: no-repeat;
          -webkit-mask-size: 100% var(--scan-line);
          mask-size: 100% var(--scan-line);
          -webkit-animation: maskMove var(--scan-duration) cubic-bezier(0.4, 0, 0.2, 1) infinite alternate;
          animation: maskMove var(--scan-duration) cubic-bezier(0.4, 0, 0.2, 1) infinite alternate;
          animation-play-state: 'running';
          -webkit-animation-play-state: 'running';
        }

        .scan-band {
          height: var(--scan-line);
          top: calc(-1 * var(--scan-line));
          background: linear-gradient(
            to bottom,
            rgba(255, 255, 255, 0),
            rgba(135, 206, 250, 0.2),
            rgba(135, 206, 250, 0.1),
            rgba(255, 255, 255, 0.0),
            rgba(135, 206, 250, 0.1),
            rgba(135, 206, 250, 0.2),
            rgba(255, 255, 255, 0)
          );
          border-radius: 2px;
          animation: bandMove var(--scan-duration) cubic-bezier(0.4, 0, 0.2, 1) infinite alternate;
          animation-play-state: 'running';
        }

        .scan-glow {
          height: calc(var(--scan-line) * 0.6);
          top: calc(-1 * var(--scan-line) + var(--scan-line) * 0.2);
          background: linear-gradient(
            180deg, 
            rgba(135, 206, 250, 0.2) 0%,
            rgba(255, 255, 255, 0.6) 50%,
            rgba(135, 206, 250, 0.2) 100%
          );
          mix-blend-mode: screen;
          filter: blur(1px);
          animation: bandMove var(--scan-duration) cubic-bezier(0.4, 0, 0.2, 1) infinite alternate;
          animation-play-state: 'running';
        }

        @keyframes maskMove {
          0% {
            -webkit-mask-position: 0 calc(-1 * var(--scan-line));
            mask-position: 0 calc(-1 * var(--scan-line));
          }
          100% {
            -webkit-mask-position: 0 var(--content-height);
            mask-position: 0 var(--content-height);
          }
        }

        @keyframes bandMove {
          0% { 
            transform: translateY(0); 
          }
          100% { 
            transform: translateY(var(--total-travel)); 
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .scan-mask,
          .scan-band,
          .scan-glow {
            animation: none !important;
            -webkit-animation: none !important;
          }
        }

        @media (max-width: 640px) {
          .scan-container {
            --scan-line: 3.2rem;
          }
        }
      `;

/** The prompt being "read" by the AI: a scan band sweeping its paragraphs while it waits. */
export function Scaner(props: { text: string }) {
  let container!: HTMLDivElement;
  let content!: HTMLDivElement;
  const [contentHeight, setContentHeight] = createSignal(0, { ownedWrite: true });

  const paragraphs = () => String(props.text || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

  const measure = () => {
    if (!content || !container) return;
    const real = content.getBoundingClientRect().height;
    const safe = Math.max(real - LINE_REM * 16 * 0.5, real * 0.85);
    setContentHeight(safe);
  };

  onSettled(() => {
    const timer = setTimeout(measure, 50);
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", measure);
    };
  });

  return (
    <div
      ref={container}
      class="scan-container relative w-full overflow-hidden rounded-xl"
      style={{ "min-height": "200px", "--content-height": `${contentHeight()}px` }}
    >
      <div ref={content} class="pointer-events-none absolute inset-0 p-4 opacity-20" aria-hidden="true">
        <For each={paragraphs()}>{(p) => <p class="mb-4 text-base leading-relaxed last:mb-0 sm:text-lg">{p}</p>}</For>
      </div>
      <div class="pointer-events-none select-none p-4 opacity-60 blur-sm filter">
        <For each={paragraphs()}>{(p) => <p class="mb-4 text-base leading-relaxed text-slate-700 last:mb-0 dark:text-slate-300 sm:text-lg">{p}</p>}</For>
      </div>
      <div class="pointer-events-none absolute inset-0">
        <div class="scan-mask h-full w-full">
          <For each={paragraphs()}>{(p) => <p class="mb-4 p-2 text-base leading-relaxed text-slate-900 last:mb-0 dark:text-slate-100 sm:text-xl">{p}</p>}</For>
        </div>
        <div class="scan-band pointer-events-none absolute left-0 w-full" style={{ "z-index": 30 }} />
        <div class="scan-glow pointer-events-none absolute left-0 w-full" style={{ "z-index": 40 }} />
      </div>
      <style>{SCAN_CSS}</style>
    </div>
  );
}
