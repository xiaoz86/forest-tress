'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import {
  CHANNEL_PLATFORM_META,
  CHANNEL_PLATFORM_ORDER,
  LIMITS_CHANNEL,
  cleanChannelDisplayName,
  detectPlatformFromUrl,
  isWechatArticleUrl,
  normalizePastedUrl,
  type ChannelItem,
  type ChannelPlatform,
} from '@/lib/space/channels';
import { isDisplayableImage } from '@/lib/space/story';
import type { Work } from '@/lib/supabase';
import './edit.css';

type Props = {
  id?: string;
  memberId: string;
  value: ChannelItem[];
  variant?: 'space' | 'creator';
  /** 已有作品：用于一键识别并带入「公众号：xxx / 播客《xxx》 / 小红书」等自媒体渠道 */
  legacyWorks?: Work[];
};

function inferPlatformFromWork(w: Work): ChannelPlatform | null {
  const t = w.title.trim();
  const isNamedMp = /^(?:微信)?公众号\s*[:：·\-—\s]/i.test(t);
  // 单篇公众号代表作文章不是公众号名片，不混入渠道候选（除非标题显式写了「公众号：xxx」）
  if (isWechatArticleUrl(w.url) && !isNamedMp) return null;
  if (isNamedMp) return 'wechat_mp';
  const byUrl = detectPlatformFromUrl(w.url);
  if (byUrl) return byUrl;
  if (/^(?:微信)?视频号\s*[:：·\-—\s]/i.test(t)) return 'wechat_channels';
  if (/^小红书\s*[:：·\-—\s]/i.test(t)) return 'xiaohongshu';
  if (/^(?:小宇宙|播客)\s*[:：·\-—\s《「]/i.test(t)) return 'xiaoyuzhou';
  if (/^(?:B站|bilibili|哔哩哔哩)\s*[:：·\-—\s]/i.test(t)) return 'bilibili';
  if (/^抖音\s*[:：·\-—\s]/i.test(t)) return 'douyin';
  if (/^知识星球\s*[:：·\-—\s]/i.test(t)) return 'zsxq';
  return null;
}

function buildSuggestions(works: Work[] | undefined, existing: ChannelItem[]): ChannelItem[] {
  if (!works || works.length === 0) return [];
  const usedNames = new Set(existing.map(c => `${c.platform}:${cleanChannelDisplayName(c.platform, c.name).toLowerCase()}`));
  const out: ChannelItem[] = [];
  for (const w of works) {
    const platform = inferPlatformFromWork(w);
    if (!platform) continue;
    const cleanName = cleanChannelDisplayName(platform, w.title);
    const key = `${platform}:${cleanName.toLowerCase()}`;
    if (usedNames.has(key)) continue;
    usedNames.add(key);
    // 仅当作品无外链且有可显示图片（即海报二维码作品）时才带入 qrUrl，避免误把文章/播客封面配图当成二维码
    const qrUrl = !w.url && isDisplayableImage(w.image_url) ? w.image_url!.trim() : '';
    out.push({
      id: `ch_${Math.random().toString(36).slice(2, 10)}`,
      platform,
      name: cleanName.slice(0, LIMITS_CHANNEL.name),
      handle: '',
      note: (w.desc || '').trim().slice(0, LIMITS_CHANNEL.note),
      url: (w.url || '').trim(),
      qrUrl,
    });
  }
  return out;
}

const blankChannel = (platform: ChannelPlatform = 'wechat_mp'): ChannelItem => ({
  id: `ch_${Math.random().toString(36).slice(2, 10)}`,
  platform,
  name: '',
  handle: '',
  note: '',
  url: '',
  qrUrl: '',
});

