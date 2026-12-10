import Installer from "../installer/installer.ts";
import type definition from './update.def.ts';

export default interface Update extends FieldsOf<typeof definition> {}

export default class Update extends Installer {}