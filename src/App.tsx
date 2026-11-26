import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import {
  Folder,
  Image as ImageIcon,
  Menu,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { DropzoneCard } from "./components/DropzoneCard";
import type { SampleScreenshotOption } from "./components/DropzoneCard";
import { ScreenshotInspector } from "./components/ScreenshotInspector";
import { Sidebar } from "./components/Sidebar";
import {
  formatBytes,
  getImageDimensions,
  loadScreenshots,
  readFileAsDataUrl,
  removeScreenshot,
  saveScreenshot,
} from "./lib/storage";
import type {
  QATurn,
  ScreenshotAnalysis,
  ScreenshotItem,
} from "./types/screenshot";

const SUPPORTED_CLIENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
]);

function makeId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `shot-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function analyzeOnServer(
  dataUrl: string,
  mimeType: string,
  fileName: string
): Promise<ScreenshotAnalysis> {
  const response = await fetch("/api/screenshots/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      imageBase64: dataUrl,
      mimeType,
      fileName,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(payload?.error || `Server error (${response.status})`);
    (err as Error & { code?: string }).code = payload?.code;
    throw err;
  }

  return payload.analysis as ScreenshotAnalysis;
}

async function askOnServer(
  item: ScreenshotItem,
  question: string
): Promise<string> {
  const response = await fetch("/api/screenshots/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      imageBase64: item.dataUrl,
      mimeType: item.mimeType,
      question,
      history: item.qaHistory.map((t) => ({ role: t.role, text: t.text })),
      analysisContext: item.analysis
        ? {
            title: item.analysis.title,
            summary: item.analysis.summary,
          }
        : null,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || `Request failed (${response.status})`);
  }

  return String(payload.answer || "").trim();
}

export default function App() {
  const [items, setItems] = useState<ScreenshotItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [askingQuestion, setAskingQuestion] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const headerFileInputRef = useRef<HTMLInputElement | null>(null);
  const itemsRef = useRef<ScreenshotItem[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    let active = true;
    loadScreenshots().then((stored) => {
      if (active) {
        setItems(stored);
        setLoaded(true);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const updateItem = useCallback(
    (id: string, updater: (prev: ScreenshotItem) => ScreenshotItem) => {
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const next = updater(item);
          void saveScreenshot(next);
          return next;
        })
      );
    },
    []
  );

  const processScreenshotBlob = useCallback(
    async (blob: Blob, fileName: string, mimeTypeHint?: string) => {
      setUploadNotice(null);
      const resolvedType = (mimeTypeHint || blob.type || "").toLowerCase();

      if (resolvedType && !SUPPORTED_CLIENT_TYPES.has(resolvedType)) {
        // Still allow forwarding small invalid files or reject cleanly with clear error
        if (!resolvedType.startsWith("image/")) {
          setUploadNotice(
            `Unsupported file "${fileName}" (${resolvedType || "unknown type"}). Please upload a PNG, JPG, WEBP, GIF, or HEIC screenshot.`
          );
          return;
        }
      }

      if (blob.size > 15 * 1024 * 1024) {
        setUploadNotice(
          `"${fileName}" exceeds the 15 MB upload limit. Please use a smaller screenshot.`
        );
        return;
      }

      const dataUrl = await readFileAsDataUrl(blob);
      const dims = await getImageDimensions(dataUrl);
      const id = makeId();

      const newItem: ScreenshotItem = {
        id,
        fileName,
        displayName: fileName,
        mimeType: resolvedType || "image/png",
        sizeBytes: blob.size,
        width: dims?.width,
        height: dims?.height,
        dataUrl,
        createdAt: Date.now(),
        folder: null,
        storageApplied: false,
        status: "analyzing",
        analysis: null,
        qaHistory: [],
      };

      setItems((prev) => [newItem, ...prev]);
      setSelectedId(id);
      void saveScreenshot(newItem);

      try {
        const analysis = await analyzeOnServer(
          dataUrl,
          newItem.mimeType,
          fileName
        );
        updateItem(id, (curr) => ({
          ...curr,
          status: "ready",
          errorMessage: undefined,
          errorCode: undefined,
          analysis,
        }));
      } catch (err) {
        const errorObj = err as Error & { code?: string };
        updateItem(id, (curr) => ({
          ...curr,
          status: "error",
          errorMessage: errorObj.message || "Failed to analyze screenshot.",
          errorCode: errorObj.code,
        }));
      }
    },
    [updateItem]
  );

  const handleFilesSelected = useCallback(
    (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      for (const file of files) {
        void processScreenshotBlob(file, file.name, file.type);
      }
    },
    [processScreenshotBlob]
  );

  const handleSelectSample = useCallback(
    async (sample: SampleScreenshotOption) => {
      setUploadNotice(null);
      try {
        const res = await fetch(sample.src);
        if (!res.ok) {
          throw new Error("Could not load sample screenshot asset.");
        }
        const blob = await res.blob();
        await processScreenshotBlob(blob, sample.fileName, blob.type || "image/jpeg");
      } catch (err) {
        setUploadNotice(
          err instanceof Error ? err.message : "Failed to load sample screenshot."
        );
      }
    },
    [processScreenshotBlob]
  );

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const clipboardItems = e.clipboardData?.items;
      if (!clipboardItems) return;

      const imageFiles: File[] = [];
      for (const entry of Array.from(clipboardItems)) {
        if (entry.type.startsWith("image/")) {
          const file = entry.getAsFile();
          if (file) imageFiles.push(file);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        handleFilesSelected(imageFiles);
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [handleFilesSelected]);

  const handleReanalyze = useCallback(
    async (id: string) => {
      const target = itemsRef.current.find((item) => item.id === id);
      if (!target) return;

      updateItem(id, (curr) => ({
        ...curr,
        status: "analyzing",
        errorMessage: undefined,
        errorCode: undefined,
      }));

      try {
        const analysis = await analyzeOnServer(
          target.dataUrl,
          target.mimeType,
          target.fileName
        );
        updateItem(id, (curr) => ({
          ...curr,
          status: "ready",
          analysis,
          errorMessage: undefined,
          errorCode: undefined,
        }));
      } catch (err) {
        const errorObj = err as Error & { code?: string };
        updateItem(id, (curr) => ({
          ...curr,
          status: "error",
          errorMessage: errorObj.message || "Re-analysis failed.",
          errorCode: errorObj.code,
        }));
      }
    },
    [updateItem]
  );

  const handleApplyStorage = useCallback(
    (id: string) => {
      updateItem(id, (curr) => {
        if (!curr.analysis) return curr;
        const ext = curr.fileName.includes(".")
          ? curr.fileName.slice(curr.fileName.lastIndexOf("."))
          : ".png";
        const suggestedBase = curr.analysis.storageSuggestion.suggestedFileName;
        return {
          ...curr,
          folder: curr.analysis.storageSuggestion.folderName,
          displayName: suggestedBase ? `${suggestedBase}${ext}` : curr.displayName,
          storageApplied: true,
        };
      });
    },
    [updateItem]
  );

  const handleDelete = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setSelectedId((curr) => (curr === id ? null : curr));
    void removeScreenshot(id);
  }, []);

  const handleAskQuestion = useCallback(
    async (id: string, questionText: string) => {
      const target = itemsRef.current.find((item) => item.id === id);
      if (!target) return;

      const userTurn: QATurn = {
        id: makeId(),
        role: "user",
        text: questionText,
        createdAt: Date.now(),
      };

      updateItem(id, (curr) => ({
        ...curr,
        qaHistory: [...curr.qaHistory, userTurn],
      }));

      setAskingQuestion(true);
      try {
        const answer = await askOnServer(
          { ...target, qaHistory: [...target.qaHistory, userTurn] },
          questionText
        );
        const assistantTurn: QATurn = {
          id: makeId(),
          role: "assistant",
          text: answer,
          createdAt: Date.now(),
        };
        updateItem(id, (curr) => ({
          ...curr,
          qaHistory: [...curr.qaHistory, assistantTurn],
        }));
      } catch (err) {
        const errorTurn: QATurn = {
          id: makeId(),
          role: "assistant",
          text:
            err instanceof Error
              ? err.message
              : "Could not answer that question.",
          createdAt: Date.now(),
          error: true,
        };
        updateItem(id, (curr) => ({
          ...curr,
          qaHistory: [...curr.qaHistory, errorTurn],
        }));
      } finally {
        setAskingQuestion(false);
      }
    },
    [updateItem]
  );

  const folders = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (item.folder) {
        counts.set(item.folder, (counts.get(item.folder) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);

  const unfiledCount = useMemo(
    () => items.filter((item) => !item.folder).length,
    [items]
  );

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeFilter === "unfiled" && item.folder) return false;
      if (activeFilter.startsWith("folder:")) {
        const folderName = activeFilter.slice("folder:".length);
        if (item.folder !== folderName) return false;
      }
      if (!query) return true;
      const haystack = [
        item.displayName,
        item.fileName,
        item.folder || "",
        item.analysis?.title || "",
        item.analysis?.summary || "",
        item.analysis?.category || "",
        ...(item.analysis?.storageSuggestion.tags || []),
        ...(item.analysis?.importantDetails.map((d) => `${d.label} ${d.value}`) || []),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [items, activeFilter, searchQuery]);

  const selectedItem = useMemo(
    () => items.find((item) => item.id === selectedId) || null,
    [items, selectedId]
  );

  const breadcrumbLabel = useMemo(() => {
    if (selectedItem) {
      return selectedItem.analysis?.title || selectedItem.displayName;
    }
    if (activeFilter === "unfiled") return "Unfiled";
    if (activeFilter.startsWith("folder:")) {
      return activeFilter.slice("folder:".length);
    }
    return "All Screenshots";
  }, [selectedItem, activeFilter]);

  const handleHeaderUploadChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFilesSelected(e.target.files);
      e.target.value = "";
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      <input
        ref={headerFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif"
        multiple
        onChange={handleHeaderUploadChange}
        className="hidden"
      />

      <Sidebar
        totalCount={items.length}
        unfiledCount={unfiledCount}
        folders={folders}
        activeFilter={activeFilter}
        onSelectFilter={(filter) => {
          setActiveFilter(filter);
          setSelectedId(null);
        }}
        onTriggerUpload={() => headerFileInputRef.current?.click()}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-6 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="text-slate-500 hover:text-slate-900 font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                Library
              </button>
              <span className="text-slate-300">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {breadcrumbLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="relative hidden sm:block w-64 md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (selectedId) setSelectedId(null);
                }}
                placeholder="Search screenshots & details..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600"
              />
            </div>

            <button
              type="button"
              onClick={() => headerFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Upload</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-[1200px] w-full mx-auto space-y-6">
          {uploadNotice && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3.5 flex items-center justify-between gap-4">
              <span className="text-sm text-red-800">{uploadNotice}</span>
              <button
                type="button"
                onClick={() => setUploadNotice(null)}
                className="text-xs font-semibold text-red-900 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {selectedItem ? (
            <ScreenshotInspector
              item={selectedItem}
              onBack={() => setSelectedId(null)}
              onApplyStorage={handleApplyStorage}
              onReanalyze={handleReanalyze}
              onDelete={handleDelete}
              onAskQuestion={handleAskQuestion}
              askingQuestion={askingQuestion}
            />
          ) : (
            <div className="space-y-8">
              <DropzoneCard
                onFilesSelected={handleFilesSelected}
                onSelectSample={handleSelectSample}
                compact={items.length > 0}
              />

              {loaded && items.length > 0 && (
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      {activeFilter === "all"
                        ? "Captured Screenshots"
                        : activeFilter === "unfiled"
                        ? "Unfiled Screenshots"
                        : activeFilter.slice("folder:".length)}
                    </h2>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {filteredItems.length} {filteredItems.length === 1 ? "item" : "items"}
                    </span>
                  </div>

                  {filteredItems.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
                      <p className="text-sm font-medium text-slate-900">
                        No screenshots match this filter
                      </p>
                      <p className="text-xs text-slate-500">
                        Clear your search or select All Screenshots from the sidebar.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {filteredItems.map((item) => (
                        <div
                          key={item.id}
                          onClick={() => setSelectedId(item.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedId(item.id);
                            }
                          }}
                          className="group bg-white border border-slate-200 hover:border-blue-500 rounded-xl overflow-hidden transition-colors cursor-pointer flex flex-col"
                        >
                          <div className="h-44 bg-slate-100 border-b border-slate-200 overflow-hidden relative flex items-center justify-center">
                            <img
                              src={item.dataUrl}
                              alt={item.analysis?.title || item.displayName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover object-top"
                            />
                            <button
                              type="button"
                              aria-label={`Delete ${item.displayName}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDelete(item.id);
                              }}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 absolute top-2.5 right-2.5 p-1.5 bg-white/95 border border-slate-200 text-slate-600 hover:text-red-600 rounded-lg transition-opacity cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                            <div className="space-y-1.5">
                              <h3 className="font-display text-sm font-semibold text-slate-900 group-hover:text-blue-700 line-clamp-1">
                                {item.analysis?.title || item.displayName}
                              </h3>
                              {item.status === "analyzing" ? (
                                <p className="text-xs text-blue-600 font-medium">
                                  Analyzing screenshot with Gemini...
                                </p>
                              ) : item.status === "error" ? (
                                <p className="text-xs text-red-700 line-clamp-2">
                                  {item.errorMessage || "Analysis error"}
                                </p>
                              ) : (
                                <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                                  {item.analysis?.summary}
                                </p>
                              )}
                            </div>

                            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                              <span className="inline-flex items-center gap-1.5 truncate">
                                <Folder className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                                <span className="truncate">
                                  {item.folder ||
                                    item.analysis?.storageSuggestion.folderName ||
                                    "Unfiled"}
                                </span>
                              </span>
                              <span className="font-mono tabular-nums shrink-0">
                                {formatBytes(item.sizeBytes)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {loaded && items.length === 0 && (
                <div className="flex items-center justify-center gap-2 py-2 text-xs text-slate-400">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Your analyzed screenshots will appear here</span>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
