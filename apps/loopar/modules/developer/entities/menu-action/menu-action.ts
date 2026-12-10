
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './menu-action.def.ts';

/** The entity's fields, read by TypeScript from its definition (menu-action.def.ts). */
export default interface MenuAction extends FieldsOf<typeof entityDefinition> {}

export default class MenuAction extends BaseDocument {
    constructor(props){
        super(props);
    }
}