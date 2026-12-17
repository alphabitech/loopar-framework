import { createEffect, createSignal, Show } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { ImageIcon } from "@@tools/icons";
import { cn } from "@cn/lib/utils";

/**
 * A file's thumbnail: its image (or the fallback source when it fails), else
 * the file type's icon. Loaded lazily by the browser.
 */
export function FallbackFile(props: { src?: string; fallbackSrc?: string; icon?: any; iconColor?: string; alt?: string }) {
  const [status, setStatus] = createSignal<"loading" | "success" | "error">("loading", { ownedWrite: true });
  const [activeSrc, setActiveSrc] = createSignal(props.src, { ownedWrite: true });

  createEffect(() => props.src, (src) => {
    setStatus("loading");
    setActiveSrc(src);
  });

  const handleError = () => {
    if (props.fallbackSrc && activeSrc() !== props.fallbackSrc) {
      setActiveSrc(props.fallbackSrc);
      setStatus("loading");
      return;
    }
    setStatus("error");
  };

  return (
    <div class="m-0 h-[115px] bg-gradient-to-b from-slate-900/20 to-slate-700/30 bg-cover bg-center bg-no-repeat p-0">
      <div class="relative h-full w-full">
        <Show
          when={status() !== "error"}
          fallback={
            <Dynamic
              component={props.icon || ImageIcon}
              class={cn("aspect-square h-full w-full object-cover p-3 transition-all duration-300 ease-in hover:scale-105", props.iconColor || "text-slate-600/50")}
            />
          }
        >
          <div class="m-0 h-full w-full overflow-hidden p-0">
            <img
              alt={props.alt || "Image"}
              loading="lazy"
              decoding="async"
              class={cn(
                "aspect-square h-full w-full object-cover object-center transition-all hover:scale-105",
                status() === "loading" && "opacity-0",
                status() === "success" && "opacity-100"
              )}
              src={activeSrc()}
              style={{ color: "transparent" }}
              onLoad={() => setStatus("success")}
              onError={handleError}
            />
          </div>
        </Show>
      </div>
    </div>
  );
}
