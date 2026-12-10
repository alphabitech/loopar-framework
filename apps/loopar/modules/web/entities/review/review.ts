
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './review.def.ts';

/** The entity's fields, read by TypeScript from its definition (review.def.ts). */
export default interface Review extends FieldsOf<typeof entityDefinition> {}

export default class Review extends BaseDocument {
    constructor(props){
        super(props);
    }
}