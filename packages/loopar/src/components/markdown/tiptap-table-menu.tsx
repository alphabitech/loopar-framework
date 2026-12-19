import { useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { selectedRect, moveTableRow, moveTableColumn } from "@tiptap/pm/tables";
import { TextSelection } from "@tiptap/pm/state";
import {
  BetweenHorizontalStart, BetweenHorizontalEnd, BetweenVerticalStart, BetweenVerticalEnd,
  ArrowUp, ArrowDown, ArrowLeft, ArrowRight, PanelTop, TextAlignStart, TextAlignCenter, TextAlignEnd,
  Trash2, Grid2x2X,
} from "lucide-react";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

/**
 * Editing a table from the editor: a bar above the table while the cursor is
 * in it, acting on the cell's row and column — insert, move and delete rows
 * and columns, align the column (written as `:---:` in the markdown), toggle
 * the header row, delete the table. Tab in the last cell adds a row.
 */

type Align = "left" | "center" | "right" | null;

/** The table that holds the cursor, to place the bar over it. */
function tableAtSelection(editor: any): HTMLElement | null {
  const { from } = editor.state.selection;
  const at = editor.view.domAtPos(from)?.node as HTMLElement | null;
  const el = at?.nodeType === 1 ? at : at?.parentElement;
  return (el?.closest?.(".tableWrapper") || el?.closest?.("table")) as HTMLElement | null;
}

/** The cursor's row and column, and the table's size. */
function position(state) {
  try {
    const rect = selectedRect(state);
    return { row: rect.top, col: rect.left, rows: rect.map.height, cols: rect.map.width, rect };
  } catch {
    return null;
  }
}

/** Sets the alignment of every cell in the cursor's column (markdown aligns columns). */
const alignColumn = (align: Align) => ({ state, dispatch }) => {
  const pos = position(state);
  if (!pos) return false;
  const { rect } = pos;
  if (dispatch) {
    const tr = state.tr;
    for (let row = 0; row < rect.map.height; row++) {
      for (let col = rect.left; col < rect.right; col++) {
        const cellPos = rect.map.map[row * rect.map.width + col];
        const cell = rect.table.nodeAt(cellPos);
        if (cell) tr.setNodeMarkup(rect.tableStart + cellPos, undefined, { ...cell.attrs, align });
      }
    }
    dispatch(tr);
  }
  return true;
};

/** Puts the cursor in a cell of the table that has it (after a row or column moved or was added). */
const cursorTo = (row: number, col: number) => ({ state, tr, dispatch }) => {
  const rect = position(state)?.rect;
  if (!rect) return false;
  const r = Math.max(0, Math.min(row, rect.map.height - 1));
  const c = Math.max(0, Math.min(col, rect.map.width - 1));
  const cellPos = rect.tableStart + rect.map.map[r * rect.map.width + c];
  if (dispatch) tr.setSelection(TextSelection.near(tr.doc.resolve(cellPos + 1)));
  return true;
};

const moveRow = (by: number) => ({ state, dispatch }) => {
  const pos = position(state);
  if (!pos) return false;
  const to = pos.row + by;
  if (to < 0 || to >= pos.rows) return false;
  return moveTableRow({ from: pos.row, to, select: true })(state, dispatch);
};

const moveColumn = (by: number) => ({ state, dispatch }) => {
  const pos = position(state);
  if (!pos) return false;
  const to = pos.col + by;
  if (to < 0 || to >= pos.cols) return false;
  return moveTableColumn({ from: pos.col, to, select: true })(state, dispatch);
};

export function TableMenu({ editor }: { editor: any }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const pos = e.isActive("table") ? position(e.state) : null;
      return {
        pos: pos && { row: pos.row, col: pos.col, rows: pos.rows, cols: pos.cols },
        align: (e.getAttributes("tableCell").align || e.getAttributes("tableHeader").align || null) as Align,
        header: e.isActive("tableHeader"),
      };
    },
  });
  const pos = state?.pos;

  const run = (command: (chain: any) => any) => command(editor.chain().focus()).run();
  // The cursor follows the row or column it acted on.
  const at = (row: number, col: number) => (c) => c.command(cursorTo(row, col));
  const r = pos?.row ?? 0;
  const k = pos?.col ?? 0;

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="tableMenu"
      shouldShow={({ editor: e }) => e.isEditable && e.isActive("table")}
      getReferencedVirtualElement={() => {
        const table = tableAtSelection(editor);
        return table ? { getBoundingClientRect: () => table.getBoundingClientRect() } : null;
      }}
      options={{ placement: "top-start", offset: 6, flip: false }}
      className="z-20 flex flex-wrap items-center gap-0.5 rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
    >
      <Group label={pos ? `${__("Row")} ${pos.row + 1}/${pos.rows}` : __("Row")}>
        <Btn icon={BetweenHorizontalStart} label="Insert row above" onClick={() => run((c) => at(r, k)(c.addRowBefore()))} />
        <Btn icon={BetweenHorizontalEnd} label="Insert row below" onClick={() => run((c) => at(r + 1, k)(c.addRowAfter()))} />
        <Btn icon={ArrowUp} label="Move row up" disabled={!pos || pos.row <= 0} onClick={() => run((c) => at(r - 1, k)(c.command(moveRow(-1))))} />
        <Btn icon={ArrowDown} label="Move row down" disabled={!pos || pos.row >= pos.rows - 1} onClick={() => run((c) => at(r + 1, k)(c.command(moveRow(1))))} />
        <Btn icon={Trash2} label="Delete row" danger onClick={() => run((c) => c.deleteRow())} />
      </Group>
      <Sep />
      <Group label={pos ? `${__("Column")} ${pos.col + 1}/${pos.cols}` : __("Column")}>
        <Btn icon={BetweenVerticalStart} label="Insert column left" onClick={() => run((c) => at(r, k)(c.addColumnBefore()))} />
        <Btn icon={BetweenVerticalEnd} label="Insert column right" onClick={() => run((c) => at(r, k + 1)(c.addColumnAfter()))} />
        <Btn icon={ArrowLeft} label="Move column left" disabled={!pos || pos.col <= 0} onClick={() => run((c) => at(r, k - 1)(c.command(moveColumn(-1))))} />
        <Btn icon={ArrowRight} label="Move column right" disabled={!pos || pos.col >= pos.cols - 1} onClick={() => run((c) => at(r, k + 1)(c.command(moveColumn(1))))} />
        <Btn icon={TextAlignStart} label="Align left" active={state?.align === "left"} onClick={() => run((c) => c.command(alignColumn(state?.align === "left" ? null : "left")))} />
        <Btn icon={TextAlignCenter} label="Align center" active={state?.align === "center"} onClick={() => run((c) => c.command(alignColumn(state?.align === "center" ? null : "center")))} />
        <Btn icon={TextAlignEnd} label="Align right" active={state?.align === "right"} onClick={() => run((c) => c.command(alignColumn(state?.align === "right" ? null : "right")))} />
        <Btn icon={Trash2} label="Delete column" danger onClick={() => run((c) => c.deleteColumn())} />
      </Group>
      <Sep />
      <Btn icon={PanelTop} label="Header row" active={state?.header} onClick={() => run((c) => c.toggleHeaderRow())} />
      <Btn icon={Grid2x2X} label="Delete table" danger onClick={() => run((c) => c.deleteTable())} />
    </BubbleMenu>
  );
}

const Sep = () => <span className="mx-1 h-5 w-px self-center bg-border" />;

function Group({ label, children }: Record<string, any>) {
  return (
    <div className="flex items-center gap-0.5">
      <span className="px-1 text-[11px] font-medium tabular-nums text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function Btn({ icon: Icon, label, onClick, active, disabled, danger }: Record<string, any>) {
  return (
    <button
      type="button"
      title={__(label)}
      aria-label={__(label)}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "inline-flex size-7 items-center justify-center rounded hover:bg-accent disabled:pointer-events-none disabled:opacity-40",
        active && "bg-accent text-primary",
        danger && "hover:text-destructive",
      )}
    >
      <Icon className="size-4" />
    </button>
  );
}
