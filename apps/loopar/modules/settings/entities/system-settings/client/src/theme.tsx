import { createEffect, createMemo, createSignal, For, Show, untrack } from "solid-js";
import { Button } from "@cn/components/ui/button";
import { CheckCircle, Palette, Droplet, Building2 } from "@@tools/icons";
import { themes } from "@global/themes";
import { titleize } from "inflection";
import { useBaseInput } from "@base-input";
import { previewDarkBackground, generateThemeCSS, isNeutralTheme, normalizeBrand, themeBaseColor, CUSTOM_THEME, COMPANY_THEME } from "@global/theme-generator";
import { loopar } from "loopar";
import { __ } from "loopar";

function getColorMetrics(hex?) {
  let r: any = 0, g: any = 0, b: any = 0;
  if (hex.length === 4) {
    r = "0x" + hex[1] + hex[1];
    g = "0x" + hex[2] + hex[2];
    b = "0x" + hex[3] + hex[3];
  } else if (hex.length === 7) {
    r = "0x" + hex[1] + hex[2];
    g = "0x" + hex[3] + hex[4];
    b = "0x" + hex[5] + hex[6];
  }
  r /= 255; g /= 255; b /= 255;

  let cmin = Math.min(r,g,b), cmax = Math.max(r,g,b), delta = cmax - cmin;
  let h = 0, s = 0, l = 0;

  if (delta === 0) h = 0;
  else if (cmax === r) h = ((g - b) / delta) % 6;
  else if (cmax === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;

  h = Math.round(h * 60);
  if (h < 0) h += 360;

  l = (cmax + cmin) / 2;
  s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  s = +(s * 100).toFixed(1);

  return { h, s };
}

const ColorPreviewDisplay = (props: { previewColor: string; mode: string; text: string }) => (
  <div class="space-y-2">
    <span class="text-xs text-muted-foreground">{props.text}</span>
    <div
      class="flex h-16 w-full items-center justify-center rounded-md border border-border transition-colors duration-300"
      style={{ "background-color": props.previewColor }}
    >
      <span class="rounded bg-black/30 px-3 py-1 text-xs font-medium text-white">{props.previewColor}</span>
    </div>
    <p class="text-xs leading-relaxed text-muted-foreground">
      {props.mode === "auto"
        ? "💡 Auto mode derives the background from your theme color."
        : "🎨 Custom mode uses your base color. Intensity controls darkness in both modes."}
    </p>
  </div>
);

const activeClass = (on: boolean) => `w-full inline-flex items-center justify-start gap-2 ${on ? "bg-primary/50 text-white" : "text-primary"}`;

const ThemeColorSelector = (props: { color: string; twcolor: string; text: string; onSelect: (color: string) => void; active: string }) => (
  <Button variant="ghost" class={activeClass(props.active === props.color)} onClick={(e) => { e.preventDefault(); props.onSelect(props.color); }}>
    <span class={`${props.twcolor} flex h-5 w-5 items-center justify-center rounded-full`}>
      <Show when={props.active === props.color}><CheckCircle class="h-4 w-4 text-white" /></Show>
    </span>
    {props.text}
  </Button>
);

const BRAND_FIELDS = [
  { field: "primary", label: "Primary", hint: "Buttons, links and highlights.", fallback: "#000000" },
  { field: "accent", label: "Accent", hint: "Secondary buttons and soft highlights. Optional." },
  { field: "background", label: "Background", hint: "Page background in light mode. Optional." },
  { field: "foreground", label: "Text", hint: "Text color in light mode. Optional." },
];

const ColorField = (props: { label: string; hint: string; value?: string; fallback?: string; onChange: (value: string) => void }) => (
  <div class="space-y-1">
    <label class="text-xs text-muted-foreground">{props.label}</label>
    <div class="flex items-center gap-2">
      <input
        type="color"
        value={props.value || props.fallback || "#ffffff"}
        onInput={(e) => props.onChange(e.currentTarget.value)}
        class="h-10 w-10 cursor-pointer rounded border border-border"
        title={props.label}
      />
      <input
        type="text"
        value={props.value || ""}
        onInput={(e) => props.onChange(e.currentTarget.value)}
        class="flex-1 rounded border border-border bg-background px-3 py-2 font-mono text-sm"
        placeholder={props.fallback || "Default"}
      />
      <Show when={props.value && !props.fallback}>
        <Button variant="ghost" size="sm" onClick={(e) => { e.preventDefault(); props.onChange(""); }}>{__("Clear")}</Button>
      </Show>
    </div>
    <p class="text-xs text-muted-foreground">{props.hint}</p>
  </div>
);

/** Brand colors of the custom theme (the site's own palette). */
const BrandColorsConfig = (props: { value: Record<string, any>; onChange: (brand: Record<string, any>) => void }) => {
  const brand = () => props.value || {};
  const set = (key: string, color: string) => props.onChange({ ...brand(), [key]: color });

  return (
    <div class="space-y-4 rounded-lg border border-border bg-muted/30 p-4">
      <div class="flex items-center gap-2 text-sm font-medium">
        <Palette class="h-4 w-4" />
        <span>{__("Brand Colors")}</span>
      </div>
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <For each={BRAND_FIELDS}>{(f) => (
          <ColorField label={f.label} hint={f.hint} fallback={f.fallback} value={brand()[f.field]} onChange={(color) => set(f.field, color)} />
        )}</For>
      </div>
      <Show when={!normalizeBrand(brand())}>
        <p class="text-xs text-destructive">{__("Enter the primary color as a hex value (for example #164a36).")}</p>
      </Show>
    </div>
  );
};

type DarkConfig = { darkMode: string; darkIntensity: number; darkCustomColor: string };

const DarkBackgroundConfig = (props: { theme: string; brand: any; value: DarkConfig; onChange: (config: DarkConfig) => void }) => {
  const [mode, setMode] = createSignal(untrack(() => props.value?.darkMode || "auto"), { ownedWrite: true });
  const [intensity, setIntensity] = createSignal(untrack(() => props.value?.darkIntensity || 0.15), { ownedWrite: true });
  const [customColor, setCustomColor] = createSignal(untrack(() => props.value?.darkCustomColor || "#0a0a0a"), { ownedWrite: true });

  const autoColor = () => previewDarkBackground(props.theme, intensity(), "auto", "#0a0a0a", props.brand);
  const inputColor = () => (mode() === "auto" ? autoColor() : customColor());
  const previewColor = () => previewDarkBackground(props.theme, intensity(), mode(), customColor(), props.brand);

  createEffect(
    () => ({ darkMode: mode(), darkIntensity: intensity(), darkCustomColor: customColor() }),
    (config) => { props.onChange(config); },
  );

  const handleModeChange = (next: string) => {
    if (next === "custom") setCustomColor(autoColor());
    setMode(next);
  };

  const dim = () => (mode() === "auto" ? "opacity-70 cursor-not-allowed" : "");

  return (
    <div class="mt-4 space-y-4 rounded-lg border border-border bg-muted/30 p-4">
      <div class="flex items-center gap-2 text-sm font-medium">
        <Droplet class="h-4 w-4" />
        <span>{__("Dark Background Configuration")}</span>
      </div>

      <div class="flex justify-start">
        <div class="flex w-full max-w-xs gap-2">
          <Button variant={mode() === "auto" ? "default" : "outline"} size="sm" onClick={() => handleModeChange("auto")} class="flex-1">{__("Auto")}</Button>
          <Button variant={mode() === "custom" ? "default" : "outline"} size="sm" onClick={() => handleModeChange("custom")} class="flex-1">{__("Custom")}</Button>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div class="space-y-4">
          <div class="space-y-2">
            <label class="text-xs text-muted-foreground">{mode() === "auto" ? "Auto Color (read-only)" : "Custom Base Color"}</label>
            <div class="flex items-center gap-2">
              <input
                type="color"
                value={inputColor()}
                onInput={(e) => setCustomColor(e.currentTarget.value)}
                disabled={mode() === "auto"}
                class={`h-10 w-10 cursor-pointer rounded border border-border ${dim()}`}
                title={__("Color Picker")}
              />
              <input
                type="text"
                value={inputColor()}
                onInput={(e) => setCustomColor(e.currentTarget.value)}
                disabled={mode() === "auto"}
                class={`flex-1 rounded border border-border bg-background px-3 py-2 font-mono text-sm ${dim()}`}
                placeholder="#0a0a0a"
              />
            </div>
          </div>

          <div class="space-y-2">
            <div class="flex items-center justify-between text-xs">
              <span class="text-muted-foreground">{__("Intensity")}</span>
              <span class="font-medium">{Math.round(intensity() * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={intensity()}
              onInput={(e) => setIntensity(parseFloat(e.currentTarget.value))}
              class="h-2 w-full cursor-pointer appearance-none rounded-lg bg-secondary"
            />
            <div class="flex justify-between text-xs text-muted-foreground">
              <span>{__("Lighter")}</span>
              <span>{__("Darker")}</span>
            </div>
          </div>
        </div>

        <ColorPreviewDisplay previewColor={previewColor()} mode={mode()} text="Preview:" />
      </div>
    </div>
  );
};

export function ThemeSelector(props: { value: Record<string, any>; onChange: (config: Record<string, any>) => void }) {
  const initial = untrack(() => props.value || {});
  const [selectedTheme, setSelectedTheme] = createSignal<string>(initial.theme || "slate", { ownedWrite: true });
  const [darkConfig, setDarkConfig] = createSignal<DarkConfig>({
    darkMode: initial.darkMode || "auto",
    darkIntensity: initial.darkIntensity || 0.95,
    darkCustomColor: initial.darkCustomColor || "#0a0a0a",
  }, { ownedWrite: true });
  const [includeTitles, setIncludeTitles] = createSignal(initial.includeTitles !== false, { ownedWrite: true });
  // A new custom palette starts from the color of the theme in use, not from an arbitrary one.
  const [brand, setBrand] = createSignal<Record<string, any>>(initial.brand || { primary: themeBaseColor(initial.theme || "slate") }, { ownedWrite: true });
  const isCustom = () => selectedTheme() === CUSTOM_THEME;
  const isCompany = () => selectedTheme() === COMPANY_THEME;
  // Brand colors of the Company (for the preview only: the server reads them on save).
  const [companyBrand, setCompanyBrand] = createSignal<any>(undefined, { ownedWrite: true });

  createEffect(isCompany, (company) => {
    if (!company || untrack(companyBrand) !== undefined) return;
    loopar.call("Company", "brand", { freeze: false, notifyError: false })
      .then((r) => setCompanyBrand(normalizeBrand(r?.brand) || null))
      .catch(() => setCompanyBrand(null));
  });

  createEffect(
    () => ({
      theme: selectedTheme(),
      ...darkConfig(),
      includeTitles: includeTitles(),
      ...(isCustom() ? { brand: brand() } : {}),
      ...(isCompany() && companyBrand() ? { brand: companyBrand() } : {}),
    }),
    (config) => { props.onChange(config); },
  );

  const handleThemeSelect = (name: string) => {
    if (name === CUSTOM_THEME && !normalizeBrand(brand())) setBrand({ ...brand(), primary: themeBaseColor(selectedTheme()) });
    setSelectedTheme(name);
  };

  const groups = (() => {
    const neutrals = [];
    const chromatics = [];
    themes.forEach((theme) => {
      const { h, s } = getColorMetrics(theme.color);
      if (isNeutralTheme(theme.name, theme.color)) neutrals.push({ ...theme, hue: h, saturation: s });
      else chromatics.push({ ...theme, hue: h, saturation: s });
    });
    chromatics.forEach((theme) => { theme.sortHue = theme.hue > 300 ? theme.hue : theme.hue + 360; });
    chromatics.sort((a, b) => a.sortHue - b.sortHue);
    const neutralOrder = ["stone", "neutral", "zinc", "gray", "slate"];
    neutrals.sort((a, b) => neutralOrder.indexOf(a.name) - neutralOrder.indexOf(b.name));
    return [
      { id: "colors", label: "Colors", items: chromatics },
      { id: "neutrals", label: "Neutrals", items: neutrals },
    ].filter((g) => g.items.length > 0);
  })();

  return (
    <div class="space-y-4">
      <div class="space-y-3">
        <div class="flex items-center gap-2 text-sm font-medium">
          <Palette class="h-4 w-4" />
          <span>{__("Theme Color Palette")}</span>
        </div>

        <div class="space-y-4 rounded-md border border-border p-4">
          <For each={groups}>{(group) => (
            <div class="space-y-2">
              <h3 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground opacity-70">{group.label}</h3>
              <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                <For each={group.items}>{(theme) => (
                  <ThemeColorSelector color={theme.name} twcolor={theme.twcolor} text={titleize(theme.name)} onSelect={handleThemeSelect} active={selectedTheme()} />
                )}</For>
              </div>
            </div>
          )}</For>
          <div class="space-y-2">
            <h3 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground opacity-70">{__("Brand")}</h3>
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              <Button variant="ghost" class={activeClass(isCustom())} onClick={(e) => { e.preventDefault(); handleThemeSelect(CUSTOM_THEME); }}>
                <span class="flex h-5 w-5 items-center justify-center rounded-full border border-border" style={{ "background-color": normalizeBrand(brand())?.primary || "transparent" }}>
                  <Show when={isCustom()}><CheckCircle class="h-4 w-4 text-white" /></Show>
                </span>
                {__("Custom")}
              </Button>
              <Button
                variant="ghost"
                title={__("Built from the brand color set in Company")}
                class={activeClass(isCompany())}
                onClick={(e) => { e.preventDefault(); handleThemeSelect(COMPANY_THEME); }}
              >
                <span class="flex h-5 w-5 items-center justify-center rounded-full border border-border" style={{ "background-color": companyBrand()?.primary || "transparent" }}>
                  <Show when={isCompany()} fallback={<Building2 class="h-3 w-3" />}><CheckCircle class="h-4 w-4 text-white" /></Show>
                </span>
                {__("Company brand")}
              </Button>
            </div>
          </div>
        </div>
      </div>

      <Show when={isCustom()}><BrandColorsConfig value={brand()} onChange={setBrand} /></Show>
      <Show when={isCompany()}>
        <p class="rounded-md border border-border p-3 text-sm text-muted-foreground">
          {companyBrand() === null
            ? "Company has no brand color yet. Set it in Company → Brand; until then the slate palette is used."
            : "Follows the brand color of Company. Changing it there updates this theme."}
        </p>
      </Show>

      <DarkBackgroundConfig
        theme={isCompany() ? (companyBrand() ? CUSTOM_THEME : "slate") : selectedTheme()}
        brand={isCustom() ? brand() : isCompany() ? companyBrand() : null}
        value={darkConfig()}
        onChange={setDarkConfig}
      />

      <div class="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-4">
        <input
          type="checkbox"
          id="includeTitles"
          checked={includeTitles()}
          onChange={(e) => setIncludeTitles(e.currentTarget.checked)}
          class="h-4 w-4 rounded border-border"
        />
        <label for="includeTitles" class="cursor-pointer text-sm">{__("Include title gradients (h1-h6)")}</label>
      </div>
    </div>
  );
}

/** The site theme (System Settings / App): palette, brand colors, dark background; previewed live. */
export default function ThemeCustomizer(props?) {
  const { renderInput } = useBaseInput(props);

  function applyThemeCSS(themeConfig: Record<string, any>) {
    // The Company brand previews as the custom palette it resolves to.
    const previewTheme = themeConfig.theme === COMPANY_THEME
      ? (normalizeBrand(themeConfig.brand) ? CUSTOM_THEME : "slate")
      : themeConfig.theme;
    const css = generateThemeCSS(previewTheme, {
      darkMode: themeConfig.darkMode,
      darkIntensity: themeConfig.darkIntensity,
      darkCustomColor: themeConfig.darkCustomColor,
      includeTitles: themeConfig.includeTitles,
      brand: themeConfig.brand,
      minify: true,
    });

    let styleElement = document.getElementById("loopar-theme-styles");
    if (!styleElement) {
      styleElement = document.createElement("style");
      styleElement.id = "loopar-theme-styles";
      document.head.appendChild(styleElement);
    }
    styleElement.textContent = css;
    return css;
  }

  return renderInput((field) => {
    const handleChange = (themeConfig: Record<string, any>) => {
      applyThemeCSS(themeConfig);
      field.onChange({ target: { value: JSON.stringify(themeConfig) } });
    };

    return (
      <div class="w-full">
        <ThemeSelector value={untrack(() => loopar.utils.JSONparse(field.value, {}))} onChange={handleChange} />
      </div>
    );
  });
}
