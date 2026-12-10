
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './user-role.def.ts';

/** The entity's fields, read by TypeScript from its definition (user-role.def.ts). */
export default interface UserRole extends FieldsOf<typeof entityDefinition> {}

export default class UserRole extends BaseDocument {
    constructor(props){
        super(props);
    }
}