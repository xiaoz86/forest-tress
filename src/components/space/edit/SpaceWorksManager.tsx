'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { normalizePastedUrl } from '@/lib/space/channels';
import {
  activityDeadlineDateInput, isActivityOpen,
  type ActivityMeta, type ActivityMode, type BlockMark,
} from '@/lib/space/edits';
import type { WorkKind } from '@/lib/space/portrait';
import type { Work } from '@/lib/supabase';
import './edit.css';

type Props = {
  memberId: string;
  works: Work[];
  split: Record<string, WorkKind>;
  activityMeta?: Record<string, ActivityMeta>;
  worksMark?: BlockMark;
  savedSplit?: Record<string, WorkKind>;
};

const GROUP_OPTIONS: { value: WorkKind; label: string }[] = [
  { value: 'work', label: '作品与项目（带封面大图卡片）' },
  { value: 'content', label: '在别处的我（列表索引）' },
  { value: 'service', label: '长期在做的（支持区）' },
  { value: 'activity', label: '我的活动（默认开放报名/咨询 · 同步社区广场）' },
];

/**
 * 个人空间编辑模式（/@slug?edit=1）专用：内联导入公众号代表作 / 新建与管理作品。
 * 创建时直接写入 /api/works 并同步更新当前空间的作品分组（/api/space/edits），全程无需跳页。
 */
