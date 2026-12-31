'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isWebKitBrowser, useClientFlag, useSpeechInput } from '@/lib/voice';
import {
  PHIL_COACH_VOICES,
  useServerSpeech,
  useServerSpeechInput,
  type PhilVoiceId,
} from '@/lib/voiceServer';
import {
  buildReplyRequest,
  isAppleMobile,
  isReplyStream,
  readNdjson,
  useStreamingSpeech,
  type PhilStreamEvent,
  type ReplySpeech,
  type SignedSentence,
  type StreamingSpeechMessages,
} from '@/lib/voiceStream';
import { realtimeVoiceResult, useRealtimeAsr, type RealtimeAsrSession } from '@/lib/voiceRealtime';
import { asrLanguageForLocale } from '@/lib/asrEvents';
import { vdebug } from '@/lib/voiceDebugLog';
import VoiceDebugPanel from '@/components/VoiceDebugPanel';
import type { VoiceAnalysis } from '@/lib/philCoachVoice';
import type { PhilAccess } from '@/lib/philCoachAccess';
// 只拿类型：voiceStack.ts 会顺带引进服务端模块（node:https），不能进前端包
import type { VoiceStack } from '@/lib/voiceStack';
import { dict } from '@/i18n';
import type { Locale } from '@/lib/locale';
import {
  OPEN_PATH_ID,
  PHIL_PATHS,
  PROFILE_PATH,
  getPhilOpening,
  getPhilPath,
  normalizePhilProfileName,
} from '@/lib/philCoach';
import {
  MAX_IMAGES_PER_MESSAGE,
  formatTurnTextForArchive,
  isValidImageDataUrl,
  prepareCoachImage,
  pruneThreadImagesForRequest,
} from '@/lib/philCoachImage';
import {
  DOC_INPUT_ACCEPT,
  MAX_DOCS_PER_MESSAGE,
  MAX_TOTAL_DOCS_CHARS,
  classifyAttachmentFile,
  prepareCoachDoc,
  pruneThreadDocsForRequest,
  sanitizeCoachDocs,
  type CoachDocAttachment,
} from '@/lib/philCoachDoc';
import {
  buildPromptCacheKey,
  getClassicPromptDeck,
  parseMemoryTakeaway,
  serializeMemoryTakeaway,
  type ClassicPromptPathId,
  type PhilPromptCard,
} from '@/lib/philCoachPrompts';

/** 以字典里的键为准：lib 里加了小径却没配文案，这里会当场编译报错 */
type PathId = keyof ReturnType<typeof dict>['philCoach']['experience']['paths'];

type SavedMemory = {
  id: string;
  content: string;
  takeaway: string;
  path_id: string;
  created_at: string;
};

type ThreadItem =
  | { kind: 'coach'; text: string }
  | { kind: 'me'; text: string; images?: string[]; docs?: CoachDocAttachment[] };

type Session = {
  pathId: string;
  thread: ThreadItem[];
};

const OPENING_INDEX_KEY = 'nf_phil_opening_index';
/** 当前这段对话的暂存键：登录/注册跳走再回来，对话还在（只在本次浏览会话内，关掉标签页即散） */
const DRAFT_SESSION_KEY = 'nf_phil_session';

/**
 * 聊满几轮才出那句「填写完个人信息」的邀请。
 *
 * 数的是 coach 说过几句，和服务端闸门那边口径一致——注意开场白也算一句，
 * 所以 9 实际是「开场白 + 8 次真实回应」。短对话不打扰，
 * 真聊进去的人才会看到。
 */
const INVITE_AFTER_TURNS = 9;
/** 给浏览器听写多久证明它真的在工作；到点没出字就退回服务端分段转写 */
const CAPTION_WATCHDOG_MS = 2500;
const MIC_STARVE_CHECK_MS = 1200;   // 浏览器听写出第一个字之后，给自己的采音这么久证明它也活着
const MIC_ALIVE_LEVEL = 0.02;       // 电平低于这个就是没收到声音

function saveSession(s: Session | null, locale: Locale = 'zh') {
  try {
    if (s && s.thread.some(item => item.kind === 'me')) {
      try {
        sessionStorage.setItem(DRAFT_SESSION_KEY, JSON.stringify(s));
      } catch {
        // 多张图片或长文档可能撑爆 sessionStorage 配额：退化为仅保存文字与附件标记，确保登录跳转不丢对话
        const textOnly: Session = {
          ...s,
          thread: s.thread.map(item =>
            item.kind === 'me' && (item.images?.length || item.docs?.length)
              ? {
                  kind: 'me',
                  text: formatTurnTextForArchive(
                    item.text,
                    item.images?.length ?? 0,
                    locale,
                    item.docs?.map(d => d.name) ?? [],
                  ),
                }
              : item,
          ),
        };
        sessionStorage.setItem(DRAFT_SESSION_KEY, JSON.stringify(textOnly));
      }
    } else {
      sessionStorage.removeItem(DRAFT_SESSION_KEY);
    }
  } catch {
    /* 无痕模式等场景忽略 */
  }
}

function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (!s || typeof s.pathId !== 'string' || !Array.isArray(s.thread)) return null;
    if (!s.thread.length || !getPhilPath(s.pathId)) return null;
    const thread: ThreadItem[] = [];
    for (const item of s.thread) {
      if (!item || typeof item !== 'object') continue;
      if (item.kind === 'coach' && typeof item.text === 'string' && item.text.trim()) {
        thread.push({ kind: 'coach', text: item.text });
      } else if (item.kind === 'me' && typeof item.text === 'string') {
        const images = Array.isArray(item.images)
          ? item.images.filter(isValidImageDataUrl).slice(0, MAX_IMAGES_PER_MESSAGE)
          : [];
        const docs = sanitizeCoachDocs(item.docs);
        if (item.text.trim() || images.length > 0 || docs.length > 0) {
          thread.push({
            kind: 'me',
            text: item.text,
            ...(images.length > 0 ? { images } : {}),
            ...(docs.length > 0 ? { docs } : {}),
          });
        }
      }
    }
    if (!thread.length) return null;
    return { pathId: s.pathId, thread };
  } catch {
    return null;
  }
}

type HashSeed = {
  pathId: string;
  question: string;
  seed: string;
};

/**
 * 解析并立刻抹掉 URL `#path=...&q=...&seed=...`（小程序携带手记话题跳来时使用）。
 * 仅在客户端内存读取，绝不把个人思绪留在地址栏或传到服务端访问日志。
 */
function consumeHashSeed(): HashSeed | null {
  if (typeof window === 'undefined') return null;
  const rawHash = window.location.hash;
  if (!rawHash || rawHash.length < 2) return null;
  const params = new URLSearchParams(rawHash.slice(1));
  const seed = (params.get('seed') ?? '').trim().slice(0, 1200);
  if (!seed) return null;
  const rawPath = (params.get('path') ?? '').trim();
  const pathId = rawPath && getPhilPath(rawPath) ? rawPath : OPEN_PATH_ID;
  const question = (params.get('q') ?? '').trim().slice(0, 400);
  try {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  } catch {
    /* 忽略受限环境异常 */
  }
  return { pathId, question, seed };
}

function nextOpeningIndex(): number {
  try {
    const stored = Number(localStorage.getItem(OPENING_INDEX_KEY));
    const current = Number.isSafeInteger(stored) && stored >= 0 ? stored : 0;
    localStorage.setItem(OPENING_INDEX_KEY, String(current + 1));
    return current;
  } catch {
    return Date.now();
  }
}

function mergeTranscript(current: string, transcript: string): { text: string; complete: boolean } {
  const addition = transcript.trim();
  if (!addition) return { text: current, complete: false };
  const separator = current.trim() ? ' ' : '';
  const merged = `${current.trimEnd()}${separator}${addition}`;
  return { text: merged.slice(0, 1200), complete: merged.length <= 1200 };
}

function appendTranscript(current: string, transcript: string): string {
  return mergeTranscript(current, transcript).text;
}

/**
 * 没传开关时的样子：就是今天线上的链路。
 * 和 lib/voiceStack 的 LEGACY_VOICE_STACK 一致——那个文件引了服务端模块，客户端只能拿它的类型。
 */
const LEGACY_VOICE_STACK: VoiceStack = {
  asr: 'siliconflow',
  asrDirect: false,
  tts: 'siliconflow',
  streamReply: false,
};

type PhilSpeech = {
  /** 按句朗读（流式回复）还是旧的整段朗读 */
  streaming: boolean;
  enabled: boolean;
  setEnabled: (v: boolean) => void;
  voiceId: PhilVoiceId;
  setVoice: (id: PhilVoiceId) => void;
  speaking: boolean;
  loading: boolean;
  playbackBlocked: boolean;
  error: string;
  speak: (text: string) => void;
  resume: () => void;
  stop: () => void;
  /** 在用户手势里解锁播放（旧链路什么都不做）；unlockOnly：解锁完就挂起，等回复到了再恢复 */
  prime: (options?: { unlockOnly?: boolean }) => void;
  /** 流式回复边到边念；旧链路返回 null */
  startReply: () => ReplySpeech | null;
  /** 记下一条回复的签名段，打开朗读时按段补念（旧链路什么都不做） */
  remember: (reply: string, sentences: SignedSentence[]) => void;
};

const noop = () => {};
const noReply = () => null;

/**
 * 朗读按开关分派：流式回复开着（配了百炼，或显式打开）才用按句朗读；
 * 否则原样交出 useServerSpeech——没配百炼时，朗读的每一个行为都和改造前一样。
 * 两个 hook 都要调（hook 不能按条件调）；没用上的那个什么都不建、不发请求、不碰音频。
 */
function usePhilSpeech(streaming: boolean, messages: StreamingSpeechMessages): PhilSpeech {
  const legacy = useServerSpeech();
  const stream = useStreamingSpeech({ messages });
  if (!streaming) {
    return { ...legacy, streaming: false, prime: noop, startReply: noReply, remember: noop };
  }
  return { ...stream, streaming: true };
}

/** 声音的可视化：几根随音量跳动的竖条，让人看见自己在被听见。
 *  没声音时收成一排圆点，静止时也不显得是坏了。 */
function WaveBars({
  level,
  active,
  maxHeight = 32,
  barWidth = 3,
  barClassName = 'bg-coral-soft/85',
}: {
  level: number;
  active: boolean;
  maxHeight?: number;
  barWidth?: number;
  barClassName?: string;
}) {
  const bars = [0.35, 0.6, 0.9, 1, 0.75, 0.5, 0.85, 0.65, 0.4];
  return (
    <div
      className="flex items-center justify-center"
      style={{ height: maxHeight, gap: barWidth }}
      aria-hidden="true"
    >
      {bars.map((weight, i) => {
        const h = active
          ? Math.max(barWidth, Math.min(maxHeight, barWidth + level * (maxHeight - barWidth) * weight * 1.15))
          : barWidth;
        return (
          <span
            key={i}
            className={`rounded-full transition-[height] duration-100 ease-out ${barClassName}`}
            style={{ width: barWidth, height: h }}
          />
        );
      })}
    </div>
  );
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current">
      <path d="M6 6l12 12M18 6L6 18" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function PlusIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`${className} shrink-0 fill-none stroke-current`}>
      <path d="M12 5v14M5 12h14" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function ImageIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`${className} shrink-0 fill-none stroke-current`}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" strokeWidth="1.7" />
      <circle cx="9" cy="10" r="1.4" strokeWidth="1.6" />
      <path d="M4.5 16.5l4.4-4.1a1.4 1.4 0 0 1 2 0l2.6 2.5 2.2-2.1a1.4 1.4 0 0 1 2 0L20.5 15.5" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DocIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`${className} shrink-0 fill-none stroke-current`}>
      <path
        d="M6.5 3.8h7.4l4.6 4.6v11.3a1.8 1.8 0 0 1-1.8 1.8H6.5a1.8 1.8 0 0 1-1.8-1.8V5.6a1.8 1.8 0 0 1 1.8-1.8z"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M13.8 3.9v4.6h4.6" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M8.5 12.5h7M8.5 16h5" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function formatSeconds(total: number): string {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function MicrophoneIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6 fill-none stroke-current">
      <rect x="9" y="3" width="6" height="11" rx="3" strokeWidth="1.8" />
      <path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v4M9 21h6" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** 直达入口的声波图标：几条竖线，和「听写」的麦克风区分开 */
function VoiceWaveIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6 fill-none stroke-current">
      <path
        d="M5 10v4M8.5 7.5v9M12 9.5v5M15.5 5.5v13M19 10v4"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SpeakerIcon({ waves = true, className = 'h-4 w-4' }: { waves?: boolean; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`${className} shrink-0 fill-none stroke-current`}>
      <path d="M4 9.3h3.3L12 5.4v13.2L7.3 14.7H4z" strokeWidth="1.7" strokeLinejoin="round" />
      {waves ? (
        <>
          <path d="M15.6 9.4a3.6 3.6 0 0 1 0 5.2" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M18.3 7a7.2 7.2 0 0 1 0 10" strokeWidth="1.7" strokeLinecap="round" />
        </>
      ) : (
        <path d="M16.2 9.8l4.4 4.4M20.6 9.8l-4.4 4.4" strokeWidth="1.7" strokeLinecap="round" />
      )}
    </svg>
  );
}



/**
 * 文案在客户端自己取。
 *
 * 不能像服务端组件那样把字典切片当 props 传进来——字典里为了英文单复数
 * 用了函数（draftCount、listening 这些），而函数跨不过 server → client
 * 那道序列化边界，页面会直接崩在「Functions cannot be passed directly
 * to Client Components」。所以只传 locale，字典在这边查。
 *
 * 这也不违反「客户端不要自己判断语言」：locale 仍是服务端算好的，
 * 这里不读 cookie，不会先渲染中文再闪成英文。
 */
