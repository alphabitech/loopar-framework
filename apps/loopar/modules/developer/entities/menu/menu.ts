
'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './menu.def.ts';

/** The entity's fields, read by TypeScript from its definition (menu.def.ts). */
export default interface Menu extends FieldsOf<typeof entityDefinition> {}

export default class Menu extends BaseDocument {
    constructor(props) {
        super(props);
    }
}