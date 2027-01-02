import { PDFDocument } from "pdf-lib";
import { strToU8, zipSync } from "fflate";

// Limits checked 2027-01-02.
// Claude chat: https://support.claude.com/en/articles/8241126-upload-files-to-claude
// 20 files per chat, 500 MB per file, PDF up to 1000 pages. Visual reading stops at 100 pages.
// ChatGPT: https://help.openai.com/en/articles/8555545-uploading-files-audio-and-videos-to-chatgpt
// Paid plans: 20 files per message, 512 MB per document. No PDF page limit is published.
// Batches use the stricter shared limits: 20 files, 100 pages, 500 MB.
export const CHAT_MAX_FILES = 20;
export const CHAT_MAX_PAGES = 100;
export const CHAT_MAX_BYTES = 500 * 1024 * 1024;

export type ChatFile = {
  name: string;
  bytes: Uint8Array;
  pageCount: number;
};

export type ChatBatch = {
  index: number;
  files: Array<{ name: string; bytes: Uint8Array }>;
  prompt: string;
};

function assertRedacted(file: ChatFile, originalNames: string[]): void {
  if (!file.name.toLowerCase().endsWith(".pdf") || !file.name.includes("redacted")) {
    throw new Error("chat export accepts redacted PDF files only");
  }
  if (originalNames.includes(file.name)) {
    throw new Error("chat export refused an original file name");
  }
}

async function splitPdf(file: ChatFile): Promise<Array<{ name: string; bytes: Uint8Array; pages: number }>> {
  if (file.pageCount <= CHAT_MAX_PAGES && file.bytes.byteLength <= CHAT_MAX_BYTES) {
    return [{ name: file.name, bytes: file.bytes, pages: file.pageCount }];
  }
  const source = await PDFDocument.load(file.bytes);
  const parts: Array<{ name: string; bytes: Uint8Array; pages: number }> = [];
  for (let start = 0; start < source.getPageCount(); start += CHAT_MAX_PAGES) {
    const out = await PDFDocument.create();
    const end = Math.min(source.getPageCount(), start + CHAT_MAX_PAGES);
    const copied = await out.copyPages(source, Array.from({ length: end - start }, (_, i) => start + i));
    for (const page of copied) out.addPage(page);
    const bytes = await out.save();
    if (bytes.byteLength > CHAT_MAX_BYTES) throw new Error("a redacted PDF part is larger than the chat upload limit");
    const stem = file.name.replace(/\.pdf$/i, "");
    parts.push({ name: `${stem}_pages_${start + 1}-${end}.pdf`, bytes, pages: end - start });
  }
  return parts;
}

export function batchPrompt(batchNumber: number, batchCount: number, fileNames: string[], context: string): string {
  return [
    "These files are already redacted. Do not ask for the original records.",
    `This is batch ${batchNumber} of ${batchCount}.`,
    "Read only the attached redacted PDFs.",
    "Only report what is written in the files. Cite the file name and date for every fact.",
    "Describe worst days, not best days, when the records show both.",
    "This is research to bring to an accredited VSO. It is not a rating decision.",
    "",
    "Files in this batch:",
    ...fileNames.map((name) => `- ${name}`),
    "",
    "MY CONTEXT:",
    context || "(none provided)",
  ].join("\n");
}

export async function buildChatBatches(
  files: ChatFile[],
  originalNames: string[],
  context: string,
): Promise<ChatBatch[]> {
  const pieces: Array<{ name: string; bytes: Uint8Array }> = [];
  for (const file of files) {
    assertRedacted(file, originalNames);
    pieces.push(...(await splitPdf(file)));
  }
  const groups: Array<Array<{ name: string; bytes: Uint8Array }>> = [];
  for (let i = 0; i < pieces.length; i += CHAT_MAX_FILES) {
    groups.push(pieces.slice(i, i + CHAT_MAX_FILES));
  }
  return groups.map((group, index) => ({
    index: index + 1,
    files: group,
    prompt: batchPrompt(index + 1, groups.length, group.map((file) => file.name), context),
  }));
}

export function zipChatBatch(batch: ChatBatch): Uint8Array {
  const files: Record<string, Uint8Array> = {
    "PROMPT.txt": strToU8(batch.prompt),
    "START_HERE.txt": strToU8(
      [
        `Batch ${batch.index}`,
        "1. Open ChatGPT or Claude.",
        "2. Upload every PDF in this zip.",
        "3. Paste the text from PROMPT.txt.",
        "4. Do not upload original records.",
      ].join("\n"),
    ),
  };
  for (const file of batch.files) files[file.name] = file.bytes;
  return zipSync(files);
}
