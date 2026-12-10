
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './reset-password-request.def.ts';

/** The entity's fields, read by TypeScript from its definition (reset-password-request.def.ts). */
export default interface ResetPasswordRequest extends FieldsOf<typeof entityDefinition> {}

export default class ResetPasswordRequest extends BaseDocument {
    constructor(props){
        super(props);
    }
}