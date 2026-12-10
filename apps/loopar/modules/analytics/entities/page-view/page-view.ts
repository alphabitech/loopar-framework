
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './page-view.def.ts';

export default interface PageView extends FieldsOf<typeof definition> {}

export default class PageView extends BaseDocument {
    constructor(props){
        super(props);
    }
}