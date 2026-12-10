
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './side-menu.def.ts';

export default interface SideMenu extends FieldsOf<typeof definition> {}

export default class SideMenu extends BaseDocument {
    constructor(props){
        super(props);
    }
}