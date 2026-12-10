
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './side-menu-item.def.ts';

/** The entity's fields, read by TypeScript from its definition (side-menu-item.def.ts). */
export default interface SideMenuItem extends FieldsOf<typeof entityDefinition> {}

export default class SideMenuItem extends BaseDocument {
    constructor(props){
        super(props);
    }
}