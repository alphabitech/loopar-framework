
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './reset-password-request.def.ts';

export default interface ResetPasswordRequest extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], ResetPasswordRequest> {} }

export default class ResetPasswordRequest extends BaseDocument {
    constructor(props){
        super(props);
    }
}