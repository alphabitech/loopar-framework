'use strict';

import { BaseDocument } from 'loopar';
import type definition from './notification.def.ts';

export default interface Notification extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Notification> {} }

export default class Notification extends BaseDocument {}
