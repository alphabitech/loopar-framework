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

let iconsByName = null;
const getIconsByName = async () => {
  if (!iconsByName) iconsByName = new Map((await getIcons()).map((icon) => [icon.name, icon]));
  return iconsByName;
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

    const byName = await getIconsByName();
    const icons = {};
    for (const name of names) {
      const icon = byName.get(name);
      if (icon) icons[name] = { svg: icon.formattedValue, source: icon.source, hex: icon.hex ?? null };
    }
    return { icons };
  }
}