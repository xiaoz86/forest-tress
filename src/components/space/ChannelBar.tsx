'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import {
  CHANNEL_PLATFORM_META,
  channelActionLabel,
  cleanChannelDisplayName,
  coverChannelIcons,
  isWechatArticleUrl,
  shouldOpenChannelLink,
  type ChannelItem,
} from '@/lib/space/channels';
import { isDisplayableImage } from '@/lib/space/story';

type Props = {
  channels: ChannelItem[];
  variant?: 'cover-link' | 'ending-list' | 'creator';
  hostName?: string;
};

// 平台标识取自 SVGLOGO（github.com/HeyHuazi/SVGLOGO），商标归各平台所有。
function PlatformIcon({ platform, size = 22 }: { platform: ChannelItem['platform']; size?: number }) {
  return <Image src={`/assets/channels/${platform}.png`} width={size} height={size} unoptimized alt="" className="shrink-0 rounded-md bg-white" />;
}

export function CoverChannelIcons({ channels }: Pick<Props, 'channels'>) {
  return (
    <span className="inline-flex shrink-0 gap-[5px]" aria-hidden="true">
      {coverChannelIcons(channels).map(platform => <PlatformIcon key={platform} platform={platform} size={18} />)}
    </span>
  );
}

export default function ChannelBar({ channels, variant = 'ending-list', hostName }: Props) {
  const [view, setView] = useState<'none' | 'directory' | 'detail'>('none');
  const [active, setActive] = useState<ChannelItem | null>(null);
  const [fromDir, setFromDir] = useState(false);
  const [copied, setCopied] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const showing = view !== 'none' && channels.length > 0;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!showing || !dialog) return;
    if (!dialog.open) dialog.showModal();
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = overflow; };
  }, [showing]);

  if (!channels.length) return null;

  const openDetail = (ch: ChannelItem, openedFromDir: boolean) => {
    if (typeof dialogRef.current?.showModal !== 'function') {
      const href = isDisplayableImage(ch.qrUrl) ? ch.qrUrl : ch.url;
      if (href) window.location.assign(href);
      else void copyText(ch.handle || ch.name);
      return;
    }
    setCopied(false);
    setActive(ch);
    setFromDir(openedFromDir);
    setView('detail');
    if (dialogRef.current) dialogRef.current.scrollTop = 0;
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
  const renderRow = (ch: ChannelItem) => {
    const directory = variant === 'cover-link';
    const name = cleanChannelDisplayName(ch.platform, ch.name);
    const qr = isDisplayableImage(ch.qrUrl);
    const direct = shouldOpenChannelLink(ch, qr);
    const title = isWechatArticleUrl(ch.url) && ch.articleTitle;
    const row = (
      <>
        <span className="sp-ch-platform">
          <PlatformIcon platform={ch.platform} />
          {CHANNEL_PLATFORM_META[ch.platform].shortLabel}
        </span>
        <span className="sp-ch-name">{name}</span>
        <span className="sp-ch-action">{title && direct ? '阅读全文' : channelActionLabel(ch, qr)}</span>
      </>
    );
    return (
      <li key={ch.id} className="sp-ch-item">
        {direct ? (
          <a href={ch.url} target="_blank" rel="noreferrer noopener" className="sp-ch-direct">
            <span className="sp-ch-row">{row}</span>
            {title && <span className="sp-ch-article">{title}</span>}
          </a>
        ) : (
          <button type="button" className="sp-ch-row" onClick={() => openDetail(ch, directory)}>{row}</button>
        )}
        {direct && qr && (
          <button type="button" className="sp-ch-show-qr" aria-label={`查看${name}的二维码`} onClick={() => openDetail(ch, directory)}>
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M2 2h6v6H2zm10 0h6v6h-6zM2 12h6v6H2zm9 0h3v3h-3m6-4v3m-3 3h4v-2m-6 2v2" />
            </svg>
          </button>
        )}
        {title && !direct && (
          <a className="sp-ch-article" href={ch.url} target="_blank" rel="noreferrer noopener">{title}</a>
        )}
        {!directory && ch.note && <p className="sp-ch-note">{ch.note}</p>}
      </li>
    );
  };

  const renderTrigger = () => {
    if (variant === 'cover-link') {
      return (
        <a
          className="sp-cover-ch-link"
          href="#channels"
          aria-haspopup="dialog"
          onClick={e => {
            if (typeof dialogRef.current?.showModal !== 'function') return;
            e.preventDefault();
            setView('directory');
          }}
        >
          <span>在别处找到我</span>
          <CoverChannelIcons channels={channels} />
        </a>
      );
    }

    if (variant === 'ending-list') {
      return (
        <div className="sp-end-channels" id="channels">
          <p className="sp-end-k">在这里也能读到、听到我</p>
          <ul className="sp-ch-list">{channels.map(renderRow)}</ul>
        </div>
      );
    }

    return (
      <div className="mt-6 flex flex-wrap justify-center gap-2" aria-label="自媒体与渠道">
        {channels.map(ch => {
          const meta = CHANNEL_PLATFORM_META[ch.platform];
          const displayName = cleanChannelDisplayName(ch.platform, ch.name);
          const safeQr = isDisplayableImage(ch.qrUrl) ? ch.qrUrl : '';
          const directLink = shouldOpenChannelLink(ch, Boolean(safeQr));
          const cls = 'inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/90 px-3.5 py-1.5 text-[12.5px] text-forest-deep shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-colors hover:border-forest-mid/40 hover:bg-white';
          const tagCls = 'text-[11px] font-medium text-moss';

          if (directLink) {
            return (
              <a
                key={ch.id}
                href={ch.url}
                target="_blank"
                rel="noreferrer noopener"
                className={cls}
              >
                <PlatformIcon platform={ch.platform} />
                <span className={tagCls}>{meta.shortLabel}</span>
                <span>{displayName}</span>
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
              <PlatformIcon platform={ch.platform} />
              <span className={tagCls}>{meta.shortLabel}</span>
              <span>{displayName}</span>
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
            <p className="sp-ch-dialog-tag">关注与联系</p>
            <h3 className="sp-ch-dialog-title">在别处找到我</h3>
            <ul className="sp-ch-list">{channels.map(renderRow)}</ul>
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
          const preferUrlPrimary = shouldOpenChannelLink(active, Boolean(safeQr));
          return (
            <div className={isSpace ? 'sp-ch-dialog-in' : 'relative p-6 text-center text-[#1e3528]'}>
              {fromDir && (
                <button
                  type="button"
                  onClick={backToDirectory}
                  className={isSpace ? 'sp-ch-back' : 'absolute top-3 left-3 px-2 py-1 text-[13px] text-[#5f7357] hover:underline'}
                >
                  全部平台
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
                  <a href={safeQr} target="_blank" rel="noopener noreferrer" aria-label="查看二维码原图">
                    {/* eslint-disable-next-line @next/next/no-img-element -- 原图用于长按识别二维码，不经过压缩 */}
                    <img
                      src={safeQr}
                      alt={`${active.name} 二维码`}
                      className={isSpace ? 'sp-ch-qr-img' : 'mx-auto h-64 max-w-full object-contain'}
                    />
                  </a>
                  <p className={isSpace ? 'sp-ch-qr-hint' : 'mt-2 text-[12px] text-[#646b5b]'}>
                    {active.platform === 'wechat_mp'
                      ? '微信内长按二维码，或手机扫码关注'
                      : active.platform === 'wechat_channels'
                        ? '微信内长按二维码，或手机扫码打开视频号'
                        : '点开原图或长按识别二维码'}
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
                      {active.platform === 'xiaoyuzhou' ? '去小宇宙收听' : '访问网站'}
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
                        className={isSpace ? 'sp-ch-act' : 'w-full rounded-full border border-black/[0.12] px-4 py-2.5 text-[13.5px] wrap-anywhere text-[#1e3528] no-underline hover:bg-[#fafaf7]'}
                      >
                        {isWxArticle ? active.articleTitle || '阅读文章' : `打开${meta.label}主页`}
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