export default function SpaceWorksManager({ memberId, works, split, activityMeta, worksMark, savedSplit }: Props) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [group, setGroup] = useState<WorkKind>('work');
  const [syncSquare, setSyncSquare] = useState(true);
  const [deadline, setDeadline] = useState('');
  const [actMode, setActMode] = useState<'' | ActivityMode>('');
  const [actPlace, setActPlace] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [importedCoverUrl, setImportedCoverUrl] = useState<string | null>(null);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [fetchHint, setFetchHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (filePreview) URL.revokeObjectURL(filePreview);
    };
  }, [filePreview]);

  const resetForm = () => {
    setEditingId(null);
    setUrl('');
    setTitle('');
    setDesc('');
    setGroup('work');
    setSyncSquare(true);
    setDeadline('');
    setActMode('');
    setActPlace('');
    setFile(null);
    if (filePreview) URL.revokeObjectURL(filePreview);
    setFilePreview(null);
    setImportedCoverUrl(null);
    setFetchingMeta(false);
    setFetchHint('');
    setErr('');
  };

  const openCreate = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEdit = (w: Work) => {
    resetForm();
    setEditingId(w.id);
    setUrl(w.url || '');
    setTitle(w.title);
    setDesc(w.desc || '');
    setGroup(split[w.id] ?? 'work');
    const meta = activityMeta?.[w.id];
    setSyncSquare(meta?.syncSquare !== false);
    setDeadline(activityDeadlineDateInput(meta?.deadline));
    setActMode(meta?.mode ?? '');
    setActPlace(meta?.place ?? '');
    setImportedCoverUrl(w.image_url || null);
    setFormOpen(true);
  };

  const fetchLinkMeta = async () => {
    const cleanUrl = normalizePastedUrl(url);
    if (cleanUrl !== url.trim()) setUrl(cleanUrl);
    if (!/^https:\/\//i.test(cleanUrl)) {
      setErr('请先粘贴以 https:// 开头的链接');
      return;
    }
    setFetchingMeta(true);
    setFetchHint('');
    setErr('');
    try {
      const res = await fetch('/api/works/parse-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodeId: memberId, url: cleanUrl }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok || !json.title) {
        setFetchHint('未能自动读取标题（可能受平台防爬限制），链接本身可用，请手动填写标题后保存。');
        return;
      }
      setTitle(json.title);
      if (!desc.trim() && json.desc) setDesc(json.desc);
      if (!file && json.coverUrl) setImportedCoverUrl(json.coverUrl);
      setFetchHint('已自动填入标题与封面 ✓');
    } catch {
      setFetchHint('读取失败，请检查网络或手动填写标题后保存。');
    } finally {
      setFetchingMeta(false);
    }
  };

  const saveWorkGroup = async (workId: string, nextGroup: WorkKind): Promise<boolean> => {
    // 作品分组仍停留在 AI 未确认草稿时，只持久化当前正在保存的这一条，不把其余 AI 猜测静默确认进广场
    const baseSplit = worksMark === 'ai' ? (savedSplit ?? {}) : split;
    const nextSplit: Record<string, WorkKind> = { ...baseSplit, [workId]: nextGroup };
    const payload: Record<string, unknown> = { op: 'set', block: 'works', value: nextSplit };
    if (nextGroup === 'activity') {
      const meta: ActivityMeta = {
        syncSquare,
        deadline: deadline.trim() || null,
      };
      if (actMode) meta.mode = actMode;
      if (actPlace.trim()) meta.place = actPlace.trim();
      payload.activityMeta = { [workId]: meta };
    }
    try {
      const res = await fetch(`/api/space/edits?id=${encodeURIComponent(memberId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return res.ok;
    } catch {
      return false;
    }
  };

  const submit = async () => {
    if (!title.trim()) {
      setErr('请填写标题（或先粘贴链接自动读取）');
      return;
    }
    const cleanUrl = url.trim() ? normalizePastedUrl(url) : '';
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      setErr('链接需以 http:// 或 https:// 开头');
      return;
    }
    setBusy(true);
    setErr('');
    const fd = new FormData();
    if (file) fd.set('file', file);
    else if (importedCoverUrl) fd.set('imageUrl', importedCoverUrl);

    try {
      let res: Response;
      if (editingId) {
        fd.set('title', title.trim());
        fd.set('desc', desc.trim());
        fd.set('url', cleanUrl);
        res = await fetch(
          `/api/works?nodeId=${encodeURIComponent(memberId)}&workId=${encodeURIComponent(editingId)}`,
          { method: 'PATCH', body: fd },
        );
      } else {
        fd.set('nodeId', memberId);
        fd.set('title', title.trim());
        if (desc.trim()) fd.set('desc', desc.trim());
        if (cleanUrl) fd.set('url', cleanUrl);
        res = await fetch('/api/works', { method: 'POST', body: fd });
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(json.error === 'too-many-works' ? '作品数量已达上限（24 条）' : json.error === 'bad-url' ? '链接格式不对，请以 http:// 或 https:// 开头' : '没有存上，过一会儿再试');
        return;
      }
      const savedId: string | undefined = editingId || json.work?.id;
      if (savedId) {
        const groupSaved = await saveWorkGroup(savedId, group);
        if (!groupSaved) {
          setEditingId(savedId);
          setErr('作品内容已保存，但展示分组或活动设置未存上，请再点一次保存');
          router.refresh();
          return;
        }
      }
      resetForm();
      setFormOpen(false);
      router.refresh();
    } catch {
      setErr('网络好像断了，检查一下再试');
    } finally {
      setBusy(false);
    }
  };

  const removeWork = async (workId: string) => {
    if (!window.confirm('确定删除这条作品？删除后不可撤销。')) return;
    setBusyId(workId);
    setErr('');
    try {
      const res = await fetch(
        `/api/works?nodeId=${encodeURIComponent(memberId)}&workId=${encodeURIComponent(workId)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) {
        setErr('删除失败，请稍后再试');
        return;
      }
      if (editingId === workId) {
        resetForm();
        setFormOpen(false);
      }
      router.refresh();
    } catch {
      setErr('网络好像断了，检查一下再试');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div id="space-works" className="ek" data-mark={works.length ? 'edited' : 'none'} data-editing={formOpen ? '' : undefined}>
      <div className="ek-bar">
        <span className="ek-label">作品与公众号代表作</span>
        <span className="ek-state" data-mark={works.length ? 'edited' : 'none'}>
          {works.length > 0 ? `共 ${works.length} 条` : '还没有添加'}
        </span>
        <span className="ek-acts">
          {!formOpen && (
            <button type="button" className="ek-btn is-main" onClick={openCreate}>
              ＋ 导入公众号文章 / 新建作品
            </button>
          )}
          {works.length > 0 && !formOpen && (
            <button type="button" className="ek-btn" onClick={() => setListOpen(v => !v)}>
              {listOpen ? '收起列表' : `管理已有 (${works.length})`}
            </button>
          )}
        </span>
      </div>

      {err && !formOpen && <p className="ek-err" role="alert">{err}</p>}

      {formOpen && (
        <div className="ek-form">
          <p className="ek-hint">
            粘贴公众号文章链接（https://mp.weixin.qq.com/s/...），一键读取标题、摘要与封面图；小程序个人页里点击即可原生直开阅读。
          </p>

          <label>
            文章或作品链接（选填）
            <div className="ek-row">
              <input
                value={url}
                disabled={busy}
                inputMode="url"
                placeholder="https://mp.weixin.qq.com/s/..."
                onChange={e => {
                  setUrl(e.target.value);
                  if (fetchHint) setFetchHint('');
                }}
                onBlur={() => {
                  const norm = normalizePastedUrl(url);
                  if (norm !== url.trim()) setUrl(norm);
                }}
              />
              <button
                type="button"
                className="ek-btn"
                disabled={busy || fetchingMeta || !/^https:\/\//i.test(normalizePastedUrl(url))}
                onClick={fetchLinkMeta}
              >
                {fetchingMeta ? '读取中…' : '自动读取标题与封面'}
              </button>
            </div>
          </label>
          {fetchHint && <p className="ek-hint" role="status">{fetchHint}</p>}

          <label>
            标题（必填）
            <input
              value={title}
              disabled={busy}
              maxLength={80}
              placeholder="如：在喧嚣里种一片自己的森林"
              onChange={e => setTitle(e.target.value)}
            />
          </label>

          <label>
            简介（选填）
            <textarea
              rows={2}
              value={desc}
              disabled={busy}
              maxLength={240}
              placeholder="一两句话说说这篇内容或项目是什么"
              onChange={e => setDesc(e.target.value)}
            />
          </label>

          <label>
            展示位置
            <select
              value={group}
              disabled={busy}
              onChange={e => setGroup(e.target.value as WorkKind)}
            >
              {GROUP_OPTIONS.map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>

          {group === 'activity' && (
            <div className="ek-act-opts">
              <label className="ek-check">
                <input
                  type="checkbox"
                  checked={syncSquare}
                  disabled={busy}
                  onChange={e => setSyncSquare(e.target.checked)}
                />
                <span>开放报名与咨询，并同步到社区广场</span>
              </label>
              {!syncSquare ? (
                <p className="ek-hint">已设为往期活动回顾，仅在个人页静态展示，不开放报名也不同步广场。</p>
              ) : (
                <>
                  <label>
                    报名截止日期（选填，留空则一直开放）
                    <div className="ek-row">
                      <input
                        type="date"
                        value={deadline}
                        disabled={busy}
                        onChange={e => setDeadline(e.target.value)}
                      />
                      {deadline && (
                        <button type="button" className="ek-btn is-quiet" disabled={busy} onClick={() => setDeadline('')}>
                          清空（长期开放）
                        </button>
                      )}
                    </div>
                  </label>
                  <div className="ek-grid">
                    <label>
                      活动形式
                      <select
                        value={actMode}
                        disabled={busy}
                        onChange={e => setActMode(e.target.value as '' | ActivityMode)}
                      >
                        <option value="">自动识别</option>
                        <option value="both">线上线下均可</option>
                        <option value="offline">线下</option>
                        <option value="online">线上</option>
                      </select>
                    </label>
                    <label>
                      地点（选填）
                      <input
                        value={actPlace}
                        disabled={busy}
                        maxLength={40}
                        placeholder="如：杭州莫干山"
                        onChange={e => setActPlace(e.target.value)}
                      />
                    </label>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="ek-channel-qr-row">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              hidden
              onChange={e => {
                const f = e.target.files?.[0] || null;
                e.target.value = '';
                setFile(f);
                if (f) setImportedCoverUrl(null);
                if (filePreview) URL.revokeObjectURL(filePreview);
                setFilePreview(f ? URL.createObjectURL(f) : null);
              }}
            />
            {(filePreview || importedCoverUrl) && (
              // eslint-disable-next-line @next/next/no-img-element -- 封面缩略预览
              <img
                src={filePreview || importedCoverUrl!}
                alt="封面预览"
                className="ek-channel-qr-thumb"
              />
            )}
            <button
              type="button"
              className="ek-btn"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              {file || importedCoverUrl ? '更换封面图' : '上传封面图 / 海报二维码'}
            </button>
          </div>

          {err && <p className="ek-err" role="alert">{err}</p>}

          <div className="ek-row">
            <button type="button" className="ek-btn is-main" disabled={busy} onClick={submit}>
              {busy ? '保存中…' : editingId ? '保存修改' : '存好'}
            </button>
            <button type="button" className="ek-btn is-quiet" disabled={busy} onClick={() => { resetForm(); setFormOpen(false); }}>
              取消
            </button>
          </div>
        </div>
      )}

      {listOpen && works.length > 0 && (
        <ul className="ek-worklist">
          {works.map(w => {
            const isAct = (split[w.id] ?? 'work') === 'activity';
            const meta = activityMeta?.[w.id];
            const openAct = isAct && isActivityOpen(meta);
            const ddl = isAct ? activityDeadlineDateInput(meta?.deadline) : '';
            const actTag = !isAct
              ? null
              : !openAct
                ? '往期回顾'
                : ddl
                  ? `截止 ${ddl}`
                  : '长期开放 · 已同步广场';
            return (
            <li key={w.id} className="ek-workitem">
              <div className="ek-workitem-main">
                <strong>
                  {w.title}
                  {actTag && <span className={`ek-act-tag ${openAct ? '' : 'is-past'}`}>{actTag}</span>}
                </strong>
                {w.url && <small>{w.url}</small>}
              </div>
              <div className="ek-workitem-acts">
                <button type="button" className="ek-btn" disabled={busyId === w.id} onClick={() => openEdit(w)}>
                  编辑
                </button>
                <button type="button" className="ek-btn is-quiet" disabled={busyId === w.id} onClick={() => removeWork(w.id)}>
                  {busyId === w.id ? '删除中…' : '删除'}
                </button>
              </div>
            </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
