import { omit, Show, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dynamic, useHead } from "@solidjs/web";
import { usePersist } from "@services/persist-state";
import { ViewOptionsProvider } from "./view-options";
import { DocumentContext, useDocument } from "./document-context";

export const DocumentProvider = (props: { ctrl: any; Document?: any; layout?: any; options?: any; children?: JSX.Element }) => {
  // A document rendered inside another one (a page's contact form) doesn't
  // set the page title: the outer document does.
  const nested = !!useContext(DocumentContext)?.ctrl;
  const Document = () => props.Document ?? props.ctrl.Document;
  const [sidebarOpen, setSidebarOpen] = usePersist(() => Document().name + "sidebarOpen");
  const env = () => props.ctrl.props || {};

  const value = {
    get ctrl() { return props.ctrl; },
    /** @deprecated use `ctrl` */
    get docRef() { return props.ctrl; },
    get Document() { return Document(); },
    get name() { return Document().name; },
    get entity() { return Document().Entity?.name; },
    get entityMenu() { return Document().__DOCUMENT_TITLE__; },
    get spacing() { return Document().spacing; },
    get layout() { return props.layout; },
    get inModal() { return env().inModal; },
    /** Rendered inside another document (a page's contact form): the outer one owns title and trail. */
    nested,
    get onClose() { return env().onClose; },
    get onSaved() { return env().onSaved; },
    get sidebarOpen() { return sidebarOpen(); },
    handleSetSidebarOpen: setSidebarOpen,
  };

  // Title and head tags of the document (a website page's SEO settings).
  // A modal or a panel opened over the page (inModal) leaves the page's head
  // alone, and so does a document inside another one.
  if (!nested) {
    useHead(() => {
      if (env().inModal) return [];
      const doc = Document();
      const tags = (doc.seo_tags || []).map(({ tag, attrs }: Record<string, any>, i: number) => ({
        tag,
        props: { ...attrs },
        key: `${tag}:${attrs?.name || attrs?.property || attrs?.rel || i}`,
      }));
      return doc.meta?.title ? [{ tag: "title", props: { children: doc.meta.title } }, ...tags] : tags;
    });
  }

  return (
    <DocumentContext value={value}>
      <ViewOptionsProvider base={props.options}>
        {props.children}
      </ViewOptionsProvider>
    </DocumentContext>
  );
};

/**
 * The layout of the current entry (FormLayout for a form, ListLayout for a
 * list...). Views that know their kind import that layout directly; this one
 * serves `DefaultView` and views that must work under any entry.
 */
export function Layout(props: Record<string, any>) {
  const doc = useDocument();
  const options = omit(props, "children");
  return (
    <Show when={doc.ctrl && doc.layout} fallback={props.children ?? null}>
      <Dynamic component={doc.layout} {...options}>{props.children}</Dynamic>
    </Show>
  );
}

/**
 * What an entry renders when the app ships no view file. `children` come from
 * whoever mounts the entity (e.g. the contact_form element's Send button).
 */
export function DefaultView(props: { children?: JSX.Element }) {
  return <Layout>{props.children}</Layout>;
}
