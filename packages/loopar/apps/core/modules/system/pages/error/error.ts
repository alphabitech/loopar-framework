
'use strict';

import { BaseDocument } from 'loopar';
import type definition from './error.def.ts';

export default interface Error extends FieldsOf<typeof definition> {}

export default class Error extends BaseDocument {
    constructor(props) {
        super(props);
    }
}