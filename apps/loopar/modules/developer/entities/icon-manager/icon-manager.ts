
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './icon-manager.def.ts';

export default interface IconManager extends FieldsOf<typeof definition> {}

export default class IconManager extends BaseDocument {
    constructor(props){
        super(props);
    }
}