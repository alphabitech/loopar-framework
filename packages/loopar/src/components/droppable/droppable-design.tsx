import { DroppableContextProvider } from "./DroppableContext";
import { DroppableContainer } from "./droppable-container";

/** Designer drop zone: the zone's context (children's boxes, pointer handlers) and its container. */
export default function DesignDroppable(props?) {
  return (
    <DroppableContextProvider {...props}>
      <DroppableContainer {...props} />
    </DroppableContextProvider>
  );
}
