
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './reset-password-request.def.ts';

export default interface ResetPasswordRequest extends FieldsOf<typeof definition> {}

export default class ResetPasswordRequest extends BaseDocument {
    constructor(props){
        super(props);
    }
}