
'use strict';

import {BaseDocument} from 'loopar';


import { elementsNames } from "loopar";
import OpenAI from "openai";
import type definition from './ai-model.def.ts';

export default interface AIModel extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], AIModel> {} }

export default class AIModel extends BaseDocument {
    constructor(props){
        super(props);
    }
}