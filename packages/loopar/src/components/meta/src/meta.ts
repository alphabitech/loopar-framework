import elementManage from "@@tools/element-manage";
import { elementsDict } from "@global/element-definition";

import fileManager from "@global/file-manager";
import {loopar} from "loopar";
import { createMemo, type Accessor } from "solid-js";

import { useDesigner } from "@context/designer-context";

export function designElementProps(el?) {
  if (!el.data) {
    const names = elementManage.elementName(el.element);
    el.node ??= names.key;
    el.data = elementsDict[el.element]?.def?.isWritable ? { label: names.label } : {};
  }

  return el;
};

const hasOwnKeys = (o?) => o && typeof o === "object" && Object.keys(o).length > 0;
const mergeStyle = (target?, addition?) => {
  if (!hasOwnKeys(addition)) return target;
  const base = hasOwnKeys(target) ? target : {};
  return { ...base, ...addition };
};

const parseCssText = (css?) => {
  if (typeof css !== "string" || !css.trim()) return null;
  const out: Record<string, any> = {};
  for (const decl of css.split(";")) {
    const [rawProp, ...rest] = decl.split(":");
    if (!rawProp || rest.length === 0) continue;
    const prop = rawProp.trim();
    const value = rest.join(":").trim();
    if (!prop || !value) continue;

    // Style objects use CSS property names (`background-color`), as the DOM does.
    out[prop.startsWith("--") ? prop : prop.toLowerCase()] = value;
  }
  return Object.keys(out).length > 0 ? out : null;
};

export const toCssText = (obj?) => {
  if (!obj || typeof obj !== "object") return "";
  const parts = [];
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined || value === null || value === "") continue;
    const cssKey = key.startsWith("--")
      ? key
      : key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    parts.push(`${cssKey}: ${value};`);
  }
  return parts.join(" ");
};

export function prepareMeta(metaProps?) {
  const out = { ...metaProps };
  out.data = out.data ? { ...out.data } : {};
  out.elements = out.elements || [];

  const data = out.data;

  const getSrc = () => fileManager.getMappedFiles(data.background_image) || [];

  const backgroundColor: Record<string, any> = {};
  if (data.background_color) {
    const color = loopar.utils.objToRGBA(data.background_color);
    if (color) {
      backgroundColor["background-color"] = color;
      backgroundColor["background-blend-mode"] = data.background_blend_mode || 'normal';
    }
  }

  if (data.background_image && data.background_image.length > 0) {
    const src = getSrc();
    if (src.length > 0) {
      const imageUrl = src[0].src || "/uploads/empty-image.svg";
      const backgroundImage = {
        "background-image": `url("${imageUrl}")`,
        "background-size": data.background_size || "cover",
        "background-position": data.background_position || "center",
        "background-repeat": data.background_repeat || "no-repeat",
        ...backgroundColor,
      };

      out.imageProps = { src: imageUrl };
      // Above-the-fold images (an image marked "Load Immediately", a
      // background marked "Priority"): announced in <head> so the browser
      // fetches them before it reaches the element (an inline-style
      // background is otherwise found only at layout).
      if (out.element === "image" ? data.eager : data.background_priority) out.priorityImage = imageUrl;

      if (out.element === "image") {
        out.imageProps.alt = data.alt || data.label || "";
        out.imageProps.title = data.description || "";
        out.coverProps = { style: { ...backgroundImage } };
      } else {
        const merged = mergeStyle(out.style, backgroundImage);
        if (hasOwnKeys(merged)) out.style = merged;
      }
    }
  }

  if (out.element !== "image") {
    const merged = mergeStyle(out.style, backgroundColor);
    if (hasOwnKeys(merged)) out.style = merged;
  }

  const parsedCss = parseCssText(data.inline_css);
  if (parsedCss) {
    out.style = mergeStyle(out.style, parsedCss);
  }

  return out;
}

/**
 * The element's render props (styles, background, image) from its meta, as
 * a memo. In the designer the element also gets its default name and label.
 */
export const useBuildMetaProps = (meta: Accessor<any>) => {
  const designer = useDesigner();

  return createMemo(() => {
    const mp = prepareMeta(meta());
    return designer.designerMode ? designElementProps(mp) : mp;
  });
};

export { evaluateCondition, extractFieldNames } from "@global/condition";
