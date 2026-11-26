import "dotenv/config";
import { GoogleGenAI, Type } from "@google/genai";

export const VISION_MODEL = "gemini-4-hydrogen";
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

const PLACEHOLDER_KEYS = new Set([
  "MY_GEMINI_API_KEY",
  "YOUR_GEMINI_API_KEY_HERE",
  "your_gemini_api_key_here",
  "REPLACE_WITH_YOUR_KEY",
]);

const SUPPORTED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
]);

const ALLOWED_CATEGORIES = [
  "Receipts & Finance",
  "Travel & Bookings",
  "Code & Errors",
  "Design & Inspiration",
  "Messages & Notes",
  "Tasks & Deadlines",
  "Documents & IDs",
  "Shopping & Orders",
  "Other",
];

export class GeminiServiceError extends Error {
  constructor(message, { statusCode = 500, code = "GEMINI_ERROR", details } = {}) {
    super(message);
    this.name = "GeminiServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function getConfiguredApiKey() {
  const raw = process.env.GEMINI_API_KEY;
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/^["']|["']$/g, "");
  if (!trimmed || PLACEHOLDER_KEYS.has(trimmed)) return null;
  return trimmed;
}

export function getGeminiHealth() {
  return {
    configured: Boolean(getConfiguredApiKey()),
    model: VISION_MODEL,
  };
}

function getGeminiClient() {
  const apiKey = getConfiguredApiKey();
  if (!apiKey) {
    throw new GeminiServiceError(
      "Gemini API key is missing. Add GEMINI_API_KEY to your .env file (for local runs) or Settings > Secrets, then restart the server.",
      { statusCode: 503, code: "MISSING_API_KEY" }
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export function normalizeMimeType(mimeType) {
  if (!mimeType || typeof mimeType !== "string") return "";
  const cleaned = mimeType.split(";")[0].trim().toLowerCase();
  if (cleaned === "image/jpg") return "image/jpeg";
  return cleaned;
}

function detectImageFormatFromMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // GIF: GIF87a or GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38
  ) {
    return "image/gif";
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  // HEIC/HEIF: ....ftypheic / ftypheix / ftypmif1
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buffer.subarray(8, 12).toString("ascii");
    if (["heic", "heix", "hevc", "hevx"].includes(brand)) return "image/heic";
    if (["mif1", "msf1", "heif"].includes(brand)) return "image/heif";
  }

  return null;
}

export function validateScreenshotInput({ buffer, mimeType }) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new GeminiServiceError("No screenshot image data was provided.", {
      statusCode: 400,
      code: "EMPTY_IMAGE",
    });
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new GeminiServiceError(
      `Screenshot exceeds the ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} MB size limit.`,
      { statusCode: 413, code: "IMAGE_TOO_LARGE" }
    );
  }

  const normalized = normalizeMimeType(mimeType);
  const detected = detectImageFormatFromMagicBytes(buffer);
  const resolvedMimeType = detected || normalized;

  if (!SUPPORTED_MIME_TYPES.has(resolvedMimeType)) {
    throw new GeminiServiceError(
      `Unsupported image format (${mimeType || "unknown"}). Please upload a PNG, JPG, WEBP, GIF, or HEIC screenshot.`,
      { statusCode: 415, code: "UNSUPPORTED_IMAGE" }
    );
  }

  // Reject text/SVG masquerading as an image if header didn't match known raster magic bytes
  if (!detected && normalized) {
    const head = buffer.subarray(0, 64).toString("utf8").trimStart().toLowerCase();
    if (head.startsWith("<svg") || head.startsWith("<?xml") || head.startsWith("<!doctype") || head.startsWith("<html")) {
      throw new GeminiServiceError(
        "SVG, HTML, and text files are not supported. Please upload a raster screenshot (PNG, JPG, WEBP, GIF, or HEIC).",
        { statusCode: 415, code: "UNSUPPORTED_IMAGE" }
      );
    }
  }

  return {
    mimeType: resolvedMimeType,
    base64Data: buffer.toString("base64"),
  };
}

function isRetryableError(err) {
  const status = err?.status || err?.statusCode || err?.code;
  if (status === 429 || status === 503 || status === 504) return true;
  const msg = String(err?.message || "").toLowerCase();
  return (
    msg.includes("econnreset") ||
    msg.includes("etimedout") ||
    msg.includes("fetch failed") ||
    msg.includes("temporarily unavailable")
  );
}

async function withRetry(operation, maxAttempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (err instanceof GeminiServiceError || attempt === maxAttempts || !isRetryableError(err)) {
        throw err;
      }
      const delayMs = 450 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function mapGeminiError(err) {
  if (err instanceof GeminiServiceError) return err;

  const status = Number(err?.status || err?.statusCode || 0);
  const rawMessage = String(err?.message || "Unknown Gemini API error");
  const lower = rawMessage.toLowerCase();

  if (
    status === 400 &&
    (lower.includes("api_key_invalid") || lower.includes("api key not valid"))
  ) {
    return new GeminiServiceError(
      "Your Gemini API key appears invalid. Verify GEMINI_API_KEY in .env or Settings > Secrets.",
      { statusCode: 401, code: "INVALID_API_KEY" }
    );
  }

  if (status === 403 || lower.includes("permission_denied")) {
    return new GeminiServiceError(
      "Permission denied by the Gemini API. Check that your GEMINI_API_KEY is active and permitted for the Gemini API.",
      { statusCode: 403, code: "PERMISSION_DENIED" }
    );
  }

  if (status === 429 || lower.includes("resource_exhausted")) {
    return new GeminiServiceError(
      "Gemini API rate limit or quota reached. Please wait a moment and try again.",
      { statusCode: 429, code: "RATE_LIMITED" }
    );
  }

  if (status === 404 || lower.includes("not_found")) {
    return new GeminiServiceError(
      `Configured Gemini model (${VISION_MODEL}) was not found or is unavailable for this key.`,
      { statusCode: 404, code: "MODEL_NOT_FOUND" }
    );
  }

  if (
    status === 400 &&
    (lower.includes("unable to process input image") ||
      lower.includes("invalid image") ||
      lower.includes("mime"))
  ) {
    return new GeminiServiceError(
      "The uploaded image could not be decoded by Gemini Vision. Try exporting a fresh PNG or JPG screenshot.",
      { statusCode: 415, code: "UNSUPPORTED_IMAGE" }
    );
  }

  return new GeminiServiceError(
    `Gemini API request failed: ${rawMessage}`,
    { statusCode: status >= 400 && status < 600 ? status : 502, code: "UPSTREAM_ERROR" }
  );
}

const ANALYSIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: "A short, descriptive 3-7 word title identifying what the screenshot is.",
    },
    summary: {
      type: Type.STRING,
      description:
        "A crisp 1-2 sentence synthesis explaining what the screenshot is and its main takeaway. Do NOT dump raw OCR text.",
    },
    category: {
      type: Type.STRING,
      description: `Best matching category from: ${ALLOWED_CATEGORIES.join(", ")}.`,
    },
    importantDetails: {
      type: Type.ARRAY,
      description:
        "Up to 8 concise, high-signal facts extracted from the screenshot (e.g., Total, Order ID, Flight, Date, Deadline, Location, Error). Omit trivial UI chrome.",
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING, description: "Short field name (1-3 words)." },
          value: { type: Type.STRING, description: "Concise extracted value." },
        },
        required: ["label", "value"],
      },
    },
    storageSuggestion: {
      type: Type.OBJECT,
      description: "Actionable storage and organization recommendation for Life Weaver.",
      properties: {
        folderName: {
          type: Type.STRING,
          description: "Recommended smart folder name (2-3 words, e.g., 'Travel Bookings' or 'Coffee Receipts').",
        },
        suggestedFileName: {
          type: Type.STRING,
          description: "Clean kebab-case filename without extension (e.g., 'jal-flight-sfo-hnd-oct14').",
        },
        retentionAdvice: {
          type: Type.STRING,
          description: "Short 1-sentence storage advice (e.g., 'Archive after trip completion on Oct 15' or 'Keep for 90 days for expense reimbursement').",
        },
        tags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "2 to 4 concise lowercase tags for search.",
        },
      },
      required: ["folderName", "suggestedFileName", "retentionAdvice", "tags"],
    },
    suggestedQuestions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Exactly 3 short, practical questions a user might ask about this screenshot.",
    },
  },
  required: [
    "title",
    "summary",
    "category",
    "importantDetails",
    "storageSuggestion",
    "suggestedQuestions",
  ],
};

