
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './page-view.def.ts';

/** The entity's fields, read by TypeScript from its definition (page-view.def.ts). */
export default interface PageView extends FieldsOf<typeof entityDefinition> {}

export default class PageView extends BaseDocument {
    constructor(props){
        super(props);
    }
}