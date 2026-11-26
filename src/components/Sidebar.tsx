import { Folder, Inbox, Layers, Plus, X } from "lucide-react";

interface FolderEntry {
  name: string;
  count: number;
}

interface SidebarProps {
  totalCount: number;
  unfiledCount: number;
  folders: FolderEntry[];
  activeFilter: string;
  onSelectFilter: (filter: string) => void;
  onTriggerUpload: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  totalCount,
  unfiledCount,
  folders,
  activeFilter,
  onSelectFilter,
  onTriggerUpload,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200">
        <button
          type="button"
          onClick={() => {
            onSelectFilter("all");
            onCloseMobile();
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
        >
          Life Weaver
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="lg:hidden p-2 text-slate-500 hover:text-slate-900 rounded-md"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 border-b border-slate-200">
        <button
          type="button"
          onClick={() => {
            onTriggerUpload();
            onCloseMobile();
          }}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Upload Screenshot</span>
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Library navigation">
        <div className="space-y-1">
          <div className="px-2.5 pb-1 text-xs font-semibold text-slate-500">
            Library
          </div>
          <button
            type="button"
            onClick={() => {
              onSelectFilter("all");
              onCloseMobile();
            }}
            className={`w-full flex items-center justify-between px-2.5 py-2 text-sm rounded-lg transition-colors cursor-pointer ${
              activeFilter === "all"
                ? "bg-slate-100 text-slate-900 font-semibold"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Layers className="w-4 h-4 shrink-0 text-slate-500" />
              <span className="truncate">All Screenshots</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {totalCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectFilter("unfiled");
              onCloseMobile();
            }}
            className={`w-full flex items-center justify-between px-2.5 py-2 text-sm rounded-lg transition-colors cursor-pointer ${
              activeFilter === "unfiled"
                ? "bg-slate-100 text-slate-900 font-semibold"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Inbox className="w-4 h-4 shrink-0 text-slate-500" />
              <span className="truncate">Unfiled</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {unfiledCount}
            </span>
          </button>
        </div>

        <div className="space-y-1">
          <div className="px-2.5 pb-1 text-xs font-semibold text-slate-500">
            Smart Folders
          </div>
          {folders.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-slate-400 leading-relaxed">
              Apply a storage suggestion on any analyzed screenshot to organize it into a folder.
            </p>
          ) : (
            folders.map((folder) => (
              <button
                key={folder.name}
                type="button"
                onClick={() => {
                  onSelectFilter(`folder:${folder.name}`);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-2.5 py-2 text-sm rounded-lg transition-colors cursor-pointer ${
                  activeFilter === `folder:${folder.name}`
                    ? "bg-slate-100 text-slate-900 font-semibold"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Folder className="w-4 h-4 shrink-0 text-slate-500" />
                  <span className="truncate">{folder.name}</span>
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {folder.count}
                </span>
              </button>
            ))
          )}
        </div>
      </nav>

      <div className="px-5 py-3.5 border-t border-slate-200 text-xs text-slate-500">
        Stored locally in your browser
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[260px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[270px] max-w-[85vw] h-full z-10">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
