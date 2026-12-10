'use strict';

import { BaseDocument } from 'loopar';
import type definition from './notification.def.ts';

export default interface Notification extends FieldsOf<typeof definition> {}

export default class Notification extends BaseDocument {}
