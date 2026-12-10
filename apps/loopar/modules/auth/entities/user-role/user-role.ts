
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './user-role.def.ts';

export default interface UserRole extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], UserRole> {} }

export default class UserRole extends BaseDocument {
    constructor(props){
        super(props);
    }
}