import "dotenv/config";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import fs from "fs";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";
import {
  analyzeScreenshot,
  askScreenshotQuestion,
  GeminiServiceError,
  getGeminiHealth,
  MAX_IMAGE_BYTES,
} from "./gemini.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
});

function parseBase64Image(imageBase64: unknown, fallbackMimeType = "") {
  if (!imageBase64 || typeof imageBase64 !== "string") {
    return null;
  }

  const trimmed = imageBase64.trim();
  const dataUrlMatch = /^data:([^;]+);base64,(.+)$/is.exec(trimmed);
  if (dataUrlMatch) {
    return {
      mimeType: dataUrlMatch[1],
      buffer: Buffer.from(dataUrlMatch[2], "base64"),
    };
  }

  return {
    mimeType: fallbackMimeType,
    buffer: Buffer.from(trimmed, "base64"),
  };
}

function extractUploadedImage(req: Request) {
  const uploadedFiles = Array.isArray(req.files) ? req.files : [];
  if (uploadedFiles.length > 0) {
    const file = uploadedFiles[0];
    return {
      buffer: file.buffer,
      mimeType: file.mimetype,
      fileName: file.originalname || "screenshot",
    };
  }

  const body = req.body ?? {};
  const parsed = parseBase64Image(body.imageBase64 || body.image, body.mimeType);
  if (parsed) {
    return {
      buffer: parsed.buffer,
      mimeType: parsed.mimeType || body.mimeType || "",
      fileName: typeof body.fileName === "string" ? body.fileName : "screenshot",
    };
  }

  return {
    buffer: Buffer.alloc(0),
    mimeType: "",
    fileName: "screenshot",
  };
}

function parseJsonField<T>(value: unknown, fallback: T): T {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "object") return value as T;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export async function createApp() {
  const app = express();

  app.use(express.json({ limit: "25mb" }));
  app.use(express.urlencoded({ extended: true, limit: "25mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    const gemini = getGeminiHealth();
    res.json({
      ok: true,
      geminiConfigured: gemini.configured,
      model: gemini.model,
    });
  });

  app.post(
    "/api/screenshots/analyze",
    upload.any(),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { buffer, mimeType, fileName } = extractUploadedImage(req);
        const userNote = typeof req.body?.userNote === "string" ? req.body.userNote : "";

        const analysis = await analyzeScreenshot({
          buffer,
          mimeType,
          fileName,
          userNote,
        });

        res.json({ analysis });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    "/api/screenshots/ask",
    upload.any(),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { buffer, mimeType } = extractUploadedImage(req);
        const question = typeof req.body?.question === "string" ? req.body.question : "";
        const history = parseJsonField(req.body?.history, []);
        const analysisContext = parseJsonField(req.body?.analysisContext, null);

        const result = await askScreenshotQuestion({
          buffer,
          mimeType,
          question,
          history,
          analysisContext,
        });

        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(413).json({
          error: `Screenshot exceeds the ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} MB size limit.`,
          code: "IMAGE_TOO_LARGE",
        });
        return;
      }
      res.status(400).json({
        error: err.message,
        code: "UPLOAD_ERROR",
      });
      return;
    }

    if (err instanceof GeminiServiceError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
      });
      return;
    }

    console.error("Unexpected server error:", err);
    res.status(500).json({
      error: "An unexpected server error occurred while processing your screenshot.",
      code: "INTERNAL_ERROR",
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, "index.html");
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send("Build artifacts not found. Run npm run build first.");
      }
    });
  }

  return app;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  createApp().then((app) => {
    app.listen(PORT, "0.0.0.0", () => {
      const { configured, model } = getGeminiHealth();
      console.log(
        `Life Weaver server listening on http://localhost:${PORT} (Gemini model: ${model}, key configured: ${configured})`
      );
    });
  });
}
