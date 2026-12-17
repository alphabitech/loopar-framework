import { createSignal } from "solid-js";

export type RGBA = { r: number; g: number; b: number; a: number };
type HSVA = { h: number; s: number; v: number; a: number };

const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));

const rgbaToHsva = ({ r, g, b, a }: RGBA): HSVA => {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max / 255, a };
};

const hsvaToRgba = ({ h, s, v, a }: HSVA): RGBA => {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return { r: f(5), g: f(3), b: f(1), a: Math.round(a * 100) / 100 };
};

/** Drag inside `el`: calls `move` with the pointer's x/y as 0..1 fractions. */
const draggable = (move: (x: number, y: number) => void) => (e: PointerEvent) => {
  const el = e.currentTarget as HTMLElement;
  const at = (ev: PointerEvent) => {
    const rect = el.getBoundingClientRect();
    move(clamp((ev.clientX - rect.left) / rect.width), clamp((ev.clientY - rect.top) / rect.height));
  };
  el.setPointerCapture(e.pointerId);
  at(e);
  const onMove = (ev: PointerEvent) => at(ev);
  const onUp = () => {
    el.removeEventListener("pointermove", onMove);
    el.removeEventListener("pointerup", onUp);
  };
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp);
};

const thumb = "pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-[3px] border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.3)]";
const checker = "bg-[repeating-conic-gradient(#ccc_0_25%,#fff_0_50%)] bg-[length:12px_12px]";

/** Hue bar, saturation/brightness pad and alpha bar for an RGBA color. */
export function RgbaColorPicker(props: { color: RGBA; onChange: (color: RGBA) => void }) {
  const [hsva, setHsva] = createSignal(rgbaToHsva(props.color), { ownedWrite: true });
  let current = hsva();
  const update = (next: Partial<HSVA>) => {
    current = { ...current, ...next };
    setHsva(current);
    props.onChange(hsvaToRgba(current));
  };
  const opaque = () => {
    const { r, g, b } = hsvaToRgba({ ...hsva(), a: 1 });
    return `rgb(${r}, ${g}, ${b})`;
  };

  return (
    <div class="flex w-[200px] flex-col gap-3 select-none">
      <div
        class="relative h-3.5 touch-none rounded-[5px]"
        style={{ background: "linear-gradient(to right, red, #ff0, lime, cyan, blue, #f0f, red)" }}
        onPointerDown={draggable((x) => update({ h: x * 360 }))}
      >
        <div class={thumb} style={{ left: `${(hsva().h / 360) * 100}%`, top: "50%", background: `hsl(${hsva().h}, 100%, 50%)` }} />
      </div>
      <div
        class="relative h-[150px] touch-none rounded-[5px]"
        style={{ "background-color": `hsl(${hsva().h}, 100%, 50%)`, "background-image": "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)" }}
        onPointerDown={draggable((x, y) => update({ s: x, v: 1 - y }))}
      >
        <div class={thumb} style={{ left: `${hsva().s * 100}%`, top: `${(1 - hsva().v) * 100}%`, background: opaque() }} />
      </div>
      <div class={`relative h-3.5 touch-none rounded-[5px] ${checker}`} onPointerDown={draggable((x) => update({ a: x }))}>
        <div class="absolute inset-0 rounded-[5px]" style={{ background: `linear-gradient(to right, transparent, ${opaque()})` }} />
        <div class={thumb} style={{ left: `${hsva().a * 100}%`, top: "50%", background: opaque() }} />
      </div>
    </div>
  );
}
