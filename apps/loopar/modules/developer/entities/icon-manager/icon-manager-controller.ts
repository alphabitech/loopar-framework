'use strict';

import { BaseController, loopar } from 'loopar';
import * as LucideStatic from "lucide-static";
import * as simpleIcons from "simple-icons";
import { existsSync, readFileSync } from 'fs';
import path from "pathe";

let iconsCache = null;

const siKey = (rawKey) => rawKey.charAt(0).toUpperCase() + rawKey.slice(1);

const getIcons = async () => {
  if (!iconsCache) {
    const enables = [];

    Object.keys(LucideStatic).forEach(name => {
      const kebabName = name.replace(/([a-z])([A-Z])/g, '$1-$2').replace(/Icon$/, '').toLowerCase();
      const svgPath = path.join(loopar.pathRoot, `node_modules/lucide-static/icons/${kebabName}.svg`);

      if (existsSync(svgPath)) enables.push({
        name,
        label: name,
        source: 'lucide',
        formattedValue: readFileSync(svgPath, 'utf-8'),
      });
    });

    Object.entries(simpleIcons).forEach(([rawKey, icon]) => {
      if (!rawKey.startsWith('si') || typeof icon?.svg !== 'string') return;
      const name = siKey(rawKey);
      enables.push({
        name,
        label: icon.title || name,
        source: 'simple-icons',
        hex: icon.hex,
        formattedValue: icon.svg,
      });
    });

    iconsCache = enables;
  }
  return iconsCache;
};

/**
 * SVG by name straight from the package exports — the same rule as the
 * server render (packages/loopar/services/icon-manager/server-icons.ts).
 * Lucide aliases (Building2 → BuildingComplex) have no file of their own.
 */
const exportedIconSvg = (name: string) => {
  if (/^Si[A-Z]/.test(name)) {
    const icon = (simpleIcons as Record<string, any>)[name.charAt(0).toLowerCase() + name.slice(1)];
    return typeof icon?.svg === 'string' ? { svg: icon.svg, source: 'simple-icons', hex: icon.hex ?? null } : null;
  }
  const svg = (LucideStatic as Record<string, any>)[name];
  return typeof svg === 'string' ? { svg: svg.trim(), source: 'lucide', hex: null } : null;
};

export default class IconManagerController extends BaseController {
  /** getSvgs: comma-separated icon names (query). */
  declare names?: string;

  constructor(props) {
    super(props);
  }

  async actionSearch() {
    const q = this.q || '';
    const page = parseInt(String(this.page || 1));
    const limit = parseInt(String(this.limit || 50));

    const allIcons = await getIcons();
    const filtered = (q && q.length > 0) 
      ? allIcons.filter(icon => 
          icon.name && icon.name.toLowerCase().includes(q.toLowerCase())
        )
      : allIcons;

    const total = filtered.length;
    const pages = Math.ceil(total / limit) || 1;
    const currentPage = Math.min(Math.max(1, page), pages);
    const start = (currentPage - 1) * limit;
    const end = start + limit;

    const rows = filtered.slice(start, end);

    return {
      rows,
      title_fields: ["label"],
      pagination: {
        page: currentPage,
        limit,
        total,
        pages
      }
    };
  }

  /**
   * SVG of several icons by name ({ icons: { name: { svg, source, hex } } }):
   * the icon manager asks for the icons a client-side navigation needs and
   * the server render didn't send. Unknown names are left out.
   */
  async publicActionGetSvgs() {
    const names = String(this.names || '')
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean)
      .slice(0, 200);
    if (!names.length) return { icons: {} };

    // Same resolution as the server render, so an icon SSR draws is also
    // served to a client-side render (e.g. the app launcher).
    const icons = {};
    for (const name of names) {
      const icon = exportedIconSvg(name);
      if (icon) icons[name] = icon;
    }
    return { icons };
  }
}