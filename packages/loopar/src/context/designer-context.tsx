import { useContext, createContext} from 'react';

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