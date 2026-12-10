
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './side-menu.def.ts';

/** The entity's fields, read by TypeScript from its definition (side-menu.def.ts). */
export default interface SideMenu extends FieldsOf<typeof entityDefinition> {}

export default class SideMenu extends BaseDocument {
    constructor(props){
        super(props);
    }
}