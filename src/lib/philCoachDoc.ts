// phil-coach 文档附件辅助：浏览器本地零依赖解析（.docx / .md / .txt）与前后端共用的校验、裁剪及提示词拼装。
// 遵循「说完就散」原则：原文件不上传存储桶、不落盘，仅在浏览器内存中提取纯文本随当次对话发送。

export const MAX_DOCS_PER_MESSAGE = 3;
export const MAX_DOC_RAW_BYTES = 10 * 1024 * 1024;
/** 单份文档最多提取的字符数（超出截断并打标） */
export const MAX_SINGLE_DOC_CHARS = 15_000;
/** 单条消息携带的多份文档合计字符上限 */
export const MAX_TOTAL_DOCS_CHARS = 20_000;
/** 多轮历史里最多保留最近多少个带文档用户轮次的全文给模型 */
export const MAX_DOC_TURNS_IN_CONTEXT = 2;
/** 多轮上下文跨轮次累计保留的文档总字符上限 */
export const MAX_CONTEXT_DOCS_CHARS = 30_000;

/** 防止异常/构造的 .docx 解压出超大 XML 撑爆内存 */
const MAX_DOCX_XML_UNCOMPRESSED_BYTES = 8 * 1024 * 1024;

export type CoachDocKind = 'docx' | 'md' | 'txt';

export type CoachDocAttachment = {
  name: string;
  kind: CoachDocKind;
  text: string;
  charCount: number;
  truncated?: boolean;
};

export type PrepareDocResult =
  | { ok: true; doc: CoachDocAttachment }
  | {
      ok: false;
      reason: 'unsupported' | 'legacy-doc' | 'too-large' | 'empty' | 'corrupt';
    };

export const DOC_INPUT_ACCEPT =
  '.docx,.md,.markdown,.txt,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const IMAGE_EXT_RE = /\.(?:jpe?g|png|webp|gif|heic|heif|bmp|avif)$/i;
const DOCX_EXT_RE = /\.docx$/i;
const LEGACY_DOC_EXT_RE = /\.doc$/i;
const MD_EXT_RE = /\.(?:md|markdown|mdown|mkd)$/i;
const TXT_EXT_RE = /\.(?:txt|text)$/i;

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const LEGACY_DOC_MIME = 'application/msword';

/** 识别拖入、粘贴或选中的文件归属类型 */
export function classifyAttachmentFile(file: {
  name?: string;
  type?: string;
}): 'image' | 'doc' | 'legacy-doc' | 'unknown' {
  const name = (file.name || '').trim();
  const mime = (file.type || '').trim().toLowerCase();

  if (mime.startsWith('image/') || (!mime && IMAGE_EXT_RE.test(name))) {
    return 'image';
  }
  if (LEGACY_DOC_EXT_RE.test(name) || mime === LEGACY_DOC_MIME) {
    return 'legacy-doc';
  }
  if (
    DOCX_EXT_RE.test(name) ||
    MD_EXT_RE.test(name) ||
    TXT_EXT_RE.test(name) ||
    mime === DOCX_MIME ||
    mime === 'text/markdown' ||
    mime === 'text/x-markdown' ||
    mime === 'text/plain'
  ) {
    return 'doc';
  }
  return 'unknown';
}

function detectDocKind(file: { name?: string; type?: string }): CoachDocKind | 'legacy-doc' | null {
  const name = (file.name || '').trim();
  const mime = (file.type || '').trim().toLowerCase();

  if (LEGACY_DOC_EXT_RE.test(name) || mime === LEGACY_DOC_MIME) return 'legacy-doc';
  if (DOCX_EXT_RE.test(name) || mime === DOCX_MIME) return 'docx';
  if (MD_EXT_RE.test(name) || mime === 'text/markdown' || mime === 'text/x-markdown') return 'md';
  if (TXT_EXT_RE.test(name) || mime === 'text/plain') return 'txt';
  return null;
}

/** 检测旧版 Word 97-2003 OLE2 复合文档魔数 D0 CF 11 E0 A1 B1 1A E1 */
function isOle2CompoundFile(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  );
}

function isPdfMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

function isZipMagic(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

export function sanitizeDocName(raw: unknown, fallbackKind: CoachDocKind = 'txt'): string {
  const fallback = `document.${fallbackKind}`;
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

export function normalizeExtractedDocText(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodeXmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (full, entity: string) => {
    switch (entity) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default: {
        const code = entity.startsWith('#x')
          ? Number.parseInt(entity.slice(2), 16)
          : Number.parseInt(entity.slice(1), 10);
        if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return full;
        try {
          return String.fromCodePoint(code);
        } catch {
          return full;
        }
      }
    }
  });
}

