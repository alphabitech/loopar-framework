import { elementsDict } from "@global/element-definition";
import type { Dragging } from "./drag-and-drop-context";

/**
 * Whether the zone `node` (the container of an element of type `element`)
 * takes the dragged element: a row takes only cols, and elements that live
 * in one container (col → row, tab → tabs…) only go there.
 */
export function acceptsDrop(node: string, element: string | undefined, dragged: Dragging | null) {
  if (!dragged || dragged.node === node) return false;
  if (element === ROW && dragged.el?.element !== COL) return false;
  const requiredParent = elementsDict[dragged.el?.element]?.def?.parent;
  return !requiredParent || element === requiredParent;
}

/**
 * The zone under the pointer that takes the dragged element: the nearest
 * container around the point, or — over a container element's own frame
 * (its title, padding) — that element's zone. Zones inside the dragged
 * element are skipped.
 */
export function dropZoneAt(x: number, y: number, dragged: Dragging) {
  let el = document.elementFromPoint(x, y) as HTMLElement | null;
  const takes = (zone: HTMLElement | null) =>
    !!zone && !dragged.ref?.contains(zone) && acceptsDrop(zone.dataset.dropNode, zone.dataset.dropElement || undefined, dragged);

  while (el) {
    if (el.dataset?.dropNode) {
      if (takes(el)) return el.dataset.dropNode;
    } else if (el.dataset?.nodeKey) {
      const own = el.querySelector<HTMLElement>("[data-drop-node]");
      if (own && own.closest("[data-node-key]") === el && takes(own)) return own.dataset.dropNode;
    }
    el = el.parentElement;
  }
  return null;
}
