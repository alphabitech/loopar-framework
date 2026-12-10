import Installer from "../installer/installer.ts";
import type definition from './update.def.ts';

export default interface Update extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Update> {} }

export default class Update extends Installer {}