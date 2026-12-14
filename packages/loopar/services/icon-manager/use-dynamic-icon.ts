import { useContext, useEffect, useState } from "react";
import iconManager from "./icon-manager";
import { RenderedIcons } from "./rendered-icons";

export function useDynamicIcon(icon?) {
  const value = icon?.value;
  const formattedValue = icon?.formattedValue;
  // Server render: note it, so its SVG goes to the client with the page.
  useContext(RenderedIcons)?.add(value);

  const [svgData, setSvgData] = useState(() =>
    value ? iconManager.getCached(value) : null
  );

  useEffect(() => {
    if (!value) {
      setSvgData(null);
      return undefined;
    }

    const result = iconManager.resolve(icon);

    if (result && !(result instanceof Promise)) {
      setSvgData(result);
      return undefined;
    }

    let cancelled = false;
    Promise.resolve(result).then((entry) => {
      if (!cancelled && entry) setSvgData(entry);
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, formattedValue]);

  return svgData;
}

export default useDynamicIcon;
