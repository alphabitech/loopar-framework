'use strict';

import { useHandlers } from '@loopar/document';
import { useForm, FormLayout } from '@loopar/form';
import type definition from '../email-account.def.ts';

export default function EmailAccountForm() {
  const { send, getFormValues } = useForm<typeof definition>();

  useHandlers({
    /** "Test connection" button: both outcomes are toasted by http.jsx. */
    testConnection: () => {
      send({ action: 'testConnection', notRequireChanges: true, query: getFormValues() }, null, () => {});
    },
  });

  return <FormLayout />;
}
