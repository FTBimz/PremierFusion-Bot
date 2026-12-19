import fs from 'fs';
import path from 'path';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface UserSession {
  history: ChatMessage[];
  lastActive: number;
}

export interface DiscordAttachmentInput {
  url: string;
  name: string;
  size: number;
  contentType?: string | null;
}

export type WebSearchMode = boolean | 'auto';

const sessions = new Map<string, UserSession>();
const SESSION_TIMEOUT_MS = 15 * 60 * 1000;
const TEMP_DIR = path.join(process.cwd(), 'temp_uploads');
const SETTINGS_FILE = path.join(process.cwd(), 'data', 'attachmentSettings.json');
const MAX_CHANNELS_PER_GUILD = 2;

// Bersihkan sisa file di temp_uploads setiap kali bot baru dinyalakan
if (fs.existsSync(TEMP_DIR)) {
  for (const file of fs.readdirSync(TEMP_DIR)) {
    fs.promises.unlink(path.join(TEMP_DIR, file)).catch(() => {});
  }
}

export const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB Discord non-Nitro limit

const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
const DOC_EXTS = ['.pdf', '.docx', '.txt', '.rtf'];
const SHEET_EXTS = ['.xlsx', '.xls', '.csv', '.tsv'];
const SLIDE_EXTS = ['.pptx'];
const AUDIO_EXTS = ['.mp3'];
const VIDEO_EXTS = ['.mp4', '.mkv', '.avi', '.mov', '.webm', '.flv', '.wmv', '.m4v'];

let cachedGptModel: string | null = null;
let cachedSearchModel: string | null = null;
let cachedVisionModel: string | null | undefined = undefined;
let cachedWhisperModel: string | null = null;

const BASE_SYSTEM_RULES = [
  'You are a helpful, friendly, and concise Discord AI assistant.',
  'Always reply in the exact same language the user uses (including English, Indonesian, or any other language).',
  'Whenever you provide code, commands, or JSON, ALWAYS wrap them inside standard Markdown fenced code blocks with the language identifier (e.g. ```js, ```ts, ```python, ```bash) so Discord renders the native copyable code box.',
  'STRICTLY FORBIDDEN: Never use Markdown tables or pipe characters (| --- |). Always format structured comparisons using compact bullet points with bold labels.',
  'Keep responses concise and strictly under 1500 characters so they never get truncated, never use HTML tags like <br>, and never repeat sentences or loop text.',
];

const SYSTEM_PROMPT_DEFAULT = BASE_SYSTEM_RULES.join(' ');

const SYSTEM_PROMPT_WEB_SEARCH = [
  ...BASE_SYSTEM_RULES,
  'You have real-time web search enabled. Always verify current device specifications, prices, release dates, news, and live facts from your search results before answering, and never guess or fabricate technical specs.',
  'Be careful to distinguish between 4G and 5G variants, or regional models (e.g., Indonesia vs Global/China).',
  'STRICTLY FORBIDDEN: Never include raw URLs, source links, or citation brackets like 【1†L1-L5】 in your output so the message stays clean and well under Discord’s 2000-character limit.',
].join(' ');

