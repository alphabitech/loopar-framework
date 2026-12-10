
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './reset-password.def.ts';

export default interface ResetPassword extends FieldsOf<typeof definition> {}

export default class ResetPassword extends BaseDocument {
    constructor(props){
        super(props);
    }

}