import { useState } from "react";
import type { FormEvent } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  FolderCheck,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  RefreshCw,
  Send,
  Trash2,
} from "lucide-react";
import { formatBytes } from "../lib/storage";
import type { ScreenshotItem } from "../types/screenshot";

interface ScreenshotInspectorProps {
  item: ScreenshotItem;
  onBack: () => void;
  onApplyStorage: (id: string) => void;
  onReanalyze: (id: string) => void;
  onDelete: (id: string) => void;
  onAskQuestion: (id: string, question: string) => Promise<void>;
  askingQuestion: boolean;
}

export function ScreenshotInspector({
  item,
  onBack,
  onApplyStorage,
  onReanalyze,
  onDelete,
  onAskQuestion,
  askingQuestion,
}: ScreenshotInspectorProps) {
  const [question, setQuestion] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandedImage, setExpandedImage] = useState(false);
  const [imgError, setImgError] = useState(false);

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleExportMarkdown = () => {
    const lines: string[] = [
      `# ${item.analysis?.title || item.displayName}`,
      "",
      `- **Original File**: ${item.fileName}`,
      `- **Category**: ${item.analysis?.category || "Uncategorized"}`,
      `- **Folder**: ${item.folder || item.analysis?.storageSuggestion.folderName || "Unfiled"}`,
      `- **Captured**: ${new Date(item.createdAt).toLocaleString()}`,
      "",
    ];

    if (item.analysis) {
      lines.push("## Summary", "", item.analysis.summary, "");
      if (item.analysis.importantDetails.length > 0) {
        lines.push("## Important Details", "");
        for (const d of item.analysis.importantDetails) {
          lines.push(`- **${d.label}**: ${d.value}`);
        }
        lines.push("");
      }
      lines.push(
        "## Storage Suggestion",
        "",
        `- **Recommended Folder**: ${item.analysis.storageSuggestion.folderName}`,
        `- **Suggested Filename**: ${item.analysis.storageSuggestion.suggestedFileName}`,
        `- **Retention Advice**: ${item.analysis.storageSuggestion.retentionAdvice}`,
        ""
      );
    }

    if (item.qaHistory.length > 0) {
      lines.push("## Questions & Answers", "");
      for (const turn of item.qaHistory) {
        lines.push(`**${turn.role === "user" ? "You" : "Gemini"}**: ${turn.text}`, "");
      }
    }

    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${item.analysis?.storageSuggestion.suggestedFileName || "screenshot-summary"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmitQuestion = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || askingQuestion) return;
    setQuestion("");
    await onAskQuestion(item.id, trimmed);
  };

  const formattedDate = new Date(item.createdAt).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-semibold text-slate-900 truncate">
              {item.analysis?.title || item.displayName}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
              <span>{item.analysis?.category || "Pending classification"}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {item.width && item.height ? `${item.width}×${item.height}` : item.mimeType}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatBytes(item.sizeBytes)}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formattedDate}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onReanalyze(item.id)}
            disabled={item.status === "analyzing"}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${item.status === "analyzing" ? "animate-spin" : ""}`} />
            <span>Re-analyze</span>
          </button>
          <button
            type="button"
            onClick={handleExportMarkdown}
            disabled={!item.analysis}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
          <button
            type="button"
            onClick={() => onDelete(item.id)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-white border border-slate-200 hover:bg-red-50 hover:border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 bg-slate-50/70">
              <span className="text-xs font-mono text-slate-600 truncate">
                {item.displayName}
              </span>
              <button
                type="button"
                onClick={() => setExpandedImage((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {expandedImage ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Fit</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Expand</span>
                  </>
                )}
              </button>
            </div>
            <div className="p-3 bg-slate-100/70 flex items-center justify-center">
              {imgError ? (
                <div className="py-16 flex flex-col items-center gap-2 text-slate-500">
                  <ImageIcon className="w-8 h-8" />
                  <span className="text-xs">Preview unavailable for {item.fileName}</span>
                </div>
              ) : (
                <img
                  src={item.dataUrl}
                  alt={item.analysis?.title || item.displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className={`w-full rounded-lg border border-slate-200 bg-white object-contain ${
                    expandedImage ? "max-h-[820px]" : "max-h-[420px]"
                  }`}
                />
              )}
            </div>
          </div>

          {item.analysis && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Smart Storage Suggestion
                </h2>
                {item.storageApplied && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <Check className="w-3.5 h-3.5" />
                    Filed in {item.folder}
                  </span>
                )}
              </div>

              <dl className="space-y-3 text-sm">
                <div className="flex items-baseline justify-between gap-4 py-1.5 border-b border-slate-100">
                  <dt className="text-xs text-slate-500 shrink-0">Recommended Folder</dt>
                  <dd className="font-medium text-slate-900 text-right">
                    {item.analysis.storageSuggestion.folderName}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-4 py-1.5 border-b border-slate-100">
                  <dt className="text-xs text-slate-500 shrink-0">Suggested Filename</dt>
                  <dd className="font-mono text-xs text-slate-800 text-right break-all">
                    {item.analysis.storageSuggestion.suggestedFileName}
                  </dd>
                </div>
                <div className="space-y-1 pt-0.5">
                  <dt className="text-xs text-slate-500">Retention Advice</dt>
                  <dd className="text-sm text-slate-700 leading-relaxed">
                    {item.analysis.storageSuggestion.retentionAdvice}
                  </dd>
                </div>
                {item.analysis.storageSuggestion.tags.length > 0 && (
                  <div className="space-y-1 pt-0.5">
                    <dt className="text-xs text-slate-500">Keywords</dt>
                    <dd className="text-xs text-slate-600">
                      {item.analysis.storageSuggestion.tags.join(" · ")}
                    </dd>
                  </div>
                )}
              </dl>

              <button
                type="button"
                onClick={() => onApplyStorage(item.id)}
                disabled={item.storageApplied}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  item.storageApplied
                    ? "bg-slate-100 text-slate-600 cursor-default"
                    : "bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
                }`}
              >
                <FolderCheck className="w-4 h-4 shrink-0" />
                <span>
                  {item.storageApplied
                    ? `Organized in ${item.folder}`
                    : "Apply Storage Suggestion"}
                </span>
              </button>
            </div>
          )}
        </div>

        <div className="xl:col-span-7 space-y-5">
          {item.status === "analyzing" && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-3">
                <RefreshCw className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
                <span className="text-sm font-semibold text-slate-900">
                  Analyzing screenshot with Gemini Vision...
                </span>
              </div>
              <div className="space-y-2.5 animate-pulse">
                <div className="h-4 bg-slate-100 rounded w-5/6" />
                <div className="h-4 bg-slate-100 rounded w-2/3" />
                <div className="pt-3 grid grid-cols-2 gap-3">
                  <div className="h-9 bg-slate-100 rounded" />
                  <div className="h-9 bg-slate-100 rounded" />
                  <div className="h-9 bg-slate-100 rounded" />
                  <div className="h-9 bg-slate-100 rounded" />
                </div>
              </div>
            </div>
          )}

          {item.status === "error" && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-5 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-2 flex-1">
                <h2 className="text-sm font-semibold text-red-900">
                  Analysis could not complete
                </h2>
                <p className="text-sm text-red-800 leading-relaxed">
                  {item.errorMessage || "Unable to analyze this screenshot."}
                </p>
                <button
                  type="button"
                  onClick={() => onReanalyze(item.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-900 bg-white border border-red-300 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Try Again</span>
                </button>
              </div>
            </div>
          )}

          {item.analysis && (
            <>
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  AI Summary
                </h2>
                <p className="text-[15px] text-slate-700 leading-relaxed">
                  {item.analysis.summary}
                </p>
              </section>

              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Important Details
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {item.analysis.importantDetails.length} items
                  </span>
                </div>

                {item.analysis.importantDetails.length === 0 ? (
                  <p className="px-6 py-5 text-sm text-slate-500">
                    No structured key values were detected in this screenshot.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {item.analysis.importantDetails.map((detail) => (
                      <div
                        key={`${detail.label}-${detail.value}`}
                        className="px-6 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                      >
                        <span className="text-xs font-medium text-slate-500 w-36 shrink-0">
                          {detail.label}
                        </span>
                        <span className="text-sm text-slate-900 font-medium tabular-nums flex-1 text-right sm:text-left break-words">
                          {detail.value}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(detail.label, detail.value)}
                          aria-label={`Copy ${detail.label}`}
                          className="p-1.5 text-slate-400 hover:text-slate-800 rounded-md transition-colors shrink-0 cursor-pointer"
                        >
                          {copiedKey === detail.label ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Ask About This Screenshot
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Get short, direct answers based on what Gemini sees in this capture.
              </p>
            </div>

            <div className="p-6 space-y-4">
              {item.analysis && item.analysis.suggestedQuestions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {item.analysis.suggestedQuestions.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={askingQuestion}
                      onClick={() => onAskQuestion(item.id, q)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors text-left cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

              {item.qaHistory.length > 0 && (
                <div className="space-y-3 pt-1 max-h-80 overflow-y-auto pr-1">
                  {item.qaHistory.map((turn) => (
                    <div
                      key={turn.id}
                      className={`rounded-lg px-4 py-3 text-sm leading-relaxed ${
                        turn.role === "user"
                          ? "bg-slate-100 text-slate-900 ml-8"
                          : turn.error
                          ? "bg-red-50 border border-red-200 text-red-800 mr-8"
                          : "bg-blue-50/60 border border-blue-100 text-slate-800 mr-8"
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-500 mb-1">
                        {turn.role === "user" ? "You" : turn.error ? "Error" : "Gemini"}
                      </div>
                      <div className="whitespace-pre-line">{turn.text}</div>
                    </div>
                  ))}
                  {askingQuestion && (
                    <div className="rounded-lg px-4 py-3 text-sm bg-slate-50 border border-slate-200 text-slate-500 mr-8">
                      Thinking...
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmitQuestion} className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask a question about this screenshot..."
                  disabled={askingQuestion}
                  className="flex-1 min-w-0 px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                <button
                  type="submit"
                  disabled={!question.trim() || askingQuestion}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-4 h-4 shrink-0" />
                  <span>Ask</span>
                </button>
              </form>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
