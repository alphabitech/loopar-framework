
'use strict';

import { BaseDocument } from 'loopar';
import type definition from './error.def.ts';

export default interface Error extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Error> {} }

export default class Error extends BaseDocument {
    constructor(props) {
        super(props);
    }
}