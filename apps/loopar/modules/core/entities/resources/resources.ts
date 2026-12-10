
'use strict';

import { BaseDocument } from 'loopar';
import type definition from './resources.def.ts';

export default interface Resources extends FieldsOf<typeof definition> {}

export default class Resources extends BaseDocument {
    constructor(props) {
        super(props);
    }
}