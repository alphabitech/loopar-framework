'use strict';

import { useHandlers } from '@loopar/document';
import { useForm, FormLayout } from '@loopar/form';
import { loopar } from "loopar";
import type definition from '../email-settings.def.ts';

export default function EmailSettingsForm() {
  const { send, getFormValues } = useForm<typeof definition>();

  useHandlers({
    /** "Test Connection" button (`data.action: "testConnection"`). */
    testConnection: () => {
      // Both outcomes are toasted by http.jsx (server notify on 2xx, error title/message on 422).
      send({ action: "testConnection", notRequireChanges: true, query: getFormValues() }, null, () => {});
    },
    /** "Send Test Email" button: a real message to the notification address. */
    sendTestEmail: () => {
      send({ action: "sendTestEmail", notRequireChanges: true, query: getFormValues() }, null, () => {});
    },
  });

  return <FormLayout />;
}
