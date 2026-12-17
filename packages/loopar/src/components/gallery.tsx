import { createEffect, createMemo, createSignal, lazy, Loading, Show, untrack } from "solid-js";
import BaseCarousel from "./carousel/base-carousel.tsx";
import Preassembled from "@preassembled";
import fileManager from "@@file/file-manager";
import { loopar } from "loopar";
import { useDesigner } from "@context/designer-context";
import { useDocument } from "@loopar/document";

// Designer only: kept out of the bundle of the pages that show a gallery.
const FolderPickerField = lazy(() => import("@@file/folder-picker").then((m) => ({ default: m.FolderPickerField })));

const DEFAULT_IMAGES = [
  {
    element: "image",
    data: {
      background_image:
        "https://fastly.picsum.photos/id/174/800/600.jpg?hmac=cfaSWlI7126OpICaFPhVjWRVaaGrLtpZ7Ly9SksvbTM"
    },
  },
  {
    element: "image",
    data: {
      background_image:
        "https://img.freepik.com/free-photo/digital-painting-mountain-with-colorful-tree-foreground_1340-25699.jpg"
    },
  },
];

function extractRows(value?) {
  if (value && !Array.isArray(value) && Array.isArray(value.rows)) return value.rows;
  return value;
}

function imagesToElements(value?, node?, keyPrefix = "img") {
  return fileManager.getMappedFiles(extractRows(value)).map((file, i) => ({
    element: "image",
    node: `${node || "gallery"}-${keyPrefix}-${file.name || i}`,
    data: {
      label: file.name || `Image ${i + 1}`,
      background_image: file.src,
    },
  }));
}

/**
 * Gallery: images as slides, a gallery or a grid. Local: the images chosen
 * in the element. Server: a File Manager folder, page by page (infinite
 * scroll down, and up from a page reached by URL).
 */
