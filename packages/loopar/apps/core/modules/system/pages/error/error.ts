
'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './error.def.ts';

/** The entity's fields, read by TypeScript from its definition (error.def.ts). */
export default interface Error extends FieldsOf<typeof entityDefinition> {}

export default class Error extends BaseDocument {
    constructor(props) {
        super(props);
    }
}