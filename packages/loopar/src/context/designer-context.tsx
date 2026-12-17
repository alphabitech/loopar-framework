import { createContext, useContext } from 'solid-js';

/**
 * The designer state an element reads. Every value is a plain field read
 * through the context object: the designer provides an object whose fields
 * are getters over its signals, so `designer.designerMode` stays reactive.
 */
export const DesignerContext = createContext<any>({
  designerMode: false,
  designerRef: null,
  toggleDesign: () => {},
  design: false,
  currentDropZone: null,
  setCurrentDropZone: () => {},
  currentDragging: null,
  setCurrentDragging: () => {},
  dropping: false,
  setDropping: () => {},
  movement: null,
  setMovement: () => {},
  designing: false,
});

export const useDesigner = () => useContext(DesignerContext);
