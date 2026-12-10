
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './permission.def.ts';

export default interface Permission extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Permission> {} }

export default class Permission extends BaseDocument {
    constructor(props){
        super(props);
    }
}