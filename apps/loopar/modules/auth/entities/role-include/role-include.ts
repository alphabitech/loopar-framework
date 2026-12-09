'use strict';

import { BaseDocument } from 'loopar';

/** A role included by another role (child row of Role.includes): its grants come along. */
export default class RoleInclude extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
