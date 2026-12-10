'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './notification.def.ts';

/** The entity's fields, read by TypeScript from its definition (notification.def.ts). */
export default interface Notification extends FieldsOf<typeof entityDefinition> {}

export default class Notification extends BaseDocument {}
