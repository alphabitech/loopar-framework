'use strict'

import { __ } from '../global/i18n.js';
import BaseController from './base-controller.ts';
import { loopar } from "loopar";
import {parseDocStructure} from '../document/tools.js';
import { resolvePageSeo, pageSeoTags } from '../global/page-seo.js';
import { translationLayer } from '../global/i18n-content.js';
import { requestLanguage, siteDefaultLanguage } from '../server/i18n.js';
import { siteOrigin } from '../global/seo.js';
import type { EntityRef } from '../types.ts';

/**
 * Head tags of a website page, in the language of the request: its `seo`
 * settings with the page's translations applied.
 */
/**
 * Head tags of a record's detail: the listing page's tags with the title and
 * description replaced by the record's own, so each detail is described by
 * its record and not by the page that lists it.
 */
function detailSeoTags(tags, detail) {
  const replaced = new Set(["og:title", ...(detail?.description ? ["description", "og:description"] : [])]);
  const out = tags.filter(t => !replaced.has(t.attrs.name) && !replaced.has(t.attrs.property));
  if (detail?.title) out.push({ tag: "meta", attrs: { property: "og:title", content: detail.title } });
  if (detail?.description) {
    out.push({ tag: "meta", attrs: { name: "description", content: detail.description } });
    out.push({ tag: "meta", attrs: { property: "og:description", content: detail.description } });
  }
  return out;
}

function pageSeo(page, req) {
  const language = requestLanguage();
  const layer = page?.translations && language !== siteDefaultLanguage()
    ? translationLayer(page.translations, language)
    : null;
  const seo = resolvePageSeo(page?.seo, layer);
  return { seo, tags: pageSeoTags(seo, { origin: siteOrigin(req) }) };
}

/**
 * What parseDocStructure reports back about a detail route (`/<page>/<slug>`):
 * whether a collection matched the slug, and the record's title and SEO.
 */
interface DetailRequestContext {
  slug: string | null;
  app: string | null;
  query: Record<string, any>;
  _anyDetailMatched?: boolean;
  _detailTitle?: string;
  _detailSeo?: { title?: string; description?: string; [key: string]: unknown };
}

export default class SingleController extends BaseController {
  static inheritedActions = ['view', 'update', 'print'];
  
  constructor(props) {
    super(props);

    this.action === 'list' && this.redirect('update');
  }

  async getParent(){
    return await loopar.db.getValue('Menu Item', "page", {page: this.document});
  }

  async sendAction(action) {
    await this.beforeAction();
    const selfAction = `${loopar.utils.Capitalize(action)}`;

    if (typeof this[`publicAction${selfAction}`] == 'function' && !this.isRevokedPublicAction(action)) {
      return await this[`publicAction${selfAction}`]();
    }else if(typeof this[`action${selfAction}`] == 'function'){
      return await this[`action${selfAction}`]();
    }else{
      return await this.sendDocument(action);
    }
  }

  /* async actionView() {
    return await this.sendDocument();
  } */

  async publicActionCollection(action = this.document, data = {}) {
    const webApp = loopar.webApp || { menu_items: [] };
    const { collection, detailSlug } = this.query;

    if (!collection || !detailSlug) {
      return loopar.throw({
        code: 404,
        message: "Collection viewer requires ?collection= and ?detailSlug=.",
      });
    }

    const requestContext: DetailRequestContext = {
      slug: detailSlug,
      app: webApp?.name || null,
      query: this.query || {},
    };

    const doc_structure = await parseDocStructure(JSON.stringify([
      {
        element: "collection_view",
        data: {
          options: collection,
          // Comments only where the entity enables them (posts, projects…).
          enable_comments: loopar.utils.trueToBinary(loopar.getRef(collection)?.enable_comments),
        },
      },
    ]), true, this.document, requestContext);

    if (!requestContext._anyDetailMatched) {
      return loopar.throw({
        code: 404,
        message: `Page not found: ${collection}/${detailSlug}`,
      });
    }

    const preloadedItem = doc_structure?.[0]?.data?.preloaded?.item;

    this.client = 'page';
    return await this.render({
      Entity: {
        name: "Page Viewer",
        doc_structure: JSON.stringify(doc_structure),
        
      },
      activeParentMenu: await this.getParent(),
      __DOCUMENT_TITLE__: preloadedItem?.title || detailSlug,
      exactTitle: requestContext._detailSeo?.title || preloadedItem?.title || null,
      seo_tags: detailSeoTags([], requestContext._detailSeo),
      __DETAIL_SLUG__: detailSlug,
      ...data,
    });
  }

