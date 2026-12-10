
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './file.def.ts';

export default interface File extends FieldsOf<typeof definition> {}

export default class File extends BaseDocument {
    constructor(props){
        super(props);
    }
}