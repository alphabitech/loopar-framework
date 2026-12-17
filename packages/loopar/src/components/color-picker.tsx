import { createSignal, Show } from "solid-js";
import BaseInput, { useBaseInput } from "@base-input";
import { FormControl, FormDescription, FormLabel } from "@cn/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@cn/components/ui/popover";
import { Button } from "@cn/components/ui/button";
import { loopar } from "loopar";
import { RgbaColorPicker, type RGBA } from "./color-picker/rgba-picker";
import { __ } from "@global/i18n";

function normalizeColor(inputColor?): RGBA {
  try {
    const color = typeof inputColor === "object" ? inputColor : JSON.parse(inputColor);
    const { r = 0, g = 0, b = 0, a = 1 } = color || {};
    return { r, g, b, a };
  } catch {
    return { r: 0, g: 0, b: 0, a: 1 };
  }
}

const serializeColor = (color?) => {
  const { r, g, b, a } = normalizeColor(color);
  return JSON.stringify({ r, g, b, a });
};

/** RGBA color stored as JSON ({ r, g, b, a }), picked in a popover. */
export default function ColorPicker(props?) {
  const { renderInput, data } = useBaseInput(props);
  const [open, setOpen] = createSignal(false, { ownedWrite: true });

  return renderInput((field) => {
    const color = () => normalizeColor(field.value);
    const commit = (c: RGBA) => field.onChange(serializeColor(c));

    return (
      <>
        <FormLabel>{data.label}</FormLabel>
        <Popover open={open()} onOpenChange={setOpen} placement="bottom-start">
          <FormControl>
            <PopoverTrigger
              as="button"
              type="button"
              aria-label={data.label}
              class="flex h-10 w-full rounded-md border bg-input p-0"
            >
              <span class="h-full w-full rounded-md" style={{ "background-color": loopar.utils.objToRGBA(color()) }} />
            </PopoverTrigger>
          </FormControl>
          <PopoverContent class="w-auto bg-secondary p-4">
            <Show when={open()}>
              <RgbaColorPicker color={color()} onChange={commit} />
            </Show>
            <div class="mt-3 flex justify-between">
              <Button type="button" size="sm" onClick={() => setOpen(false)}>{__("OK")}</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => commit({ r: 0, g: 0, b: 0, a: 0 })}>{__("Clear")}</Button>
            </div>
          </PopoverContent>
        </Popover>
        <Show when={data.description}><FormDescription>{data.description}</FormDescription></Show>
      </>
    );
  });
}

ColorPicker.metaFields = () => BaseInput.metaFields();
