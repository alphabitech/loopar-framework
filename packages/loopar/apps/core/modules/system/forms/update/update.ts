import Installer from "../installer/installer.ts";
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './update.def.ts';

/** The entity's fields, read by TypeScript from its definition (update.def.ts). */
export default interface Update extends FieldsOf<typeof entityDefinition> {}

export default class Update extends Installer {}