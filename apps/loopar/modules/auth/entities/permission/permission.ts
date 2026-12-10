
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './permission.def.ts';

/** The entity's fields, read by TypeScript from its definition (permission.def.ts). */
export default interface Permission extends FieldsOf<typeof entityDefinition> {}

export default class Permission extends BaseDocument {
    constructor(props){
        super(props);
    }
}