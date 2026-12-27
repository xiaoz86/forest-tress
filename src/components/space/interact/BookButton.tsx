'use client';

import { useEffect, useId, useState } from 'react';
import CopyLink from '@/app/space/b/CopyLink';
import { activityAnchor } from '@/lib/space/edits';
import './book.css';

export type BookButtonProps = {
  memberId: string;
  /** 服务单里的标题或「我的活动」标题；为空 = 没有服务单时泛泛的「想约个时间」 */
  serviceTitle: string;
  open: boolean;
  preview: boolean;
  /** 登录的森林成员自己的名字：预填「你的名字」 */
  viewerName?: string;
  /** 默认为服务预约；activity 用于个人页「我的活动」的报名 / 咨询 */
  kind?: 'service' | 'activity';
  /** 活动卡片在页面上的锚点 id（如 act-w_xxx）：URL 带 #act-xxx 时自动展开表单 */
  anchorId?: string;
};

type Phase = 'closed' | 'form' | 'sending' | 'done';
type ActivityIntent = 'signup' | 'consult';

const NOTE_MAX = 300;

/**
 * 预约成功后把查看口令存在这台设备上：刷新、过几天再来，服务单这一行还能找到「查看我的预约」。
 * 一个空间一个 key，值是 { [服务标题]: 口令 }（泛预约的标题是空字符串）。
 */
const storeKey = (memberId: string) => `sp_book_${memberId}`;

function readMine(memberId: string): Record<string, string> {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(storeKey(memberId)) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, string> : {};
  } catch {
    // 隐私模式下 localStorage 不可用、或者存坏了：不影响预约
    return {};
  }
}

function saveMine(memberId: string, serviceTitle: string, token: string) {
  try {
    window.localStorage.setItem(storeKey(memberId), JSON.stringify({ ...readMine(memberId), [serviceTitle]: token }));
  } catch {
    // 同上
  }
}

/**
 * 服务单每一行右侧的「预约这个」。渲染在 .sp-menu li 的 grid 里：
 * 按钮留在原位（.sp-menu-a 的位置），展开的表单用一个跨列的容器放在这一行下面。
 * 没有服务单、只有「可以提供」原话时，SpaceSite 用空标题调它：换一套「想约个时间」的文案。
 */
