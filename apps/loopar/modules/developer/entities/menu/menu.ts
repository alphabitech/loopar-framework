
'use strict';

import { BaseDocument } from 'loopar';
import type definition from './menu.def.ts';

export default interface Menu extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Menu> {} }

export default class Menu extends BaseDocument {
    constructor(props) {
        super(props);
    }
}