export default function PhilCoachExperience({
  locale,
  voiceStack,
  voiceTicket = null,
}: {
  locale: Locale;
  /**
   * 语音链路的开关（服务端 resolveVoiceStack 算好的，不含密钥）。没传、或者全是旧值时，
   * 这个组件的每一个行为都和改造前一样：不发 Accept 协商头、不连百炼、朗读走旧 hook。
   */
  voiceStack?: VoiceStack;
  /** 浏览器直连识别的进门票（页面渲染时签的，绑 IP）；没有就不走直连 */
  voiceTicket?: string | null;
}) {
  const stack = voiceStack ?? LEGACY_VOICE_STACK;
  /** 对话走 NDJSON 流式回复，朗读跟着改成按句（两件事绑在一起：句子是流里切出来的） */
  const streamMode = stack.streamReply;
  const t = useMemo(() => dict(locale).philCoach.experience, [locale]);
  const pt = useMemo(() => dict(locale).philCoach.page, [locale]);
  const mt = useMemo(() => dict(locale).philCoach.memories, [locale]);
  const en = locale === 'en';
  const [session, setSession] = useState<Session | null>(null);
  /** 输入框下面那排小径里选中的一条（可以不选：不选就是 open，直接开口） */
  const [selectedPathId, setSelectedPathId] = useState<string | null>(null);
  /** 方案 A：内省问题卡状态（已登录且有资料/记忆时默认轻展「今日专属一问」；未登录点小径展开经典卡） */
  const [savedMemories, setSavedMemories] = useState<SavedMemory[]>([]);
  const [lastKeptMemory, setLastKeptMemory] = useState<SavedMemory | null>(null);
  const [deletingMemoryId, setDeletingMemoryId] = useState<string | null>(null);
  const [promptDeckKind, setPromptDeckKind] = useState<'personal' | ClassicPromptPathId | null>(null);
  const promptDeckTouchedRef = useRef(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [personalCards, setPersonalCards] = useState<PhilPromptCard[]>([]);
  const [personalLoading, setPersonalLoading] = useState(false);
  const [activePromptCard, setActivePromptCard] = useState<PhilPromptCard | null>(null);
  const promptFetchSeqRef = useRef(0);
  const pendingHashSeedRef = useRef<HashSeed | null>(null);
  /**
   * 页头那句问话用第几句开场白。首屏固定第一句（服务端渲染出来就有字，不闪）；
   * 每开一段新对话轮到下一句。
   */
  const [openingSlot, setOpeningSlot] = useState(0);
  const [draft, setDraft] = useState('');
  const draftRef = useRef('');
  const [draftImages, setDraftImages] = useState<string[]>([]);
  const draftImagesRef = useRef<string[]>([]);
  const [imagePreparing, setImagePreparing] = useState(false);
  const imagePreparingCountRef = useRef(0);
  const [draftDocs, setDraftDocs] = useState<CoachDocAttachment[]>([]);
  const draftDocsRef = useRef<CoachDocAttachment[]>([]);
  const [docPreparing, setDocPreparing] = useState(false);
  const docPreparingCountRef = useRef(0);
  const [imageNotice, setImageNotice] = useState('');
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<CoachDocAttachment | null>(null);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const attachMenuWrapRef = useRef<HTMLDivElement | null>(null);
  const lastVoiceContextRef = useRef<VoiceAnalysis | null>(null);
  const [voiceInputNotice, setVoiceInputNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [loggedIn, setLoggedIn] = useState(false);
  const [keepState, setKeepState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [profileKnown, setProfileKnown] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [identityReady, setIdentityReady] = useState(false);
  const [importState, setImportState] = useState<'idle' | 'importing' | 'done' | 'error'>('idle');
  const [showGate, setShowGate] = useState(false);
  /**
   * 浮层三步：验证邮箱 → 填验证码 → 只有新用户才选择轻登记或完整注册。
   * 已有成员在第二步就直接登录，不再重复填称呼。
   */
  const [gateStep, setGateStep] = useState<'email' | 'code' | 'new' | 'name'>('email');
  /**
   * 被哪一道闸拦下的。
   *   member  —— 8 轮，还不是成员：先验证邮箱，再登录或选择登记方式
   *   profile —— 40 轮，是成员但卡片还薄：请他把节点卡填完
   *   trial   —— 8 轮，是成员但免费期过了：请他申请继续使用（规则见 lib/philCoachAccess）
   */
  const [gateKind, setGateKind] = useState<'member' | 'profile' | 'trial'>('member');
  const gateKindRef = useRef<'member' | 'profile' | 'trial'>('member');
  /** 我们自己发起的跳转，用来让 beforeunload 那道提示放行 */
  const leavingOnPurposeRef = useRef(false);
  /** 浮层第三步的称呼框。不能靠 autoFocus，见下面那个 effect */
  const gateNameRef = useRef<HTMLInputElement>(null);
  /**
   * 浮层里的提交进行中。用 ref 不用 gateBusy：setGateBusy 是异步的，
   * 快速双击的第二下在重渲染之前发生，两次都能进去——「确认并继续」
   * 双击会把同一个码提交两遍，第二遍查不到未核销的行、报「验证码不对」，
   * 可其实第一遍已经验过了，人看到的是一个自相矛盾的报错。
   */
  const gateSubmittingRef = useRef(false);
  /** 自己的节点 id，补卡片时跳过去用 */
  const [myMemberId, setMyMemberId] = useState('');
  /** 卡片填完了没有。薄卡片的人才会在收尾处看到那句邀请。 */
  const [profileComplete, setProfileComplete] = useState(true);
  /**
   * 免费期（只有登录成员有）。页面上不常驻显示，只给免费期浮层的文案用，
   * 以及回到页面时判断「续期通过了没有」。读不到就是 null。
   */
  const [access, setAccess] = useState<PhilAccess | null>(null);
  const accessRef = useRef<PhilAccess | null>(null);
  const [renewState, setRenewState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [gateName, setGateName] = useState('');
  const [gateEmail, setGateEmail] = useState('');
  const [gateCode, setGateCode] = useState('');
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState('');
  const [gateCooldown, setGateCooldown] = useState(0);
  const [pendingRetry, setPendingRetry] = useState(false);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  /** 发送进行中。用 ref：setLoading 是异步的，连按两下发送（或语音直达撞上手动发送）会发出两份 */
  const sendingRef = useRef(false);
  /**
   * 第几段对话。「新对话」时加一：上一段还在路上的请求回来时对不上号，结果直接丢掉——
   * 不然旧回复会落进新的空对话里，或者旧请求撞上闸门、报错时把浮层和错误弹在新对话上，
   * 输入框还会一直锁着（sendingRef 要等旧请求回来才放开）。
   */
  const genRef = useRef(0);
  const pendingVoiceContextRef = useRef<VoiceAnalysis | null>(null);
  const retryVoiceContextRef = useRef<VoiceAnalysis | null>(null);
  // 两种语音方式，意图由用户按的按钮决定，不再用「输入框空不空」猜
  // （猜的结果是两种界面撞在一起）：
  // dictate = 说话变文字，先进输入框，可改再发；direct = 说完直接发给它。
  const [voiceMode, setVoiceMode] = useState<'dictate' | 'direct' | null>(null);
  const voiceModeRef = useRef<'dictate' | 'direct' | null>(null);
  // 录音时的实时字幕（仅显示用）。真正发出去的文字以服务端转写为准——
  // 系统听写只负责让人「看见自己正在被听到」，说错了也不影响结果。
  const [caption, setCaption] = useState('');
  const [polishing, setPolishing] = useState(false);
  // 浏览器听写到底有没有真的出字——看门狗据此决定要不要退回服务端
  const captionSeenRef = useRef(false);
  const captionWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const starveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peakLevelRef = useRef(0);
  const voiceStartLockRef = useRef(false);
  /**
   * 浏览器直连百炼（开关 asrDirect）：字幕来自它的 .text，定稿来自它的 completed。
   * 它一出问题就接回下面原来的字幕方案；这两个记号保证只接一次、且等录音真的跑起来再接。
   */
  const realtime = useRealtimeAsr(stack.asrDirect, {
    ticket: voiceTicket,
    language: asrLanguageForLocale(locale),
  });
  const legacyCaptionsRef = useRef(false);
  const micLiveRef = useRef(false);
  const liveVoice = useSpeechInput(text => {
    captionSeenRef.current = true;
    setCaption(current => appendTranscript(current, text));
  });
  const voiceIn = useServerSpeechInput(result => {
    setCaption('');
    realtime.clear();
    const mode = voiceModeRef.current;
    voiceModeRef.current = null;
    setVoiceMode(null);
    if (mode === 'direct' && !result.needsReview) {
      void sendVoiceMessage(result.text.trim().slice(0, 1200), result.voiceContext);
      return;
    }
    const currentDraft = draftRef.current;
    const merged = mergeTranscript(currentDraft, result.text);
    draftRef.current = merged.text;
    setDraft(merged.text);
    // 原文先落进输入框，别让人等；顺一遍是后台做的事
    void polishDraft(result.text, merged.text);
    pendingVoiceContextRef.current = merged.complete ? result.voiceContext : null;
    setVoiceInputNotice(
      merged.complete
        ? ''
        : currentDraft.length >= 1200
          ? t.voice.overflowAll
          : t.voice.overflowPart,
    );
  });
  /**
   * 把刚转出来的这段顺一遍：同音错字、被切开的句子、乱掉的标点。
   * 不挡着人——原文已经在框里了，顺好了才悄悄换掉，而且只在人还没动过时才换。
   * 顺不动就算了，原文本来就能用。
   */
  const polishDraft = async (rawSegment: string, draftAfterMerge: string) => {
    const raw = rawSegment.trim();
    if (raw.length < 6) return;              // 太短没什么可顺的
    // 顺不成就保持「接缝标点已去掉」的原样。
    // 早先这里会退回保留接缝标点的版本，理由是「有错标点好过没标点」——
    // 那是判断反了：切点落在句中太常见，退回去就成了
    // 「我想。和你聊一聊。今天。发生的事情。」，比没有标点难读得多。
    const applySegment = (value: string) => {
      if (draftRef.current !== draftAfterMerge) return;   // 这期间人改过输入框就别动了
      const before = draftAfterMerge.slice(0, draftAfterMerge.length - raw.length);
      const next = `${before}${value}`.slice(0, 1200);
      draftRef.current = next;
      setDraft(next);
    };
    setPolishing(true);
    try {
      const res = await fetch('/api/phil-coach/polish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: raw }),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok || typeof json.text !== 'string' || !json.changed) return;
      applySegment(json.text.trim());
    } catch {
      /* 顺不动就用原文 */
    } finally {
      setPolishing(false);
    }
  };

  const speechMessages = useMemo<StreamingSpeechMessages>(
    () => ({ unavailable: t.voice.speechUnavailable, playFailed: t.voice.speechPlayFailed }),
    [t],
  );
  const voiceOut = usePhilSpeech(streamMode, speechMessages);
  // ?voiceDebug=1：开页先记一条环境快照——真机截图时第一眼就知道是哪台、走哪条线
  useEffect(() => {
    const ua = navigator.userAgent;
    const os = /iPhone OS ([\d_]+)/.exec(ua)?.[1]?.replace(/_/g, '.') ?? (/Android [\d.]+/.exec(ua)?.[0] ?? '');
    const session = (navigator as unknown as { audioSession?: { type?: string } }).audioSession;
    vdebug(
      'env',
      `${isAppleMobile() ? 'apple-mobile' : 'other'} ${os} ${/MicroMessenger/i.test(ua) ? 'wechat' : /CriOS|Chrome/i.test(ua) ? 'chrome' : /Safari/i.test(ua) ? 'safari' : 'browser'}`
        + ` audioSession=${session ? session.type ?? '?' : 'none'}`
        + ` stack asr=${stack.asr} direct=${stack.asrDirect} tts=${stack.tts} stream=${stack.streamReply}`,
    );
  }, [stack]);
  const spokenRef = useRef<string>('');
  const importPromiseRef = useRef<Promise<void> | null>(null);
  /** 流式回复：正在长出来的那条（还没写进 thread） */
  const [streamingText, setStreamingText] = useState('');
  /** 对话请求的中止口：新对话、卸载时掐掉，服务端随之中止上游模型 */
  const replyAbortRef = useRef<AbortController | null>(null);
  /** 有一条回复正在流：朗读 effect 让路，由流自己按句念 */
  const replyStreamRef = useRef<symbol | null>(null);
  // 流的读取循环是异步的，读 state 会读到发请求那一刻的旧值，所以这两样用 ref 跟着
  const speechEnabledRef = useRef(false);
  const voiceCaptureRef = useRef(false);
  /** 页面在后台：先不念，回到前台再补（只在流式模式下用） */
  const [pageHidden, setPageHidden] = useState(false);

  const path = session ? getPhilPath(session.pathId) : undefined;
  const hasConversation = Boolean(session?.thread.length);
  const conversationReady = identityReady && importState !== 'importing';
  /**
   * 页头那一句大字问话。还没开口时：若用户主动选了问题卡则展示该问题；
   * 否则是这一轮的开场白（导入过资料的带称呼）。
   * 开口之后就是这段对话的第一句（开场白已经进了对话记录）。
   */
  const heading = session
    ? session.thread[0]?.kind === 'coach' ? session.thread[0].text : ''
    : activePromptCard
      ? activePromptCard.question
      : getPhilOpening(t.opening, profileKnown ? profileName : '', openingSlot);
  /** 页头之下的对话：第一句开场白已经当问话显示了，不再重复 */
  const logItems = session ? (session.thread[0]?.kind === 'coach' ? session.thread.slice(1) : session.thread) : [];
  // 字幕两条路：浏览器听写（Web Speech）逐字出、几乎零延迟；
  // 服务端分段转写以短语为单位刷新，但哪儿都能用。
  //
  // 谁真的能走第一条，只有运行时才知道：
  // Edge 压根没实现、Firefox 默认关着、iOS 的微信与 Chrome 都是 WKWebView 拿不到，
  // 而 Chrome/Edge 的后端在 Google——在够不着 Google 的网络里 API 在、一用就报
  // network。所以判据是「它有没有真的出字」，不是嗅探 UA。
  //
  // iOS Safari 优先用本机 Web Speech 给即时字幕，同时保留 PCM 做完整定稿。
  // 若某台设备两路采音冲突，下面的电平看门狗会自动切回服务端；排障时也可用
  // ?webspeech=0 主动关掉。微信仍然不会走这条。
  const webSpeechOptOut = useClientFlag(
    () => typeof window !== 'undefined'
      && new URLSearchParams(window.location.search).get('webspeech') === '0',
  );
  // 还有一层比「支不支持」更要紧的：能不能和我们的采音共存。
  // Chrome 上 SpeechRecognition 会把麦克风独占走，我们这一路只录到静音，
  // 最后服务端收到的是空音频——报「这段没能转成文字」。Safari 上实测两路并存没问题。
  const webKitEngine = useClientFlag(isWebKitBrowser);
  const useWebSpeechCaptions =
    liveVoice.supported && !liveVoice.inWeChat && webKitEngine
    && !webSpeechOptOut;
  // 实时字幕：谁有内容就显示谁。
  // 不能按 useWebSpeechCaptions 固定挑一边——看门狗把浏览器听写换成服务端之后，
  // 显示源不跟着切的话，请求照发、字却永远不出现。
  // 一旦退回服务端，以服务端从录音开头重建的字幕为准；否则旧的浏览器定稿会
  // 一直挡在前面，让服务端明明在出字、输入框却看起来没有更新。
  // 浏览器直连百炼时，字幕来自它（排在最后：直连坏了、原来的方案接上并出字之后，以原来的为准；
  // 接上之前先留着直连已经出过的字，别让字幕一下子空掉）。没开直连时它永远是空串。
  const liveCaption =
    voiceIn.partial || appendTranscript(caption, liveVoice.interim) || realtime.caption;
  const voiceBusy = voiceIn.requesting || voiceIn.recording || voiceIn.transcribing;
  // 直达：大面板只管「正在录」这一段，录音一停立即退场——
  // 等待由对话里的占位气泡承担，面板再留着就是同一状态出现两遍，
  // 还会把气泡顶出视野。
  const voicePanel = voiceMode === 'direct' && (voiceIn.requesting || voiceIn.recording);
  // 听写：输入框不让位，字实时进输入框；底部按钮行换成一条紧凑控制条。
  const dictating = voiceMode === 'dictate' && voiceBusy;
  // 听写录音中把字幕拼进输入框给人看；定稿以服务端转写为准，回来后才真正写入
  const displayedDraft =
    dictating && liveCaption ? appendTranscript(draft, liveCaption) : draft;
  // 三个入口统一包一层：字幕跟着录音一起起停，且字幕失败不影响录音
  const startVoice = async (mode: 'dictate' | 'direct') => {
    if (voiceStartLockRef.current || voiceBusy) return;
    voiceStartLockRef.current = true;
    // 它正念着的时候开录，麦克风会把它自己的话录回输入框——
    // 手机外放尤其明显，回声消除挡不住。开录第一件事就是让它闭嘴。
    // （按句朗读时这一下就是统一打断：停掉排上的声音、中止还在路上的 /speak；回复的文字流不动，让它写完。）
    voiceOut.stop();
    // 这一下是用户手势：直接发模式的回复要在录完之后才到，那时已经不在手势里了，趁现在解锁播放。
    // 只解锁、不留着：解锁完播放用的 AudioContext 就挂起，录音期间不和录音那个同时跑
    // （iOS 上两个同时 running 容易让外放变小、走听筒）。回复到了再恢复——解锁过的上下文不在手势里也能恢复。
    // 听写不用：录完还要再点一次发送，那一下会解锁。
    // iPhone / iPad 例外：那边播放走 <audio>，在开麦克风的同一下放静音解锁会和录音抢音频会话，
    // 改到「说完、再点一次」那一下解锁（见 finishVoice）。
    if (voiceOut.enabled && mode === 'direct' && !isAppleMobile()) voiceOut.prime({ unlockOnly: true });
    voiceModeRef.current = mode;
    setVoiceMode(mode);
    setCaption('');
    captionSeenRef.current = false;
    peakLevelRef.current = 0;
    if (starveTimerRef.current) {
      clearTimeout(starveTimerRef.current);
      starveTimerRef.current = null;
    }
    // 浏览器直连百炼：和开麦克风并发地「拿地址 → 连上 → session.update」，期间的 PCM 由它先攒着。
    // 没开直连时 begin 返回 null，下面一切照旧。
    legacyCaptionsRef.current = false;
    micLiveRef.current = false;
    const direct = realtime.begin(() => {
      // 直连坏了：录音已经在跑就立刻接回原来的字幕；还没跑起来，等 start 回来再接
      if (micLiveRef.current) startLegacyCaptions();
    });
    // Web Speech 在跑就先不花钱做分段转写，等看门狗判定
    try {
      const started = await voiceIn.start({
        // 直连时字幕全靠它，分段上传先不开（坏了再 armPartials 接上，PCM 从开录就在攒）
        partials: direct ? false : !useWebSpeechCaptions,
        // 灰色麦克风只是听写，不需要等较慢的语气分析；直达模式才保留声音观察。
        analysis: mode === 'direct',
        ...(direct ? directCapture(direct, mode) : {}),
      });
      if (!started || voiceModeRef.current !== mode) {
        if (direct) realtime.cancel();
        voiceModeRef.current = null;
        setVoiceMode(null);
        return;
      }
      if (direct) {
        micLiveRef.current = true;
        if (direct.failed) startLegacyCaptions();
        return;
      }
      // 一定要等麦克风到手再起浏览器听写。两个都在抢麦克风，同时发起的话
      // 两套权限流程会叠在一起——Mac Chrome 上表现为卡在「正在打开麦克风…」。
      if (!useWebSpeechCaptions) return;
      startWebSpeechCaptions();
    } finally {
      voiceStartLockRef.current = false;
    }
  };
  /**
   * 直连百炼时交给采音层的两样：PCM 订阅口（边采边推），和定稿的捷径——
   * 停止后等它的 completed（最多 3 秒），拿到就不再整段上传；拿不到返回 null，采音层照旧上传 /voice。
   * 直接发模式用 completed 的情绪生成 voiceContext（neutral 不生成），听写不需要。
   */
  const directCapture = (session: RealtimeAsrSession, mode: 'dictate' | 'direct') => ({
    onPcm: session.push,
    quickFinal: async () => realtimeVoiceResult(await session.finish(), mode === 'direct'),
    // 录满自动停时没有「点停」那一下带过去的字幕，收口时从这里取（整段上传也失败时兜底）
    liveText: () => session.caption,
  });
  /** 浏览器听写（WebKit）：麦克风到手之后再起，挂一个看门狗 */
  const startWebSpeechCaptions = () => {
    liveVoice.start();
    // 看门狗现在只是兜底。正常的失败（没权限、没麦克风、连不上 Google）都会
    // 触发 error 事件，下面那个 effect 会立刻切走，不必白等这几秒。
    // 留着它是为了「不报错也不出字」那种装死的情况。
    if (captionWatchdogRef.current) clearTimeout(captionWatchdogRef.current);
    captionWatchdogRef.current = setTimeout(() => {
      if (captionSeenRef.current) return;
      fallbackToServerCaptions();
    }, CAPTION_WATCHDOG_MS);
  };
  /**
   * 直连百炼坏了（拿不到地址、握手失败、出错、迟迟不 ready）：接回没开直连时会用的那套字幕。
   * 一段录音只接一次。定稿不用管——采音层收口时会发现直连没结果，自己整段上传。
   */
  const startLegacyCaptions = () => {
    if (legacyCaptionsRef.current) return;
    legacyCaptionsRef.current = true;
    if (useWebSpeechCaptions) startWebSpeechCaptions();
    else voiceIn.armPartials();
  };
  /** 收掉浏览器听写，接上服务端分段转写。PCM 从开录就在攒，所以字幕从头出，不会缺一截。 */
  const fallbackToServerCaptions = () => {
    if (captionWatchdogRef.current) {
      clearTimeout(captionWatchdogRef.current);
      captionWatchdogRef.current = null;
    }
    if (starveTimerRef.current) {
      clearTimeout(starveTimerRef.current);
      starveTimerRef.current = null;
    }
    liveVoice.cancel();
    voiceIn.armPartials();
  };
  const finishVoice = () => {
    if (captionWatchdogRef.current) {
      clearTimeout(captionWatchdogRef.current);
      captionWatchdogRef.current = null;
    }
    if (starveTimerRef.current) {
      clearTimeout(starveTimerRef.current);
      starveTimerRef.current = null;
    }
    liveVoice.cancel();
    // 已经点了停：直连这时再出问题也不用接字幕了，收口时会自己整段上传
    micLiveRef.current = false;
    // 完整录音仍是定稿；浏览器字幕只在音频链路失败时兜底，用户说过的话不丢。
    voiceIn.stop(liveCaption);
    // iPhone / iPad：直接发的回复要在录完之后才到，那时已不在手势里。「说完、再点一次」这一下是手势，
    // 仍有短暂的尾音采集——这里只在手势里解锁，不切播放模式；等回复实际播放时再切换。
    if (voiceOut.enabled && voiceModeRef.current === 'direct' && isAppleMobile()) voiceOut.prime();
  };
  const cancelVoice = () => {
    if (captionWatchdogRef.current) {
      clearTimeout(captionWatchdogRef.current);
      captionWatchdogRef.current = null;
    }
    if (starveTimerRef.current) {
      clearTimeout(starveTimerRef.current);
      starveTimerRef.current = null;
    }
    liveVoice.cancel();
    micLiveRef.current = false;
    realtime.cancel();
    setCaption('');
    voiceModeRef.current = null;
    setVoiceMode(null);
    voiceIn.cancel();
  };

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    draftImagesRef.current = draftImages;
  }, [draftImages]);

  useEffect(() => {
    draftDocsRef.current = draftDocs;
  }, [draftDocs]);

  // 半句话（interim）也算浏览器听写还活着。
  // 只认定稿的话，连续说话的人前几秒往往只有 interim，看门狗会误判成「装死」，
  // 白白退回服务端、多花一串请求。
  useEffect(() => {
    if (voiceIn.level > peakLevelRef.current) peakLevelRef.current = voiceIn.level;
  }, [voiceIn.level]);

  useEffect(() => {
    if (!liveVoice.interim) return;
    captionSeenRef.current = true;
    // Web Speech 出字了，说明人确实在说话。如果这时我们自己的采音电平一直贴地，
    // 那就是麦克风被它独占了——继续下去最后只会上传一段静音。
    // 收掉它，把麦克风还回来，改走服务端分段转写。
    if (starveTimerRef.current) return;
    starveTimerRef.current = setTimeout(() => {
      starveTimerRef.current = null;
      if (peakLevelRef.current >= MIC_ALIVE_LEVEL) return;
      fallbackToServerCaptions();
    }, MIC_STARVE_CHECK_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveVoice.interim]);

  // 浏览器听写自己认输了就马上换路。
  // 这是 Windows / 安卓 / 够不着 Google 的网络里真正省下来的那几秒——
  // 以前要等满看门狗才切，那几秒是纯亏的。
  useEffect(() => {
    if (!liveVoice.failed) return;
    if (!voiceIn.recording && !voiceIn.requesting) return;
    fallbackToServerCaptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveVoice.failed]);

  // 挂载时恢复上一次未走完的对话（去登录/注册回来后，聊过的内容不会丢）；
  // 若带了小程序 `#seed=` 话题深链，优先记录该话题并由就绪 effect 自动发起深聊
  useEffect(() => {
    if (!pendingHashSeedRef.current) {
      pendingHashSeedRef.current = consumeHashSeed();
    }
    const hashSeed = pendingHashSeedRef.current;
    if (hashSeed) {
      if (hashSeed.pathId !== OPEN_PATH_ID) setSelectedPathId(hashSeed.pathId);
      return;
    }
    const restored = loadSession();
    if (restored) {
      setSession(current => current ?? restored);
      return;
    }
    // 有鼠标键盘的设备上，进来光标就在框里，直接能打字。
    // 手机不自动聚焦：一聚焦就弹键盘，盖住半屏，人还没看清这一页是什么
    if (window.matchMedia('(pointer: fine)').matches) textareaRef.current?.focus({ preventScroll: true });
  }, []);

  // 带入 `#seed=` 话题时，等身份就绪立即触发首轮真实对话
  useEffect(() => {
    if (!conversationReady) return;
    const hs = pendingHashSeedRef.current;
    if (!hs || loading || sendingRef.current || session) return;
    pendingHashSeedRef.current = null;
    void deliverMessage(hs.seed, null, {
      pathId: hs.pathId,
      openingText: hs.question || heading,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationReady]);

  // 对话有变化就暂存（仅本次浏览会话）
  useEffect(() => {
    saveSession(session, locale);
  }, [session, locale]);

  useEffect(() => {
    if (!session) return;
    const warn = (e: BeforeUnloadEvent) => {
      // 我们自己按钮发起的跳转不拦。这道提示是防手滑关掉页面丢了对话，
      // 而点「完整注册」是明确要去注册——再弹一次「离开此网站？」
      // 等于让人对自己刚点的按钮再确认一遍，点了取消还会停在原地。
      // 对话本来就存在 sessionStorage 里，跳走也不会丢。
      if (leavingOnPurposeRef.current) return;
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [session]);

  /**
   * 新消息出来时的滚动。输入框跟着对话往下长（不吸底：手机键盘弹起时吸底的框很难伺候），
   * 所以要保证两件事：最新那一条看得见，输入框也尽量看得见。
   * 最新一条加上输入框放得进一屏，就让输入框贴着屏幕下沿；放不进（回复很长），
   * 就把最新一条的开头滚到导航下面，先读它。
   */
  useEffect(() => {
    if (!session) return;
    const composer = composerRef.current;
    const last = logRef.current?.lastElementChild as HTMLElement | null | undefined;
    if (!composer) return;
    const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    if (!last) {
      composer.scrollIntoView({ behavior, block: 'nearest' });
      return;
    }
    const span = composer.getBoundingClientRect().bottom - last.getBoundingClientRect().top;
    if (span <= window.innerHeight - 112) composer.scrollIntoView({ behavior, block: 'nearest' });
    else last.scrollIntoView({ behavior, block: 'start' });
    // 只在对话长了一截 / 状态变了时滚；session 对象本身每次输入都会换，不能当触发条件。
    // 流式回复的气泡只在出现那一下滚（逐字长的时候不追着滚，人正在读）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.thread.length, loading, error, voiceIn.transcribing, streamingText !== '']);

  // 开着朗读时，把最新一条回复念出来（同一条不重复念）。
  // 正在录音就先别念——念出来会被麦克风录回去，成了它在跟自己说话。
  //
  // 按句朗读时，这里只管「补念」：正在流的那条由流自己边到边念（念过的会写进 spokenRef），
  // 这里等它写完再看；打开朗读开关时，上一条按它的签名段念（签名过期就退回旧 /tts）。
  // 页面在后台时先不念，回到前台再补。
  useEffect(() => {
    if (!voiceOut.enabled || !session) return;
    if (voiceIn.recording || voiceIn.requesting) return;
    if (voiceOut.streaming && (replyStreamRef.current !== null || pageHidden)) return;
    const last = [...session.thread].reverse().find(item => item.kind === 'coach');
    if (!last || last.text === spokenRef.current) return;
    spokenRef.current = last.text;
    voiceOut.speak(last.text);
  }, [session, voiceOut, voiceIn.recording, voiceIn.requesting, pageHidden, loading]);

  // 流的读取循环里要知道「此刻」开没开朗读、是不是正在录音
  useEffect(() => {
    speechEnabledRef.current = voiceOut.enabled;
  }, [voiceOut.enabled]);
  useEffect(() => {
    voiceCaptureRef.current = voiceIn.recording || voiceIn.requesting;
  }, [voiceIn.recording, voiceIn.requesting]);

  // 页面藏到后台就打断朗读（只在按句朗读时；旧链路保持原样，后台照念）
  const stopSpeech = voiceOut.stop;
  useEffect(() => {
    if (!streamMode) return;
    const onVisibility = () => {
      const hidden = document.visibilityState === 'hidden';
      setPageHidden(hidden);
      if (hidden) stopSpeech();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [streamMode, stopSpeech]);

  // 卸载：还在路上的对话请求一并掐掉（流式时服务端随之中止上游模型）
  useEffect(() => {
    const aborts = replyAbortRef;
    return () => aborts.current?.abort();
  }, []);

  function updateAccess(next: PhilAccess | null) {
    accessRef.current = next;
    setAccess(next);
  }

  /** 免费期浮层里那颗「申请继续使用」 */
  async function requestRenewal() {
    if (renewState === 'sending') return;
    setRenewState('sending');
    try {
      const res = await fetch('/api/phil-coach/access/renew', { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401) {
        // 登录在别处失效了：换成登录浮层；登录回来，被拦下的那句会自动重发
        setRenewState('idle');
        setGateKind('member');
        setGateStep('email');
        return;
      }
      if (json.access) updateAccess(json.access);
      if (json.access?.active) {
        // 免费期其实已经恢复了（比如在另一台设备上申请、已经通过）：
        // 收起浮层，pendingRetry 那个 effect 会把被拦下的那句重发出去
        setRenewState('idle');
        setShowGate(false);
        return;
      }
      setRenewState(res.ok ? 'sent' : 'failed');
    } catch {
      setRenewState('failed');
    }
  }

  function todayStamp(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  /** 拉取/读取今日专属问题卡（按 memberId + locale + 日期 + 最新记忆与 Todo 勾选态缓存） */
  async function loadPersonalPrompts(
    memberId: string,
    memories: SavedMemory[],
    options: { force?: boolean } = {},
  ) {
    if (!memberId) return;
    const cacheKey = buildPromptCacheKey({
      memberId,
      locale,
      day: todayStamp(),
      memories,
    });
    if (!options.force) {
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached) as PhilPromptCard[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            setPersonalCards(parsed);
            if (!promptDeckTouchedRef.current) {
              setPromptDeckKind('personal');
              setCardIndex(0);
            }
            return;
          }
        }
      } catch {
        /* 缓存读取失败则走网络生成 */
      }
    }

    const seq = ++promptFetchSeqRef.current;
    setPersonalLoading(true);
    try {
      const res = await fetch('/api/phil-coach/prompts', { method: 'POST' });
      if (!res.ok) return;
      const json = (await res.json().catch(() => ({}))) as { cards?: PhilPromptCard[] };
      if (seq !== promptFetchSeqRef.current) return;
      const cards = Array.isArray(json.cards) ? json.cards : [];
      setPersonalCards(cards);
      if (cards.length > 0) {
        try {
          localStorage.setItem(cacheKey, JSON.stringify(cards));
        } catch {
          /* 忽略 localStorage 配额异常 */
        }
        if (!promptDeckTouchedRef.current || options.force) {
          setPromptDeckKind('personal');
          setCardIndex(0);
        }
      }
    } catch {
      /* 专属问句生成失败时静默降级，不影响正常对话与经典问句卡 */
    } finally {
      if (seq === promptFetchSeqRef.current) setPersonalLoading(false);
    }
  }

  /**
   * 服务器会话是登录态的唯一来源；记忆接口只负责资料和记忆。
   * 这样即使记忆表临时查询失败，也不会把已有登录会话误判成游客。
   */
  async function refreshIdentity(): Promise<boolean> {
    try {
      const sessionResponse = await fetch('/api/session', { cache: 'no-store' });
      if (!sessionResponse.ok) return loggedIn;
      const sessionJson = await sessionResponse.json();
      const memberId = typeof sessionJson?.memberId === 'string' ? sessionJson.memberId : '';
      setLoggedIn(Boolean(memberId));
      setMyMemberId(memberId);
      if (!memberId) {
        updateAccess(null);
        setSavedMemories([]);
        setPersonalCards([]);
        return false;
      }

      try {
        const memoryResponse = await fetch('/api/phil-coach/memory', { cache: 'no-store' });
        if (!memoryResponse.ok) return true;
        const json = await memoryResponse.json();
        setProfileName(normalizePhilProfileName(json.profileName));
        setProfileComplete(Boolean(json.profileComplete));
        updateAccess(json.access ?? null);
        const mems: SavedMemory[] = Array.isArray(json.memories) ? json.memories : [];
        const hasProfile = mems.some(m => m.path_id === PROFILE_PATH);
        const dialogMems = mems.filter(m => m.path_id !== PROFILE_PATH);
        setProfileKnown(hasProfile);
        setSavedMemories(dialogMems);
        // 第一次：还没有任何记忆时，默认把注册资料导入为「关于我」种子
        if (mems.length === 0) {
          await importProfile(memberId);
        } else if (hasProfile || dialogMems.length > 0) {
          void loadPersonalPrompts(memberId, dialogMems);
        }
      } catch {
        // 记忆服务失败只让个性化暂时降级，不改变已确认的登录态。
      }
      return true;
    } catch {
      // 网络瞬断不是退出登录。保留当前状态，真正的对话接口仍会在需要时权威拦截。
      return loggedIn;
    }
  }

  useEffect(() => {
    gateKindRef.current = gateKind;
  }, [gateKind]);

  /**
   * 走到第三步就把光标放进称呼框。
   *
   * 不能靠 autoFocus：验证码框和称呼框在浮层里是同一个父节点的同一个位置、
   * 又都是 <input>，React 认成同一个节点直接复用，不重新挂载——
   * 而 autoFocus 只在挂载那一刻生效，那个属性根本不会被执行。
   */
  useEffect(() => {
    if (showGate && gateStep === 'name') gateNameRef.current?.focus();
  }, [showGate, gateStep]);

  useEffect(() => {
    let active = true;
    void refreshIdentity().finally(() => {
      if (active) setIdentityReady(true);
    });
    return () => {
      active = false;
    };
    // 只在首次挂载读取；验证码成功后会显式再调用一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 从邮件页或另一个标签页完成登录后，回到这页就重新确认会话。
  // Cookie 是同源共享的，不需要再让用户在 PhilCoach 里填第二次验证码。
  useEffect(() => {
    const refreshOnReturn = () => {
      if (document.visibilityState !== 'visible') return;
      void refreshIdentity().then(authenticated => {
        if (!authenticated) {
          // 免费期浮层开着、人却在别处退出了：申请要登录，换成登录浮层
          if (gateKindRef.current === 'trial') {
            setGateKind('member');
            setGateStep('email');
          }
          return;
        }
        if (gateKindRef.current === 'member') {
          setShowGate(false);
          setGateStep('email');
        }
        // 续期在邮件里通过了，人回到这页：浮层收起，被拦下的那句自动重发
        if (gateKindRef.current === 'trial' && accessRef.current?.active) {
          setShowGate(false);
        }
      });
    };
    window.addEventListener('focus', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      window.removeEventListener('focus', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
    // 监听器只注册一次；每次回到页面时，权威状态都从 /api/session 重取。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 重新发送的 60 秒倒计时（服务端也有同样的冷却）
  useEffect(() => {
    if (gateCooldown <= 0) return;
    const id = setTimeout(() => setGateCooldown(c => c - 1), 1000);
    return () => clearTimeout(id);
  }, [gateCooldown]);

  /**
   * 人主动关掉浮层 = 这一次先不处理，那条待重发的消息也要一起放下。
   *
   * 只关浮层不清 pendingRetry 会转成一个自我循环：40 轮那道闸拦下的是**已登录**的人，
   * 于是「已登录 + 待重试 + 浮层已关」正好凑齐下面那个 effect 的全部条件，
   * 它重发 → 服务端照旧回 403 → 重新置上 pendingRetry → effect 再次触发，
   * 一直打下去。而 profile 那版浮层里只有一个跳去补卡片的链接，
   * 关掉它恰恰是最自然的动作。
   *
   * 放下之后不会没法继续：人再说一句话仍会撞上闸门，浮层照常弹回来。
   */
  function dismissGate() {
    setShowGate(false);
    setPendingRetry(false);
  }

  useEffect(() => {
    if (!showGate) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !gateBusy) dismissGate();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGate, gateBusy]);

  useEffect(() => {
    if (!previewImage) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewImage]);

  useEffect(() => {
    if (!previewDoc) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewDoc(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewDoc]);

  useEffect(() => {
    if (!attachMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!attachMenuWrapRef.current?.contains(event.target as Node | null)) {
        setAttachMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAttachMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [attachMenuOpen]);

  /** 把注册资料导入/刷新为 phil-coach 的「关于我」种子（默认导入 & 重新导入共用） */
  function importProfile(memberIdHint?: string): Promise<void> {
    if (importPromiseRef.current) return importPromiseRef.current;

    const request = (async () => {
      setImportState('importing');
      try {
        const res = await fetch('/api/phil-coach/memory/import-profile', { method: 'POST' });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error('import-failed');
        setProfileName(normalizePhilProfileName(json.profileName));
        if (json.memory) {
          setProfileKnown(true);
          const targetId = memberIdHint || myMemberId;
          if (targetId) void loadPersonalPrompts(targetId, savedMemories, { force: true });
        }
        setImportState('done');
      } catch {
        setImportState('error');
      }
    })();

    importPromiseRef.current = request;
    void request.finally(() => {
      if (importPromiseRef.current === request) importPromiseRef.current = null;
    });
    return request;
  }

  /**
   * 统一打断：停掉正在念的、中止还在路上的 /speak（服务端随之中止上游 SSE）。
   * 开录、换嗓、关朗读、卸载这几处在两个朗读 hook 里本来就会停；这里补的是「新对话」和页面隐藏。
   * 旧链路（没配百炼）在这些新加的点上不动它，保持原样。
   */
  function interruptAll() {
    if (!voiceOut.streaming) return;
    voiceOut.stop();
  }

  function reset() {
    genRef.current += 1;
    sendingRef.current = false;
    // 上一段的回复还在流的话掐掉：结果本来也会因 gen 对不上被丢弃，掐掉是为了不让上游白写、白计费
    replyAbortRef.current?.abort();
    replyAbortRef.current = null;
    replyStreamRef.current = null;
    setStreamingText('');
    interruptAll();
    setPendingRetry(false);
    setShowGate(false);
    liveVoice.cancel();
    realtime.cancel();
    voiceIn.cancel();
    setSession(null);
    setSelectedPathId(null);
    setActivePromptCard(null);
    setLastKeptMemory(null);
    setCardIndex(0);
    if (personalCards.length > 0 && !promptDeckTouchedRef.current) {
      setPromptDeckKind('personal');
    } else if (!personalCards.length) {
      setPromptDeckKind(null);
    }
    // 轮到下一句开场白。计数器是全浏览器共用的，可能正好轮回到眼前这一句，那就再往后挪一句
    let next = nextOpeningIndex();
    if (next % 4 === openingSlot % 4) next = nextOpeningIndex();
    setOpeningSlot(next);
    setDraft('');
    draftImagesRef.current = [];
    setDraftImages([]);
    imagePreparingCountRef.current = 0;
    setImagePreparing(false);
    draftDocsRef.current = [];
    setDraftDocs([]);
    docPreparingCountRef.current = 0;
    setDocPreparing(false);
    setImageNotice('');
    setPreviewImage(null);
    setPreviewDoc(null);
    setAttachMenuOpen(false);
    setDragOver(false);
    setVoiceInputNotice('');
    setCopied(false);
    setLoading(false);
    setError('');
    setKeepState('idle');
    pendingVoiceContextRef.current = null;
    retryVoiceContextRef.current = null;
    lastVoiceContextRef.current = null;
  }

  async function addImages(files: File[]) {
    if (!files.length) return;
    const remaining = MAX_IMAGES_PER_MESSAGE - draftImagesRef.current.length;
    if (remaining <= 0) {
      setImageNotice(t.image.limitReached);
      return;
    }

    const gen = genRef.current;
    const picked = files.slice(0, remaining);
    let notice = files.length > remaining ? t.image.limitReached : '';
    imagePreparingCountRef.current += 1;
    setImagePreparing(true);
    setImageNotice('');
    try {
      const prepared: string[] = [];
      for (const file of picked) {
        const res = await prepareCoachImage(file);
        if (gen !== genRef.current) return;
        if (res.ok) {
          prepared.push(res.dataUrl);
        } else if (!notice) {
          notice = res.reason === 'too-large' ? t.image.tooLarge : t.image.unsupported;
        }
      }
      if (gen !== genRef.current) return;
      if (prepared.length > 0) {
        let hitLimit = false;
        setDraftImages(current => {
          if (current.length + prepared.length > MAX_IMAGES_PER_MESSAGE) hitLimit = true;
          const next = [...current, ...prepared].slice(0, MAX_IMAGES_PER_MESSAGE);
          draftImagesRef.current = next;
          return next;
        });
        if (hitLimit && !notice) notice = t.image.limitReached;
      }
      if (notice) setImageNotice(notice);
    } finally {
      if (gen === genRef.current) {
        imagePreparingCountRef.current = Math.max(0, imagePreparingCountRef.current - 1);
        if (imagePreparingCountRef.current === 0) setImagePreparing(false);
      }
    }
  }

  function removeDraftImage(index: number) {
    setDraftImages(current => {
      const next = current.filter((_, i) => i !== index);
      draftImagesRef.current = next;
      return next;
    });
    setImageNotice('');
  }

  async function addDocs(files: File[]) {
    if (!files.length) return;
    const remainingCount = MAX_DOCS_PER_MESSAGE - draftDocsRef.current.length;
    if (remainingCount <= 0) {
      setImageNotice(t.doc.limitReached);
      return;
    }
    let remainingChars =
      MAX_TOTAL_DOCS_CHARS - draftDocsRef.current.reduce((sum, doc) => sum + doc.charCount, 0);
    if (remainingChars <= 0) {
      setImageNotice(t.doc.charBudgetReached);
      return;
    }

    const gen = genRef.current;
    const picked = files.slice(0, remainingCount);
    let notice = files.length > remainingCount ? t.doc.limitReached : '';
    docPreparingCountRef.current += 1;
    setDocPreparing(true);
    setImageNotice('');
    try {
      const prepared: CoachDocAttachment[] = [];
      for (const file of picked) {
        if (remainingChars <= 0) {
          if (!notice) notice = t.doc.charBudgetReached;
          break;
        }
        const res = await prepareCoachDoc(file, remainingChars);
        if (gen !== genRef.current) return;
        if (res.ok) {
          prepared.push(res.doc);
          remainingChars -= res.doc.charCount;
          if (res.doc.truncated && remainingChars <= 0 && !notice) {
            notice = t.doc.charBudgetReached;
          }
        } else if (!notice) {
          notice =
            res.reason === 'legacy-doc'
              ? t.doc.legacyDoc
              : res.reason === 'too-large'
                ? t.doc.tooLarge
                : res.reason === 'empty'
                  ? t.doc.empty
                  : res.reason === 'corrupt'
                    ? t.doc.corrupt
                    : t.doc.unsupported;
        }
      }
      if (gen !== genRef.current) return;
      if (prepared.length > 0) {
        let hitLimit = false;
        setDraftDocs(current => {
          if (current.length + prepared.length > MAX_DOCS_PER_MESSAGE) hitLimit = true;
          const next = sanitizeCoachDocs([...current, ...prepared]);
          draftDocsRef.current = next;
          return next;
        });
        if (hitLimit && !notice) notice = t.doc.limitReached;
      }
      if (notice) setImageNotice(notice);
    } finally {
      if (gen === genRef.current) {
        docPreparingCountRef.current = Math.max(0, docPreparingCountRef.current - 1);
        if (docPreparingCountRef.current === 0) setDocPreparing(false);
      }
    }
  }

  function removeDraftDoc(index: number) {
    setDraftDocs(current => {
      const next = current.filter((_, i) => i !== index);
      draftDocsRef.current = next;
      return next;
    });
    setImageNotice('');
  }

  function routeIncomingFiles(files: File[]) {
    if (!files.length) return;
    const images: File[] = [];
    const docs: File[] = [];
    let hasLegacyDoc = false;
    let hasUnknown = false;
    for (const file of files) {
      const kind = classifyAttachmentFile(file);
      if (kind === 'image') images.push(file);
      else if (kind === 'doc') docs.push(file);
      else if (kind === 'legacy-doc') hasLegacyDoc = true;
      else hasUnknown = true;
    }
    if (images.length > 0) void addImages(images);
    if (docs.length > 0) void addDocs(docs);
    if (images.length === 0 && docs.length === 0) {
      if (hasLegacyDoc) setImageNotice(t.doc.legacyDoc);
      else if (hasUnknown) setImageNotice(t.doc.unsupported);
    }
  }

  function handlePasteFiles(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const clipboard = e.clipboardData;
    if (!clipboard) return;
    const directFiles = Array.from(clipboard.files ?? []);
    const itemFiles: File[] =
      directFiles.length > 0
        ? directFiles
        : Array.from(clipboard.items ?? [])
            .filter(item => item.kind === 'file')
            .map(item => item.getAsFile())
            .filter((file): file is File => Boolean(file));
    if (!itemFiles.length) return;

    const recognized = itemFiles.filter(file => classifyAttachmentFile(file) !== 'unknown');
    const hasPlainText = Array.from(clipboard.types ?? []).includes('text/plain');
    if (recognized.length === 0 && hasPlainText) return;

    e.preventDefault();
    routeIncomingFiles(recognized.length > 0 ? recognized : itemFiles);
  }

  function handleComposerDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    setAttachMenuOpen(false);
    if (loading || voicePanel || dictating) return;
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0) routeIncomingFiles(files);
  }

  /** 明示同意的「留住」：把当前对话存进自己的记忆（仅注册用户） */
  async function keepThread() {
    if (!session || !path || keepState === 'saving') return;
    setKeepState('saving');
    try {
      const res = await fetch('/api/phil-coach/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pathId: path.id,
          messages: session.thread.map(item => ({
            role: item.kind === 'coach' ? 'assistant' : 'user',
            content:
              item.kind === 'me'
                ? formatTurnTextForArchive(
                    item.text,
                    item.images?.length ?? 0,
                    locale,
                    item.docs?.map(d => d.name) ?? [],
                  )
                : item.text,
          })),
        }),
      });
      if (!res.ok) throw new Error('keep-failed');
      const json = (await res.json().catch(() => ({}))) as { memory?: SavedMemory };
      if (json.memory) {
        const saved = json.memory;
        setLastKeptMemory(saved);
        setSavedMemories(prev => [saved, ...prev.filter(m => m.id !== saved.id)]);
      }
      setKeepState('saved');
    } catch {
      setKeepState('error');
    }
  }

  /** 勾选/取消勾选某条记忆里的微行动（Todo） */
  async function toggleMemoryTodo(memoryId: string, nextDone: boolean) {
    const target = savedMemories.find(m => m.id === memoryId);
    if (!target) return;
    const parsed = parseMemoryTakeaway(target.takeaway);
    if (!parsed.todo) return;
    const prevTakeaway = target.takeaway;
    const optimistic = serializeMemoryTakeaway({
      insight: parsed.insight,
      todo: parsed.todo,
      todoDone: nextDone,
    });
    const applyTakeaway = (value: string) => {
      setSavedMemories(prev => prev.map(m => (m.id === memoryId ? { ...m, takeaway: value } : m)));
      setLastKeptMemory(prev => (prev && prev.id === memoryId ? { ...prev, takeaway: value } : prev));
    };
    applyTakeaway(optimistic);
    try {
      const res = await fetch('/api/phil-coach/memory', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: memoryId, todoDone: nextDone }),
      });
      if (!res.ok) {
        applyTakeaway(prevTakeaway);
        return;
      }
      const json = (await res.json().catch(() => ({}))) as { takeaway?: string };
      if (typeof json.takeaway === 'string') applyTakeaway(json.takeaway);
    } catch {
      applyTakeaway(prevTakeaway);
    }
  }

  async function removeMemory(memoryId: string) {
    if (deletingMemoryId) return;
    setDeletingMemoryId(memoryId);
    try {
      const res = await fetch(`/api/phil-coach/memory?id=${encodeURIComponent(memoryId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setSavedMemories(prev => prev.filter(m => m.id !== memoryId));
        setLastKeptMemory(prev => (prev && prev.id === memoryId ? null : prev));
      }
    } finally {
      setDeletingMemoryId(null);
    }
  }

  function continueFromMemory(mem: SavedMemory) {
    if (session?.thread.some(item => item.kind === 'me') && !window.confirm(t.restartConfirm)) return;
    const parsed = parseMemoryTakeaway(mem.takeaway);
    const seedText = parsed.todo || parsed.insight || mem.content.slice(0, 60);
    if (!seedText) return;
    reset();
    const isClassic = ['heard', 'untangle', 'choice', 'mirror'].includes(mem.path_id);
    const targetPath = isClassic ? (mem.path_id as ClassicPromptPathId) : 'open';
    setSelectedPathId(isClassic ? targetPath : null);
    setActivePromptCard({
      id: `resume-${mem.id}`,
      pathId: targetPath,
      question: t.records.continueOpening(seedText),
      subHint: '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (window.matchMedia('(pointer: fine)').matches) {
      setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 120);
    }
  }

  /**
   * 发送对话线取回复；命中登记闸门时返回 'gate'（不视为错误）。
   * 回来时已经「新对话」过了（gen 对不上）返回 'stale'，什么都不动
   */
  async function sendThread(
    thread: ThreadItem[],
    pathId: string,
    voiceContext: VoiceAnalysis | null,
    gen: number,
  ): Promise<'ok' | 'gate' | 'stale'> {
    const controller = new AbortController();
    replyAbortRef.current = controller;
    try {
      return await requestReply(thread, pathId, voiceContext, gen, controller.signal);
    } finally {
      if (replyAbortRef.current === controller) replyAbortRef.current = null;
    }
  }

  /**
   * 流式模式下请求头多一个 Accept 协商；回来的按 content-type 分两路：
   * NDJSON 事件流 → 气泡逐字长出来、句子边到边念；JSON（闸门 403、模型没配、连不上模型，
   * 以及没开流式时的一切）→ 和改造前一模一样的处理。
   */
  async function requestReply(
    thread: ThreadItem[],
    pathId: string,
    voiceContext: VoiceAnalysis | null,
    gen: number,
    signal: AbortSignal,
  ): Promise<'ok' | 'gate' | 'stale'> {
    const requestedAt = Date.now();
    vdebug('reply', 'request started');
    const requestMessages = pruneThreadImagesForRequest(
      pruneThreadDocsForRequest(
        thread.map(item => ({
          role: (item.kind === 'coach' ? 'assistant' : 'user') as 'assistant' | 'user',
          content: item.text,
          ...(item.kind === 'me' && item.images?.length ? { images: item.images } : {}),
          ...(item.kind === 'me' && item.docs?.length ? { docs: item.docs } : {}),
        })),
        { locale },
      ),
      { locale },
    );
    const request = buildReplyRequest(
      streamMode,
      {
        pathId,
        messages: requestMessages,
        ...(voiceContext ? { voiceContext } : {}),
      },
      voiceOut.enabled,
    );
    const res = await fetch('/api/phil-coach', {
      method: 'POST',
      headers: request.headers,
      body: request.body,
      signal,
    });
    vdebug('reply', `headers status=${res.status} ${Date.now() - requestedAt}ms`);
    if (streamMode && isReplyStream(res)) return readReplyStream(res, pathId, gen, requestedAt);
    const json = await res.json().catch(() => ({}));
    if (gen !== genRef.current) return 'stale';
    if (res.status === 403 && json.error === 'trial-ended') {
      setGateKind('trial');
      // 每次被拦都从头来：上一回的「没申请上」不该留到这一回；已申请过的由 access.renewalPending 说
      setRenewState('idle');
      if (json.access) updateAccess(json.access);
      return 'gate';
    }
    if (res.status === 403 && (json.error === 'member-required' || json.error === 'profile-required')) {
      setGateKind(json.error === 'profile-required' ? 'profile' : 'member');
      if (typeof json.memberId === 'string') setMyMemberId(json.memberId);
      return 'gate';
    }
    if (!res.ok || typeof json.reply !== 'string') {
      throw new Error(String(json.error || 'reply-failed'));
    }
    const reply = json.reply.trim();
    setSession(current =>
      current && current.pathId === pathId
        ? { ...current, thread: [...current.thread, { kind: 'coach', text: reply }] }
        : current,
    );
    // 对话有了新内容，「留住」重新可用
    setKeepState(prev => (prev === 'saved' ? 'idle' : prev));
    return 'ok';
  }

  /** 此刻能不能开口念：开着朗读、没在录音、页面在前台 */
  function canSpeakNow() {
    return speechEnabledRef.current && !voiceCaptureRef.current && document.visibilityState !== 'hidden';
  }

  /**
   * 读 NDJSON 回复：delta 拼进「正在长出来」的气泡；sentence 边到边交给朗读（开着的话），
   * 也都记下来——没开朗读时，之后打开开关能按这些签名段补念。
   * done 时以它的整段为准写进 thread；开口念过的话把 spokenRef 设成它，朗读 effect 就不会再念一遍。
   *
   * 流半路断了（error 事件、网络断开）：已经长出来的字照样写进 thread，并提示一句——
   * 模型下一轮看到的，就是用户实际读到、听到的。一个字都没出来就当发送失败，走原来的报错。
   */
  async function readReplyStream(res: Response, pathId: string, gen: number, requestedAt: number): Promise<'ok' | 'stale'> {
    const token = Symbol('reply');
    replyStreamRef.current = token;
    const sentences: SignedSentence[] = [];
    const speech: { current: ReplySpeech | null } = { current: null };
    let text = '';
    let reply: string | null = null;
    try {
      for await (const event of readNdjson<PhilStreamEvent>(res.body as ReadableStream<Uint8Array>)) {
        if (gen !== genRef.current) return 'stale';
        if (event.type === 'delta') {
          if (!text && event.text) vdebug('reply', `first text ${Date.now() - requestedAt}ms`);
          text += event.text;
          // 开头的空行不显示（写进 thread 时整段会 trim，免得那一下往上跳）
          setStreamingText(text.trimStart());
        } else if (event.type === 'sentence') {
          if (!sentences.length) vdebug('reply', `first sentence ${Date.now() - requestedAt}ms chars=${event.text.length}`);
          const sentence: SignedSentence = {
            index: event.index,
            text: event.text,
            exp: event.exp,
            sig: event.sig,
            tone: event.tone,
          };
          sentences.push(sentence);
          if (speech.current) {
            speech.current.enqueue(sentence);
          } else if (canSpeakNow()) {
            // 第一段到了才开口（开朗读开关晚了一步也能从头念）
            speech.current = voiceOut.startReply();
            for (const s of sentences) speech.current?.enqueue(s);
          }
        } else if (event.type === 'done') {
          reply = event.reply.trim();
        } else if (event.type === 'error') {
          break;
        }
      }
    } catch {
      // 网络断了，或者被「新对话」中止：下面按 gen 和「出没出字」分别处理
    } finally {
      speech.current?.end();
      if (replyStreamRef.current === token) replyStreamRef.current = null;
    }
    if (gen !== genRef.current) return 'stale';
    setStreamingText('');
    const finalText = reply ?? text.trim();
    if (!finalText) throw new Error('reply-failed');
    voiceOut.remember(finalText, sentences);
    if (speech.current) spokenRef.current = finalText;
    setSession(current =>
      current && current.pathId === pathId
        ? { ...current, thread: [...current.thread, { kind: 'coach', text: finalText }] }
        : current,
    );
    setKeepState(prev => (prev === 'saved' ? 'idle' : prev));
    if (reply === null) setError(t.error.interrupted);
    return 'ok';
  }

  /** 发送核心：submit（手动）、sendVoiceMessage（语音直达）与小程序 #seed 话题首轮直达共用 */
  async function deliverMessage(
    answer: string,
    voiceContext: VoiceAnalysis | null,
    seedOverride?: { pathId: string; openingText: string },
    images: string[] = [],
    docs: CoachDocAttachment[] = [],
  ): Promise<boolean> {
    if (loading || sendingRef.current) return false;
    if (!answer && images.length === 0 && docs.length === 0) return false;

    let base: Session;
    if (session && path) {
      base = session;
    } else if (!session && conversationReady) {
      const openText = seedOverride?.openingText || heading;
      const targetPathId = seedOverride?.pathId || selectedPathId || OPEN_PATH_ID;
      // 第一句话：页头那句问话就是开场白，接上这句，对话就开始了。
      // 没选小径就是 open——由模型从话里听出 ta 此刻需要哪一种陪伴
      spokenRef.current = openText;   // 开场白已经在屏幕上了，开着朗读也不再念一遍
      setCopied(false);
      setKeepState('idle');
      retryVoiceContextRef.current = null;
      base = { pathId: targetPathId, thread: [{ kind: 'coach', text: openText }] };
    } else {
      return false;
    }

    sendingRef.current = true;
    const gen = genRef.current;
    lastVoiceContextRef.current = voiceContext;
    const nextThread: ThreadItem[] = [
      ...base.thread,
      {
        kind: 'me',
        text: answer,
        ...(images.length > 0 ? { images } : {}),
        ...(docs.length > 0 ? { docs } : {}),
      },
    ];
    setSession({ ...base, thread: nextThread });
    setDraft('');
    draftImagesRef.current = [];
    setDraftImages([]);
    draftDocsRef.current = [];
    setDraftDocs([]);
    setAttachMenuOpen(false);
    setImageNotice('');
    setVoiceInputNotice('');
    setError('');
    setLoading(true);

    try {
      const r = await sendThread(nextThread, base.pathId, voiceContext, gen);
      if (r === 'gate') {
        retryVoiceContextRef.current = voiceContext;
        setPendingRetry(true);
        setShowGate(true);
      } else if (r === 'ok') {
        retryVoiceContextRef.current = null;
        lastVoiceContextRef.current = null;
      }
    } catch (err) {
      if (gen === genRef.current) {
        retryVoiceContextRef.current = null;
        const code = err instanceof Error ? err.message : '';
        setError(code === 'vision-not-configured' ? t.image.visionUnavailable : t.error.send);
      }
    } finally {
      // 已经开了新对话：loading 和 sendingRef 在 reset() 里放开过了，别去动新对话的状态
      if (gen === genRef.current) {
        setLoading(false);
        sendingRef.current = false;
      }
    }
    return true;
  }

  /** 发送失败后一键重试最后一条用户消息（保留已发出的文字与图片，不重复追加气泡） */
  async function retryLastTurn() {
    if (loading || sendingRef.current || !session || !path) return;
    if (session.thread[session.thread.length - 1]?.kind !== 'me') return;
    if (voiceOut.enabled) voiceOut.prime();
    sendingRef.current = true;
    const gen = genRef.current;
    const voiceContext = lastVoiceContextRef.current;
    setError('');
    setLoading(true);
    try {
      const r = await sendThread(session.thread, path.id, voiceContext, gen);
      if (r === 'gate') {
        retryVoiceContextRef.current = voiceContext;
        setPendingRetry(true);
        setShowGate(true);
      } else if (r === 'ok') {
        retryVoiceContextRef.current = null;
        lastVoiceContextRef.current = null;
      }
    } catch (err) {
      if (gen === genRef.current) {
        retryVoiceContextRef.current = null;
        const code = err instanceof Error ? err.message : '';
        setError(code === 'vision-not-configured' ? t.image.visionUnavailable : t.error.send);
      }
    } finally {
      if (gen === genRef.current) {
        setLoading(false);
        sendingRef.current = false;
      }
    }
  }

  /**
   * 回复到了，光标回到输入框（有鼠标键盘的设备上）：发送时输入框被禁用，焦点会丢，
   * 不放回去的话每句都要再点一下框才能接着打字。手机不放：一放就弹键盘，挡住刚到的回复
   */
  const wasLoadingRef = useRef(false);
  useEffect(() => {
    if (wasLoadingRef.current && !loading && !showGate && window.matchMedia('(pointer: fine)').matches) {
      // 只在人没去别处打字时放回来（比如等回复时去「关于」里写反馈，就别把光标抢走）
      const here = document.activeElement;
      if (!here || here === document.body || composerRef.current?.contains(here)) {
        textareaRef.current?.focus({ preventScroll: true });
      }
    }
    wasLoadingRef.current = loading;
  }, [loading, showGate]);

  /** 「新对话」：聊过的会散掉，先问一句 */
  function restart() {
    if (session?.thread.some(item => item.kind === 'me') && !window.confirm(t.restartConfirm)) return;
    reset();
    // 和进页面时一样：手机上不自动聚焦（会弹键盘盖住新的问话和小径）
    if (window.matchMedia('(pointer: fine)').matches) textareaRef.current?.focus({ preventScroll: true });
  }

  async function submit() {
    if (
      loading ||
      imagePreparing ||
      docPreparing ||
      liveVoice.listening ||
      voiceIn.requesting ||
      voiceIn.recording ||
      voiceIn.transcribing
    ) return;
    const answer = draft.trim();
    const images = draftImagesRef.current;
    const docs = draftDocsRef.current;
    if (!answer && images.length === 0 && docs.length === 0) return;
    // 点发送（或 ⌘/Ctrl+Enter）这一下是用户手势：回复几秒后才到，趁现在解锁播放
    if (voiceOut.enabled) voiceOut.prime();
    const voiceContext = pendingVoiceContextRef.current;
    pendingVoiceContextRef.current = null;
    await deliverMessage(answer, voiceContext, undefined, images, docs);
  }

  /** 语音直达：转写完成后直接发送（若框里已挂图片或文档也一并带上）；发不出去时退回输入框，话和附件都不能丢 */
  async function sendVoiceMessage(answer: string, voiceContext: VoiceAnalysis | null) {
    const images = draftImagesRef.current;
    const docs = draftDocsRef.current;
    if (!answer && images.length === 0 && docs.length === 0) return;
    const delivered = await deliverMessage(answer, voiceContext, undefined, images, docs);
    if (!delivered) {
      const merged = mergeTranscript(draftRef.current, answer);
      draftRef.current = merged.text;
      setDraft(merged.text);
      if (images.length > 0 && draftImagesRef.current.length === 0) {
        draftImagesRef.current = images;
        setDraftImages(images);
      }
      if (docs.length > 0 && draftDocsRef.current.length === 0) {
        draftDocsRef.current = docs;
        setDraftDocs(docs);
      }
      pendingVoiceContextRef.current = voiceContext;
    }
  }



  /** 第一步：只验证邮箱。验证码通过后，服务器才安全地分辨老用户和新用户。 */
  async function sendGateCode() {
    const email = gateEmail.trim();
    if (!/^.+@.+\..+$/.test(email) || gateBusy || gateCooldown > 0) return;
    setGateBusy(true);
    setGateError('');
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) throw new Error('failed');
      // 服务端一律回 ok（不暴露这个邮箱注册过没有），所以无条件进第二步
      setGateStep('code');
      setGateCode('');
      setGateCooldown(60);
    } catch {
      setGateError(t.gate.error.send);
    } finally {
      setGateBusy(false);
    }
  }

  /**
   * 第二步：填码。已有成员直接登录；新邮箱只完成验证，随后再选轻登记或完整注册。
   */
  async function verifyGateCode() {
    const code = gateCode.replace(/\s+/g, '');
    if (code.length !== 6 || gateBusy || gateSubmittingRef.current) return;
    gateSubmittingRef.current = true;
    setGateBusy(true);
    setGateError('');
    try {
      const res = await fetch('/api/login/code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: gateEmail.trim(), code }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.registered === true && json.memberId) {
        setLoggedIn(true);
        setMyMemberId(json.memberId);
        await refreshIdentity();
        setShowGate(false);
        setGateStep('email');
        setGateCode('');
        return;
      }
      if (res.ok && json.registered === false) {
        setGateStep('new');
        setGateCode('');
        return;
      }
      setGateError(res.status === 429 ? t.gate.error.tooMany : t.gate.error.code);
    } catch {
      setGateError(t.gate.error.network);
    } finally {
      setGateBusy(false);
      gateSubmittingRef.current = false;
    }
  }

  /** 新用户选择轻登记：邮箱已在上一步验证，这里只补称呼并创建薄节点。 */
  async function finishLightJoin() {
    if (!gateName.trim() || gateBusy || gateSubmittingRef.current) return;
    gateSubmittingRef.current = true;
    setGateBusy(true);
    setGateError('');
    try {
      const res = await fetch('/api/join/light', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: gateName.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401 && json.error === 'email-verification-required') {
        setGateStep('email');
        setGateError(t.gate.error.verificationExpired);
        return;
      }
      if (!res.ok || !json.memberId) throw new Error('join-failed');
      setLoggedIn(true);
      setMyMemberId(json.memberId);
      await refreshIdentity();
      setShowGate(false);
      setGateStep('email');
      setGateName('');
    } catch {
      setGateError(t.gate.error.join);
    } finally {
      setGateBusy(false);
      gateSubmittingRef.current = false;
    }
  }

  /** 完整注册复用刚刚验证过的邮箱，首页向导不会再发第二封验证码。 */
  function continueToFullJoin() {
    try {
      sessionStorage.setItem('nf_verified_join_email', gateEmail.trim());
      /**
       * 留个记号：这个人是从对话里被拦下来才去注册的，填完那七步之后
       * 得让他回得来。对话本身还在浏览器里，回来是原样的——没有这个记号，
       * 他就停在注册成功那一屏，得自己想起来该怎么走回去。
       *
       * 只留一个记号、不留 URL：跳哪儿由这边的代码决定，
       * 免得 sessionStorage 被改成一个任意地址当跳板。
       */
      sessionStorage.setItem('nf_join_return', 'phil-coach');
    } catch {
      /* 无痕模式下仍可手动在注册表里填同一邮箱 */
    }
    leavingOnPurposeRef.current = true;
    window.location.href = '/#join';
  }

  /** 通过开通后，续上被拦下的动作 */
  async function resumePending() {
    if (pendingRetry && session && path && !sendingRef.current) {
      setPendingRetry(false);
      setLoading(true);
      sendingRef.current = true;
      const gen = genRef.current;
      try {
        const r = await sendThread(session.thread, path.id, retryVoiceContextRef.current, gen);
        if (r === 'ok') {
          retryVoiceContextRef.current = null;
        } else if (r === 'gate') {
          /**
           * 重发又撞上闸门：必须把浮层弹回来，不能只把 pendingRetry 置回去。
           *
           * 只置 pendingRetry 的话，「已登录 + 待重发 + 浮层关着」正好又凑齐
           * 下面那个 effect 的条件，它再发、再撞、再置——静默打成死循环，
           * 界面上什么都看不见。弹回浮层同时也是实话：这一步确实还没过。
           */
          setPendingRetry(true);
          setShowGate(true);
        }
      } catch {
        if (gen === genRef.current) setError(t.error.resend);
      } finally {
        if (gen === genRef.current) {
          setLoading(false);
          sendingRef.current = false;
        }
      }
    }
  }

  useEffect(() => {
    if (!loggedIn || !pendingRetry || showGate || loading) return;
    void resumePending();
    // resumePending 使用当前这次渲染的会话；依赖状态变化就是重试的唯一触发点。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loggedIn, pendingRetry, showGate, loading]);


  async function copyThread() {
    if (!session) return;
    const text = session.thread
      .map(item =>
        item.kind === 'coach'
          ? `${t.copyPrefix.coach}${item.text}`
          : `${t.copyPrefix.me}${formatTurnTextForArchive(
              item.text,
              item.images?.length ?? 0,
              locale,
              item.docs?.map(d => d.name) ?? [],
            )}`,
      )
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      /* 剪贴板不可用时忽略 */
    }
  }

  /**
   * 闸门浮层：悬浮在对话之上，对话记录保持可见可回看，可点 × 关掉。
   *
   * 已注册用户在浮层内完成验证码登录；新用户验证后可轻登记继续，
   * 也可去首页完整注册。当前对话会保留在 sessionStorage 中。
   */
  // coach 说过几句（含开场白）——决定那句邀请出不出
  const coachTurns = session ? session.thread.filter(item => item.kind === 'coach').length : 0;

  const gateOverlay = showGate ? (
    <div className="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-pc-ink/40 p-4 backdrop-blur-[3px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="phil-coach-gate-title"
        className="relative w-full max-w-[560px] rounded-2xl border border-pc-ink/10 bg-pc-paper p-8 text-pc-ink shadow-[0_24px_80px_rgba(29,27,31,0.22)] max-md:p-6"
      >
        <button
          onClick={dismissGate}
          type="button"
          aria-label={t.gate.close}
          className="absolute right-2 top-1.5 grid h-11 w-11 place-items-center text-2xl leading-none text-pc-ink-3 transition-colors hover:text-pc-ink"
        >
          ×
        </button>

        <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.2em] text-pc-plum">
          {gateKind === 'trial' ? t.gate.trial.eyebrow : gateKind === 'profile' ? t.gate.profile.eyebrow : t.gate.eyebrow}
        </div>
        <h3 id="phil-coach-gate-title" className="text-xl font-medium">
          {gateKind === 'trial'
            ? t.gate.trial.title
            : gateKind === 'profile'
            ? t.gate.profile.title
            : gateStep === 'name'
              ? t.gate.nameTitle
              : gateStep === 'new'
                ? t.gate.newTitle
              : t.gate.title}
        </h3>

        {gateKind === 'trial' ? (
          <>
            <p className="mt-3 text-[14px] leading-[1.95] text-pc-ink-2">
              {access ? t.gate.trial.body(t.access.formatDay(access.freeUntil)) : t.gate.trial.bodyNoDate}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              {access?.renewalPending || renewState === 'sent' ? (
                <p role="status" aria-live="polite" className="m-0 text-[14px] leading-[1.9] text-pc-plum">
                  {renewState === 'sent' ? t.gate.trial.sent : t.gate.trial.pending}
                </p>
              ) : (
                <>
                  <button
                    onClick={requestRenewal}
                    disabled={renewState === 'sending'}
                    type="button"
                    className="rounded-full bg-pc-ink px-6 py-2.5 text-[14px] font-medium text-pc-ivory transition-opacity disabled:opacity-40"
                  >
                    {renewState === 'sending' ? t.gate.trial.sending : t.gate.trial.cta}
                  </button>
                  {renewState === 'failed' && (
                    <span role="status" aria-live="polite" className="text-[13px] text-pc-brick">{t.gate.trial.failed}</span>
                  )}
                </>
              )}
            </div>
            <p className="mt-5 text-[12px] leading-relaxed text-pc-ink-3">{t.gate.trial.note}</p>
          </>
        ) : gateKind === 'profile' ? (
          <>
            <p className="mt-3 text-[14px] leading-[1.95] text-pc-ink-2">{t.gate.profile.body}</p>
            <div className="mt-6">
              {/* 引到本人节点页的编辑器，不是重新走注册——那条路会撞 email-taken */}
              <Link
                href={myMemberId ? `/creators/${myMemberId}` : '/login'}
                className="inline-block rounded-full bg-pc-ink px-6 py-2.5 text-[14px] font-medium text-pc-ivory no-underline"
              >
                {t.gate.profile.cta}
              </Link>
            </div>
            <p className="mt-5 text-[12px] leading-relaxed text-pc-ink-3">{t.gate.profile.note}</p>
          </>
        ) : gateStep === 'email' ? (
          <>
            <p className="mt-3 text-[14px] leading-[1.95] text-pc-ink-2">{t.gate.body}</p>
            <div className="mt-6">
              <input
                value={gateEmail}
                onChange={e => setGateEmail(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') void sendGateCode();
                }}
                type="email"
                autoComplete="email"
                autoFocus
                aria-label={t.gate.emailPlaceholder}
                maxLength={120}
                placeholder={t.gate.emailPlaceholder}
                className="w-full rounded-xl border border-pc-line bg-white px-4 py-3 text-[16px] text-pc-ink placeholder:text-pc-ink-3 focus:border-pc-plum focus:outline-none"
              />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <button
                onClick={sendGateCode}
                disabled={!gateEmail.trim() || gateBusy}
                type="button"
                className="rounded-full bg-pc-ink px-6 py-2.5 text-[14px] font-medium text-pc-ivory transition-opacity disabled:opacity-40"
              >
                {gateBusy ? t.gate.sending : t.gate.cta}
              </button>
              {gateError && <span role="status" aria-live="polite" className="text-[13px] text-pc-brick">{gateError}</span>}
            </div>
            <p className="mt-5 text-[12px] leading-relaxed text-pc-ink-3">{t.gate.privacy}</p>
          </>
        ) : gateStep === 'code' ? (
          <>
            <p className="mt-3 text-[14px] leading-[1.95] text-pc-ink-2">
              {t.gate.codeSentTo(gateEmail.trim())}
              <br />
              <span className="text-pc-ink-3">{t.gate.codeHint}</span>
            </p>
            <input
              value={gateCode}
              onChange={e => setGateCode(e.target.value.replace(/[^\d\s]/g, '').slice(0, 8))}
              onKeyDown={e => {
                if (e.key === 'Enter') void verifyGateCode();
              }}
              // 手机上弹数字键盘；one-time-code 让系统能从邮件通知里一键填充，
              // 人不用切出去再回来——切出去这个标签页就可能被系统回收
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label={t.gate.codePlaceholder}
              maxLength={8}
              autoFocus
              placeholder={t.gate.codePlaceholder}
              className="mt-5 w-full rounded-xl border border-pc-line bg-white px-4 py-3 text-center font-mono text-[20px] tracking-[0.4em] text-pc-ink placeholder:tracking-normal placeholder:font-sans placeholder:text-[16px] placeholder:text-pc-ink-3 focus:border-pc-plum focus:outline-none"
            />
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <button
                onClick={verifyGateCode}
                disabled={gateCode.replace(/\s+/g, '').length !== 6 || gateBusy}
                type="button"
                className="rounded-full bg-pc-ink px-6 py-2.5 text-[14px] font-medium text-pc-ivory transition-opacity disabled:opacity-40"
              >
                {gateBusy ? t.gate.verifying : t.gate.codeCta}
              </button>
              {gateError && <span role="status" aria-live="polite" className="text-[13px] text-pc-brick">{gateError}</span>}
            </div>
            <div className="mt-5 flex items-center justify-between text-[12px] text-pc-ink-3">
              <button
                onClick={() => {
                  setGateStep('email');
                  setGateCode('');
                  setGateError('');
                  /**
                   * 冷却也要清。服务端那 60 秒按邮箱算，换个邮箱不受它管；
                   * 留着的话回到第一步，「发送验证码」看着能点（那颗按钮的
                   * disabled 里没有 cooldown），而 sendGateCode 一进门就
                   * cooldown > 0 直接 return——按下去什么都不发生，也没有提示。
                   */
                  setGateCooldown(0);
                }}
                type="button"
                className="underline-offset-4 transition-colors hover:text-pc-ink hover:underline"
              >
                {t.gate.changeEmail}
              </button>
              <button
                onClick={sendGateCode}
                disabled={gateCooldown > 0 || gateBusy}
                type="button"
                className="underline-offset-4 transition-colors hover:text-pc-ink hover:underline disabled:no-underline disabled:hover:text-pc-ink-3"
              >
                {gateCooldown > 0 ? t.gate.resendIn(gateCooldown) : t.gate.resend}
              </button>
            </div>
          </>
        ) : gateStep === 'new' ? (
          /**
           * 只做选择，不问称呼。称呼框原来摆在两颗按钮之上，可它只属于
           * 「轻登记」那条路——要走完整注册的人根本用不着填，而主按钮
           * 在填之前是灰的，整屏读起来像「得先取个名字才能往下」。
           */
          <>
            <p className="mt-3 text-[14px] leading-[1.95] text-pc-ink-2">{t.gate.newBody}</p>
            {/**
              * 两颗按钮原来是并排的，各配一行说明之后必须改成上下摞——
              * 并排的话说明只能挤在按钮下方半个格子里，两行还会互相串行。
              * 摞起来之后每条路是一个完整的小块：先是那颗按钮，紧跟着它是什么。
              */}
            <div className="mt-5 space-y-4">
              <div>
                <button
                  onClick={() => setGateStep('name')}
                  type="button"
                  className="rounded-full bg-pc-ink px-6 py-2.5 text-[14px] font-medium text-pc-ivory transition-opacity"
                >
                  {t.gate.lightJoin}
                </button>
                <p className="mt-2 text-[12.5px] leading-relaxed text-pc-ink-3">{t.gate.lightDesc}</p>
              </div>
              <div>
                <button
                  onClick={continueToFullJoin}
                  type="button"
                  className="rounded-full border border-pc-ink/25 px-6 py-2.5 text-[14px] font-medium text-pc-ink transition-colors hover:border-pc-ink/50"
                >
                  {t.gate.fullJoin}
                </button>
                <p className="mt-2 text-[12.5px] leading-relaxed text-pc-ink-3">{t.gate.fullDesc}</p>
              </div>
            </div>
            <p className="mt-5 text-[12px] leading-relaxed text-pc-ink-3">{t.gate.newPrivacy}</p>
          </>
        ) : (
          <>
            {/* 不放 placeholder：标题就在框子正上方，同一句话说两遍。
                aria-label 留着——读屏逐个控件念，读到输入框时标题已经过去了。 */}
            <input
              ref={gateNameRef}
              value={gateName}
              onChange={e => setGateName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') void finishLightJoin();
              }}
              maxLength={60}
              aria-label={t.gate.nameTitle}
              className="mt-5 w-full rounded-xl border border-pc-line bg-white px-4 py-3 text-[16px] text-pc-ink placeholder:text-pc-ink-3 focus:border-pc-plum focus:outline-none"
            />
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                onClick={finishLightJoin}
                disabled={!gateName.trim() || gateBusy}
                type="button"
                className="rounded-full bg-pc-ink px-6 py-2.5 text-[14px] font-medium text-pc-ivory transition-opacity disabled:opacity-40"
              >
                {gateBusy ? t.gate.joining : t.gate.lightJoin}
              </button>
              <button
                onClick={() => {
                  setGateStep('new');
                  setGateError('');
                }}
                disabled={gateBusy}
                type="button"
                className="text-[12px] text-pc-ink-3 underline-offset-4 transition-colors hover:text-pc-ink hover:underline disabled:hover:text-pc-ink-3"
              >
                {t.gate.newBack}
              </button>
              {gateError && <span role="status" aria-live="polite" className="text-[13px] text-pc-brick">{gateError}</span>}
            </div>
            <p className="mt-5 text-[12px] leading-relaxed text-pc-ink-3">{t.gate.newPrivacy}</p>
          </>
        )}
      </div>
    </div>
  ) : null;

  const busyVoice = liveVoice.listening || voiceIn.requesting || voiceIn.recording || voiceIn.transcribing;
  const attachmentPreparing = imagePreparing || docPreparing;
  const totalDraftAttachments = draftImages.length + draftDocs.length;
  const allAttachmentSlotsFull =
    draftImages.length >= MAX_IMAGES_PER_MESSAGE && draftDocs.length >= MAX_DOCS_PER_MESSAGE;
  /** 发不了的时候：正在回应 / 正在处理图片或文档 / 正在录音 / 没字也没附件 / 还没开口而身份还没确认完 */
  const sendDisabled =
    loading ||
    attachmentPreparing ||
    busyVoice ||
    (!draft.trim() && totalDraftAttachments === 0) ||
    (!session && !conversationReady);
  const pathLabel = session && session.pathId !== OPEN_PATH_ID
    ? t.paths[session.pathId as PathId]?.label ?? ''
    : '';
  const selectedPath = selectedPathId ? t.paths[selectedPathId as PathId] : null;
  const hasPersonalContext = loggedIn && (profileKnown || savedMemories.length > 0);
  const currentPromptDeck: PhilPromptCard[] = useMemo(() => {
    if (!promptDeckKind) return [];
    if (promptDeckKind === 'personal') return personalCards;
    return getClassicPromptDeck(promptDeckKind, locale);
  }, [promptDeckKind, personalCards, locale]);
  const safeCardIndex = currentPromptDeck.length > 0 ? cardIndex % currentPromptDeck.length : 0;
  const visiblePromptCard = currentPromptDeck[safeCardIndex] ?? null;
  const pendingTodoCount = useMemo(
    () =>
      savedMemories.filter(m => {
        const parsed = parseMemoryTakeaway(m.takeaway);
        return Boolean(parsed.todo && !parsed.todoDone);
      }).length,
    [savedMemories],
  );
  const isVisibleCardActive = Boolean(
    visiblePromptCard && activePromptCard && activePromptCard.question === visiblePromptCard.question,
  );
  const lastKeptParsed = lastKeptMemory ? parseMemoryTakeaway(lastKeptMemory.takeaway) : null;

  function applyPromptCardAsOpening(card: PhilPromptCard) {
    setActivePromptCard(card);
    if (card.pathId !== 'open') setSelectedPathId(card.pathId);
    if (window.matchMedia('(pointer: fine)').matches) {
      textareaRef.current?.focus({ preventScroll: true });
    }
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // 书名：中文竖排，像书封；英文横排（竖排的拉丁字母读不了）。
  // 宽屏上竖排的书名挂在对话那一栏的左边，不占那一栏的高度
  const title = en ? (
    <h1 className="m-0 mb-3 font-book text-[30px] font-normal leading-[1.2] text-pc-ink lg:mb-4 lg:text-[40px]">
      {pt.title}
    </h1>
  ) : (
    <div className="flex shrink-0 items-start gap-2 lg:absolute lg:right-[calc(100%+64px)] lg:top-0 lg:gap-3">
      <h1 className="m-0 font-book text-[26px] font-medium leading-[1.2] tracking-[0.2em] text-pc-ink [writing-mode:vertical-rl] lg:text-[40px] lg:tracking-[0.24em]">
        {pt.title}
      </h1>
      <span className="self-end font-sans text-[11px] tracking-[0.18em] text-pc-ink-2 [writing-mode:vertical-rl] lg:text-[12px]">
        {pt.byline}
      </span>
    </div>
  );

  const toolbarBtn = 'grid shrink-0 place-items-center transition-colors disabled:opacity-40';

  const imageLightbox = previewImage ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.image.previewClose}
      onClick={() => setPreviewImage(null)}
      className="fixed inset-0 z-[220] flex items-center justify-center bg-pc-ink/80 p-4 backdrop-blur-sm"
    >
      <button
        type="button"
        autoFocus
        onClick={() => setPreviewImage(null)}
        aria-label={t.image.previewClose}
        className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full bg-pc-paper/90 text-pc-ink shadow-md transition-colors hover:bg-white"
      >
        <CloseIcon />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={previewImage}
        alt=""
        onClick={e => e.stopPropagation()}
        className="max-h-[88vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
      />
    </div>
  ) : null;

  const docPreviewModal = previewDoc ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pc-doc-preview-title"
      onClick={() => setPreviewDoc(null)}
      className="fixed inset-0 z-[220] flex items-center justify-center bg-pc-ink/60 p-4 backdrop-blur-[3px]"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="relative flex max-h-[85vh] w-full max-w-[640px] flex-col rounded-2xl border border-pc-ink/10 bg-pc-paper p-6 text-pc-ink shadow-[0_24px_80px_rgba(29,27,31,0.25)] max-sm:p-4"
      >
        <div className="flex items-start justify-between gap-3 pr-9">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-pc-veil px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-pc-plum">
                {previewDoc.kind}
              </span>
              <span className="text-[12px] text-pc-ink-3">
                {t.doc.charCount(previewDoc.charCount)}
              </span>
              {previewDoc.truncated && (
                <span className="rounded bg-pc-brick-bg px-1.5 py-0.5 text-[10.5px] font-medium text-pc-brick">
                  {t.doc.truncatedTag}
                </span>
              )}
            </div>
            <h3
              id="pc-doc-preview-title"
              className="m-0 mt-1.5 truncate text-[16px] font-medium text-pc-ink"
              title={previewDoc.name}
            >
              {previewDoc.name}
            </h3>
            <p className="m-0 mt-1 text-[12px] leading-relaxed text-pc-ink-3">
              {previewDoc.truncated
                ? t.doc.previewTruncatedHint(previewDoc.charCount)
                : t.doc.previewHint}
            </p>
          </div>
          <button
            type="button"
            autoFocus
            onClick={() => setPreviewDoc(null)}
            aria-label={t.doc.previewClose}
            className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full text-pc-ink-3 transition-colors hover:bg-pc-ink/5 hover:text-pc-ink"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto rounded-xl border border-pc-line/80 bg-white/85 p-4 text-[14px] leading-[1.85] text-pc-ink whitespace-pre-wrap [overflow-wrap:anywhere]">
          {previewDoc.text}
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className="relative">
      {gateOverlay}
      {imageLightbox}
      {docPreviewModal}
      <VoiceDebugPanel />

      {/* 开口之后：这是哪一种对话、不会被保存；右边随时可以重新开始 */}
      {session && (
        <div className="mb-5 flex items-center justify-between gap-4 text-[12.5px]">
          <p className="m-0 min-w-0 text-pc-ink-2">
            {pathLabel && <span className="mr-2 font-medium text-pc-plum">{pathLabel}</span>}
            {t.ephemeral}
          </p>
          <button
            onClick={restart}
            type="button"
            className="inline-flex min-h-9 shrink-0 items-center rounded-full border border-pc-ink/15 px-3.5 text-pc-ink-2 transition-colors hover:border-pc-ink/35 hover:text-pc-ink"
          >
            {t.restart}
          </button>
        </div>
      )}

      {/* 书名 + 那一句问话（开场白 / 选中的问题卡）。手机上两样并排，问话贴着书名的下沿 */}
      <div className={en ? '' : 'flex items-end gap-5 lg:block'}>
        {title}
        <div className="min-w-0">
          <p
            id="pc-question"
            className="m-0 min-w-0 font-book text-[20px] leading-[1.6] text-pc-ink lg:text-[28px] lg:leading-[1.5]"
          >
            {heading}
          </p>
          {!session && activePromptCard && (
            <button
              type="button"
              onClick={() => setActivePromptCard(null)}
              className="mt-2 inline-flex items-center text-[12px] text-pc-ink-3 underline decoration-pc-ink/20 underline-offset-4 transition-colors hover:text-pc-ink"
            >
              {t.prompts.resetOpening}
            </button>
          )}
        </div>
      </div>

      {/* 对话记录。phil-coach 的话不加气泡，像书里的字；自己的话放在淡紫的气泡里 */}
      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-busy={loading}
        className="flex flex-col gap-6 [&:not(:empty)]:mt-8 [&>*]:scroll-mt-[96px]"
      >
        {logItems.map((item, i) =>
          item.kind === 'coach' ? (
            <div key={i} className="max-w-[92%] self-start whitespace-pre-line text-[16.5px] leading-[1.95] text-pc-ink [overflow-wrap:anywhere]">
              <span className="sr-only">phil-coach：</span>
              {item.text}
            </div>
          ) : (
            <div key={i} className="flex max-w-[82%] flex-col items-end gap-2 self-end">
              <span className="sr-only">{t.me}：</span>
              {item.images && item.images.length > 0 && (
                <div
                  className={`flex flex-wrap justify-end gap-2 ${
                    item.images.length === 1
                      ? 'max-w-[240px]'
                      : item.images.length === 4
                        ? 'max-w-[212px]'
                        : 'max-w-[320px]'
                  }`}
                >
                  {item.images.map((url, imgIdx) => (
                    <button
                      key={imgIdx}
                      type="button"
                      onClick={() => setPreviewImage(url)}
                      className="overflow-hidden rounded-2xl border border-pc-line/80 bg-pc-paper shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pc-plum"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={url}
                        alt={t.image.sentAlt(imgIdx + 1)}
                        className={item.images!.length === 1 ? 'max-h-[220px] max-w-[240px] object-cover' : 'h-24 w-24 object-cover'}
                      />
                    </button>
                  ))}
                </div>
              )}
              {item.docs && item.docs.length > 0 && (
                <div className="flex flex-wrap justify-end gap-2">
                  {item.docs.map((doc, docIdx) => (
                    <button
                      key={docIdx}
                      type="button"
                      onClick={() => setPreviewDoc(doc)}
                      aria-label={t.doc.previewOpenLabel(doc.name)}
                      className="flex max-w-[260px] items-center gap-2.5 rounded-2xl border border-pc-line/85 bg-pc-paper px-3.5 py-2.5 text-left shadow-sm transition-colors hover:border-pc-plum/50 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pc-plum"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-pc-veil text-pc-plum">
                        <DocIcon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-pc-ink">
                          {doc.name}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-pc-ink-3">
                          <span className="uppercase">{doc.kind}</span>
                          <span>·</span>
                          <span>{t.doc.charCount(doc.charCount)}</span>
                          {doc.truncated && (
                            <>
                              <span>·</span>
                              <span className="text-pc-plum">{t.doc.truncatedTag}</span>
                            </>
                          )}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {item.text && (
                <div className="whitespace-pre-wrap rounded-[20px] rounded-br-md bg-pc-veil px-4 py-2.5 text-[16px] leading-[1.8] text-pc-ink [overflow-wrap:anywhere]">
                  {item.text}
                </div>
              )}
            </div>
          ),
        )}
        {/* 语音直达：转写还没回来时先把气泡放上屏——等待发生在对话里，而不是输入框里 */}
        {voiceIn.transcribing && voiceMode === 'direct' && (
          <div className="flex max-w-[82%] items-start gap-2 self-end whitespace-pre-wrap rounded-[20px] rounded-br-md bg-pc-veil px-4 py-2.5 text-[16px] leading-[1.8] text-pc-ink-2 [overflow-wrap:anywhere]">
            <span aria-hidden="true" className="mt-[0.7em] h-1.5 w-1.5 shrink-0 rounded-full bg-pc-plum motion-safe:animate-pulse" />
            <span className="min-w-0">{liveCaption || t.transcribing}</span>
          </div>
        )}
        {/*
          流式回复：字逐段长出来，写完才进对话记录（样式和对话里的回复一样，接过去时不跳）。
          对读屏隐藏：它在 role=log 里，每个 delta 都改它的文字，读屏会一段段念碎片，
          写进对话记录时又从头念一遍。藏起来以后只在写进记录那一刻念一次，和旧链路一样。
        */}
        {streamingText && (
          <div
            aria-hidden="true"
            className="max-w-[92%] self-start whitespace-pre-line text-[16.5px] leading-[1.95] text-pc-ink [overflow-wrap:anywhere]"
          >
            <span className="sr-only">phil-coach：</span>
            {streamingText}
          </div>
        )}
        {loading && !streamingText && (
          <div className="flex items-center gap-2 self-start text-[15px] leading-[1.9] text-pc-ink-2">
            <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-pc-plum motion-safe:animate-pulse" />
            {t.thinking}
          </div>
        )}
      </div>

      {/* 提示：发送失败、图片提示、麦克风、自动播放 */}
      {(error || imageNotice || voiceIn.error || voiceInputNotice || voiceOut.error || voiceOut.playbackBlocked) && (
        <div className="mt-6 space-y-2">
          {error && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-pc-brick/25 bg-pc-brick-bg px-4 py-3 text-[13.5px] text-pc-brick">
              <span className="min-w-0 flex-1">{error}</span>
              {session?.thread[session.thread.length - 1]?.kind === 'me' && !loading && (
                <button
                  type="button"
                  onClick={() => void retryLastTurn()}
                  className="shrink-0 rounded-full border border-pc-brick/35 bg-white/80 px-3 py-1 text-[12.5px] font-medium text-pc-brick transition-colors hover:bg-white"
                >
                  {t.error.retryCta}
                </button>
              )}
            </div>
          )}
          {imageNotice && (
            <div role="status" className="text-[13px] text-pc-ink-2">{imageNotice}</div>
          )}
          {voiceIn.error && (
            <div role="alert" className="text-[13px] text-pc-brick">
              {voiceIn.error}
              {/* 一路静音多半是虚拟声卡（Cast、Krisp、Loopback…）抢了默认输入。
                  与其让人去浏览器设置里翻，不如就地把设备列出来点一下。 */}
              {voiceIn.inputDevices.length > 0 && (
                <span className="mt-2 flex flex-wrap gap-1.5">
                  {voiceIn.inputDevices.map(device => (
                    <button
                      key={device.id}
                      type="button"
                      onClick={() => voiceIn.chooseInputDevice(device.id)}
                      className="rounded-full border border-pc-line px-2.5 py-1 text-[12px] text-pc-plum transition-colors hover:bg-pc-veil"
                    >
                      {device.label}
                    </button>
                  ))}
                </span>
              )}
            </div>
          )}
          {voiceInputNotice && (
            <div role="status" className="text-[13px] text-pc-ink-2">{voiceInputNotice}</div>
          )}
          {voiceOut.error && (
            <div role="alert" className="text-[13px] text-pc-brick">{voiceOut.error}</div>
          )}
          {voiceOut.playbackBlocked && (
            <div role="status" className="flex flex-wrap items-center gap-2 text-[13px] text-pc-ink-2">
              {t.voice.autoplayBlocked}
              <button
                onClick={voiceOut.resume}
                type="button"
                className="rounded-full border border-pc-line px-2.5 py-1 text-pc-plum transition-colors hover:bg-pc-veil"
              >
                {t.voice.autoplayCta}
              </button>
            </div>
          )}
        </div>
      )}

      {/* 输入框：进来就在这里，不用往下翻 */}
      <div
        ref={composerRef}
        onDragOver={e => {
          if (loading || voicePanel || dictating) return;
          if (!Array.from(e.dataTransfer?.types ?? []).includes('Files')) return;
          e.preventDefault();
          if (!dragOver) setDragOver(true);
        }}
        onDragLeave={e => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setDragOver(false);
        }}
        onDrop={handleComposerDrop}
        className={`relative mt-6 scroll-mb-6 rounded-[22px] border shadow-[0_10px_36px_rgba(60,52,90,0.10)] transition-colors lg:mt-7 ${
          voicePanel || dictating
            ? 'border-pc-plum bg-[#f1eef6]'
            : dragOver
              ? 'border-pc-plum bg-[#f5f2fa] ring-2 ring-pc-plum/25'
              : 'border-pc-line bg-pc-paper focus-within:border-pc-plum focus-within:ring-2 focus-within:ring-pc-plum/20'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={e => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (files.length > 0) void addImages(files);
          }}
        />
        <input
          ref={docInputRef}
          type="file"
          accept={DOC_INPUT_ACCEPT}
          multiple
          className="hidden"
          onChange={e => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (files.length > 0) routeIncomingFiles(files);
          }}
        />
        {dragOver && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-[22px] bg-[#f5f2fa]/90 px-4 text-center text-[14px] font-medium text-pc-plum">
            {t.attach.dropHint}
          </div>
        )}
        {voicePanel ? (
          /* 录音态：一整块都能点，再点一次就结束——手指不用去瞄小按钮 */
          <div className="relative">
            {!voiceIn.transcribing && (
              <button
                onClick={cancelVoice}
                type="button"
                aria-label={t.voice.cancelRecording}
                title={t.voice.cancel}
                className="absolute right-2 top-2 z-10 grid h-11 w-11 place-items-center rounded-full text-pc-ink-3 transition-colors hover:bg-pc-ink/5 hover:text-pc-ink"
              >
                <CloseIcon />
              </button>
            )}
            <button
              onClick={finishVoice}
              disabled={!voiceIn.recording}
              type="button"
              aria-label={voiceIn.recording ? t.voice.speakStop : t.voice.speakPreparing}
              className="flex w-full flex-col items-center gap-5 px-4 py-9 disabled:cursor-default"
            >
              <span
                className={`relative grid h-24 w-24 place-items-center rounded-full bg-pc-plum ${
                  voiceIn.transcribing ? 'motion-safe:animate-pulse' : ''
                }`}
              >
                {voiceIn.recording && (
                  <span className="absolute inset-0 rounded-full bg-pc-plum/20 motion-safe:animate-ping" />
                )}
                <span className="relative">
                  <WaveBars
                    level={voiceIn.level}
                    active={voiceIn.recording}
                    maxHeight={40}
                    barWidth={5}
                    barClassName="bg-pc-paper/90"
                  />
                </span>
              </span>
              <span className="text-center">
                <span className="block text-[16px] text-pc-ink">
                  {voiceIn.requesting
                    ? t.voice.opening
                    : t.voice.listening(formatSeconds(voiceIn.elapsed))}
                </span>
                {voiceIn.recording && (
                  <span className="mt-1.5 block text-[12.5px] text-pc-ink-2">
                    {t.voice.speakHint}
                  </span>
                )}
                {voiceIn.recording && liveCaption && (
                  <span className="mx-auto mt-3 line-clamp-2 block max-w-[480px] px-2 text-[14px] leading-[1.8] text-pc-ink-2">
                    {liveCaption}
                  </span>
                )}
              </span>
            </button>
          </div>
        ) : (
          <>
            {(totalDraftAttachments > 0 || attachmentPreparing) && (
              <div className="flex flex-wrap items-center gap-2 px-4 pt-3.5 lg:px-5">
                {draftImages.map((url, idx) => (
                  <div key={`img-${idx}`} className="relative h-16 w-16 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewImage(url)}
                      className="block h-full w-full overflow-hidden rounded-xl border border-pc-line bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pc-plum"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt={t.image.sentAlt(idx + 1)} className="h-full w-full object-cover" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeDraftImage(idx)}
                      disabled={loading}
                      aria-label={t.image.removeLabel}
                      title={t.image.removeLabel}
                      className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-pc-ink text-[13px] leading-none text-pc-ivory shadow-sm transition-opacity hover:opacity-85 disabled:opacity-40"
                    >
                      ×
                    </button>
                  </div>
                ))}
                {draftDocs.map((doc, idx) => (
                  <div key={`doc-${idx}`} className="relative h-16 max-w-[228px] shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(doc)}
                      aria-label={t.doc.previewOpenLabel(doc.name)}
                      className="flex h-full w-full items-center gap-2.5 rounded-xl border border-pc-line bg-white/95 px-3 text-left transition-colors hover:border-pc-plum/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pc-plum"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-pc-veil text-pc-plum">
                        <DocIcon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-pc-ink">
                          {doc.name}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1 text-[11px] text-pc-ink-3">
                          <span className="uppercase">{doc.kind}</span>
                          <span>·</span>
                          <span>{t.doc.charCount(doc.charCount)}</span>
                          {doc.truncated && (
                            <>
                              <span>·</span>
                              <span className="text-pc-plum">{t.doc.truncatedTag}</span>
                            </>
                          )}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeDraftDoc(idx)}
                      disabled={loading}
                      aria-label={t.doc.removeLabel}
                      title={t.doc.removeLabel}
                      className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-pc-ink text-[13px] leading-none text-pc-ivory shadow-sm transition-opacity hover:opacity-85 disabled:opacity-40"
                    >
                      ×
                    </button>
                  </div>
                ))}
                {imagePreparing && (
                  <div
                    role="status"
                    className="flex h-16 items-center rounded-xl border border-dashed border-pc-line px-3 text-[12px] text-pc-ink-2"
                  >
                    {t.image.preparing}
                  </div>
                )}
                {docPreparing && (
                  <div
                    role="status"
                    className="flex h-16 items-center rounded-xl border border-dashed border-pc-line px-3 text-[12px] text-pc-ink-2"
                  >
                    {t.doc.preparing}
                  </div>
                )}
              </div>
            )}
            <textarea
              ref={textareaRef}
              value={displayedDraft}
              onChange={e => {
                draftRef.current = e.target.value;
                setDraft(e.target.value);
                setVoiceInputNotice('');
                pendingVoiceContextRef.current = null;
              }}
              onPaste={handlePasteFiles}
              onKeyDown={e => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) void submit();
              }}
              disabled={loading}
              readOnly={dictating}
              rows={3}
              maxLength={1200}
              aria-labelledby={session ? undefined : 'pc-question'}
              aria-label={session ? t.replyLabel : undefined}
              placeholder={
                dictating
                  ? t.voice.dictatingPlaceholder
                  : !session && activePromptCard?.subHint
                    ? activePromptCard.subHint
                    : t.voice.draftPlaceholder
              }
              className={`block w-full resize-none rounded-[22px] border-0 bg-transparent px-4 pb-1 text-[16px] leading-[1.65] text-pc-ink placeholder:text-pc-ink-3 focus:outline-none disabled:opacity-60 lg:px-5 lg:text-[17px] ${
                totalDraftAttachments > 0 || attachmentPreparing ? 'pt-2' : 'pt-3.5'
              }`}
            />
            {dictating ? (
              /* 听写中：按钮行原地变一条紧凑控制条——输入框不让位，字在上面实时出现 */
              <div className="flex min-h-12 items-center gap-3 px-3 pb-3">
                {!voiceIn.transcribing && (
                  <button
                    onClick={cancelVoice}
                    type="button"
                    aria-label={t.voice.dictateCancel}
                    title={t.voice.cancel}
                    className={`${toolbarBtn} h-11 w-11 rounded-full text-pc-ink-3 hover:bg-pc-ink/5 hover:text-pc-ink`}
                  >
                    <CloseIcon />
                  </button>
                )}
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <WaveBars level={voiceIn.level} active={voiceIn.recording} maxHeight={20} barClassName="bg-pc-plum/80" />
                  <span className="truncate text-[13px] text-pc-plum">
                    {voiceIn.transcribing
                      ? t.voice.converting
                      : voiceIn.requesting
                        ? t.voice.opening
                        : t.voice.listening(formatSeconds(voiceIn.elapsed))}
                  </span>
                </div>
                <button
                  /* 还没录起来时它是「退出」——否则一旦卡在开麦克风这一步就出不来了 */
                  onClick={voiceIn.recording ? finishVoice : cancelVoice}
                  disabled={voiceIn.transcribing}
                  type="button"
                  aria-label={voiceIn.recording ? t.voice.dictateDone : t.voice.dictateExit}
                  title={voiceIn.recording ? t.voice.done : t.voice.exit}
                  className={`${toolbarBtn} h-11 w-11 rounded-full bg-pc-ink text-pc-ivory`}
                >
                  <span aria-hidden="true" className="block h-3.5 w-3.5 rounded-[3px] bg-current" />
                </button>
              </div>
            ) : (
              /* min-h-12 先把按钮那一行的高度留出来：语音按钮要等浏览器确认支持才出现，不留会跳一下 */
              <div className="flex min-h-12 items-center justify-between gap-2 px-3 pb-3">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {/* 语音回复开关；手机上只留图标 */}
                  <button
                    onClick={() => voiceOut.setEnabled(!voiceOut.enabled)}
                    aria-pressed={voiceOut.enabled}
                    type="button"
                    title={voiceOut.enabled ? t.voice.readOn : t.voice.readOff}
                    className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-[12.5px] transition-colors ${
                      voiceOut.enabled
                        ? 'border-pc-plum bg-pc-veil text-pc-plum'
                        : 'border-pc-ink/15 text-pc-ink-2 hover:text-pc-ink'
                    }`}
                  >
                    <SpeakerIcon waves={voiceOut.enabled} />
                    <span className="max-sm:sr-only">
                      {voiceOut.enabled
                        ? voiceOut.loading
                          ? t.voice.readPreparing
                          : t.voice.readStateOn
                        : t.voice.readStateOff}
                    </span>
                  </button>
                  {/* ＋ 附件入口：弹出「添加图片（最多 6 张）/ 添加文档（.docx / .md / .txt）」轻量菜单 */}
                  <div ref={attachMenuWrapRef} className="relative shrink-0">
                    <button
                      onClick={() => setAttachMenuOpen(open => !open)}
                      disabled={loading || voiceBusy || attachmentPreparing || allAttachmentSlotsFull}
                      type="button"
                      aria-label={t.attach.buttonLabel}
                      aria-expanded={attachMenuOpen}
                      aria-haspopup="menu"
                      title={t.attach.buttonLabel}
                      className={`relative grid h-10 w-10 place-items-center rounded-full border transition-colors disabled:opacity-40 ${
                        attachMenuOpen || totalDraftAttachments > 0
                          ? 'border-pc-plum/50 bg-pc-veil/70 text-pc-plum'
                          : 'border-pc-ink/15 text-pc-ink-2 hover:border-pc-ink/30 hover:bg-pc-ink/[0.03] hover:text-pc-ink'
                      }`}
                    >
                      <PlusIcon
                        className={`h-[18px] w-[18px] transition-transform duration-150 ${
                          attachMenuOpen ? 'rotate-45' : ''
                        }`}
                      />
                      {totalDraftAttachments > 0 && (
                        <span className="pointer-events-none absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-pc-plum px-1 text-[10.5px] font-medium leading-none text-pc-paper shadow-sm">
                          {totalDraftAttachments}
                        </span>
                      )}
                    </button>
                    {attachMenuOpen && (
                      <div
                        role="menu"
                        className="absolute bottom-[calc(100%+8px)] left-0 z-30 w-[256px] max-w-[calc(100vw-48px)] rounded-2xl border border-pc-line bg-pc-paper p-1.5 shadow-[0_16px_44px_rgba(45,38,68,0.18)]"
                      >
                        <button
                          role="menuitem"
                          type="button"
                          disabled={imagePreparing || draftImages.length >= MAX_IMAGES_PER_MESSAGE}
                          onClick={() => {
                            setAttachMenuOpen(false);
                            fileInputRef.current?.click();
                          }}
                          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-pc-veil/65 disabled:opacity-40"
                        >
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-pc-veil text-pc-plum">
                            <ImageIcon className="h-[18px] w-[18px]" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2 text-[13.5px] font-medium text-pc-ink">
                              <span>{t.attach.menuImage}</span>
                              {draftImages.length > 0 && (
                                <span className="text-[11.5px] font-medium text-pc-plum">
                                  {draftImages.length}/{MAX_IMAGES_PER_MESSAGE}
                                </span>
                              )}
                            </span>
                            <span className="mt-0.5 block text-[11.5px] text-pc-ink-3">
                              {t.attach.menuImageHint}
                            </span>
                          </span>
                        </button>
                        <button
                          role="menuitem"
                          type="button"
                          disabled={docPreparing || draftDocs.length >= MAX_DOCS_PER_MESSAGE}
                          onClick={() => {
                            setAttachMenuOpen(false);
                            docInputRef.current?.click();
                          }}
                          className="mt-0.5 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-pc-veil/65 disabled:opacity-40"
                        >
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-pc-veil text-pc-plum">
                            <DocIcon className="h-[18px] w-[18px]" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2 text-[13.5px] font-medium text-pc-ink">
                              <span>{t.attach.menuDoc}</span>
                              {draftDocs.length > 0 && (
                                <span className="text-[11.5px] font-medium text-pc-plum">
                                  {draftDocs.length}/{MAX_DOCS_PER_MESSAGE}
                                </span>
                              )}
                            </span>
                            <span className="mt-0.5 block text-[11.5px] text-pc-ink-3">
                              {t.attach.menuDocHint}
                            </span>
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                  {/* 换嗓音：只在开着朗读时出现，一颗按钮在两个嗓音之间轮换 */}
                  {voiceOut.enabled && (
                    <button
                      onClick={() => {
                        const i = PHIL_COACH_VOICES.findIndex(v => v.id === voiceOut.voiceId);
                        voiceOut.setVoice(PHIL_COACH_VOICES[(i + 1) % PHIL_COACH_VOICES.length].id);
                      }}
                      type="button"
                      title={t.voice.switchVoice}
                      className="h-10 shrink-0 whitespace-nowrap rounded-full px-2.5 text-[12px] text-pc-ink-2 transition-colors hover:bg-pc-ink/5 hover:text-pc-ink"
                    >
                      {PHIL_COACH_VOICES.find(v => v.id === voiceOut.voiceId)?.label}
                    </button>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {voiceIn.supported && (
                    /* 两个语音入口，像 Gemini：🎤 听写进输入框（可改再发），声波直达（说完就发） */
                    <>
                      <button
                        onClick={() => void startVoice('dictate')}
                        disabled={loading || voiceBusy || displayedDraft.length >= 1200}
                        type="button"
                        aria-label={t.voice.dictateLabel}
                        title={t.voice.dictateTitle}
                        className={`${toolbarBtn} h-12 min-w-[52px] gap-0.5 rounded-2xl border border-pc-ink/15 px-2 text-pc-ink-2 hover:bg-pc-ink/5 hover:text-pc-ink`}
                      >
                        <MicrophoneIcon />
                        <span className="text-[10px] leading-none">{t.voice.dictateShort}</span>
                      </button>
                      <button
                        onClick={() => void startVoice('direct')}
                        disabled={loading || voiceBusy || (!session && !conversationReady)}
                        type="button"
                        aria-label={t.voice.speakLabel}
                        title={t.voice.speakTitle}
                        className={`${toolbarBtn} h-12 min-w-[52px] gap-0.5 rounded-2xl bg-pc-veil px-2 text-pc-plum hover:bg-[#d8d1ea]`}
                      >
                        <VoiceWaveIcon />
                        <span className="text-[10px] leading-none">{t.voice.speakShort}</span>
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => void submit()}
                    disabled={sendDisabled}
                    type="button"
                    className="inline-flex h-12 shrink-0 items-center rounded-full bg-pc-ink px-5 text-[14px] font-medium text-pc-ivory transition-colors hover:bg-[#35313b] disabled:bg-pc-ink/15 disabled:text-pc-ink-3"
                  >
                    {loading ? t.sending : !session && !conversationReady ? t.start.preparing : t.send}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* 输入框下沿：顺稿中 / 快到字数上限；宽屏上有字时提示快捷键 */}
      <div className="mt-2 min-h-5 text-right text-[12px] text-pc-ink-3">
        {polishing
          ? t.tidying
          : displayedDraft.length >= 1200
            ? t.draftLimit
            : displayedDraft.length >= 1000
              ? t.draftCount(displayedDraft.length)
              : displayedDraft.length > 0
                ? <span className="max-lg:hidden">{t.draftCount(displayedDraft.length)}</span>
                : null}
      </div>

      {!session ? (
        <>
          {/* 小径：可选的方向，按一下选中、再按取消。不选也能直接开口 */}
          <div className="mt-4">
            <p id="pc-paths" className="m-0 mb-2.5 text-[12.5px] text-pc-ink-2">{t.start.pathsLabel}</p>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="pc-paths">
              {hasPersonalContext && (personalCards.length > 0 || personalLoading) && (
                <button
                  type="button"
                  aria-pressed={promptDeckKind === 'personal'}
                  onClick={() => {
                    promptDeckTouchedRef.current = true;
                    if (promptDeckKind === 'personal') {
                      setPromptDeckKind(null);
                    } else {
                      setSelectedPathId(null);
                      setPromptDeckKind('personal');
                      setCardIndex(0);
                      if (personalCards.length === 0 && !personalLoading) {
                        void loadPersonalPrompts(myMemberId, savedMemories);
                      }
                    }
                  }}
                  className={`inline-flex min-h-11 items-center gap-1 rounded-full border px-4 text-[13.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pc-plum lg:min-h-10 ${
                    promptDeckKind === 'personal'
                      ? 'border-pc-plum bg-pc-plum text-pc-paper'
                      : 'border-pc-plum/35 bg-pc-veil/70 text-pc-plum hover:border-pc-plum'
                  }`}
                >
                  <span aria-hidden="true">✦</span>
                  {t.prompts.personalPill}
                </button>
              )}
              {PHIL_PATHS.map(p => {
                const on = selectedPathId === p.id && promptDeckKind !== 'personal';
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      promptDeckTouchedRef.current = true;
                      if (on && promptDeckKind === p.id) {
                        setSelectedPathId(null);
                        setPromptDeckKind(null);
                      } else {
                        setSelectedPathId(p.id);
                        setPromptDeckKind(p.id as ClassicPromptPathId);
                        setCardIndex(0);
                      }
                    }}
                    className={`inline-flex min-h-11 items-center rounded-full border px-4 text-[13.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pc-plum lg:min-h-10 ${
                      on
                        ? 'border-pc-ink bg-pc-ink text-pc-ivory'
                        : 'border-pc-ink/15 bg-pc-paper/60 text-pc-ink-2 hover:border-pc-ink/30 hover:text-pc-ink'
                    }`}
                  >
                    {t.paths[p.id as PathId].label}
                  </button>
                );
              })}
            </div>
            {promptDeckKind === 'personal' ? (
              <p className="m-0 mt-2.5 text-[12.5px] text-pc-ink-2">{t.prompts.personalHint}</p>
            ) : (
              selectedPath?.hint && (
                <p className="m-0 mt-2.5 text-[12.5px] text-pc-ink-2">{selectedPath.hint}</p>
              )
            )}

            {/* 内省问题卡：克制地只露一张，可翻页 / 换一题 / 点选设为开场问题 */}
            {promptDeckKind === 'personal' && personalLoading && currentPromptDeck.length === 0 && (
              <div className="mt-3 rounded-2xl border border-pc-line/80 bg-pc-paper/80 px-5 py-4 text-[13px] text-pc-ink-2">
                {t.prompts.refreshing}
              </div>
            )}
            {visiblePromptCard && (
              <div className="mt-3 rounded-2xl border border-pc-line/85 bg-pc-paper/90 px-5 py-4 shadow-[0_6px_22px_rgba(60,52,90,0.06)]">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-pc-ink-3">
                  <span className="font-medium text-pc-plum">
                    {promptDeckKind === 'personal'
                      ? t.prompts.personalBadge(visiblePromptCard.badge ?? '', safeCardIndex + 1, currentPromptDeck.length)
                      : t.prompts.classicBadge(
                          promptDeckKind ? t.paths[promptDeckKind].label : '',
                          safeCardIndex + 1,
                          currentPromptDeck.length,
                        )}
                  </span>
                  <div className="flex items-center gap-3">
                    {promptDeckKind === 'personal' && (
                      <button
                        type="button"
                        disabled={personalLoading}
                        onClick={() => void loadPersonalPrompts(myMemberId, savedMemories, { force: true })}
                        className="text-pc-ink-3 transition-colors hover:text-pc-plum disabled:opacity-40"
                      >
                        {personalLoading ? t.prompts.refreshing : t.prompts.refreshPersonal}
                      </button>
                    )}
                    {currentPromptDeck.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setCardIndex((safeCardIndex - 1 + currentPromptDeck.length) % currentPromptDeck.length)}
                          className="text-pc-ink-2 transition-colors hover:text-pc-ink"
                        >
                          {t.prompts.prev}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCardIndex((safeCardIndex + 1) % currentPromptDeck.length)}
                          className="text-pc-ink-2 transition-colors hover:text-pc-ink"
                        >
                          {t.prompts.next}
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => applyPromptCardAsOpening(visiblePromptCard)}
                  className="mt-2.5 block w-full text-left font-book text-[17.5px] leading-[1.65] text-pc-ink transition-colors hover:text-pc-plum"
                >
                  {visiblePromptCard.question}
                </button>
                {visiblePromptCard.subHint && (
                  <p className="m-0 mt-1.5 text-[12.5px] leading-[1.7] text-pc-ink-2">
                    {visiblePromptCard.subHint}
                  </p>
                )}
                <div className="mt-3 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => applyPromptCardAsOpening(visiblePromptCard)}
                    className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                      isVisibleCardActive
                        ? 'bg-pc-veil text-pc-plum'
                        : 'border border-pc-plum/30 text-pc-plum hover:bg-pc-veil/70'
                    }`}
                  >
                    {isVisibleCardActive ? t.prompts.usingCard : t.prompts.useCard}
                  </button>
                </div>
              </div>
            )}
          </div>

          <p className="m-0 mt-6 text-[12.5px] leading-[1.8] text-pc-ink-2">
            {t.start.trust} ·{' '}
            <a href="#about" className="whitespace-nowrap text-pc-plum underline decoration-pc-plum/40 underline-offset-4 hover:decoration-pc-plum">
              {t.start.trustMore} ↓
            </a>
          </p>

          {/* 只有登录成员看得到：phil-coach 有没有读过你的资料 */}
          {loggedIn && (
            <p className="m-0 mt-2 text-[12.5px] leading-[1.8] text-pc-ink-2">
              {importState === 'importing'
                ? t.profile.importing
                : profileKnown
                  ? t.profile.known
                  : t.profile.unknown}{' '}
              <button
                onClick={() => void importProfile()}
                disabled={importState === 'importing'}
                type="button"
                className="text-pc-plum underline decoration-pc-plum/40 underline-offset-4 hover:decoration-pc-plum disabled:opacity-50"
              >
                {profileKnown ? t.profile.reimport : t.profile.import}
              </button>
            </p>
          )}
        </>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
            {loggedIn && session.thread.some(item => item.kind === 'me') && (
              <button
                onClick={keepThread}
                disabled={keepState === 'saving' || keepState === 'saved'}
                type="button"
                className="min-h-9 text-pc-plum underline decoration-pc-plum/40 underline-offset-4 hover:decoration-pc-plum disabled:no-underline disabled:opacity-70"
              >
                {keepState === 'saved'
                  ? t.keep.done
                  : keepState === 'saving'
                    ? t.keep.saving
                    : keepState === 'error'
                      ? t.keep.failed
                      : t.keep.idle}
              </button>
            )}
            {hasConversation && (
              <button
                onClick={copyThread}
                type="button"
                className="min-h-9 text-pc-ink-2 underline decoration-pc-ink/25 underline-offset-4 hover:text-pc-ink"
              >
                {copied ? t.copied : t.copy}
              </button>
            )}
            {!loggedIn && (
              <Link
                href="/#join"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-9 leading-9 text-pc-plum underline decoration-pc-plum/40 underline-offset-4 hover:decoration-pc-plum"
              >
                {t.join}
              </Link>
            )}
          </div>

          {/*
            对话走到收尾之后的一句邀请。聊满 INVITE_AFTER_TURNS 轮才出现——
            短对话不打扰，只有真聊进去的人才会看到。
            只对「已经是成员、但卡片还薄」的人出现，
            而且刻意做成一行浅色小字 + 一个链接——不弹窗、不拦人、不预勾选，
            可以完全忽略。刚聊完一场好对话的人答应的意愿，远高于在墙上被拦住的那一秒。
          */}
          {lastKeptMemory && lastKeptParsed && (
            <div className="mt-3 rounded-xl border border-pc-line/80 bg-pc-paper/85 px-4 py-3 text-[13px] text-pc-ink">
              <div className="text-[11px] font-medium tracking-wider text-pc-plum">
                {t.records.justKeptTitle}
              </div>
              {lastKeptParsed.insight && (
                <p className="m-0 mt-1 leading-[1.7] text-pc-ink">{lastKeptParsed.insight}</p>
              )}
              {lastKeptParsed.todo && (
                <label className="mt-2 flex cursor-pointer items-start gap-2 text-[12.5px] text-pc-ink-2">
                  <input
                    type="checkbox"
                    checked={lastKeptParsed.todoDone}
                    onChange={e => void toggleMemoryTodo(lastKeptMemory.id, e.target.checked)}
                    className="mt-1 h-4 w-4 accent-[#6b5d8c]"
                  />
                  <span className={lastKeptParsed.todoDone ? 'line-through opacity-65' : ''}>
                    <span className="mr-1.5 rounded bg-pc-veil px-1.5 py-0.5 text-[10.5px] font-medium text-pc-plum">
                      {t.records.todoLabel}
                    </span>
                    {lastKeptParsed.todo}
                  </span>
                </label>
              )}
            </div>
          )}

          {loggedIn && !profileComplete && coachTurns >= INVITE_AFTER_TURNS && (
            <div className="mt-6 rounded-2xl border border-pc-ink/10 bg-pc-paper/70 px-5 py-4">
              <p className="m-0 text-[13.5px] leading-[1.9] text-pc-ink-2">{t.inviteAfterClose}</p>
              <Link
                href={myMemberId ? `/creators/${myMemberId}` : '/login'}
                className="mt-2 inline-block text-[13.5px] text-pc-plum no-underline underline-offset-4 hover:underline"
              >
                {t.inviteAfterCloseCta} →
              </Link>
            </div>
          )}
        </>
      )}

      {/* 方案 1：页内「我留住的觉察与小行动」折叠区，形成 起点→对话→记录→再出发 闭环 */}
      {loggedIn && savedMemories.length > 0 && (
        <details className="group mt-8 rounded-2xl border border-pc-ink/10 bg-pc-paper/70 px-5 py-3">
          <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 text-[13.5px] text-pc-ink [&::-webkit-details-marker]:hidden">
            <span className="flex flex-wrap items-center gap-2 font-medium">
              <span>{t.records.title(savedMemories.length)}</span>
              {pendingTodoCount > 0 && (
                <span className="rounded-full bg-pc-veil px-2 py-0.5 text-[11px] font-medium text-pc-plum">
                  {t.records.pendingTodos(pendingTodoCount)}
                </span>
              )}
            </span>
            <span
              aria-hidden="true"
              className="text-[18px] font-light leading-none text-pc-plum transition-transform duration-200 group-open:rotate-45"
            >
              +
            </span>
          </summary>
          <ul className="m-0 mt-3 list-none space-y-3 border-t border-pc-ink/10 pb-2 pt-3 pl-0">
            {savedMemories.map(mem => {
              const parsed = parseMemoryTakeaway(mem.takeaway);
              const d = new Date(mem.created_at);
              const dateText = Number.isNaN(d.getTime())
                ? ''
                : mt.date(d.getFullYear(), d.getMonth() + 1, d.getDate());
              const memPathLabel = t.paths[mem.path_id as PathId]?.label ?? '';
              return (
                <li
                  key={mem.id}
                  className="rounded-xl border border-pc-ink/8 bg-white/80 px-4 py-3 text-[13px]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="m-0 leading-[1.7] text-pc-ink">
                        {parsed.insight || mem.content.slice(0, 60)}
                      </p>
                      {parsed.todo && (
                        <label className="mt-2 flex cursor-pointer items-start gap-2 text-[12.5px] text-pc-ink-2">
                          <input
                            type="checkbox"
                            checked={parsed.todoDone}
                            onChange={e => void toggleMemoryTodo(mem.id, e.target.checked)}
                            className="mt-0.5 h-4 w-4 shrink-0 accent-[#6b5d8c]"
                          />
                          <span className={parsed.todoDone ? 'line-through opacity-65' : ''}>
                            <span className="mr-1.5 rounded bg-pc-veil px-1.5 py-0.5 text-[10.5px] font-medium text-pc-plum">
                              {t.records.todoLabel}
                            </span>
                            {parsed.todo}
                          </span>
                        </label>
                      )}
                      <p className="m-0 mt-2 text-[11px] text-pc-ink-3">
                        {dateText}
                        {memPathLabel ? ` · ${memPathLabel}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={deletingMemoryId === mem.id}
                      onClick={() => void removeMemory(mem.id)}
                      className="shrink-0 text-[11.5px] text-pc-ink-3 transition-colors hover:text-pc-brick disabled:opacity-40"
                    >
                      {deletingMemoryId === mem.id ? mt.removing : mt.remove}
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-4 text-[12px]">
                    <button
                      type="button"
                      onClick={() => continueFromMemory(mem)}
                      className="font-medium text-pc-plum underline decoration-pc-plum/35 underline-offset-4 transition-colors hover:decoration-pc-plum"
                    >
                      {t.records.continueChat}
                    </button>
                    {mem.content && (
                      <details className="min-w-0">
                        <summary className="cursor-pointer list-none text-pc-ink-3 hover:text-pc-ink [&::-webkit-details-marker]:hidden">
                          {mt.expand}
                        </summary>
                        <pre className="mt-2 max-h-56 w-full overflow-y-auto whitespace-pre-wrap rounded-lg bg-[#f4f1ea] p-3 text-[12px] leading-[1.85] text-pc-ink-2">
                          {mem.content}
                        </pre>
                      </details>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}
