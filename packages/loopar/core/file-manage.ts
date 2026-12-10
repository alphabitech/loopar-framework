import path from "pathe";
import { loopar } from "./loopar.ts";
import fs, { access, existsSync } from 'fs';
import { pathToFileURL } from 'url';
import { findSource, isSourceExtension, sourcePath, SOURCE_FILE_RE, GENERATED_SOURCE_EXTENSION } from './source-files.ts';
import { readDefinition } from './global/definition-file.ts';

class FileManage {
  async makeFile(destiny, name, content, ext = 'js', replace = false) {
    const filePath = loopar.makePath(loopar.pathRoot, destiny, this.fileName(name, ext));
    const folderPath = path.dirname(filePath);

    try {
      if (!replace) {
        // A model or controller already written in the other language
        // (invoice.ts for a requested invoice.js) counts as existing too.
        if (isSourceExtension(ext) && findSource(filePath.slice(0, -(ext.length + 1)))) return;
        if (existsSync(filePath) && ['jsx', 'tsx', 'sqlite'].includes(ext)) return;
      }
    } catch (e) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      fs.mkdir(folderPath, { recursive: true }, (err) => {
        if (err) return reject(new Error(String(err)));
        resolve();
      });
    });
    
    return new Promise<void>((resolve, reject) => {
      fs.writeFile(filePath, content, (err) => {
        if (err) return reject(new Error(String(err)));
        resolve();
      });
    });
  }

  async existFile(fileRoute) {
    const isRelative = fileRoute.startsWith("./");
    return new Promise(resolve => {
      access(isRelative ? path.resolve(fileRoute) : path.resolve(loopar.makePath(loopar.pathRoot, fileRoute)), (err) => {
        return resolve(!err);
      });
    });
  }

  /**
   * The existing source file (`.ts` or `.js`) for a route given without
   * extension (`apps/erp/installer`), as an absolute path, or null.
   */
  findSourceFile(fileRoute) {
    const isRelative = fileRoute.startsWith('.');
    return findSource(isRelative ? path.resolve(fileRoute) : path.resolve(loopar.makePath(loopar.pathRoot, fileRoute)));
  }

  existFileSync(fileRoute) {
    const isRelative = fileRoute.startsWith('.');
    const route = isRelative ? path.resolve(fileRoute) : path.resolve(loopar.makePath(loopar.pathRoot, fileRoute));

    try {
      fs.accessSync(route);
      return true;
    } catch (e) {
      return false;
    }
  }

  async existFolder(folderRoute) {
    return new Promise(resolve => {
      access(path.resolve(loopar.makePath(loopar.pathRoot, folderRoute)), (err) => {
        return resolve(!err);
      });
    });
  }

  /*async importFile(fileRoute, onError = null) {
     const isRelative = fileRoute.startsWith('.');
     isRelative && console.log("Test is relative", path.resolve(fileRoute))
     const route = isRelative ? fileRoute : loopar.makePath(loopar.pathRoot, fileRoute);

     try {
        if (!this.existFileSync(fileRoute)) {
           onError ? onError(`File ${fileRoute} not found`) : loopar.throw(`File ${fileRoute} not found`);
        } else {
           return await import(route);
        }
     } catch (e) {
        throw new Error(e + ` ${fileRoute}`);
     }

  }*/

  /**
   * Import the default export of a file. `fileRote` may omit the extension
   * (`.../invoice`, `.../invoice-controller`): the `.ts` or `.js` that exists
   * is loaded (source-files.js).
   */
  async importClass(fileRote: string, onError?: ((error: unknown) => void) | false) {
    const isRelative = fileRote.startsWith('.');
    const moduleName = fileRote.split('/').pop().split('.')[0];

    try {
      let normalizedPath = path.resolve(isRelative ? fileRote : path.join(loopar.pathRoot, fileRote));
      if (!SOURCE_FILE_RE.test(normalizedPath)) normalizedPath = sourcePath(normalizedPath);
      normalizedPath = pathToFileURL(normalizedPath).href;
 
      const Class = await import(normalizedPath);
      return Class.default;
    } catch (e) {
      if (e.code == 'ERR_MODULE_NOT_FOUND') {
        const moduleNotFoundName = e.message.split('imported from')[0]?.split('/').pop().split('.')[0];

        if (moduleNotFoundName == moduleName) {
          if (typeof onError === 'function' && !onError.prototype) {
            return onError(`File ${fileRote} not found`);
          } else if (typeof onError != "object") {
            return onError;
          } else {
            return loopar.throw({
              code: 404,
              message: `File ${fileRote} not found`
            });
          }
        } else {
          return loopar.throw({
            code: 500,
            message: `${e} ${fileRote},\n\nPlease check your dependencies and imports in the file ${fileRote}`
          });
        }
      }

      return loopar.throw({
        code: 500,
        message: `${e} ${fileRote}`
      });
    }
  }

  async makeFolder(...args) {
    const folderPath =  loopar.makePath(loopar.pathRoot, ...args);

    return new Promise<void>(resolve => {
      fs.mkdir(folderPath, { recursive: true }, (err) => {
        if (err) throw new Error(String(err));
        resolve();
      });
    });
  }

  /** Delete a file. For a source file (js/ts) whichever of the two exists goes. */
  async deleteFile(destiny, name, ext = GENERATED_SOURCE_EXTENSION) {
    let filePath = loopar.makePath(loopar.pathRoot, destiny, this.fileName(name, ext));
    if (isSourceExtension(ext)) filePath = findSource(filePath.slice(0, -(ext.length + 1))) ?? filePath;
    if (!existsSync(filePath)) return false;
    await fs.promises.unlink(filePath);
    return true;
  }

  async deleteFolder(destiny, name) {
    const folderPath = loopar.makePath(loopar.pathRoot, destiny, name);

    // fs.rmdir's `recursive` is deprecated (DEP0147): fs.rm removes a folder and its contents.
    return new Promise<void>(resolve => {
      fs.rm(folderPath, { recursive: true }, (err) => {
        if (err) throw new Error(String(err));
        resolve();
      });
    });
  }

  /**
   * Writes a class file. `FIELDS` (an entity name) adds the declarations that
   * give the model its entity's fields, read from its definition
   * (<name>.def.ts), and register it in LooparDocuments under the entity's
   * name (read from the definition too: the line is the same in every model).
   */
  async makeClass(destiny, name, { IMPORTS = {}, EXTENDS = null, FIELDS = null }: { IMPORTS?: Record<string, string>; EXTENDS?: string | null; FIELDS?: string | null } = {}, importer_type = '', ext = GENERATED_SOURCE_EXTENSION) {
    const _EXTENDS = EXTENDS ? ` extends ${EXTENDS}` : '';
    const CONSTRUCTOR = EXTENDS ? `super(props);` : 'Object.assign(this, props);';

    name = this.className(name);
    const fileName = this.fileName(name);

    const o = importer_type === 'default' ? '' : '{';
    const c = importer_type === 'default' ? '' : '}';

    const classContent = `
'use strict';

${Object.entries(IMPORTS).map(([ref, file]) => `import ${o}${ref}${c} from '${file}';`).join('\n')}${FIELDS ? `\nimport type definition from './${fileName.replace(/\.js$/, '')}.def.ts';` : ''}

${FIELDS ? `export default interface ${name} extends FieldsOf<typeof definition> {}\ndeclare global { interface LooparDocuments extends Record<(typeof definition)["name"], ${name}> {} }\n\n` : ''}export default class ${name}${_EXTENDS} {
    constructor(props){
        ${CONSTRUCTOR}
    }
}`;

    return await this.makeFile(destiny, name, classContent, ext);
  }
  
  fileName(name, ext = 'js') {
    return `${loopar.utils.lowercase(loopar.utils.decamelize(name, { separator: '-' }))}.${ext}`;
  }

  folderName(name) {
    return loopar.utils.lowercase(loopar.utils.decamelize(name, { separator: '-' }));
  }

  className(name) {
    return name.replace(/\s/g, '');
  }

  getConfigFile(fileName: string, _path: string | null = null): Record<string, any> {
    // Outside a tenant there is no sites/<tenant>/config to read.
    if (!_path && !loopar.tenantId) return {};
    const pathFile = this.fileName((`./${_path || path.join("sites", loopar.tenantId, "config")}/${fileName}`), 'json');
    // An entity defined as code (<entity>.def.ts) is read from it.
    if (_path) {
      const definition = readDefinition(this.configBase(fileName, _path));
      if (definition) return definition;
    }
    try {
      const data = fs.readFileSync(path.resolve(loopar.pathRoot, pathFile), 'utf8');
      return loopar.utils.isJSON(data) ? JSON.parse(data) : {};
    } catch (error) {
      return {};
    }
  }

  /** The structure an entity's definition declares (its .def.ts): the source, never the database copy. */
  getStructure(ref: { __NAME__: string; __ROOT__: string } | null | undefined): any[] {
    if (!ref) return [];
    return loopar.utils.JSONparse(this.getConfigFile(ref.__NAME__, ref.__ROOT__)?.doc_structure, []) || [];
  }

  /** Absolute path of `<_path>/<fileName>` without extension: where its .json or .def.ts lives. */
  configBase(fileName: string, _path: string) {
    const pathFile = this.fileName(`./${_path}/${fileName}`, 'json');
    return path.resolve(loopar.pathRoot, pathFile).slice(0, -'.json'.length);
  }

  async setConfigFile(fileName, data, p = null) {
    // Without a tenant the path collapsed to sites/config/<file>: a stray
    // file at the root of sites/ instead of the tenant's own config.
    if (!p && !loopar.tenantId) {
      throw new Error(`[config] "${fileName}" can't be saved outside a tenant context`);
    }
    const dirPath = p || path.join("sites", loopar.tenantId, `config`);

    await this.makeFile(dirPath, fileName, JSON.stringify(data, null, 2), 'json');
  }

  getAppData(appName) {
    return this.getConfigFile("installer", loopar.makePath('apps', appName));
  }
}

export const fileManage = new FileManage();