/** 从 OOXML word/document.xml 中提取自然段落与表格文字（剔除修订删除线、域代码与兼容回退重复块） */
export function extractTextFromDocxXml(xml: string): string {
  const cleanedXml = xml
    .replace(/<mc:Fallback\b[^>]*>[\s\S]*?<\/mc:Fallback>/g, '')
    .replace(/<w:delText\b[^>]*>[\s\S]*?<\/w:delText>/g, '')
    .replace(/<w:instrText\b[^>]*>[\s\S]*?<\/w:instrText>/g, '');

  const TOKEN_RE =
    /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<m:t(?:\s[^>]*)?>([\s\S]*?)<\/m:t>|<w:tab\b[^>]*\/?>|<w:(?:br|cr)\b[^>]*\/?>|<\/w:(?:p|tr)>/g;

  const chunks: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = TOKEN_RE.exec(cleanedXml)) !== null) {
    if (match[1] !== undefined) {
      chunks.push(decodeXmlEntities(match[1]));
    } else if (match[2] !== undefined) {
      chunks.push(decodeXmlEntities(match[2]));
    } else {
      const token = match[0];
      if (token.startsWith('<w:tab')) {
        chunks.push('\t');
      } else {
        chunks.push('\n');
      }
    }
  }
  return normalizeExtractedDocText(chunks.join(''));
}

async function inflateRawWithLimit(
  compressed: Uint8Array,
  maxBytes: number,
): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('decompression-stream-unavailable');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();

  // 并发写入与读取，避免大文档（>64KB）命中 TransformStream 背压死锁
  const writeTask = (async () => {
    try {
      const safeChunk = new Uint8Array(compressed.byteLength);
      safeChunk.set(compressed);
      await writer.write(safeChunk);
      await writer.close();
    } catch {
      // 读取端提前中断或非法压缩流由读取端统一抛错
    }
  })();

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error('docx-xml-too-large');
        }
        chunks.push(value);
      }
    }
  } finally {
    await writeTask;
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function findZipEndOfCentralDirectory(bytes: Uint8Array, view: DataView): number {
  const minOffset = Math.max(0, bytes.length - 22 - 65535);
  let fallback = -1;
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      const commentLen = view.getUint16(i + 20, true);
      if (i + 22 + commentLen === bytes.length) {
        return i;
      }
      if (fallback === -1 && i + 22 + commentLen <= bytes.length) {
        fallback = i;
      }
    }
  }
  return fallback;
}

/**
 * 零依赖解析 .docx（ZIP Central Directory -> word/document.xml）：
 * 通过中央目录读取压缩后大小，完美兼容 Pages / Google Docs / WPS 等使用 bit-3 数据描述符导出的 .docx。
 */
