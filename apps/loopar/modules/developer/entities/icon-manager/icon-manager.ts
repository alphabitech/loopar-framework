
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './icon-manager.def.ts';

/** The entity's fields, read by TypeScript from its definition (icon-manager.def.ts). */
export default interface IconManager extends FieldsOf<typeof entityDefinition> {}

export default class IconManager extends BaseDocument {
    constructor(props){
        super(props);
    }
}