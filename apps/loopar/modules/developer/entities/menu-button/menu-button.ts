
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './menu-button.def.ts';

/** The entity's fields, read by TypeScript from its definition (menu-button.def.ts). */
export default interface MenuButton extends FieldsOf<typeof entityDefinition> {}

export default class MenuButton extends BaseDocument {
    constructor(props){
        super(props);
    }
}