import { BaseController, PermissionManager, loopar } from 'loopar';
import { topicsThere } from '../../agent-options.ts';

/** options → { topics }: those of the apps, that one of the site can complete. */
export default class AITopicController extends BaseController {
  freeActions = ['options'];

  constructor(props) {
    super(props);
  }

  async actionOptions() {
    if (!['view', 'create', 'update'].some((action) => PermissionManager.can('AI Topic', action))) return loopar.throw({ code: 403, message: "You don't have permission." });
    return { topics: await topicsThere() };
  }
}
