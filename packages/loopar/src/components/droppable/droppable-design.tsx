// Designer drop zone: DroppableContextProvider + DroppableContainer. Not yet
// ported to Solid (the designer is migrated as one piece).
import { DroppableContextProvider } from "./DroppableContext";
import { DroppableContainer } from "./droppable-container";

export default function DesignDroppable(props?) {
  return (
    <DroppableContextProvider {...props}>
      <DroppableContainer {...props} />
    </DroppableContextProvider>
  );
}
