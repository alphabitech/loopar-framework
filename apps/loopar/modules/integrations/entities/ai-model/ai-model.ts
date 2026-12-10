
'use strict';

import {BaseDocument} from 'loopar';


import { elementsNames } from "loopar";
import OpenAI from "openai";
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './ai-model.def.ts';

/** The entity's fields, read by TypeScript from its definition (ai-model.def.ts). */
export default interface AIModel extends FieldsOf<typeof entityDefinition> {}

export default class AIModel extends BaseDocument {
    constructor(props){
        super(props);
    }
}