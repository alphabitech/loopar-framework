import { BaseDocument, loopar, __ } from 'loopar';
import type definition from './ai-agent.def.ts';
import { AGENT, DEFAULTS, namesIn, shippedAgents } from '../../agents.ts';

export default interface AIAgent extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], AIAgent> {} }

const MAX_INSTRUCTIONS = 12_000;

/** Who answers in the assistant (ai/agents.ts): one of the site's own, or one of an app's as this site wants it. */
export default class AIAgent extends BaseDocument {
  constructor(props) {
    super(props);
  }

  async beforeSave() {
    const refuse = (message: string) => loopar.throw({ code: 400, message });
    if (String(this.instructions ?? '').length > MAX_INSTRUCTIONS) refuse(__('The instructions are too long: at most {0} characters. What is only needed sometimes goes in an AI Topic.', [MAX_INSTRUCTIONS]));
    this.skills = JSON.stringify([...new Set(namesIn(this.skills))]);
    this.roles = JSON.stringify([...new Set(namesIn(this.roles))]);
    if (!this.based_on) { this.based_on = null; return; }

    const base = (await shippedAgents()).find((a) => a.key === this.based_on);
    // Of an app uninstalled since: it is kept as it was.
    if (base) this.kind = base.kind;
    else if (this.__IS_NEW__) refuse(__('No installed app has that agent.'));
    const [other] = await loopar.db.getAll(AGENT, ['name'], { based_on: this.based_on }) as { name: string }[];
    if (other && (this.__IS_NEW__ || other.name !== this.name)) refuse(__('"{0}" adjusts that agent already: change it there.', [other.name]));
    // Everybody has somebody to ask.
    if (Object.values(DEFAULTS).includes(this.based_on) && (loopar.utils.trueValue(this.disabled) || namesIn(this.roles).length)) {
      refuse(__('This one answers when nobody chooses, so it is always offered and to everybody.'));
    }
  }
}
