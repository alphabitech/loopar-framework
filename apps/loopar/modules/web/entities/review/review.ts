
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './review.def.ts';

export default interface Review extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Review> {} }

export default class Review extends BaseDocument {
    constructor(props){
        super(props);
    }
}