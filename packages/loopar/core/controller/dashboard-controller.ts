'use strict'

import SingleController from './single-controller.ts';
import { deskElementData, appDashboardStructure } from '../document/dashboard.ts';

/**
 * Controller of every dashboard an app ships (the builder generates `<Page>Controller
 * extends DashboardController`). The page itself renders like a page; its data
 * elements ask for their values through `view` with `?element=<node>`, so
 * reading a card needs exactly the permission to open the page — and what the
 * card reads is filtered again by the user's permissions on its entity.
 */
export default class DashboardController extends SingleController {
  client = 'dashboard';
  static inheritedActions = ['view'];

  constructor(props) {
    super(props);
  }

  async actionView(...args) {
    const element = this.query?.element ?? this.data?.element;
    if (element) return await deskElementData(appDashboardStructure(this.document), String(element));

    return await this.sendDocument(...args);
  }
}