function readAttachmentSettings(): Record<string, string[]> {
  try {
    if (!fs.existsSync(SETTINGS_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
    if (!parsed || typeof parsed !== 'object') return {};

    const sanitized: Record<string, string[]> = {};
    for (const [guildId, value] of Object.entries(parsed)) {
      if (Array.isArray(value)) {
        sanitized[guildId] = value.filter((id): id is string => typeof id === 'string');
      }
    }
    return sanitized;
  } catch {
    return {};
  }
}

function writeAttachmentSettings(settings: Record<string, string[]>): void {
  const dir = path.dirname(SETTINGS_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf-8');
}

export function isChatAttachmentEnabled(
  guildId?: string | null,
  channelId?: string | null
): boolean {
  if (!guildId || !channelId) return false;
  const settings = readAttachmentSettings();
  const channels = settings[guildId];
  return Array.isArray(channels) && channels.includes(channelId);
}

export function setChatAttachmentEnabled(
  guildId: string,
  channelId: string,
  enabled: boolean
): {
  success: boolean;
  activeChannels: string[];
  maxLimit: number;
} {
  const settings = readAttachmentSettings();
  const currentChannels = settings[guildId] ?? [];

  if (enabled) {
    if (currentChannels.includes(channelId)) {
      return {
        success: true,
        activeChannels: currentChannels,
        maxLimit: MAX_CHANNELS_PER_GUILD,
      };
    }

    if (currentChannels.length >= MAX_CHANNELS_PER_GUILD) {
      return {
        success: false,
        activeChannels: currentChannels,
        maxLimit: MAX_CHANNELS_PER_GUILD,
      };
    }

    const updatedChannels = [...currentChannels, channelId];
    settings[guildId] = updatedChannels;
    writeAttachmentSettings(settings);

    return {
      success: true,
      activeChannels: updatedChannels,
      maxLimit: MAX_CHANNELS_PER_GUILD,
    };
  } else {
    const updatedChannels = currentChannels.filter((id) => id !== channelId);
    if (updatedChannels.length > 0) {
      settings[guildId] = updatedChannels;
    } else {
      delete settings[guildId];
    }
    writeAttachmentSettings(settings);

    return {
      success: true,
      activeChannels: updatedChannels,
      maxLimit: MAX_CHANNELS_PER_GUILD,
    };
  }
}

export function formatDiscordOutput(
  rawText: string,
  footer: string = '',
  maxLimit: number = 2000
): string {
  const cleanText = rawText.trim();
  const fullMessage = footer ? `${cleanText}${footer}` : cleanText;

  if (fullMessage.length <= maxLimit) {
    return fullMessage;
  }

  const truncNotice = '\n*(truncated)*';
  const availableLength = maxLimit - footer.length - truncNotice.length - 6;
  let sliced = cleanText.slice(0, Math.max(0, availableLength)).trimEnd();

  const fenceCount = (sliced.match(/```/g) || []).length;
  if (fenceCount % 2 !== 0) {
    sliced += '\n```';
  }

  return `${sliced}${truncNotice}${footer}`;
}

export async function getGroqModels(apiKey: string) {
  if (
    cachedGptModel &&
    cachedSearchModel &&
    cachedWhisperModel &&
    cachedVisionModel !== undefined
  ) {
    return {
      gptModel: cachedGptModel,
      searchModel: cachedSearchModel,
      visionModel: cachedVisionModel,
      whisperModel: cachedWhisperModel,
    };
  }

  const res = await fetch('https://api.groq.com/openai/v1/models', {
    headers: { Authorization: `Bearer ${apiKey}` },
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch Groq models (${res.status}).`);
  }

  const data = (await res.json()) as { data?: { id: string }[] };
  const allModels = data.data?.map((m) => m.id) || [];

  const preferredGpt = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
  cachedGptModel =
    preferredGpt.find((id) => allModels.includes(id)) ||
    allModels.find((id) => id.includes('gpt')) ||
    'openai/gpt-oss-120b';

  // Prioritaskan model compound jika tersedia karena web search-nya bawaan otomatis
  const preferredSearch = [
    'groq/compound',
    'groq/compound-mini',
    'compound-beta',
    'compound-beta-mini',
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
  ];
  cachedSearchModel =
    preferredSearch.find((id) => allModels.includes(id)) || cachedGptModel;

  const preferredVision = [
    'qwen/qwen3.8-27b',
    'meta-models/muse-spark-open',
  ];
  cachedVisionModel =
    preferredVision.find((id) => allModels.includes(id)) ||
    allModels.find((id) => id.includes('qwen3.8')) ||
    allModels.find((id) => id.includes('vision')) ||
    'qwen/qwen3.8-27b';

  cachedWhisperModel =
    allModels.find((id) => id.includes('whisper-large-v3-turbo')) ||
    allModels.find((id) => id.includes('whisper')) ||
    'whisper-large-v3-turbo';

  return {
    gptModel: cachedGptModel,
    searchModel: cachedSearchModel,
    visionModel: cachedVisionModel,
    whisperModel: cachedWhisperModel,
  };
}

export function shouldUseWebSearch(prompt: string, mode: WebSearchMode): boolean {
  if (typeof mode === 'boolean') return mode;

  // Trigger manual eksplisit lewat tag [search] atau !search
  if (/(\[search\]|!search\b)/i.test(prompt)) return true;

  // Deteksi otomatis khusus untuk info yang butuh data web (tanpa kata umum seperti "hari ini")
  const searchKeywords =
    /\b(spesifikasi|spek|specs|specification|specifications|harga|price|pricing|berita|news|terbaru|latest|rilis|release|rilisan|jadwal|schedule|skor|score|klasemen|standings|cuaca|weather|kurs|exchange rate|chipset|processor|prosesor|benchmark|antutu|geekbench|kamera|baterai|ram|rom|layar|display|refresh rate|versi terbaru|latest version|2025|2026|2027)\b/i;

  return searchKeywords.test(prompt);
}

export function validateAttachment(att: DiscordAttachmentInput): string | null {
  const ext = path.extname(att.name || '').toLowerCase();
  const mime = (att.contentType || '').toLowerCase();

  if (att.size > MAX_FILE_BYTES) {
    return `File **${att.name}** exceeds the **8 MB** upload limit.`;
  }

  if (VIDEO_EXTS.includes(ext) || mime.startsWith('video/')) {
    return `Video files (**${att.name}**) are not supported. Allowed formats: Images, Documents (PDF, DOCX, TXT, RTF), Spreadsheets (XLSX, XLS, CSV, TSV), Presentations (PPTX), and Audio (MP3).`;
  }

  const allowed = [
    ...IMAGE_EXTS,
    ...DOC_EXTS,
    ...SHEET_EXTS,
    ...SLIDE_EXTS,
    ...AUDIO_EXTS,
  ];

  if (!allowed.includes(ext)) {
    return `Unsupported file format (**${att.name}**). Allowed formats: PNG, JPG, WEBP, GIF, PDF, DOCX, TXT, RTF, XLSX, XLS, CSV, TSV, PPTX, and MP3.`;
  }

  return null;
}

async function downloadTempFile(url: string, originalName: string): Promise<string> {
  if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
  }

  const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${path.basename(originalName)}`;
  const filePath = path.join(TEMP_DIR, safeName);

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download attachment: ${originalName}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  await fs.promises.writeFile(filePath, buffer);

  // Hapus file sementara otomatis tepat 1 menit setelah diunggah
  setTimeout(() => {
    fs.promises.unlink(filePath).catch(() => {});
  }, 60_000);

  return filePath;
}

function stripRtf(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\{\*?\\[^{}]+}|[{}]|\\\n?[A-Za-z]+\n?(?:-?\d+)?[ ]?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function extractPptxText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const texts: string[] = [];
  for (const slideName of slideFiles) {
    const xml = await zip.files[slideName].async('text');
    const matches = xml.match(/<a:t>([\s\S]*?)<\/a:t>/g) || [];
    const slideText = matches
      .map((m) => m.replace(/<\/?a:t>/g, ''))
      .join(' ')
      .trim();
    if (slideText) {
      texts.push(`[${path.basename(slideName, '.xml')}]: ${slideText}`);
    }
  }
  return texts.join('\n');
}

async function transcribeAudioWithGroq(
  apiKey: string,
  whisperModel: string,
  filePath: string,
  fileName: string
): Promise<string> {
  const fileBuffer = await fs.promises.readFile(filePath);
  const form = new FormData();
  form.append('file', new Blob([fileBuffer], { type: 'audio/mpeg' }), fileName);
  form.append('model', whisperModel);

  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });

  if (!res.ok) {
    throw new Error(`Audio transcription failed (${res.status}).`);
  }

  const data = (await res.json()) as { text?: string };
  return data.text?.trim() || '(No speech detected in audio)';
}

async function describeImagesWithGroq(
  apiKey: string,
  visionModel: string,
  imageDataUrls: string[]
): Promise<string> {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: visionModel,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Describe everything visible in these image(s) clearly and accurately, including any text/OCR, objects, UI, and context.',
            },
            ...imageDataUrls.map((url) => ({
              type: 'image_url',
              image_url: { url },
            })),
          ],
        },
      ],
      max_tokens: 700,
      temperature: 0.2,
    }),
  });

  if (!res.ok) {
    cachedVisionModel = undefined;
    throw new Error(`Image analysis failed (${res.status}).`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content?.trim() || 'No readable visual details found.';
}

export async function processAttachments(attachments: DiscordAttachmentInput[]): Promise<string> {
  if (attachments.length === 0) return '';

  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) throw new Error('GROQ_API_KEY is missing in .env configuration.');

  const { visionModel, whisperModel } = await getGroqModels(apiKey);
  const extractedSections: string[] = [];
  const imageItems: { tempPath: string; att: DiscordAttachmentInput }[] = [];

  for (const att of attachments.slice(0, 3)) {
    const validationErr = validateAttachment(att);
    if (validationErr) {
      throw new Error(validationErr);
    }

    const tempPath = await downloadTempFile(att.url, att.name);
    const ext = path.extname(att.name).toLowerCase();

    if (IMAGE_EXTS.includes(ext)) {
      imageItems.push({ tempPath, att });
    } else if (ext === '.pdf') {
      const buf = await fs.promises.readFile(tempPath);
      const { PDFParse } = await import('pdf-parse');
      const parser = new PDFParse({ data: buf });
      const parsed = await parser.getText();
      await parser.destroy();
      extractedSections.push(`[PDF File: ${att.name}]\n${parsed.text.trim().slice(0, 4000)}`);
    } else if (ext === '.docx') {
      const result = await mammoth.extractRawText({ path: tempPath });
      extractedSections.push(`[DOCX File: ${att.name}]\n${result.value.trim().slice(0, 4000)}`);
    } else if (ext === '.txt') {
      const text = await fs.promises.readFile(tempPath, 'utf-8');
      extractedSections.push(`[TXT File: ${att.name}]\n${text.trim().slice(0, 4000)}`);
    } else if (ext === '.rtf') {
      const raw = await fs.promises.readFile(tempPath, 'utf-8');
      extractedSections.push(`[RTF File: ${att.name}]\n${stripRtf(raw).slice(0, 4000)}`);
    } else if (SHEET_EXTS.includes(ext)) {
      const workbook = XLSX.readFile(tempPath);
      const sheetOutputs: string[] = [];
      for (const sheetName of workbook.SheetNames.slice(0, 3)) {
        const csv = XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName]);
        if (csv.trim()) {
          sheetOutputs.push(`Sheet "${sheetName}":\n${csv.trim()}`);
        }
      }
      extractedSections.push(
        `[Spreadsheet File: ${att.name}]\n${sheetOutputs.join('\n\n').slice(0, 4000)}`
      );
    } else if (SLIDE_EXTS.includes(ext)) {
      const buf = await fs.promises.readFile(tempPath);
      const slidesText = await extractPptxText(buf);
      extractedSections.push(`[Presentation File: ${att.name}]\n${slidesText.slice(0, 4000)}`);
    } else if (AUDIO_EXTS.includes(ext)) {
      const transcript = await transcribeAudioWithGroq(apiKey, whisperModel, tempPath, att.name);
      extractedSections.push(`[Audio Transcript (${att.name})]\n${transcript.slice(0, 4000)}`);
    }
  }

  if (imageItems.length > 0) {
    if (!visionModel) {
      throw new Error('No vision model is available on Groq right now to analyze images.');
    }

    const imageDataUrls = await Promise.all(
      imageItems.map(async ({ tempPath, att }) => {
        const buf = await fs.promises.readFile(tempPath);
        const ext = path.extname(att.name).toLowerCase().replace('.', '');
        const mime = att.contentType || `image/${ext}`;
        return `data:${mime};base64,${buf.toString('base64')}`;
      })
    );
    const visualDescription = await describeImagesWithGroq(apiKey, visionModel, imageDataUrls);
    extractedSections.unshift(
      `[Attached Image Analysis (${imageItems.length} image(s))]\n${visualDescription}`
    );
  }

  return extractedSections.join('\n\n');
}

function isPrivateOrLocalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local')
    );
  } catch {
    return true;
  }
}

export function isGifLink(url: string): boolean {
  return (
    /^https?:\/\/(tenor\.com|media\.tenor\.com|giphy\.com|media\.giphy\.com|cdn\.discordapp\.com|media\.discordapp\.net)\//i.test(
      url
    ) || /\.gif(\?.*)?$/i.test(url)
  );
}

export async function fetchUrlContext(url: string): Promise<string> {
  if (isPrivateOrLocalUrl(url)) {
    throw new Error('Local or private network URLs are blocked for security.');
  }

  if (isGifLink(url)) {
    const slug = decodeURIComponent(url.split('/').pop() || '')
      .replace(/[-_]+/g, ' ')
      .replace(/\.\w+(\?.*)?$/, '')
      .trim();
    return `[Discord/Web GIF Link: ${url}${slug ? ` — Keywords: "${slug}"` : ''}]`;
  }

  if (/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(url)) {
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
      const res = await fetch(oembedUrl);
      if (res.ok) {
        const data = (await res.json()) as { title?: string; author_name?: string };
        return `[YouTube Video — Title: "${data.title || 'Unknown'}", Channel: "${data.author_name || 'Unknown'}", URL: ${url}]`;
      }
    } catch {
      // Fallback ke fetch umum
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
      },
    });

    if (!res.ok) {
      return `[Link: ${url} (HTTP Status ${res.status})]`;
    }

    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';

    const descMatch =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
    const description = descMatch ? descMatch[1].replace(/\s+/g, ' ').trim() : '';

    const cleanBody = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 3500);

    return [
      `[Webpage Content from ${url}]`,
      title ? `Title: ${title}` : '',
      description ? `Description: ${description}` : '',
      cleanBody ? `Extracted Text: ${cleanBody}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  } catch {
    return `[Web Link: ${url} (Unable to fetch page content directly; answer based on URL/context)]`;
  } finally {
    clearTimeout(timeout);
  }
}

export async function askGroqAI(
  userId: string,
  prompt: string,
  useMemory: boolean = true,
  webSearchMode: WebSearchMode = 'auto'
): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is missing in .env configuration.');
  }

  const { gptModel, searchModel } = await getGroqModels(apiKey);
  const enableWebSearch = shouldUseWebSearch(prompt, webSearchMode);
  const cleanedPrompt = prompt.replace(/(\[search\]|!search\b)/gi, '').trim();

  const now = Date.now();
  const activeSystemPrompt = enableWebSearch ? SYSTEM_PROMPT_WEB_SEARCH : SYSTEM_PROMPT_DEFAULT;
  let messages: ChatMessage[] = [{ role: 'system', content: activeSystemPrompt }];

  if (useMemory) {
    const existing = sessions.get(userId);
    if (existing && now - existing.lastActive < SESSION_TIMEOUT_MS) {
      // Ambil maksimal 6 pesan terakhir saja agar hemat token TPM Groq
      const recentHistory = existing.history.slice(1).slice(-6).map((msg) => ({
        ...msg,
        content: msg.content.length > 600 ? msg.content.slice(0, 600) + '...' : msg.content,
      }));
      messages = [{ role: 'system', content: activeSystemPrompt }, ...recentHistory];
    }
  }

  messages.push({ role: 'user', content: cleanedPrompt });

  const selectedModel = enableWebSearch ? searchModel : gptModel;
  const isCompoundModel = selectedModel.includes('compound');

  const requestBody: Record<string, any> = {
    model: selectedModel,
    messages,
    max_tokens: 900,
    temperature: enableWebSearch ? 0.1 : 0.7,
    frequency_penalty: 0.4,
    presence_penalty: 0.3,
  };

  // Hanya paksa tool_choice: 'required' jika user sengaja mengetik [search] / !search
  if (enableWebSearch && !isCompoundModel && selectedModel.includes('gpt-oss')) {
    requestBody.tools = [{ type: 'browser_search' }];
    requestBody.tool_choice = 'auto';
  }

  const callGroq = async (body: Record<string, any>) => {
    return fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  };

  let response = await callGroq(requestBody);

  // Fallback jika browser_search gagal (400) atau kena rate limit (429)
  if (!response.ok) {
    const status = response.status;
    const errText = await response.text().catch(() => '');

    if (status === 429) {
      // Jika 120b kena limit TPM, coba lempar ke model 20b tanpa web search
      const lighterModel = 'openai/gpt-oss-20b';
      const fallbackBody: Record<string, any> = {
        model: lighterModel,
        messages: [{ role: 'system', content: SYSTEM_PROMPT_DEFAULT }, ...messages.slice(1)],
        max_tokens: 800,
        temperature: 0.5,
      };
      console.warn(`[RateLimit 429] ${selectedModel} penuh, mencoba fallback ke ${lighterModel}...`);
      response = await callGroq(fallbackBody);

      if (!response.ok) {
        return '⏳ Kuota kecepatan AI (rate limit) sedang penuh sesaat. Tunggu sekitar **20–30 detik** atau ketik `/reset` lalu coba lagi ya!';
      }
    } else if (enableWebSearch && requestBody.tools) {
      console.warn(`[WebSearch Fallback] ${selectedModel} gagal (${status}): ${errText}`);
      delete requestBody.tools;
      delete requestBody.tool_choice;
      requestBody.model = gptModel;
      requestBody.messages = [{ role: 'system', content: SYSTEM_PROMPT_DEFAULT }, ...messages.slice(1)];
      response = await callGroq(requestBody);
    } else {
      cachedGptModel = null;
      cachedSearchModel = null;
      throw new Error(`Groq API error (${status}): ${errText}`);
    }
  }

  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };

  const rawAnswer =
    data.choices?.[0]?.message?.content?.trim() ||
    'Sorry, the AI did not return a response.';

  const finalAnswer = rawAnswer
    .replace(/\s*\u3010[^\u3011]*\u2020[^\u3011]*\u3011/g, '')
    .replace(/\s*\[\d+\u2020[^\]]*\]/g, '')
    .trim();

  if (useMemory) {
    messages.push({ role: 'assistant', content: finalAnswer });
    // Simpan maksimal 6 pesan terakhir (+ 1 system prompt = 7)
    if (messages.length > 7) {
      messages = [messages[0], ...messages.slice(-6)];
    }
    sessions.set(userId, { history: messages, lastActive: now });
  }

  return finalAnswer;
}