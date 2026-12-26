'use client';

import { useRef, useState } from 'react';
import {
  CHANNEL_PLATFORM_META,
  cleanChannelDisplayName,
  isWechatArticleUrl,
  type ChannelItem,
} from '@/lib/space/channels';
import { isDisplayableImage } from '@/lib/space/story';

type Props = {
  channels: ChannelItem[];
  variant?: 'space' | 'creator';
};

export default function ChannelBar({ channels, variant = 'space' }: Props) {
  const [active, setActive] = useState<ChannelItem | null>(null);
  const [copied, setCopied] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  if (!channels || channels.length === 0) return null;

  const openCard = (ch: ChannelItem) => {
    setCopied(false);
    setActive(ch);
    const d = dialogRef.current;
    if (d && typeof d.showModal === 'function' && !d.open) {
      d.showModal();
    }
  };

  const closeCard = () => {
    const d = dialogRef.current;
    if (d && d.open) d.close();
    setActive(null);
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

  const isSpace = variant === 'space';

  return (
    <>
      <div
        className={
          isSpace
            ? 'sp-channels'
            : 'mt-6 flex flex-wrap justify-center gap-2'
        }
        aria-label="自媒体与渠道"
      >
        {channels.map(ch => {
          const meta = CHANNEL_PLATFORM_META[ch.platform];
          const displayName = cleanChannelDisplayName(ch.platform, ch.name);
          const safeQr = isDisplayableImage(ch.qrUrl) ? ch.qrUrl : '';
          const directLink = !safeQr && Boolean(ch.url);
          const cls = isSpace
            ? 'sp-ch-pill'
            : 'inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/90 px-3.5 py-1.5 text-[12.5px] text-forest-deep shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-colors hover:border-forest-mid/40 hover:bg-white';
          const tagCls = isSpace
            ? 'sp-ch-tag'
            : 'text-[11px] font-medium text-moss';
          const arrowCls = isSpace
            ? 'sp-ch-arrow'
            : 'text-[11px] text-text-light';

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
              onClick={() => openCard(ch)}
              className={cls}
            >
              <span className={tagCls}>{meta.shortLabel}</span>
              <span>{displayName}</span>
              <span className={arrowCls} aria-hidden>{safeQr ? '码' : '·'}</span>
            </button>
          );
        })}
      </div>

      <dialog
        ref={dialogRef}
        className={isSpace ? 'sp-peek sp-ch-dialog' : 'm-auto w-[min(92vw,380px)] rounded-2xl border border-black/[0.08] bg-white p-0 shadow-2xl backdrop:bg-black/50'}
        aria-label={active ? active.name : '自媒体名片'}
        onClick={e => {
          if (e.target === e.currentTarget) closeCard();
        }}
        onClose={() => {
          setActive(null);
          setCopied(false);
        }}
      >
        {active && (() => {
          const meta = CHANNEL_PLATFORM_META[active.platform];
          const copyValue = active.handle && !(active.platform === 'wechat_channels' && /^sph/i.test(active.handle))
            ? active.handle
            : active.name;
          const copyLabel = active.handle && !(active.platform === 'wechat_channels' && /^sph/i.test(active.handle))
            ? `复制账号：${active.handle}`
            : `复制${meta.label}名称`;
          const isWxArticle = isWechatArticleUrl(active.url);
          const safeQr = isDisplayableImage(active.qrUrl) ? active.qrUrl : '';
          const preferUrlPrimary = active.platform === 'website' && Boolean(active.url);
          return (
            <div className={isSpace ? 'sp-ch-dialog-in' : 'relative p-6 text-center text-[#1e3528]'}>
              <button
                type="button"
                onClick={closeCard}
                aria-label="关闭"
                className={isSpace ? 'sp-peek-close sp-ch-close' : 'absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.06] text-xl leading-none text-[#46574b] hover:bg-black/[0.1]'}
              >
                ×
              </button>
              <p className={isSpace ? 'sp-ch-dialog-tag' : 'text-[11px] font-medium tracking-[0.14em] text-[#5f7357]'}>
                {meta.label}
              </p>
              <h3 className={isSpace ? 'sp-ch-dialog-title' : 'mt-1.5 text-[20px] font-medium text-[#1e3528]'}>
                {active.name}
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
                    className={isSpace ? 'sp-ch-qr-img' : 'mx-auto max-h-[280px] w-auto max-w-full rounded-lg'}
                  />
                  <p className={isSpace ? 'sp-ch-qr-hint' : 'mt-2 text-[12px] text-[#646b5b]'}>
                    {active.platform === 'wechat_mp'
                      ? '微信内长按二维码，或手机扫码即可关注公众号'
                      : active.platform === 'wechat_channels'
                        ? '微信内长按二维码，或手机扫码即可打开视频号'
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
              <p className={isSpace ? 'sp-ch-dialog-hint' : 'mt-3 text-[11.5px] leading-relaxed text-[#646b5b]'}>
                {meta.appHint}
              </p>
            </div>
          );
        })()}
      </dialog>
    </>
  );
}
