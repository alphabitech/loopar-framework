/** What the AI assistant can prepare in any site (core/document/assistant-actions.ts). */
import type { AssistantAction } from 'loopar/core/document/assistant-actions';
import { recordAction } from './modules/ai/record-action.ts';
import { importAction } from './modules/ai/import-action.ts';

export const actions: AssistantAction[] = [importAction, recordAction];
