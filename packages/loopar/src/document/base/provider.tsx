import React from "react";
import { useCallback, useContext, useMemo } from "react";
import { usePersist } from "@services/persist-state";
import { ViewOptionsProvider } from "./view-options";
import { DocumentContext, useDocument } from "./document-context";
import { SCREEN_DEFAULT, screenKey } from "../../components/dock/dock-store";
import { leaveDock, useAssistantDocked } from "../../components/assistant/assistant-store";

export const DocumentProvider = ({ ctrl, Document = ctrl.Document, layout, options, children }: Record<string, any>) => {
  // A document rendered inside another one (a page's contact form) doesn't
  // set the page title: the outer document does.
  const nested = !!useContext(DocumentContext)?.ctrl;
  const { inModal, onClose, onSaved }: Record<string, any> = ctrl.props || {};
  // The designer's panel: in the dock until the user puts another there, or none.
  const [panel, setPanel] = usePersist(screenKey("design"), SCREEN_DEFAULT.design, { scope: "workspace" });
  const assistant = useAssistantDocked();
  const sidebarOpen = panel === "designer" && (inModal || !assistant);
  const setSidebarOpen = useCallback((open: boolean) => {
    setPanel(open ? "designer" : "none");
    if (open) leaveDock();
  }, [setPanel]);

  const value = useMemo(() => ({
    ctrl,
    /** @deprecated use `ctrl` */
    docRef: ctrl,
    Document,
    name: Document.name,
    entity: Document.Entity?.name,
    entityMenu: Document.__DOCUMENT_TITLE__,
    spacing: Document.spacing,
    layout,
    inModal,
    /** Rendered inside another document (a page's contact form): the outer one owns title and trail. */
    nested,
    onClose,
    onSaved,
    sidebarOpen,
    handleSetSidebarOpen: setSidebarOpen,
  }), [ctrl, Document, layout, inModal, nested, onClose, onSaved, sidebarOpen, setSidebarOpen]);

  return (
    <DocumentContext.Provider value={value}>
      <ViewOptionsProvider base={options}>
        {/* A modal or a panel opened over the page (inModal) leaves the page's title alone. */}
        {!nested && !inModal && <title>{Document.meta?.title}</title>}
        {/* Head tags of a website page (its SEO settings); React hoists them into <head>. */}
        {!nested && !inModal && (Document.seo_tags || []).map(({ tag, attrs }: Record<string, any>, i) => (
          React.createElement(tag, { ...attrs, key: `${tag}-${attrs.name || attrs.property || attrs.rel || i}` })
        ))}
        {children}
      </ViewOptionsProvider>
    </DocumentContext.Provider>
  );
};

/**
 * The layout of the current entry (FormLayout for a form, ListLayout for a
 * list...). Views that know their kind import that layout directly; this one
 * serves `DefaultView` and views that must work under any entry.
 */
export function Layout({ children, ...options }: Record<string, any>) {
  const { ctrl, layout: Kind } = useDocument();
  if (!ctrl || !Kind) return children ?? null;
  return <Kind {...options}>{children}</Kind>;
}

/**
 * What an entry renders when the app ships no view file. `children` come from
 * whoever mounts the entity (e.g. the contact_form element's Send button).
 */
export function DefaultView({ children }: Record<string, any>) {
  return <Layout>{children}</Layout>;
}
