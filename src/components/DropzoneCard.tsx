import { useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { ImagePlus, Upload } from "lucide-react";

export interface SampleScreenshotOption {
  id: string;
  label: string;
  subtitle: string;
  src: string;
  fileName: string;
}

export const SAMPLE_SCREENSHOTS: SampleScreenshotOption[] = [
  {
    id: "sample-flight",
    label: "Flight Confirmation",
    subtitle: "Japan Airlines SFO to HND itinerary",
    src: "/src/assets/images/sample_flight_itinerary_1795711422600.jpg",
    fileName: "jal-flight-confirmation.jpg",
  },
  {
    id: "sample-receipt",
    label: "Cafe Order Receipt",
    subtitle: "Blue Bottle Coffee itemized receipt",
    src: "/src/assets/images/sample_receipt_summary_1795711423277.jpg",
    fileName: "blue-bottle-receipt.jpg",
  },
];

interface DropzoneCardProps {
  onFilesSelected: (files: FileList | File[]) => void;
  onSelectSample: (sample: SampleScreenshotOption) => void;
  compact?: boolean;
}

export function DropzoneCard({
  onFilesSelected,
  onSelectSample,
  compact = false,
}: DropzoneCardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFilesSelected(e.target.files);
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-6">
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`rounded-xl border border-dashed transition-colors bg-white ${
          dragging
            ? "border-blue-600 bg-blue-50/40"
            : "border-slate-300 hover:border-slate-400"
        } ${compact ? "p-6" : "p-8 sm:p-10"}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif"
          multiple
          onChange={handleFileChange}
          className="hidden"
          aria-label="Upload screenshot file"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-slate-700">
              <Upload className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Drop a screenshot, paste with Ctrl+V, or browse files
              </h2>
              <p className="text-sm text-slate-600 max-w-xl leading-relaxed">
                Gemini Vision summarizes what matters, surfaces important details, recommends where to store it, and answers follow-up questions.
              </p>
              <p className="text-xs text-slate-500">
                Supports PNG, JPG, WEBP, GIF, and HEIC up to 15 MB
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImagePlus className="w-4 h-4 shrink-0" />
            <span>Select Screenshot</span>
          </button>
        </div>
      </div>

      {!compact && (
        <div className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Test with a sample screenshot
            </h3>
            <span className="text-xs text-slate-500">
              Runs live analysis through the Gemini backend
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {SAMPLE_SCREENSHOTS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => onSelectSample(sample)}
                className="group flex items-center gap-4 p-3.5 text-left bg-white border border-slate-200 hover:border-blue-500 rounded-xl transition-colors cursor-pointer"
              >
                <div className="w-20 h-16 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center">
                  {failedImages[sample.id] ? (
                    <ImagePlus className="w-5 h-5 text-slate-400" />
                  ) : (
                    <img
                      src={sample.src}
                      alt={sample.label}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [sample.id]: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 truncate">
                    {sample.label}
                  </div>
                  <div className="text-xs text-slate-600 truncate">
                    {sample.subtitle}
                  </div>
                  <div className="text-xs font-medium text-blue-600">
                    Analyze sample
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
