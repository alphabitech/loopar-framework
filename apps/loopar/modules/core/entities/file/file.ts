
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './file.def.ts';

/** The entity's fields, read by TypeScript from its definition (file.def.ts). */
export default interface File extends FieldsOf<typeof entityDefinition> {}

export default class File extends BaseDocument {
    constructor(props){
        super(props);
    }
}