
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './reset-password.def.ts';

export default interface ResetPassword extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], ResetPassword> {} }

export default class ResetPassword extends BaseDocument {
    constructor(props){
        super(props);
    }

}