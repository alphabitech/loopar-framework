import { createEffect, createSignal, Match, Switch } from "solid-js";
import loopar from "loopar";
import { cn } from "@cn/lib/utils";
import { useDesigner } from "@context/designer-context";
import { DashboardBoard } from "@loopar/components/desk/dashboard-board";
import { __ } from "@global/i18n";

/** Desk page element: a whole Dashboard record, embedded. */
export default function Dashboard(props?) {
  const designer = useDesigner();
  const data = (): Record<string, any> => props.data || {};
  const [board, setBoard] = createSignal<any>(null, { ownedWrite: true });

  createEffect(
    () => (designer.designerMode ? null : data().dashboard),
    (name) => {
      if (!name) return;
      let alive = true;
      loopar.call("Dashboard", "board", { query: { name }, freeze: false })
        .then((r) => alive && setBoard(r || {}))
        .catch((e) => alive && setBoard({ issue: e?.message || "Could not load" }));
      return () => { alive = false; };
    },
  );

  return (
    <Switch>
      <Match when={designer.designerMode}>
        <div class={cn("w-full rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground", props.class)}>
          {__("Dashboard:")} {data().dashboard || "pick one in the element editor"}
        </div>
      </Match>
      <Match when={!board()}><div class={cn("w-full p-6 text-sm text-muted-foreground", props.class)}>…</div></Match>
      <Match when={board().denied}>{null}</Match>
      <Match when={board().issue}><div class={cn("w-full p-6 text-sm text-muted-foreground", props.class)}>{board().issue}</div></Match>
      <Match when={true}>
        <div class={cn("w-full", props.class)}>
          <DashboardBoard
            name={board().name}
            title={data().label || board().name}
            description={loopar.utils.trueValue(data().show_description) ? board().description : null}
            items={board().items}
            link="open"
          />
        </div>
      </Match>
    </Switch>
  );
}

Dashboard.dontHaveMetaElements = ["name", "text"];

Dashboard.metaFields = () => [
  {
    group: "content",
    elements: {
      dashboard: { element: CONNECTION, data: { label: "Dashboard", options: "Dashboard" } },
      show_description: { element: SWITCH, data: { label: "Show description" } },
    },
  },
];
