import { BaseController, PermissionManager, loopar } from 'loopar';
import { agentOptions } from '../../agent-options.ts';

/** options → { topics, agents, roles }: what the form lets choose, for who may write one. */
export default class AIAgentController extends BaseController {
  freeActions = ['options'];

  constructor(props) {
    super(props);
  }

  async actionOptions() {
    if (!['view', 'create', 'update'].some((action) => PermissionManager.can('AI Agent', action))) return loopar.throw({ code: 403, message: "You don't have permission." });
    return agentOptions();
  }
}
