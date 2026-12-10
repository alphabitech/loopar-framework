
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './page-view.def.ts';

export default interface PageView extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], PageView> {} }

export default class PageView extends BaseDocument {
    constructor(props){
        super(props);
    }
}