import { BaseController, loopar } from 'loopar';
import { getJob, canSeeJob, publicJob } from 'loopar/core/jobs/jobs';
import { attach } from '../../attachments.ts';
import { HELP, build, design, discard, history, open, remove, say, source, stop, undo } from '../../conversations.ts';

/**
 * The assistant of the desk (ai/conversations.ts). Everybody reaches only
 * their own conversations. What takes long answers { job }, which the browser
 * follows; its outcome is in the conversation.
 *
 *   mine     { document?, type? }                      → { conversations, model, models, agents, needs_update? }
 *   open     { name }                           → { conversation, job }
 *   say      { name?, content, model?, agent?, open?, design?, files?, retry? } → { name, job }
 *   attach   multipart files                    → { files }, whose ids `say` takes
 *   stop     { name }                           → { stopped }
 *   source   { path }                           → { path, content }
 *   build    { name, message }                  → { job }
 *   design   { name, message, elements }        → { elements, added, changed, removed }: the plan in the designer's canvas; nothing is saved
 *   discard  { name, message }                  → { discarded }
 *   undo     { name, message }                  → { job }
 *   remove   { name }
 *
 *   ask      { do, … }   reports and help, for who doesn't write code: `do` is
 *            mine, open, say, attach, stop, remove, preview, save, card, act or discard (HELP).
 *            One grant for all of it.
 */
export default class AIConversationController extends BaseController {
  /** A job is only told to who started it. */
  freeActions = ['job'];
  static postOnlyActions = ['ask', 'say', 'attach', 'stop', 'build', 'design', 'discard', 'undo', 'remove'];
  /** They read and write the apps' source: no wildcard grant reaches them, only `*:*` or a grant naming them. */
  static restrictedActions = ['ask', 'mine', 'open', 'say', 'attach', 'stop', 'source', 'build', 'design', 'discard', 'undo', 'remove'];

  constructor(props) {
    super(props);
  }

  get #data() { return { ...this.query, ...this.body } as Record<string, any>; }

  async actionMine() { return history(this.#data); }
  async actionOpen() { return open(String(this.#data.name ?? '')); }
  async actionSay() { return say(this.body || {}); }
  async actionAttach() { return { files: await attach(this.__REQ_FILES__ || []) }; }
  async actionStop() { return stop(String(this.body?.name ?? '')); }
  async actionSource() { return source(String(this.#data.path ?? '')); }
  async actionBuild() { return build(String(this.body?.name ?? ''), String(this.body?.message ?? '')); }
  async actionDesign() { return design(String(this.body?.name ?? ''), String(this.body?.message ?? ''), this.body?.elements); }
  async actionDiscard() { return discard(String(this.body?.name ?? ''), String(this.body?.message ?? '')); }
  async actionUndo() { return undo(String(this.body?.name ?? ''), String(this.body?.message ?? '')); }
  async actionRemove() { return remove(String(this.body?.name ?? '')); }

  async actionAsk() {
    const { do: what, ...data } = this.body || {} as Record<string, any>;
    if (!Object.hasOwn(HELP, String(what))) return loopar.throw({ code: 400, message: "The assistant doesn't do that." });
    return await HELP[String(what)]({ ...data, __REQ_FILES__: this.__REQ_FILES__ || [] });
  }

  async actionJob() {
    const job = getJob(this.#data.id);
    if (!canSeeJob(job) || job.kind !== 'assistant') {
      return loopar.throw({ code: 404, title: 'Job', message: 'This job is no longer available (it may have ended before a restart).' });
    }
    return { job: publicJob(job) };
  }
}