export async function analyzeScreenshot({ buffer, mimeType, fileName = "screenshot", userNote = "" }) {
  const { mimeType: validMimeType, base64Data } = validateScreenshotInput({
    buffer,
    mimeType,
  });

  const ai = getGeminiClient();

  const promptParts = [
    "Analyze this uploaded screenshot for Life Weaver, a personal screenshot organizer.",
    `Original filename: ${fileName}`,
  ];
  if (userNote && userNote.trim()) {
    promptParts.push(`User note: ${userNote.trim()}`);
  }
  promptParts.push(
    "Understand the visual content and context. Synthesize a short, accurate summary and high-value facts rather than dumping raw transcribed text. Recommend a practical folder, clean filename, and retention advice."
  );

  try {
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: VISION_MODEL,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: validMimeType,
                data: base64Data,
              },
            },
            {
              text: promptParts.join("\n"),
            },
          ],
        },
        config: {
          systemInstruction:
            "You are Life Weaver's visual intelligence engine. Understand screenshots accurately and return concise, structured insights. Never transcribe entire screens verbatim; surface only what actually matters to the user.",
          responseMimeType: "application/json",
          responseSchema: ANALYSIS_RESPONSE_SCHEMA,
        },
      })
    );

    const rawText = (response.text ?? "").trim();
    if (!rawText) {
      throw new GeminiServiceError("Gemini returned an empty analysis response.", {
        statusCode: 502,
        code: "EMPTY_RESPONSE",
      });
    }

    const parsed = JSON.parse(rawText);
    const normalizedCategory = ALLOWED_CATEGORIES.includes(parsed.category)
      ? parsed.category
      : "Other";

    return {
      title: String(parsed.title || "Analyzed Screenshot").trim(),
      summary: String(parsed.summary || "").trim(),
      category: normalizedCategory,
      importantDetails: Array.isArray(parsed.importantDetails)
        ? parsed.importantDetails
            .filter((item) => item && item.label && item.value)
            .slice(0, 8)
            .map((item) => ({
              label: String(item.label).trim(),
              value: String(item.value).trim(),
            }))
        : [],
      storageSuggestion: {
        folderName: String(
          parsed.storageSuggestion?.folderName || normalizedCategory
        ).trim(),
        suggestedFileName: String(
          parsed.storageSuggestion?.suggestedFileName || "captured-screenshot"
        )
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-_]+/g, "-")
          .replace(/^-+|-+$/g, ""),
        retentionAdvice: String(
          parsed.storageSuggestion?.retentionAdvice ||
            "Keep in library until no longer needed for reference."
        ).trim(),
        tags: Array.isArray(parsed.storageSuggestion?.tags)
          ? parsed.storageSuggestion.tags
              .map((t) => String(t).trim().toLowerCase())
              .filter(Boolean)
              .slice(0, 4)
          : [],
      },
      suggestedQuestions: Array.isArray(parsed.suggestedQuestions)
        ? parsed.suggestedQuestions
            .map((q) => String(q).trim())
            .filter(Boolean)
            .slice(0, 3)
        : [],
    };
  } catch (err) {
    throw mapGeminiError(err);
  }
}

