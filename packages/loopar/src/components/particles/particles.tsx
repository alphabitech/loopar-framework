import { onCleanup, onSettled } from "solid-js";

// tsparticles (~40 kB br) is decorative and client-only: the server never renders
// the canvas, so it is loaded on demand when the element comes near the viewport.
// SSR and the hydration render paint the same empty container.
let runtime: Promise<any> | null = null;
const loadRuntime = () => (runtime ??= Promise.all([
  import("@tsparticles/engine"),
  import("@tsparticles/slim"),
]).then(async ([engine, slim]) => {
  await slim.loadSlim(engine.tsParticles);
  return engine.tsParticles;
}));

/** The particles canvas: the engine loads (once per page) when the container is near the viewport. */
export function ParticlesMaster(props: { options?: Record<string, any>; id?: string; fullScreen?: boolean }) {
  let el: HTMLDivElement | undefined;
  let container: any = null;

  onSettled(() => {
    let alive = true;
    const start = () => loadRuntime().then(async (tsParticles) => {
      if (!alive || !el) return;
      container = await tsParticles.load({
        id: props.id || `particles-${Math.random().toString(36).slice(2, 8)}`,
        element: el,
        options: { fullScreen: { enable: props.fullScreen ?? false }, ...(props.options || {}), detectRetina: true },
      });
      if (!alive) container?.destroy();
    });

    if (typeof IntersectionObserver === "undefined") {
      start();
      return () => { alive = false; };
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer.disconnect();
        start();
      }
    }, { rootMargin: "200px" });
    observer.observe(el);

    return () => { alive = false; observer.disconnect(); };
  });

  onCleanup(() => container?.destroy());

  return <div ref={el} class="w-full h-full absolute inset-0 z-0" />;
}
