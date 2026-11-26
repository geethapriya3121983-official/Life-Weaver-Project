export interface ImportantDetail {
  label: string;
  value: string;
}

export interface StorageSuggestion {
  folderName: string;
  suggestedFileName: string;
  retentionAdvice: string;
  tags: string[];
}

export interface ScreenshotAnalysis {
  title: string;
  summary: string;
  category: string;
  importantDetails: ImportantDetail[];
  storageSuggestion: StorageSuggestion;
  suggestedQuestions: string[];
}

export interface QATurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: number;
  error?: boolean;
}

export interface ScreenshotItem {
  id: string;
  fileName: string;
  displayName: string;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  dataUrl: string;
  createdAt: number;
  folder: string | null;
  storageApplied: boolean;
  status: "analyzing" | "ready" | "error";
  errorMessage?: string;
  errorCode?: string;
  analysis: ScreenshotAnalysis | null;
  qaHistory: QATurn[];
}

export interface HealthStatus {
  ok: boolean;
  geminiConfigured: boolean;
  model: string;
}
