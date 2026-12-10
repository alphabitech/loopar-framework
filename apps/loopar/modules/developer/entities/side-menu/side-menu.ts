
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './side-menu.def.ts';

export default interface SideMenu extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], SideMenu> {} }

export default class SideMenu extends BaseDocument {
    constructor(props){
        super(props);
    }
}