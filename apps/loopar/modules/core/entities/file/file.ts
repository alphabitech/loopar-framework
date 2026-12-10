
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './file.def.ts';

export default interface File extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], File> {} }

export default class File extends BaseDocument {
    constructor(props){
        super(props);
    }
}