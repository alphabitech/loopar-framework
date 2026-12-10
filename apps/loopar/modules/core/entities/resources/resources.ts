
'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './resources.def.ts';

/** The entity's fields, read by TypeScript from its definition (resources.def.ts). */
export default interface Resources extends FieldsOf<typeof entityDefinition> {}

export default class Resources extends BaseDocument {
    constructor(props) {
        super(props);
    }
}