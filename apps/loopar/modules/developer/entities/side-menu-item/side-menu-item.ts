
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './side-menu-item.def.ts';

export default interface SideMenuItem extends FieldsOf<typeof definition> {}

export default class SideMenuItem extends BaseDocument {
    constructor(props){
        super(props);
    }
}