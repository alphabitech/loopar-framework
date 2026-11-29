'use strict';

import { DeskPageController } from 'loopar';

/**
 * Home of the desk (/desk): setup checklist for administrators and the
 * viewer's recent work. It is where every sign-in lands, so any desk user may
 * open it: each block shows only what the viewer may see.
 */
export default class DeskHomeController extends DeskPageController {
  static freeActions = ['view'];

  constructor(props) {
    super(props);
  }
}