export async function askScreenshotQuestion({
  buffer,
  mimeType,
  question,
  history = [],
  analysisContext = null,
}) {
  if (!question || typeof question !== "string" || !question.trim()) {
    throw new GeminiServiceError("Please enter a question about the screenshot.", {
      statusCode: 400,
      code: "EMPTY_QUESTION",
    });
  }

  const trimmedQuestion = question.trim().slice(0, 1000);
  const { mimeType: validMimeType, base64Data } = validateScreenshotInput({
    buffer,
    mimeType,
  });

  const ai = getGeminiClient();

  const contextLines = [];
  if (analysisContext && typeof analysisContext === "object") {
    if (analysisContext.title) contextLines.push(`Title: ${analysisContext.title}`);
    if (analysisContext.summary) contextLines.push(`Summary: ${analysisContext.summary}`);
  }

  const sanitizedHistory = Array.isArray(history)
    ? history
        .slice(-8)
        .filter((turn) => turn && (turn.role === "user" || turn.role === "assistant") && turn.text)
        .map((turn) => `${turn.role === "user" ? "User" : "Assistant"}: ${String(turn.text).trim()}`)
    : [];

  const promptSections = [
    contextLines.length ? `Known screenshot context:\n${contextLines.join("\n")}` : "",
    sanitizedHistory.length ? `Previous Q&A:\n${sanitizedHistory.join("\n")}` : "",
    `Current question: ${trimmedQuestion}`,
  ].filter(Boolean);

  try {
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: VISION_MODEL,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: validMimeType,
                data: base64Data,
              },
            },
            {
              text: promptSections.join("\n\n"),
            },
          ],
        },
        config: {
          systemInstruction:
            "You answer user questions about an uploaded screenshot in Life Weaver. Give short, accurate, direct answers (typically 1-3 crisp sentences, or up to 4 brief bullet points if listing items). Base your answer strictly on what is visible in the image. Never dump raw OCR text, and if a detail is not visible in the screenshot, say so plainly.",
        },
      })
    );

    const answer = (response.text ?? "").trim();
    if (!answer) {
      throw new GeminiServiceError("Gemini returned an empty answer.", {
        statusCode: 502,
        code: "EMPTY_RESPONSE",
      });
    }

    return {
      answer,
      model: VISION_MODEL,
    };
  } catch (err) {
    throw mapGeminiError(err);
  }
}
