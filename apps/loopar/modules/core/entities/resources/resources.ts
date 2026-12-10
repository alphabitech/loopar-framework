
'use strict';

import { BaseDocument } from 'loopar';
import type definition from './resources.def.ts';

export default interface Resources extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Resources> {} }

export default class Resources extends BaseDocument {
    constructor(props) {
        super(props);
    }
}