export default function ChannelsEditor({ id, memberId, value, variant = 'space', legacyWorks }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [items, setItems] = useState<ChannelItem[]>(value);
  const [busy, setBusy] = useState(false);
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadTargetIdx = useRef<number | null>(null);

  const openEditor = () => {
    setErr('');
    setItems(value.length > 0 ? value.map(x => ({ ...x })) : [blankChannel('wechat_mp')]);
    setEditing(true);
  };

  const setField = <K extends keyof ChannelItem>(idx: number, key: K, val: ChannelItem[K]) => {
    setItems(xs => xs.map((x, i) => {
      if (i !== idx) return x;
      const next = { ...x, [key]: val };
      if (next.platform !== x.platform || normalizePastedUrl(next.url) !== normalizePastedUrl(x.url)) {
        delete next.articleTitle;
      }
      return next;
    }));
  };

  const move = (idx: number, dir: -1 | 1) => {
    setItems(xs => {
      const target = idx + dir;
      if (target < 0 || target >= xs.length) return xs;
      const next = [...xs];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleUploadQr = async (file: File) => {
    const idx = uploadTargetIdx.current;
    if (idx === null) return;
    setUploadingIdx(idx);
    setErr('');
    try {
      const fd = new FormData();
      fd.set('nodeId', memberId);
      fd.set('file', file);
      const res = await fetch('/api/space/channel-qr', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.qrUrl) {
        setErr(data.message || '二维码上传失败，请改用 JPG 或 PNG 再试');
        return;
      }
      setField(idx, 'qrUrl', data.qrUrl);
    } catch {
      setErr('网络好像断了，二维码没有上传成功');
    } finally {
      setUploadingIdx(null);
      uploadTargetIdx.current = null;
    }
  };

  const withArticleTitle = async (item: ChannelItem) => {
    const url = normalizePastedUrl(item.url);
    if (item.platform !== 'wechat_mp' || !isWechatArticleUrl(url) || item.articleTitle?.trim()) return item;
    if (value.some(old => old.id === item.id && old.url === url && old.platform === item.platform)) return item;
    try {
      const res = await fetch('/api/works/parse-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodeId: memberId, url, titleOnly: true }),
      });
      const meta = await res.json();
      if (res.ok && meta.isWechatArticle && meta.title) return { ...item, articleTitle: meta.title };
    } catch {
      // 微信未返回标题时仍保存链接。
    }
    return item;
  };

  const save = async () => {
    setBusy(true);
    setErr('');
    try {
      const res = await fetch(`/api/space/edits?id=${encodeURIComponent(memberId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'channels', value: await Promise.all(items.map(withArticleTitle)) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.message || '没有存上，过一会儿再试');
        return;
      }
      setEditing(false);
      router.refresh();
    } catch {
      setErr('网络好像断了，检查一下再试');
    } finally {
      setBusy(false);
    }
  };

  const rootCls = variant === 'creator' ? 'ek ek-creator-wrap' : 'ek';
  const suggestions = buildSuggestions(legacyWorks, editing ? items : value);

  const importSuggestions = () => {
    setItems(xs => {
      // 自动清理完全空白的占位首行，避免一键带入后留一个空必填框
      const next = xs.filter(x => x.name.trim() || x.handle.trim() || x.url.trim() || x.qrUrl.trim());
      return [...next, ...buildSuggestions(legacyWorks, next)].slice(0, LIMITS_CHANNEL.maxItems);
    });
  };

  return (
    <div id={id} className={rootCls} data-mark={value.length ? 'edited' : 'none'}>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        hidden
        onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handleUploadQr(f);
        }}
      />

      <div className="ek-bar">
        <span className="ek-label">我的自媒体</span>
        <span className="ek-hint-inline">
          {value.length > 0
            ? `已添加 ${value.length} 个渠道 · 个人页首屏显示入口，完整账号在页尾展示`
            : '添加公众号、视频号或播客，让访客从「在别处找到我」查看你的账号'}
        </span>
        <span className="ek-acts">
          {!editing && (
            <button type="button" className={`ek-btn ${value.length === 0 ? 'is-main' : ''}`} onClick={openEditor}>
              {value.length > 0 ? '改' : '＋ 添加公众号 / 视频号 / 自媒体'}
            </button>
          )}
        </span>
      </div>

      {!editing && value.length === 0 && suggestions.length > 0 && (
        <p className="ek-hint" style={{ marginTop: 6 }}>
          检测到你有 {suggestions.length} 个可直接带入的自媒体（如「{suggestions[0].name}」），点上方按钮带入，保存后会在个人页末尾展示。
        </p>
      )}

      {err && !editing && <p className="ek-err" role="alert">{err}</p>}

      {editing && (
        <div className="ek-form">
          <p className="ek-hint">
            默认公开展示。公众号建议同时上传二维码（小程序长按 1 秒即可识别关注）并贴一篇代表文章链接（小程序内一键原生直开阅读）；视频号上传名片码同样可长按直达。
          </p>
          {suggestions.length > 0 && (
            <button
              type="button"
              className="ek-btn is-main"
              style={{ justifySelf: 'start' }}
              disabled={busy || items.length >= LIMITS_CHANNEL.maxItems}
              onClick={importSuggestions}
            >
              ＋ 一键带入已有作品中的自媒体（{suggestions.map(s => s.name).join('、').slice(0, 28)}）
            </button>
          )}

          {items.map((it, idx) => {
            const meta = CHANNEL_PLATFORM_META[it.platform];
            const uploading = uploadingIdx === idx;
            return (
              <fieldset key={it.id} className="ek-svc ek-channel-card">
                <legend>
                  渠道 {idx + 1} · {meta.label}
                </legend>
                <div className="ek-grid ek-channel-top">
                  <label>
                    平台
                    <select
                      value={it.platform}
                      disabled={busy}
                      onChange={e => setField(idx, 'platform', e.target.value as ChannelPlatform)}
                    >
                      {CHANNEL_PLATFORM_ORDER.map(p => (
                        <option key={p} value={p}>{CHANNEL_PLATFORM_META[p].label}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    名称（必填）
                    <input
                      value={it.name}
                      disabled={busy}
                      maxLength={LIMITS_CHANNEL.name}
                      placeholder={meta.namePlaceholder}
                      onChange={e => setField(idx, 'name', e.target.value)}
                    />
                  </label>
                </div>

                <label>
                  {meta.handleLabel}
                  <input
                    value={it.handle}
                    disabled={busy}
                    maxLength={LIMITS_CHANNEL.handle}
                    placeholder={meta.handlePlaceholder}
                    onChange={e => setField(idx, 'handle', e.target.value)}
                  />
                </label>

                <label>
                  {meta.urlLabel}
                  <input
                    value={it.url}
                    disabled={busy}
                    maxLength={LIMITS_CHANNEL.url}
                    inputMode="url"
                    placeholder={meta.urlPlaceholder}
                    onChange={e => setField(idx, 'url', e.target.value)}
                  />
                </label>

                {it.platform === 'wechat_mp' && isWechatArticleUrl(normalizePastedUrl(it.url)) && (
                  <label>
                    代表文章标题
                    <input
                      value={it.articleTitle ?? ''}
                      disabled={busy}
                      maxLength={LIMITS_CHANNEL.articleTitle}
                      placeholder="可填写原文标题，新链接保存时会尝试自动读取"
                      onChange={e => setField(idx, 'articleTitle', e.target.value)}
                    />
                  </label>
                )}

                <label>
                  一句简介（选填）
                  <input
                    value={it.note}
                    disabled={busy}
                    maxLength={LIMITS_CHANNEL.note}
                    placeholder="如：每周一篇正念与教练随笔"
                    onChange={e => setField(idx, 'note', e.target.value)}
                  />
                </label>

                <div className="ek-channel-qr-row">
                  {it.qrUrl && (
                    // eslint-disable-next-line @next/next/no-img-element -- 二维码缩略预览
                    <img src={it.qrUrl} alt="二维码预览" className="ek-channel-qr-thumb" />
                  )}
                  <button
                    type="button"
                    className="ek-btn"
                    disabled={busy || uploading}
                    onClick={() => {
                      uploadTargetIdx.current = idx;
                      fileRef.current?.click();
                    }}
                  >
                    {uploading ? '上传中…' : it.qrUrl ? '更换二维码' : '上传二维码（推荐）'}
                  </button>
                  {it.qrUrl && (
                    <button
                      type="button"
                      className="ek-btn is-quiet"
                      disabled={busy || uploading}
                      onClick={() => setField(idx, 'qrUrl', '')}
                    >
                      移除二维码
                    </button>
                  )}
                </div>

                <div className="ek-row">
                  <button
                    type="button"
                    className="ek-btn is-quiet"
                    disabled={busy || idx === 0}
                    onClick={() => move(idx, -1)}
                    aria-label="上移"
                  >
                    ↑ 上移
                  </button>
                  <button
                    type="button"
                    className="ek-btn is-quiet"
                    disabled={busy || idx === items.length - 1}
                    onClick={() => move(idx, 1)}
                    aria-label="下移"
                  >
                    ↓ 下移
                  </button>
                  <button
                    type="button"
                    className="ek-btn is-quiet"
                    disabled={busy}
                    onClick={() => setItems(xs => xs.filter((_, i) => i !== idx))}
                  >
                    删除
                  </button>
                </div>
              </fieldset>
            );
          })}

          {items.length < LIMITS_CHANNEL.maxItems && (
            <button
              type="button"
              className="ek-add"
              disabled={busy}
              onClick={() => setItems(xs => [...xs, blankChannel(xs.length === 0 ? 'wechat_mp' : xs.length === 1 ? 'wechat_channels' : 'xiaohongshu')])}
            >
              ＋ 添加一个自媒体渠道
            </button>
          )}

          {err && <p className="ek-err" role="alert">{err}</p>}

          <div className="ek-row">
            <button type="button" className="ek-btn is-main" disabled={busy || uploadingIdx !== null} onClick={save}>
              {busy ? '保存中…' : '存好'}
            </button>
            <button type="button" className="ek-btn is-quiet" disabled={busy} onClick={() => setEditing(false)}>
              算了
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