export async function extractDocxTextFromBytes(bytes: Uint8Array): Promise<string> {
  if (bytes.length < 22 || !isZipMagic(bytes)) {
    throw new Error('not-a-zip');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findZipEndOfCentralDirectory(bytes, view);
  if (eocdOffset < 0) {
    throw new Error('zip-eocd-not-found');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset === 0xffffffff || cdSize === 0xffffffff || cdOffset + cdSize > eocdOffset) {
    throw new Error('zip-cd-invalid');
  }

  const nameDecoder = new TextDecoder('utf-8');
  let ptr = cdOffset;
  const cdEnd = cdOffset + cdSize;
  let targetEntry: {
    compressionMethod: number;
    compressedSize: number;
    uncompressedSize: number;
    localHeaderOffset: number;
  } | null = null;

  for (let idx = 0; idx < totalEntries && ptr + 46 <= cdEnd; idx += 1) {
    if (view.getUint32(ptr, true) !== 0x02014b50) {
      throw new Error('zip-cd-entry-corrupt');
    }
    const flags = view.getUint16(ptr + 8, true);
    const compressionMethod = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const uncompressedSize = view.getUint32(ptr + 24, true);
    const fileNameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const nameEnd = ptr + 46 + fileNameLen;
    if (nameEnd > cdEnd) {
      throw new Error('zip-cd-name-oob');
    }
    const entryName = nameDecoder
      .decode(bytes.subarray(ptr + 46, nameEnd))
      .replace(/^[/\\]+/, '')
      .replace(/\\/g, '/');

    if (entryName === 'word/document.xml') {
      if (flags & 0x01) {
        throw new Error('docx-encrypted');
      }
      targetEntry = {
        compressionMethod,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      };
      break;
    }

    ptr = nameEnd + extraLen + commentLen;
  }

  if (!targetEntry) {
    throw new Error('docx-document-xml-missing');
  }
  if (
    targetEntry.uncompressedSize > MAX_DOCX_XML_UNCOMPRESSED_BYTES ||
    targetEntry.compressedSize > MAX_DOC_RAW_BYTES
  ) {
    throw new Error('docx-xml-too-large');
  }

  const lh = targetEntry.localHeaderOffset;
  if (lh + 30 > bytes.length || view.getUint32(lh, true) !== 0x04034b50) {
    throw new Error('zip-local-header-invalid');
  }
  const localNameLen = view.getUint16(lh + 26, true);
  const localExtraLen = view.getUint16(lh + 28, true);
  const dataStart = lh + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + targetEntry.compressedSize;
  if (dataStart < 0 || dataEnd > bytes.length) {
    throw new Error('zip-data-oob');
  }

  const rawSlice = bytes.subarray(dataStart, dataEnd);
  let xmlBytes: Uint8Array;
  if (targetEntry.compressionMethod === 0) {
    xmlBytes = rawSlice;
  } else if (targetEntry.compressionMethod === 8) {
    xmlBytes = await inflateRawWithLimit(rawSlice, MAX_DOCX_XML_UNCOMPRESSED_BYTES);
  } else {
    throw new Error('zip-unsupported-method');
  }

  const xml = new TextDecoder('utf-8').decode(xmlBytes);
  return extractTextFromDocxXml(xml);
}

function decodePlainTextBytes(bytes: Uint8Array): string | null {
  if (bytes.length === 0) return '';
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }

  // 非 UTF-16 文本的前 8KB 若出现 NUL 字节，基本可判定为误改后缀名的二进制文件
  const probeLen = Math.min(bytes.length, 8192);
  for (let i = 0; i < probeLen; i += 1) {
    if (bytes[i] === 0x00) return null;
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // 兼容 Windows 记事本常见的 GB18030 / GBK 中文文本
    try {
      return new TextDecoder('gb18030', { fatal: false }).decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

/** 浏览器端读取并提取文档文本，按单文档上限与剩余总字数预算裁剪 */
export async function prepareCoachDoc(
  file: File,
  remainingCharBudget: number = MAX_TOTAL_DOCS_CHARS,
): Promise<PrepareDocResult> {
  if (!file || typeof file.size !== 'number') {
    return { ok: false, reason: 'unsupported' };
  }
  const detected = detectDocKind(file);
  if (detected === 'legacy-doc') {
    return { ok: false, reason: 'legacy-doc' };
  }
  if (!detected) {
    return { ok: false, reason: 'unsupported' };
  }
  if (file.size > MAX_DOC_RAW_BYTES) {
    return { ok: false, reason: 'too-large' };
  }
  if (file.size === 0) {
    return { ok: false, reason: 'empty' };
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { ok: false, reason: 'corrupt' };
  }

  if (isOle2CompoundFile(bytes)) {
    return { ok: false, reason: 'legacy-doc' };
  }
  if (isPdfMagic(bytes)) {
    return { ok: false, reason: 'unsupported' };
  }

  let extracted = '';
  if (detected === 'docx') {
    try {
      extracted = await extractDocxTextFromBytes(bytes);
    } catch {
      return { ok: false, reason: 'corrupt' };
    }
  } else {
    if (isZipMagic(bytes)) {
      return { ok: false, reason: 'unsupported' };
    }
    const decoded = decodePlainTextBytes(bytes);
    if (decoded === null) {
      return { ok: false, reason: 'unsupported' };
    }
    extracted = normalizeExtractedDocText(decoded);
  }

  if (!extracted) {
    return { ok: false, reason: 'empty' };
  }

  const cap = Math.max(1, Math.min(MAX_SINGLE_DOC_CHARS, Math.trunc(remainingCharBudget)));
  const truncated = extracted.length > cap;
  const text = truncated ? extracted.slice(0, cap).trimEnd() : extracted;

  return {
    ok: true,
    doc: {
      name: sanitizeDocName(file.name, detected),
      kind: detected,
      text,
      charCount: text.length,
      ...(truncated ? { truncated: true } : {}),
    },
  };
}

function isCoachDocKind(value: unknown): value is CoachDocKind {
  return value === 'docx' || value === 'md' || value === 'txt';
}

/** 校验并裁剪客户端提交或 sessionStorage 恢复的 docs 数组 */
export function sanitizeCoachDocs(input: unknown): CoachDocAttachment[] {
  if (!Array.isArray(input) || input.length === 0) return [];
  const out: CoachDocAttachment[] = [];
  let remaining = MAX_TOTAL_DOCS_CHARS;

  for (const raw of input) {
    if (out.length >= MAX_DOCS_PER_MESSAGE || remaining <= 0) break;
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    if (!isCoachDocKind(item.kind) || typeof item.text !== 'string') continue;

    const normalized = normalizeExtractedDocText(item.text);
    if (!normalized) continue;

    const cap = Math.min(MAX_SINGLE_DOC_CHARS, remaining);
    const wasSliced = normalized.length > cap;
    const text = wasSliced ? normalized.slice(0, cap).trimEnd() : normalized;
    if (!text) continue;

    remaining -= text.length;
    const truncated = Boolean(item.truncated) || wasSliced;
    out.push({
      name: sanitizeDocName(item.name, item.kind),
      kind: item.kind,
      text,
      charCount: text.length,
      ...(truncated ? { truncated: true } : {}),
    });
  }

  return out;
}

function earlierDocsTag(names: string[], locale: 'zh' | 'en' = 'zh'): string {
  const joined = locale === 'en' ? names.join(', ') : names.join('、');
  return locale === 'en'
    ? `[Shared ${names.length === 1 ? 'document' : 'documents'} earlier: ${joined}]`
    : `[此前附上了文档：${joined}]`;
}

/**
 * 倒序保留最近带文档用户轮次的全文：
 * - 最近 MAX_DOC_TURNS_IN_CONTEXT 个带文档轮次保留完整提取文本（受 maxContextChars 约束）；
 * - 更早轮次剥离大段文档正文，仅在消息开头保留「[此前附上了文档：…]」标记以节省 token。
 */
export function pruneThreadDocsForRequest<
  T extends { role: 'user' | 'assistant'; content: string; docs?: CoachDocAttachment[] },
>(
  messages: T[],
  options: { maxContextChars?: number; maxDocTurns?: number; locale?: 'zh' | 'en' } = {},
): T[] {
  const maxContextChars = options.maxContextChars ?? MAX_CONTEXT_DOCS_CHARS;
  const maxDocTurns = options.maxDocTurns ?? MAX_DOC_TURNS_IN_CONTEXT;
  const locale = options.locale ?? 'zh';

  let usedChars = 0;
  let keptTurns = 0;
  const result = new Array<T>(messages.length);

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (msg.role !== 'user' || !Array.isArray(msg.docs) || msg.docs.length === 0) {
      result[i] = msg;
      continue;
    }

    const validDocs = sanitizeCoachDocs(msg.docs);
    if (validDocs.length === 0) {
      const rest = { ...msg };
      delete rest.docs;
      result[i] = rest;
      continue;
    }

    const turnChars = validDocs.reduce((sum, doc) => sum + doc.text.length, 0);
    if (keptTurns < maxDocTurns && (keptTurns === 0 || usedChars + turnChars <= maxContextChars)) {
      usedChars += turnChars;
      keptTurns += 1;
      result[i] = { ...msg, docs: validDocs };
      continue;
    }

    const tag = earlierDocsTag(
      validDocs.map(doc => doc.name),
      locale,
    );
    const rest = { ...msg };
    delete rest.docs;
    rest.content = msg.content.trim() ? `${tag}\n${msg.content.trim()}` : tag;
    result[i] = rest;
  }

  return result;
}

/** 将消息携带的文档格式化为喂给大模型的安全结构化文本块 */
export function formatDocsForModelPrompt(docs: CoachDocAttachment[]): string {
  if (!Array.isArray(docs) || docs.length === 0) return '';
  return docs
    .map(doc => {
      const safeName = sanitizeDocName(doc.name, doc.kind);
      const safeText = doc.text.replace(/<\/attached_document>/gi, '<\\/attached_document>');
      const truncAttr = doc.truncated ? ' truncated="true"' : '';
      return `<attached_document name="${safeName}" type="${doc.kind}" chars="${doc.charCount}"${truncAttr}>\n${safeText}\n</attached_document>`;
    })
    .join('\n\n');
}