export default function BookButton({
  memberId,
  serviceTitle,
  open,
  preview,
  viewerName,
  kind = 'service',
  anchorId,
}: BookButtonProps) {
  const uid = useId();
  const formId = `${uid}-form`;
  const isActivity = kind === 'activity';
  const [phase, setPhase] = useState<Phase>('closed');
  const [intent, setIntent] = useState<ActivityIntent>('signup');
  const [autoOpened, setAutoOpened] = useState(false);
  const [name, setName] = useState(viewerName ?? '');
  const [contact, setContact] = useState('');
  const [preferred, setPreferred] = useState('');
  const [note, setNote] = useState('');
  const [website, setWebsite] = useState('');
  const [error, setError] = useState('');
  const [token, setToken] = useState<string | null>(null);
  /** 这台设备上以前对这一项发过的预约 */
  const [mine, setMine] = useState<string | null>(null);

  useEffect(() => {
    const t = readMine(memberId)[serviceTitle];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage 只能在挂载后读
    if (typeof t === 'string' && t) setMine(t);
  }, [memberId, serviceTitle]);

  useEffect(() => {
    if (!isActivity || !anchorId || !open) return;
    const syncHash = () => {
      const actParam = new URLSearchParams(window.location.search).get('act');
      const matched = window.location.hash === `#${anchorId}` || (!!actParam && activityAnchor(actParam) === anchorId);
      if (!matched) return;
      const el = document.getElementById(anchorId);
      const det = el?.closest('details');
      if (det && !det.open) det.open = true;
      if (!readMine(memberId)[serviceTitle]) {
        setAutoOpened(true);
        setPhase(p => (p === 'closed' ? 'form' : p));
      }
      if (el) {
        window.requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      }
    };
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, [isActivity, anchorId, open, memberId, serviceTitle]);

  if (!open) {
    return isActivity
      ? <a className="sp-act-cta" href="#connect">联系主理人报名 / 咨询</a>
      : <a className="sp-menu-a" href="#connect">问问这个</a>;
  }

  const generic = !serviceTitle;
  const expanded = phase !== 'closed';
  const sendLabel = isActivity ? (intent === 'consult' ? '发送咨询' : '提交报名') : '送出预约';

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (phase === 'sending') return;
    if (!name.trim()) return setError('先写一下你的名字，好让 TA 知道你是谁。');
    if (contact.trim().length < 3) return setError('留一个联系方式吧（微信号、手机或邮箱都行），不然 TA 没法回复你。');
    setError('');
    setPhase('sending');
    const tag = intent === 'consult' ? '[活动咨询]' : '[活动报名]';
    const rawPreferred = isActivity
      ? (preferred.trim() ? `${tag} ${preferred.trim()}` : tag)
      : preferred;
    const finalPreferred = [...rawPreferred].slice(0, 120).join('');
    try {
      const res = await fetch(`/api/space/book?id=${encodeURIComponent(memberId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serviceTitle, name, contact, preferred: finalPreferred, note, website }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string; token?: string };
      if (res.ok) {
        const t = typeof data.token === 'string' ? data.token : null;
        setToken(t);
        if (t) {
          saveMine(memberId, serviceTitle, t);
          setMine(t);
        }
        setPhase('done');
        return;
      }
      setError(explain(res.status, data, isActivity));
    } catch {
      setError(`没送出去，网络好像断了。你填的内容还在，等网络好了再点一次「${sendLabel}」。`);
    }
    setPhase('form');
  }

  const sending = phase === 'sending';
  const shouldAutoFocusName = !autoOpened && !viewerName;
  const shouldAutoFocusContact = !autoOpened && !!viewerName;
  return (
    <>
      <button
        type="button"
        className={isActivity ? 'bk-go' : 'sp-menu-a bk-go'}
        aria-expanded={expanded}
        aria-controls={formId}
        onClick={() => {
          setError('');
          setAutoOpened(false);
          setPhase(phase === 'closed' ? 'form' : 'closed');
        }}
        disabled={phase === 'done' || sending}
      >
        {phase === 'done'
          ? (isActivity ? '已提交 ✓' : '已送出 ✓')
          : expanded
            ? (isActivity ? '收起表单' : '收起')
            : isActivity
              ? '报名 / 咨询'
              : generic ? '想约个时间' : '预约这个'}
      </button>

      {mine && phase === 'closed' && (
        <p className="bk-mine">
          {isActivity ? '你之前提交过这一项：' : <>你之前约过{generic ? '' : '这一项'}：</>}
          <a className="bk-mine-a" href={`/space/b/${mine}`}>{isActivity ? '查看我的记录' : '查看我的预约'}</a>
        </p>
      )}

      {expanded && (
        <div className="bk-wrap" id={formId}>
          {phase === 'done' ? (
            <div className="bk-done" role="status">
              <p className="bk-done-t">
                {isActivity
                  ? (intent === 'consult' ? '咨询已送达主理人。' : '报名意向已送达主理人。')
                  : '预约请求已送到。'}
              </p>
              <p className="bk-done-d">
                {isActivity ? 'TA 会通过你留的联系方式与你沟通确认。' : 'TA 会通过你留的联系方式找你。'}
              </p>
              {token && (
                <>
                  <p className="bk-links">
                    <a className="bk-link" href={`/space/b/${token}`}>{isActivity ? '查看我的记录' : '查看我的预约'}</a>
                    <CopyLink className="bk-copy" path={`/space/b/${token}`} />
                  </p>
                  <p className="bk-hint">这个链接只给你：复制下来发给自己，之后回来能看到 TA 有没有回复。这台设备上回到这里，也能找到它。</p>
                </>
              )}
            </div>
          ) : (
            <form className="bk-form" onSubmit={submit} noValidate>
              {isActivity ? (
                <>
                  <div className="bk-intents" role="group" aria-label="选择报名或咨询">
                    <button
                      type="button"
                      className={`bk-intent ${intent === 'signup' ? 'is-on' : ''}`}
                      aria-pressed={intent === 'signup'}
                      onClick={() => setIntent('signup')}
                    >
                      我要报名
                    </button>
                    <button
                      type="button"
                      className={`bk-intent ${intent === 'consult' ? 'is-on' : ''}`}
                      aria-pressed={intent === 'consult'}
                      onClick={() => setIntent('consult')}
                    >
                      先咨询一下
                    </button>
                  </div>
                  <p className="bk-lead">
                    {intent === 'consult' ? `咨询「${serviceTitle}」——` : `报名「${serviceTitle}」——`}
                  </p>
                </>
              ) : (
                <p className="bk-lead">{generic ? '约 TA 聊聊——' : `预约「${serviceTitle}」——`}</p>
              )}
              <div className="bk-row">
                <div>
                  <label className="bk-l" htmlFor={`${uid}-n`}>你的名字</label>
                  <input className="bk-in" id={`${uid}-n`} name="name" value={name} maxLength={40} autoComplete="name" autoFocus={shouldAutoFocusName}
                    onChange={e => setName(e.target.value)} placeholder="TA 该怎么称呼你" />
                </div>
                <div>
                  <label className="bk-l" htmlFor={`${uid}-c`}>怎么联系你</label>
                  <input className="bk-in" id={`${uid}-c`} name="contact" value={contact} maxLength={80} autoComplete="off" autoFocus={shouldAutoFocusContact}
                    onChange={e => setContact(e.target.value)} placeholder="微信号、手机或邮箱" />
                </div>
              </div>
              <span className="bk-hint">{isActivity ? '联系方式只有主理人能看到，不会公开。' : '联系方式只有 TA 能看到，不会公开。'}</span>
              <label className="bk-l" htmlFor={`${uid}-p`}>
                {isActivity
                  ? (intent === 'consult' ? <>希望沟通的方式或时间 <small>（选填）</small></> : <>方便参与的时间 / 期数 <small>（选填）</small></>)
                  : '希望的时间'}
              </label>
              <input className="bk-in" id={`${uid}-p`} name="preferred" value={preferred} maxLength={108} autoComplete="off"
                onChange={e => setPreferred(e.target.value)}
                placeholder={isActivity
                  ? (intent === 'consult' ? '比如「微信文字沟通」「周末电话 15 分钟」' : '比如「近期周末」「下一期皆可」')
                  : '比如「下周末下午」「10 月中旬的晚上」'} />
              <label className="bk-l" htmlFor={`${uid}-t`}>
                {isActivity
                  ? (intent === 'consult' ? '想咨询的问题' : <>补充说明 <small>（选填）</small></>)
                  : <>想说的话 <small>（可以不写）</small></>}
              </label>
              <textarea className="bk-in bk-ta" id={`${uid}-t`} name="note" value={note} rows={3}
                onChange={e => setNote([...e.target.value].slice(0, NOTE_MAX).join(''))}
                placeholder={isActivity
                  ? (intent === 'consult' ? '比如活动具体安排、适合人群、费用或下一期时间…' : '你的近况、期待，或想让主理人先了解的事')
                  : '你想做什么、有什么情况想让 TA 先知道'} />
              <span className="bk-hint" aria-live="polite">还能写 {NOTE_MAX - [...note].length} 字</span>

              <div className="bk-hp" aria-hidden="true">
                <label>
                  网站
                  <input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} />
                </label>
              </div>

              {error && <p className="bk-err" role="alert">{error}</p>}
              <div className="bk-acts">
                <button type="submit" className="sp-btn bk-send" disabled={sending}>{sending ? '正在送出…' : sendLabel}</button>
                <button type="button" className="bk-cancel" disabled={sending} onClick={() => { setError(''); setPhase('closed'); }}>
                  先不了
                </button>
              </div>
              {preview && <p className="bk-preview">这是你自己的预览，送出去会真的进你的收件箱。</p>}
            </form>
          )}
        </div>
      )}
    </>
  );
}

/** 错误码 → 人话，并告诉访客下一步怎么做 */
const ERROR_WORDS: Record<string, string> = {
  closed: 'TA 刚刚关掉了站内预约。可以到页面最底下打个招呼，或者去附近森林找到 TA。',
  'unknown-service': '这项服务 TA 刚刚改过了。刷新一下页面，再从服务单里重新点「预约这个」。',
  'need-name': '先写一下你的名字，好让 TA 知道你是谁。',
  'need-contact': '留一个联系方式吧（微信号、手机或邮箱都行），不然 TA 没法回复你。',
  'not-found': '这部分内容现在看不到了（TA 可能刚改了谁能看到）。刷新一下页面看看。',
  'invalid-id': '页面地址好像不完整。从 TA 发给你的链接重新打开试试。',
  rejected: '没送出去。刷新一下页面再试试。',
  'bad-json': '没送出去。刷新一下页面再试试。',
  'bad-body': '没送出去。刷新一下页面再试试。',
  'database-unavailable': '我们这边的资料库暂时连不上。你填的内容还在，过一会儿再点一次「送出预约」。',
  'storage-unavailable': '我们这边暂时存不进去。你填的内容还在，过一会儿再点一次「送出预约」。',
};

function explain(status: number, data: { error?: string; message?: string }, isActivity = false): string {
  // 太频繁：后端给的是写给人看的话（为什么、怎么办），原样显示
  if (status === 429) return data.message || '这个网络下刚刚提交得比较多，过几分钟再试。你填的内容还在。';
  if (isActivity && data.error === 'unknown-service') {
    return '这项活动状态刚有更新。刷新一下页面，再重新点击「报名 / 咨询」。';
  }
  const words = data.error ? ERROR_WORDS[data.error] : undefined;
  if (words) return words;
  if (status === 404) return ERROR_WORDS['not-found'];
  return '没送出去，是我们这边出了点问题。你填的内容还在，过一会儿再点一次再试。';
}