export default function MetaGalery(props?) {
  const data = (): Record<string, any> => props.data || {};
  const isServer = () => data().source === "Server";
  const designer = useDesigner();
  const document = useDocument();

  const localElements = createMemo(() => imagesToElements(data().images, props.node));

  // The first page comes with the page (SSR); the rest is fetched.
  const seed = untrack(() => {
    if (!isServer()) return { elements: [], startPage: 1, totalPages: 1 };
    const preloaded: Record<string, any> = data().images || {};
    const pg = (!Array.isArray(preloaded) && preloaded.pagination) || null;
    const startPage = pg ? Number(pg.page) || 1 : 1;
    const totalPages = pg ? Number(pg.totalPages) || startPage : startPage;
    return { elements: imagesToElements(preloaded, props.node, `p${startPage}`), startPage, totalPages };
  });

  const [serverElements, setServerElements] = createSignal<any[]>(seed.elements, { ownedWrite: true });
  const [firstPage, setFirstPage] = createSignal(seed.startPage, { ownedWrite: true });
  const [lastPage, setLastPage] = createSignal(seed.startPage, { ownedWrite: true });
  const [totalPages, setTotalPages] = createSignal(seed.totalPages, { ownedWrite: true });
  const [loadingMore, setLoadingMore] = createSignal(false, { ownedWrite: true });
  const [loadingPrev, setLoadingPrev] = createSignal(false, { ownedWrite: true });
  let loadingNext = false;
  let loadingBefore = false;
  let pendingAnchor: { prevHeight: number } | null = null;

  const hasMore = () => lastPage() < totalPages();
  const hasPrev = () => firstPage() > 1;

  const fetchPage = async (p: number) => {
    const entity = designer.designerMode ? document.name : document.Document?.Entity?.name;
    if (!entity) return { rows: [], pg: null };
    const res = await loopar.call(entity, "loadGalery", {
      body: { page: p, pageSize: parseInt(data().page_size) || 10, library: data().library || "app", folder: data().folder || "" },
      freeze: false,
    });
    const rows = Array.isArray(res) ? res : (res?.rows || []);
    const pg = Array.isArray(res) ? null : res?.pagination;
    return { rows, pg };
  };

  const loadMore = async () => {
    const last = lastPage();
    if (loadingNext || last >= totalPages()) return;
    loadingNext = true;
    setLoadingMore(true);
    try {
      const nextPage = last + 1;
      const { rows, pg } = await fetchPage(nextPage);
      const confirmedPage = pg ? Number(pg.page) || nextPage : nextPage;
      const serverTotal = pg?.totalPages ? Number(pg.totalPages) || null : null;

      if (!rows.length || confirmedPage <= last) {
        setTotalPages(serverTotal && serverTotal <= last ? serverTotal : last);
        return;
      }
      const els = imagesToElements(rows, props.node, `p${confirmedPage}`);
      setServerElements((prev) => [...prev, ...els]);
      setLastPage(confirmedPage);
      if (serverTotal) setTotalPages(serverTotal);
    } catch (e) {
      console.error("Gallery loadMore failed:", e);
    } finally {
      loadingNext = false;
      setLoadingMore(false);
    }
  };

  const loadPrev = async () => {
    const first = firstPage();
    if (loadingBefore || first <= 1) return;
    loadingBefore = true;
    setLoadingPrev(true);
    try {
      const prevPage = first - 1;
      const { rows } = await fetchPage(prevPage);
      if (!rows.length) { setFirstPage(1); return; }
      const els = imagesToElements(rows, props.node, `p${prevPage}`);
      // Rows added above keep what is on screen where it is.
      pendingAnchor = { prevHeight: window.document.documentElement.scrollHeight };
      setServerElements((prev) => [...els, ...prev]);
      setFirstPage(prevPage);
    } catch (e) {
      console.error("Gallery loadPrev failed:", e);
    } finally {
      loadingBefore = false;
      setLoadingPrev(false);
    }
  };

  createEffect(serverElements, () => {
    if (!pendingAnchor) return;
    const { prevHeight } = pendingAnchor;
    pendingAnchor = null;
    const delta = window.document.documentElement.scrollHeight - prevHeight;
    if (delta) window.scrollBy(0, delta);
  });

  const useBulk = () => (data().images || []).length > 0 || isServer();
  const elements = () => (isServer() ? serverElements() : localElements());

  return (
    <Preassembled {...props} notDroppable={true} defaultElements={useBulk() ? [] : DEFAULT_IMAGES}>
      <Show
        when={isServer()}
        fallback={<BaseCarousel {...props} elements={useBulk() ? elements() : props.elements} />}
      >
        <BaseCarousel
          {...props}
          elements={elements()}
          onLoadMore={loadMore}
          hasMore={hasMore()}
          isLoadingMore={loadingMore()}
          onLoadPrev={loadPrev}
          hasPrev={hasPrev()}
          isLoadingPrev={loadingPrev()}
        />
      </Show>
    </Preassembled>
  );
}


MetaGalery.metaFields = () => {
  return [
    {
      group: "content",
      elements: {
        page_size: {
          element: INPUT,
          data: {
            label: "Page Size",
            description: "The number of images to load per page.",
            format: "integer",
            default_value: 10,
          }
        },
        source: {
          element: SELECT,
          data: {
            label: "Source",
            options: ["Local", "Server"],
            description: "Local: the images chosen below. Server: every image of a File Manager folder, loaded page by page.",
          }
        },
        library: {
          element: SELECT,
          data: {
            label: "Library",
            options: "app:This app's files\nworkspace:Workspace files",
            default_value: "app",
            description: "The File Manager library the images come from.",
            display_on: "source == Server",
          }
        },
        folder: {
          element: INPUT,
          data: {
            label: "Folder",
            placeholder: "Brand/2026",
            description: "The folder of the library whose images the gallery shows (as in the File Manager breadcrumb). Empty: its root.",
            display_on: "source == Server",
          }
        },
        folder_picker: () => (
          <Loading fallback={null}>
            <FolderPickerField field="folder" libraryField="library" when={(values) => values.source === "Server"} />
          </Loading>
        ),
        images: {
          element: IMAGE_INPUT,
          data: {
            label: "Images",
            description:
              "Upload or link multiple images at once. When set, these drive the gallery (slides, grid and lightbox) instead of adding slides one by one.",
            multiple: true,
            accept: "image/*",
            display_on: "source != Server",
          },
        },
      },
    },
    ...BaseCarousel.metaFields(),
  ];
};