  /**
   * Resolves the menu item a URL segment names, the same way the router
   * resolves the first segment (`toEntityKey`: case, spaces, `-` and `_`
   * don't matter), so `/doc/getting-started` and `/Doc/Getting Started`
   * land on the same item. Descendants of the current page's root menu
   * win over items elsewhere in the tree, so a repeated link (two
   * "Overview" under different parents) resolves inside its own section.
   */
  #resolveMenu(menuItems, action) {
    const key = loopar.utils.toEntityKey;
    const target = key(action);
    if (!target) return null;

    const matches = (item, field) => item[field] && key(item[field]) === target;
    const find = (items) =>
      items.find(item => matches(item, "link")) || items.find(item => matches(item, "page"));

    const roots = menuItems.filter(item => !item.parent_menu && key(item.page) === key(this.document));
    const descendants = [];
    const walk = (parentLink) => {
      for (const item of menuItems) {
        if (item.parent_menu && key(item.parent_menu) === key(parentLink) && !descendants.includes(item)) {
          descendants.push(item);
          walk(item.link);
        }
      }
    };
    roots.forEach(root => walk(root.link));

    return find(descendants) || find(menuItems) || null;
  }

  async sendDocument(action=this.document, data={}) {
    const webApp = loopar.webApp || { menu_items: [] };
    const menu = this.#resolveMenu(webApp.menu_items || [], action);

    let pageDocName;
    let detailSlug = null;

    if (menu) {
      pageDocName = menu.page;
    } else if (action === this.document) {
      pageDocName = this.document;
    } else {
      pageDocName = this.document;
      detailSlug = action;
    }

    const requestContext: DetailRequestContext = {
      slug: detailSlug,
      app: webApp?.name || null,
      query: this.query || {},
    };

    const document = await loopar.getDocument(pageDocName, undefined, null, { requestContext });

    if (detailSlug && !requestContext._anyDetailMatched) {
      return loopar.throw({
        code: 404,
        message: `Page not found: ${this.document}/${detailSlug}`,
      });
    }

    const pageRef = (loopar.getRef(document.__ENTITY__?.name) || {}) as Partial<EntityRef>;
    const head = pageSeo(document.__ENTITY__, this.req);

    return await this.render({
      Entity: {
        name: document.__ENTITY__?.name,
        // The desk trail (app › module › page) places the page by its module.
        module: document.__ENTITY__?.module || pageRef.__MODULE__ || null,
        background_image: document.__ENTITY__?.background_image,
        doc_structure: document.__ENTITY__?.doc_structure || "[{}]",
        enable_history: loopar.utils.trueToBinary(pageRef.enable_history),
        enable_comments: loopar.utils.trueToBinary(pageRef.enable_comments),
        require_login_to_comment: loopar.utils.trueToBinary(pageRef.require_login_to_comment),
      },
      activeParentMenu: await this.getParent(),
      __DOCUMENT_TITLE__: requestContext._detailTitle || (menu?.link ? __(menu.link) : this.document),
      exactTitle: requestContext._detailSeo?.title || requestContext._detailTitle || head.seo.title || null,
      // A record's detail has its own title and description: the page's would describe the listing.
      seo_tags: requestContext._detailTitle ? detailSeoTags(head.tags, requestContext._detailSeo) : head.tags,
      ...(detailSlug? { __DETAIL_SLUG__: detailSlug } : {}),
      ...data,
    });
  }
}