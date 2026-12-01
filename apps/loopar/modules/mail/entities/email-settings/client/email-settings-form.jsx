'use strict';

import { useHandlers } from '@loopar/document';
import { useForm, FormLayout } from '@loopar/form';
import { loopar } from "loopar";

export default function EmailSettingsForm() {
  const { send, getFormValues } = useForm();

  useHandlers({
    /** "Test Connection" button (`data.action: "testConnection"`). */
    testConnection: () => {
      // Both outcomes are toasted by http.jsx (server notify on 2xx, error title/message on 502).
      send({ action: "testConnection", notRequireChanges: true, query: getFormValues() }, null, () => {});
    },
    /** "Send Test Email" button: a real message to the notification address. */
    sendTestEmail: () => {
      send({ action: "sendTestEmail", notRequireChanges: true, query: getFormValues() }, null, () => {});
    },
    /** "Use inherited mail": drop the own server and send through the control plane. */
    useInheritedMail: () => {
      loopar.confirm("Remove this workspace's own SMTP server, login and sender email? It will send with the mail inherited from the control plane. The sender name and notification email stay.", () => {
        send({ action: "useInheritedMail", notRequireChanges: true }, null, () => {});
      });
    },
  });

  return <FormLayout />;
}
