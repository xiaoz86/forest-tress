'use client';

import { useRef, useState } from 'react';
import {
  CHANNEL_PLATFORM_META,
  channelActionLabel,
  cleanChannelDisplayName,
  isWechatArticleUrl,
  summarizeChannelPlatforms,
  type ChannelItem,
} from '@/lib/space/channels';
import { isDisplayableImage } from '@/lib/space/story';

type Props = {
  channels: ChannelItem[];
  variant?: 'cover-link' | 'ending-list' | 'creator';
  hostName?: string;
};

export default function ChannelBar({ channels, variant = 'ending-list', hostName }: Props) {
  const [view, setView] = useState<'none' | 'directory' | 'detail'>('none');
  const [active, setActive] = useState<ChannelItem | null>(null);
  const [fromDir, setFromDir] = useState(false);
  const [copied, setCopied] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  if (!channels || channels.length === 0) return null;

  const ensureOpen = () => {
    const d = dialogRef.current;
    if (d && typeof d.showModal === 'function' && !d.open) {
      d.showModal();
    }
  };

  const openDirectory = () => {
    setCopied(false);
    setActive(null);
    setFromDir(false);
    setView('directory');
    ensureOpen();
  };

  const openDetail = (ch: ChannelItem, openedFromDir: boolean) => {
    setCopied(false);
    setActive(ch);
    setFromDir(openedFromDir);
    setView('detail');
    ensureOpen();
  };

  const backToDirectory = () => {
    setCopied(false);
    setActive(null);
    setFromDir(false);
    setView('directory');
  };

  const closeModal = () => {
    const d = dialogRef.current;
    if (d && d.open) d.close();
    setView('none');
    setActive(null);
    setFromDir(false);
    setCopied(false);
  };

  const copyText = async (text: string) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('no-clipboard-api');
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        }
      } catch {
        // 忽略旧环境剪贴板异常
      }
    }
  };

  const isSpace = variant !== 'creator';
  const platformsLine = summarizeChannelPlatforms(channels);

  const renderTrigger = () => {
    if (variant === 'cover-link') {
      return (
        <button
          type="button"
          className="sp-cover-ch-link"
          onClick={openDirectory}
          aria-haspopup="dialog"
        >
          <span>在 {platformsLine} 找到我</span>
          <span className="sp-cover-ch-arr" aria-hidden>→</span>
        </button>
      );
    }

    if (variant === 'ending-list') {
      return (
        <div className="sp-end-channels" id="channels">
          <p className="sp-end-k">在这里也能读到、听到我——</p>
          <ul className="sp-end-ch-list">
            {channels.map(ch => {
              const meta = CHANNEL_PLATFORM_META[ch.platform];
              const displayName = cleanChannelDisplayName(ch.platform, ch.name);
              const safeQr = isDisplayableImage(ch.qrUrl) ? ch.qrUrl : '';
              const directLink = !safeQr && Boolean(ch.url);
              const action = channelActionLabel(ch, Boolean(safeQr));
              const inner = (
                <>
                  <span className="sp-end-ch-tag">{meta.shortLabel}</span>
                  <span className="sp-end-ch-name">{displayName}</span>
                  <span className="sp-end-dots" aria-hidden />
                  <span className="sp-end-ch-act">{action}</span>
                </>
              );
              return (
                <li key={ch.id} className="sp-end-ch-item">
                  {directLink ? (
                    <a
                      href={ch.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="sp-end-ch-row"
                    >
                      {inner}
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="sp-end-ch-row"
                      onClick={() => openDetail(ch, false)}
                    >
                      {inner}
                    </button>
                  )}
                  {ch.note && <p className="sp-end-ch-note">{ch.note}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      );
    }

    return (
      <div className="mt-6 flex flex-wrap justify-center gap-2" aria-label="自媒体与渠道">
        {channels.map(ch => {
          const meta = CHANNEL_PLATFORM_META[ch.platform];
          const displayName = cleanChannelDisplayName(ch.platform, ch.name);
          const safeQr = isDisplayableImage(ch.qrUrl) ? ch.qrUrl : '';
          const directLink = !safeQr && Boolean(ch.url);
          const cls = 'inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/90 px-3.5 py-1.5 text-[12.5px] text-forest-deep shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-colors hover:border-forest-mid/40 hover:bg-white';
          const tagCls = 'text-[11px] font-medium text-moss';
          const arrowCls = 'text-[11px] text-text-light';

          if (directLink) {
            return (
              <a
                key={ch.id}
                href={ch.url}
                target="_blank"
                rel="noreferrer noopener"
                className={cls}
              >
                <span className={tagCls}>{meta.shortLabel}</span>
                <span>{displayName}</span>
                <span className={arrowCls} aria-hidden>↗</span>
              </a>
            );
          }

          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => openDetail(ch, false)}
              className={cls}
            >
              <span className={tagCls}>{meta.shortLabel}</span>
              <span>{displayName}</span>
              <span className={arrowCls} aria-hidden>↗</span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <>
      {renderTrigger()}

      <dialog
        ref={dialogRef}
        className={isSpace ? 'sp-peek sp-ch-dialog' : 'm-auto w-[min(92vw,380px)] rounded-2xl border border-black/[0.08] bg-white p-0 shadow-2xl backdrop:bg-black/50'}
        aria-label={view === 'directory' ? `${hostName || ''}的自媒体` : (active ? active.name : '自媒体名片')}
        onClick={e => {
          if (e.target === e.currentTarget) closeModal();
        }}
        onClose={() => {
          setView('none');
          setActive(null);
          setFromDir(false);
          setCopied(false);
        }}
      >
        {view === 'directory' && (
          <div className="sp-ch-dialog-in sp-ch-dir">
            <button
              type="button"
              onClick={closeModal}
              aria-label="关闭"
              className="sp-peek-close sp-ch-close"
            >
              ×
            </button>
            <p className="sp-ch-dialog-tag">关注与连接</p>
            <h3 className="sp-ch-dialog-title">
              {hostName ? `在别处找到 ${hostName}` : '全部自媒体渠道'}
            </h3>
            <ul className="sp-ch-dir-list">
              {channels.map(ch => {
                const meta = CHANNEL_PLATFORM_META[ch.platform];
                const displayName = cleanChannelDisplayName(ch.platform, ch.name);
                const safeQr = isDisplayableImage(ch.qrUrl) ? ch.qrUrl : '';
                const directLink = !safeQr && Boolean(ch.url);
                const action = channelActionLabel(ch, Boolean(safeQr));
                const inner = (
                  <>
                    <span className="sp-ch-dir-tag">{meta.shortLabel}</span>
                    <span className="sp-ch-dir-main">
                      <strong>{displayName}</strong>
                      {ch.note && <small>{ch.note}</small>}
                    </span>
                    <span className="sp-ch-dir-act">{action}</span>
                  </>
                );
                return (
                  <li key={ch.id}>
                    {directLink ? (
                      <a
                        href={ch.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="sp-ch-dir-item"
                      >
                        {inner}
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="sp-ch-dir-item"
                        onClick={() => openDetail(ch, true)}
                      >
                        {inner}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {view === 'detail' && active && (() => {
          const meta = CHANNEL_PLATFORM_META[active.platform];
          const isSph = active.platform === 'wechat_channels' && /^sph/i.test(active.handle);
          const copyValue = active.handle && !isSph ? active.handle : active.name;
          const copyLabel = active.handle && !isSph
            ? `复制账号：${active.handle}`
            : `复制${meta.label}名称`;
          const isWxArticle = isWechatArticleUrl(active.url);
          const safeQr = isDisplayableImage(active.qrUrl) ? active.qrUrl : '';
          const preferUrlPrimary = active.platform === 'website' && Boolean(active.url);
          return (
            <div className={isSpace ? 'sp-ch-dialog-in' : 'relative p-6 text-center text-[#1e3528]'}>
              {fromDir && (
                <button
                  type="button"
                  onClick={backToDirectory}
                  className={isSpace ? 'sp-ch-back' : 'absolute top-3 left-3 px-2 py-1 text-[13px] text-[#5f7357] hover:underline'}
                >
                  ← 全部渠道
                </button>
              )}
              <button
                type="button"
                onClick={closeModal}
                aria-label="关闭"
                className={isSpace ? 'sp-peek-close sp-ch-close' : 'absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.06] text-xl leading-none text-[#46574b] hover:bg-black/[0.1]'}
              >
                ×
              </button>
              <p className={isSpace ? 'sp-ch-dialog-tag' : 'text-[11px] font-medium tracking-[0.14em] text-[#5f7357]'}>
                {meta.label}
              </p>
              <h3 className={isSpace ? 'sp-ch-dialog-title' : 'mt-1.5 text-[20px] font-medium text-[#1e3528]'}>
                {cleanChannelDisplayName(active.platform, active.name)}
              </h3>
              {active.note && (
                <p className={isSpace ? 'sp-ch-dialog-note' : 'mt-2 text-[13.5px] leading-relaxed text-[#46574b]'}>
                  {active.note}
                </p>
              )}
              {safeQr && (
                <div className={isSpace ? 'sp-ch-qr-wrap' : 'mt-4 rounded-xl bg-[#f5f3ec] p-3'}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- 原图用于长按识别二维码，不经过压缩 */}
                  <img
                    src={safeQr}
                    alt={`${active.name} 二维码`}
                    className={isSpace ? 'sp-ch-qr-img' : 'mx-auto max-h-[236px] w-auto max-w-full rounded-lg'}
                  />
                  <p className={isSpace ? 'sp-ch-qr-hint' : 'mt-2 text-[12px] text-[#646b5b]'}>
                    {active.platform === 'wechat_mp'
                      ? '微信内长按二维码，或手机扫码关注'
                      : active.platform === 'wechat_channels'
                        ? '微信内长按二维码，或手机扫码打开视频号'
                        : '手机扫码或长按图片即可识别 / 保存'}
                  </p>
                </div>
              )}
              <div className={isSpace ? 'sp-ch-dialog-acts' : 'mt-5 flex flex-col gap-2.5'}>
                {preferUrlPrimary && active.url ? (
                  <>
                    <a
                      href={active.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className={isSpace ? 'sp-ch-act is-main' : 'w-full rounded-full bg-[#2f513d] px-4 py-2.5 text-[13.5px] font-medium text-white no-underline hover:bg-[#244030]'}
                    >
                      打开{meta.label}主页 ↗
                    </a>
                    <button
                      type="button"
                      onClick={() => copyText(copyValue)}
                      className={isSpace ? 'sp-ch-act' : 'w-full rounded-full border border-black/[0.12] px-4 py-2.5 text-[13.5px] text-[#1e3528] hover:bg-[#fafaf7]'}
                    >
                      {copied ? '已复制 ✓' : copyLabel}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => copyText(copyValue)}
                      className={isSpace ? 'sp-ch-act is-main' : 'w-full rounded-full bg-[#2f513d] px-4 py-2.5 text-[13.5px] font-medium text-white hover:bg-[#244030]'}
                    >
                      {copied ? '已复制 ✓' : copyLabel}
                    </button>
                    {active.url && (
                      <a
                        href={active.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className={isSpace ? 'sp-ch-act' : 'w-full rounded-full border border-black/[0.12] px-4 py-2.5 text-[13.5px] text-[#1e3528] no-underline hover:bg-[#fafaf7]'}
                      >
                        {isWxArticle ? '阅读公众号代表文章 ↗' : `打开${meta.label}主页 ↗`}
                      </a>
                    )}
                  </>
                )}
              </div>
              {!safeQr && (
                <p className={isSpace ? 'sp-ch-dialog-hint' : 'mt-3 text-[11.5px] leading-relaxed text-[#646b5b]'}>
                  {meta.appHint}
                </p>
              )}
            </div>
          );
        })()}
      </dialog>
    </>
  );
}
