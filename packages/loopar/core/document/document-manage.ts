import { applyContentLayer, translationLayer } from '../global/i18n-content.ts';
import { requestLanguage, siteDefaultLanguage } from '../server/i18n.ts';
import { DEFAULT_LANGUAGE } from '../global/i18n.ts';

/** Builders whose content is website text (base language: the site's default). */
const WEBSITE_BUILDERS = new Set(['Page Builder', 'Contact Form Builder']);
import { loopar } from '../loopar.ts';
import { fileManage } from "../file-manage.ts";
import { parseDocStructure } from "./tools.ts";
import { elementsDict } from '../global/element-definition.ts';
import { guardConstructorInput, trustedInput } from '../auth/field-access.ts';
import type { DocumentEntity } from '../types.ts';
import { syncDefinition } from './definition-sync.ts';
import { storageMessage } from '../global/audit.ts';

class DocumentManage {
  constructor(props) {
    Object.assign(this, props);
  }

  /** A record as a document; `ifNotFound`: 'throw' (default), 'new' (a new document), or the value to return. */
  async getDocument(document: string, name?: string | null, data: Record<string, any> | null = null, {ifNotFound = 'throw', parse=false, requestContext=null}: { ifNotFound?: unknown; parse?: boolean; requestContext?: object | null } = {}) {
    const ENTITY = await this.#GET_ENTITY(document, requestContext);
    await this.#syncRecordDefinition(ENTITY, name);
    // Without a name a record can't be found: looking it up would return the
    // first row (opened as a new record, then saved as a duplicate).
    const missingName = !ENTITY.is_single && (name === undefined || name === null || name === '');
    // Virtual entities have no table: their document loads its own data.
    const databaseData = (missingName || ENTITY.is_virtual) ? null : await loopar.db.getDoc(ENTITY, name, ENTITY.__REF__.__FIELDS__);

    if (databaseData) {
      // Field write policy, layer A: in a request, `data` is client input —
      // the fields this actor may not write keep their stored value.
      const input = await guardConstructorInput(ENTITY.name, data, { op: 'update', original: databaseData });
      // Pass the pre-parsed ENTITY through so newDocument doesn't trigger
      // a second parseDocStructure pass (which would re-execute side
      // effects like COLLECTION preload — losing the requestContext).
      // `databaseData` rides along as the stored baseline: save() checks the
      // protected/system fields against it (field write policy, layer B).
      // The merge is already filtered: trusted for newDocument.
      return await this.newDocument(document, trustedInput({ ...databaseData, ...(input || {}) }), name, parse, ENTITY, undefined, { ...databaseData });
    } else {
      if(ENTITY.is_virtual){
        return await this.newDocument(document, data, name, parse, ENTITY, ifNotFound);
      }

      if (ifNotFound === 'new') {
        return await this.newDocument(document, data, name, parse, ENTITY);
      }

      if (ifNotFound === 'throw') {
        loopar.throw({ code: 404, message: `${ENTITY.name} ${name}: not found` });
      }

      return ifNotFound;
    }
  }

  /**
   * A record that is itself a definition (an entity, a page… opened in its
   * designer): what its file says now is applied before it is read. The
   * designer would show an older structure, and saving it would write it
   * over the file.
   */
  async #syncRecordDefinition(ENTITY: DocumentEntity, name?: string | null) {
    if (!name || !ENTITY.__REF__?.is_builder) return;
    const ref = loopar.getRef(name);
    if (!ref?.__ROOT__ || ref.__ENTITY__ !== ENTITY.name) return;
    const definition = fileManage.getConfigFile(ref.__NAME__, ref.__ROOT__);
    if (definition?.__DEF_HASH__) await syncDefinition(definition);
  }

  async newDocument(document: string, data: Record<string, any> | null = {}, name?: string | null, parse = false, preParsedEntity: DocumentEntity | null = null, ifNotFound?: unknown, original: Record<string, any> | null = null) {
    // Reuse the ENTITY when the caller already parsed it (carrying the
    // request-scoped state in field.data.preloaded). Falls back to a
    // fresh parse for standalone callers — which is the original behaviour.
    const ENTITY = preParsedEntity || await this.#GET_ENTITY(document);
    // Field write policy, layer A: in a request, constructor data is client
    // input (unless trustedInput()) — a controller can't skip the filter.
    data = await guardConstructorInput(ENTITY.name, data, { op: original ? 'update' : 'create', original });
    const DOCUMENT = await this.#importDocument(ENTITY);
    const spacing = loopar.__installed__ && ENTITY.__REF__.is_child != 1 ?
      await loopar.db.getDoc("App", ENTITY.__REF__.__APP__, ["gap", "col_padding"]) : {};

    const instance = await new DOCUMENT({
      __ENTITY__: ENTITY,
      __DOCUMENT_NAME__: name,
      __DATA__: data || {},
      __IS_NEW__: !name,
      __SPACING__: spacing || {gap: 1, col_padding: "p-0"},
      __ORIGINAL__: original,
    });

    const result = await instance.__init__(ifNotFound);
    return result === undefined ? instance : result;
  }

  async #GET_ENTITY(document, requestContext = null) {
    const throwError = (type?: string) => {
      loopar.throw({
        code: 404,
        message: `${(type || "Entity")}: ${document} not found`,
      });
    }

    let ENTITY = null;

    let ref = loopar.getRef(document);
    if (!ref) return throwError();

    // Its rows aren't documents: no model, no hooks, nobody's to open.
    if (ref.is_storage) loopar.throw({ code: 400, message: storageMessage(ref.__NAME__) });

    const entityName = ref.__ENTITY__;

    /**Testing get fileRef only */
    ENTITY = fileManage.getConfigFile(document, ref.__ROOT__);

    if (!ENTITY) return throwError(entityName);

    // Defined as code: this tenant applies the file first if it changed.
    // (It rebuilds the refs when it applies something: take the new one.)
    if (ENTITY.__DEF_HASH__ && await syncDefinition(ENTITY)) ref = loopar.getRef(document);

    if (ENTITY.doc_structure) {
      if (Array.isArray(ENTITY.doc_structure)) {
        ENTITY.doc_structure = JSON.stringify(ENTITY.doc_structure);
      }

      let structure = loopar.utils.JSONparse(ENTITY.doc_structure, ENTITY.doc_structure);

      // The definition's language layer (by node key and prop) replaces its
      // texts: on website pages, written in the site's default language, it
      // is the page in another language; on entities and forms, written in
      // English, it overrides the dictionary for those elements.
      const language = requestLanguage();
      const base = WEBSITE_BUILDERS.has(ENTITY.__ENTITY__) ? siteDefaultLanguage() : DEFAULT_LANGUAGE;
      const layer = ENTITY.translations && language !== base
        ? translationLayer(ENTITY.translations, language)
        : null;
      if (layer) structure = applyContentLayer(structure, layer, (el) => elementsDict[el]?.def);

      ENTITY.doc_structure = JSON.stringify(
        await parseDocStructure(structure, true, document, requestContext, ref.__APP__)
      );
    }

    ENTITY.is_single ??= ref.is_single;
    ENTITY.__REF__ = ref;
    return ENTITY;
  }

  async #importDocument(ENTITY) {
    const documentPathFile = loopar.makePath(ENTITY.__REF__.__ROOT__, ENTITY.name);

    return fileManage.importClass(documentPathFile, (e) => {
      console.log("importDocument err", e);
      loopar.throw({ code: 404, message: `Document ${ENTITY.name} not found` });
    });
  }
}

export const documentManage = new DocumentManage({})