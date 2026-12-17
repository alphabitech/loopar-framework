import { createSignal, Show, untrack } from 'solid-js';
import { useForm, FormLayout } from '@loopar/form';
import { loopar } from 'loopar';
import { ArrowUp } from '@@tools/icons';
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
  const [own, setOwn] = createSignal(untrack(() => !!loopar.utils.JSONparse(getValue('theme'), {})?.theme), { ownedWrite: true });

  return (
    <div class="space-y-3">
      <label class="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={own()}
          onChange={(e) => {
            const on = e.currentTarget.checked;
            setOwn(on);
            if (!on) {
              setValue('theme', '');
              document.getElementById('loopar-theme-styles')?.remove(); // drop the live preview
            }
          }}
        />
        {__("Own theme for this app's sites (otherwise the System Settings theme applies)")}
      </label>
      <Show when={own()}><ThemeCustomizer {...props} /></Show>
    </div>
  );
}

const SLOTS = { theme: AppThemeSlot };

export default function AppForm() {
  const { getValue, setValue } = useForm<typeof definition>();

  const incrementVersion = (type: string) => ({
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
