
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './menu-button.def.ts';

export default interface MenuButton extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], MenuButton> {} }

export default class MenuButton extends BaseDocument {
    constructor(props){
        super(props);
    }
}