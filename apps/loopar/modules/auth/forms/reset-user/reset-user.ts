
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './reset-user.def.ts';

export default interface ResetUser extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], ResetUser> {} }

export default class ResetUser extends BaseDocument {
    constructor(props){
        super(props);
    }
}