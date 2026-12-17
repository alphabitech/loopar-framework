import { createMemo, Show } from "solid-js";
import { Dynamic } from "@solidjs/web";
import DefaultDetail from "./collection/default-detail.tsx";
import { __ } from "@global/i18n";
import { entityPicker } from "./base/entity-pickers.ts";

// By name without extension: a detail view may be .jsx or .tsx.
const detailModules = Object.fromEntries(
  Object.entries(import.meta.glob("./*-detail.{jsx,tsx}", { eager: true }))
    .map(([file, mod]) => [file.replace(/\.(jsx|tsx)$/, ""), mod])
);

function lookupDetail(entityName?) {
  if (!entityName) return DefaultDetail;
  const slug = String(entityName)
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();
  return detailModules[`./${slug}-detail`]?.default || DefaultDetail;
}

/** The detail page of one collection item (the preloaded one), with the entity's own detail view when it ships one. */
export default function CollectionView(props: { data?: Record<string, any> }) {
  const data = (): Record<string, any> => props.data || {};
  const entityName = () => (data().options ? String(data().options).trim() : null);
  const Detail = createMemo(() => lookupDetail(entityName()));
  const item = () => (data().preloaded?.mode === "detail" ? data().preloaded.item : null);

  return (
    <Show
      when={entityName()}
      fallback={
        <section class="min-h-section-min w-full px-4 py-16">
          <div class="mx-auto max-w-3xl text-center text-sm text-muted-foreground">{__("Collection view has no entity configured.")}</div>
        </section>
      }
    >
      <Dynamic
        component={Detail()}
        entity={entityName()}
        fields={data().preloaded?.fields || []}
        preloadedItem={item()}
        slug={item()?.slug || null}
        app={data().app}
        layout={data().detail_layout || "page"}
        enableComments={[1, "1", true, "true"].includes(data().enable_comments)}
        galleryMode={data().gallery_mode || "carousel"}
        galleryColumns={data().gallery_columns || 3}
        backLabel={data().back_label || "Back"}
        backHref={data().back_href || "."}
        onBack={(_href, e) => {
          if (typeof window === "undefined") return;
          e?.preventDefault?.();
          window.history.back();
        }}
      />
    </Show>
  );
}

CollectionView.metaFields = () => {
  return [
    {
      group: "custom",
      elements: {
        options: entityPicker({ label: "Entity", description: "Backing entity (Project / Service / …)." }),
        detail_layout: {
          element: SELECT,
          data: {
            label: "Detail layout",
            options: "page\ngallery\narticle",
            description: "page: cover hero + metadata table + gallery. gallery: hero with carousel. article: single reading column for long-form content. An <entity>-detail.jsx override takes precedence.",
          },
        },
        gallery_mode: {
          element: SELECT,
          data: {
            label: "Gallery mode",
            options: "carousel\ngrid",
          },
        },
        gallery_columns: {
          element: INPUT,
          data: { label: "Gallery columns (grid, 1–4)", format: "int" },
        },
        back_label: {
          element: INPUT,
          data: { label: "Back link text" },
        },
        enable_comments: {
          element: SWITCH,
          data: {
            label: "Enable comments",
            description: "Show a public comments section on the detail page. Guest comments are held for approval.",
          },
        },
      },
    },
  ];
};
