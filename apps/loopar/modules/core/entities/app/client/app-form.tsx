'use strict';

import { useForm, FormLayout } from '@loopar/form';
import { loopar } from 'loopar';
import { ArrowUp } from '@@tools/icons';
import { useState } from 'react';
import ThemeCustomizer from '../../../../settings/entities/system-settings/client/src/theme';
import { __ } from "loopar";
import type definition from '../app.def.ts';

/**
 * Optional per-app theme, used on the app's site domains. Off = no value, so
 * the tenant theme (System Settings) applies. The editor is opt-in because it
 * emits a value as soon as it mounts.
 */
function AppThemeSlot(props?) {
  const { getValue, setValue } = useForm<typeof definition>();
  const [own, setOwn] = useState(() => !!loopar.utils.JSONparse(getValue('theme'), {})?.theme);

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={own}
          onChange={(e) => {
            setOwn(e.target.checked);
            if (!e.target.checked) {
              setValue('theme', '');
              document.getElementById('loopar-theme-styles')?.remove(); // drop the live preview
            }
          }}
        />
        {__("Own theme for this app's sites (otherwise the System Settings theme applies)")}
      </label>
      {own && <ThemeCustomizer {...props} />}
    </div>
  );
}

const SLOTS = { theme: AppThemeSlot };

export default function AppForm() {
  const { getValue, setValue } = useForm<typeof definition>();

  const incrementVersion = (type?) => ({
    label: `Increment ${type}`,
    icon: ArrowUp,
    group: 'version',
    onClick: () => {
      const name = getValue('name');
      loopar.confirm(`Are you sure you want to increment the ${type} version of the app ${name}?`, () => {
        loopar.call("App", `increment${type}`, {
          query: { name },
          success: (result?) => setValue('version', result.version),
        });
      });
    },
  });

  return (
    <FormLayout
      slots={SLOTS}
      actions={{
        incrementPatch: incrementVersion('Patch'),
        incrementMinor: incrementVersion('Minor'),
        incrementMajor: incrementVersion('Major'),
      }}
    />
  );
}
