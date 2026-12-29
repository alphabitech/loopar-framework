import { BaseController, loopar } from 'loopar';
import { getJob, canSeeJob, publicJob } from 'loopar/core/jobs/jobs';
import { options, show, start, stop } from '../../model-comparison.ts';

/**
 *   options  { language? }                       → { models, questions, language, languages }: the user's language, if it has questions
 *   start    { models, questions?, language? }   → { name, job }: it asks the models, and each question is paid for
 *   show     { name }                            → the grades so far, and its job while it runs
 *   stop     { name }                            → { stopped }
 */
export default class AIComparisonController extends BaseController {
  /** A job is only told to who started it. */
  freeActions = ['job'];
  static postOnlyActions = ['start', 'stop'];
  static restrictedActions = ['start', 'stop'];

  constructor(props) {
    super(props);
  }

  async actionOptions() { return options(this.query?.language); }
  async actionStart() { return start(this.body || {}); }
  async actionShow() { return show(String(this.query?.name ?? '')); }
  async actionStop() { return stop(String(this.body?.name ?? '')); }

  async actionJob() {
    const job = getJob(this.query?.id);
    if (!canSeeJob(job) || job.kind !== 'ai-comparison') return loopar.throw({ code: 404, title: 'Job', message: 'This job is no longer available (it may have ended before a restart).' });
    return { job: publicJob(job) };
  }
}
