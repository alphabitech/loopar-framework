
'use strict';

import { BaseDocument } from 'loopar';
import type definition from './menu-item.def.ts';

export default interface MenuItem extends FieldsOf<typeof definition> {}

export default class MenuItem extends BaseDocument {
    constructor(props) {
        super(props);
    }
}