
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './menu-action.def.ts';

export default interface MenuAction extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], MenuAction> {} }

export default class MenuAction extends BaseDocument {
    constructor(props){
        super(props);
    }
}