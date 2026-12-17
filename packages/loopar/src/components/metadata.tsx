import { For, Show } from "solid-js";
import BaseInput, { useBaseInput } from "@base-input";
import {
  FormControl,
  FormDescription,
  FormLabel,
} from "@cn/components/ui/form";
import { Input as FormInput } from "@cn/components/ui/input";
import { Button } from "@cn/components/ui/button";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "@cn/components/ui/table";
import { PlusIcon, Trash2Icon } from "@@tools/icons";
import { __ } from "@global/i18n";

function parsePlainText(text?) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^([^:=]+)[:=](.*)$/);
      if (m) return { name: m[1].trim(), value: m[2].trim() };
      return { name: line, value: "" };
    });
}

function parseRows(value?) {
  if (value == null || value === "") return [];
  if (Array.isArray(value)) {
    return value.map((r) => ({ name: r?.name ?? "", value: r?.value ?? "" }));
  }
  if (typeof value === "string") {
    const t = value.trim();
    if (!t) return [];
    try {
      return parseRows(JSON.parse(t));
    } catch {
      return parsePlainText(t);
    }
  }
  if (typeof value === "object") {
    return Object.entries(value).map(([name, v]) => ({ name, value: v ?? "" }));
  }
  return [];
}

/** Name/value pairs stored as a JSON list ([{ name, value }]). */
const Metadata = (props?) => {
  const { renderInput, data } = useBaseInput(props);
  const keyLabel = data.key_label || "Name";
  const valueLabel = data.value_label || "Value";

  return renderInput((field) => {
    const rows = () => parseRows(field.value);
    const commit = (next?) => field.onChange({ target: { value: JSON.stringify(next) } });
    const addRow = () => commit([...rows(), { name: "", value: "" }]);
    const removeRow = (index: number) => commit(rows().filter((_, i) => i !== index));
    const updateCell = (index: number, key: string, val: string) =>
      commit(rows().map((r, i) => (i === index ? { ...r, [key]: val } : r)));

    return (
      <>
        <Show when={data.label && props.dontHaveLabel !== true}>
          <FormLabel>{data.label}</FormLabel>
        </Show>
        <FormControl>
          <div class="flex flex-col gap-2">
            <div class="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead class="w-1/2">{keyLabel}</TableHead>
                    <TableHead class="w-1/2">{valueLabel}</TableHead>
                    <TableHead class="w-12 text-center">...</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <Show when={rows().length === 0}>
                    <TableRow>
                      <TableCell colspan={3} class="py-3 text-center text-muted-foreground">{__("No metadata yet")}</TableCell>
                    </TableRow>
                  </Show>
                  {/* By position: a row's inputs keep focus while its text changes. */}
                  <For each={rows()} keyed={false}>{(row, index) => (
                    <TableRow>
                      <TableCell class="p-1">
                        <FormInput value={row().name} placeholder={keyLabel} onChange={(e) => updateCell(index, "name", e.currentTarget.value)} />
                      </TableCell>
                      <TableCell class="p-1">
                        <FormInput value={row().value} placeholder={valueLabel} onChange={(e) => updateCell(index, "value", e.currentTarget.value)} />
                      </TableCell>
                      <TableCell class="p-1 text-center">
                        <Button type="button" variant="destructive" size="icon" onClick={(e) => { e.preventDefault(); removeRow(index); }}>
                          <Trash2Icon size={16} />
                        </Button>
                      </TableCell>
                    </TableRow>
                  )}</For>
                </TableBody>
              </Table>
            </div>
            <div>
              <Button type="button" variant="primary" onClick={(e) => { e.preventDefault(); addRow(); }}>
                <PlusIcon class="mr-1" size={16} />
                {__("Add row")}
              </Button>
            </div>
            <Show when={data.description}>
              <FormDescription>{data.description}</FormDescription>
            </Show>
          </div>
        </FormControl>
      </>
    );
  });
};


Metadata.metaFields = () => {
  return [
    ...BaseInput.metaFields(),
    [
      {
        group: "form",
        elements: {
          key_label: {
            element: INPUT,
            data: { description: "Header for the name column (default: Name)" },
          },
          value_label: {
            element: INPUT,
            data: { description: "Header for the value column (default: Value)" },
          },
        },
      },
    ],
  ];
};

export default Metadata;