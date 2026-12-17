import { Show } from "solid-js";
import { Link } from "@link";
import { ArrowRight as ArrowRightIcon } from "@@tools/icons";
import Particles from "@particles";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import { versioned } from "@global/assets-version";

const PARTICLES = {
  "particles_settings": JSON.stringify({
    "particles.number.value": 6,
    "particles.shape.type": "square",
    "particles.opacity.value.max": 0.31,
    "particles.size.value.min": 10,
    "particles.size.value.max": 1000,
    "particles.paint.color.value": "#433271",
    "particles.move.enable": true,
    "particles.move.speed.min": 1,
    "particles.move.speed.max": 3,
    "particles.move.random": true,
    "particles.links.enable": false,
  }),
  key: "authparticlessettings"
};

/** The animated background of the auth and setup pages. */
export function AuthBackdrop(props: Record<string, any>) {
  return (
    <Particles fullScreen={false} class={props.class} data={PARTICLES}>
      {props.children}
    </Particles>
  );
}

/** Title + description on top of a system page step (auth, install wizard). */
export function SystemHeader(props: Record<string, any>) {
  return (
    <header class={cn("mb-2 space-y-1 text-center", props.class)}>
      <h1 class="text-xl font-semibold tracking-tight">{props.title}</h1>
      <Show when={props.description}><p class="text-sm text-muted-foreground">{props.description}</p></Show>
    </header>
  );
}

const WIDTHS = {
  md: "max-w-md",
  "3xl": "max-w-3xl",
};

/**
 * Shared frame of every system page (login, password recovery, 2FA, install
 * wizard, update): one card centered over the auth backdrop, logo on top and
 * the documentation link below. Only the card width changes per workspace.
 */
export default function SystemShell(props: Record<string, any>) {
  const width = () => props.width || "md";
  return (
    <div class="vaul-drawer-wrapper relative min-h-dvh">
      <meta name="robots" content="noindex, nofollow" />
      <AuthBackdrop class="fixed inset-0 bg-purple-900/5 z-0" />
      <main class="relative z-10 flex min-h-dvh flex-col items-center justify-start px-4 py-6 sm:justify-center sm:px-8 sm:py-12">
        <div class={cn("w-full rounded-xl border bg-background/85 shadow-lg backdrop-blur-sm p-5 sm:p-8", WIDTHS[width()] || width())}>
          <div class="mb-6 flex justify-center">
            <img src={versioned("/assets/public/images/loopar.svg")} alt="loopar" style={{ height: "28px", width: "140px" }} />
          </div>
          {props.children}
        </div>
        <Link variant="ghost" class="mt-4 text-sm text-muted-foreground" _target="_blank" to="https://loopar.build/Doc">
          <ArrowRightIcon class="mr-2" />
          {__("Documentation")}
        </Link>
      </main>
    </div>
  );
}
