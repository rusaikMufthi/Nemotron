import type { Attachment } from "./types";
import { uid } from "./utils";

const MAX_TEXT_CHARS = 100_000; // cap extracted text per file to keep prompts sane

const TEXT_EXTENSIONS = [
  "txt", "md", "markdown", "csv", "tsv", "json", "yaml", "yml", "xml", "html",
  "css", "js", "jsx", "ts", "tsx", "py", "rb", "go", "rs", "java", "c", "h",
  "cpp", "cc", "cs", "php", "sh", "bash", "sql", "log", "ini", "toml", "env",
];

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

function isTextLike(file: File): boolean {
  if (file.type.startsWith("text/")) return true;
  if (file.type === "application/json") return true;
  return TEXT_EXTENSIONS.includes(extOf(file.name));
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function extractPdfText(file: File): Promise<string> {
  // Imported lazily so pdfjs never ends up in the server bundle.
  const pdfjs = await import("pdfjs-dist");
  // Point the worker at the bundled file (works with Next/Turbopack & webpack).
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url
  ).toString();

  const buffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buffer }).promise;
  const parts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ("str" in item ? (item as { str: string }).str : ""))
      .join(" ");
    parts.push(pageText);
    if (parts.join("\n").length > MAX_TEXT_CHARS) break;
  }
  return parts.join("\n\n");
}

export async function processFile(file: File): Promise<Attachment> {
  const base: Attachment = {
    id: uid(),
    name: file.name,
    mime: file.type || "application/octet-stream",
    size: file.size,
    kind: "other",
  };

  if (file.type.startsWith("image/")) {
    return { ...base, kind: "image", dataUrl: await readAsDataUrl(file) };
  }

  if (file.type === "application/pdf" || extOf(file.name) === "pdf") {
    try {
      const text = (await extractPdfText(file)).slice(0, MAX_TEXT_CHARS);
      return { ...base, kind: "pdf", text };
    } catch {
      return { ...base, kind: "pdf", text: "[Could not extract PDF text]" };
    }
  }

  if (isTextLike(file)) {
    const text = (await readAsText(file)).slice(0, MAX_TEXT_CHARS);
    return { ...base, kind: "text", text };
  }

  return base;
}

/** Render attachments into a text block that grounds the model prompt. */
export function attachmentsToPromptText(attachments: Attachment[]): string {
  if (!attachments.length) return "";
  const blocks = attachments.map((a) => {
    if (a.text) {
      return `--- File: ${a.name} (${a.mime}) ---\n${a.text}`;
    }
    if (a.kind === "image") {
      return `--- Image attached: ${a.name} (${a.mime}) ---\n[The user attached an image. Its binary content is not included as text.]`;
    }
    return `--- File: ${a.name} (${a.mime}) ---\n[Binary file; content not extracted.]`;
  });
  return `\n\n[Attached files]\n${blocks.join("\n\n")}`;
}
