
'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './menu-item.def.ts';

/** The entity's fields, read by TypeScript from its definition (menu-item.def.ts). */
export default interface MenuItem extends FieldsOf<typeof entityDefinition> {}

export default class MenuItem extends BaseDocument {
    constructor(props) {
        super(props);
    }
}