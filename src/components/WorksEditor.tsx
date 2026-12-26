'use client';

import { dict } from '@/i18n';
import type { Locale } from '@/lib/locale';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { normalizePastedUrl } from '@/lib/space/channels';
import type { Work } from '@/lib/supabase';

type Props = {
  nodeId: string;
  works: Work[];
  mode: 'owner' | 'admin';
  /** 字典里有函数，跨不过 server → client 序列化边界，所以只收 locale */
  locale: Locale;
};

function errorText(code: string, t: WorksCopy): string {
  const map: Record<string, string> = {
    forbidden: t.error.forbidden,
    'missing-title': t.error.missingTitle,
    'bad-url': t.error.badUrl,
    'bad-file-type': t.error.badFileType,
    'file-too-large': t.error.fileTooLarge,
    'too-many-works': t.error.tooManyWorks,
    'column-missing': t.error.columnMissing,
    'upload-failed': t.error.uploadFailed,
    'db-update-failed': t.error.saveFailed,
    'node-not-found': t.error.nodeNotFound,
    'work-not-found': t.error.workNotFound,
    'nothing-to-update': t.error.nothingToUpdate,
  };
  return map[code] || t.error.saveFailed;
}

type WorksCopy = ReturnType<typeof dict>['creatorDetail']['worksEditor'];

export default function WorksEditor({ nodeId, works, mode, locale }: Props) {
  const t = useMemo(() => dict(locale).creatorDetail.worksEditor, [locale]);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [importedCoverUrl, setImportedCoverUrl] = useState<string | null>(null);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [fetchHint, setFetchHint] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const rowFileRef = useRef<HTMLInputElement>(null);
  const rowFileTargetId = useRef<string | null>(null);

  // 释放 ObjectURL，避免内存泄漏
  useEffect(() => {
    return () => {
      if (filePreview) URL.revokeObjectURL(filePreview);
    };
  }, [filePreview]);

  const reset = () => {
    setEditingId(null);
    setTitle('');
    setDesc('');
    setUrl('');
    setFile(null);
    if (filePreview) URL.revokeObjectURL(filePreview);
    setFilePreview(null);
    setImportedCoverUrl(null);
    setFetchingMeta(false);
    setFetchHint(null);
    setError(null);
  };

  const openCreate = () => {
    reset();
    setOpen(true);
  };

  const openEdit = (w: Work) => {
    reset();
    setEditingId(w.id);
    setTitle(w.title);
    setDesc(w.desc || '');
    setUrl(w.url || '');
    setOpen(true);
  };

  const fetchLinkMeta = async () => {
    const cleanUrl = normalizePastedUrl(url);
    if (cleanUrl !== url.trim()) setUrl(cleanUrl);
    if (!/^https:\/\//i.test(cleanUrl)) {
      setError(t.error.badUrl);
      return;
    }
    setFetchingMeta(true);
    setFetchHint(null);
    setError(null);
    try {
      const res = await fetch('/api/works/parse-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodeId, url: cleanUrl }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFetchHint(json.message || t.field.fetchMetaFallback);
        return;
      }
      if (!json.ok || !json.title) {
        setFetchHint(t.field.fetchMetaFallback);
        return;
      }
      setTitle(json.title);
      if (!desc.trim() && json.desc) setDesc(json.desc);
      if (!file && json.coverUrl) setImportedCoverUrl(json.coverUrl);
      setFetchHint(t.field.fetchedMeta);
    } catch {
      setFetchHint(t.field.fetchMetaFallback);
    } finally {
      setFetchingMeta(false);
    }
  };

  const submit = async () => {
    if (!title.trim()) {
      setError(t.error.missingTitle);
      return;
    }
    setSubmitting(true);
    setError(null);
    const fd = new FormData();
    if (file) fd.set('file', file);
    else if (importedCoverUrl) fd.set('imageUrl', importedCoverUrl);

    const cleanUrl = url.trim() ? normalizePastedUrl(url) : '';
    try {
      let res: Response;
      if (editingId) {
        // 编辑：只发送可能变化的文本字段；图片仅当用户选了新文件时才更新
        fd.set('title', title.trim());
        fd.set('desc', desc.trim());
        fd.set('url', cleanUrl);
        res = await fetch(
          `/api/works?nodeId=${encodeURIComponent(nodeId)}&workId=${encodeURIComponent(editingId)}`,
          { method: 'PATCH', body: fd },
        );
      } else {
        fd.set('nodeId', nodeId);
        fd.set('title', title.trim());
        if (desc.trim()) fd.set('desc', desc.trim());
        if (cleanUrl) fd.set('url', cleanUrl);
        res = await fetch('/api/works', { method: 'POST', body: fd });
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(errorText(json.error, t));
      } else {
        reset();
        setOpen(false);
        router.refresh();
      }
    } catch {
      setError(t.error.saveFailed);
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (workId: string) => {
    if (!confirm(t.confirmDelete)) return;
    setBusyId(workId);
    try {
      const res = await fetch(
        `/api/works?nodeId=${encodeURIComponent(nodeId)}&workId=${encodeURIComponent(workId)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        alert(errorText(json.error, t));
      } else {
        router.refresh();
      }
    } catch {
      alert(t.error.deleteFailed);
    } finally {
      setBusyId(null);
    }
  };

  const replaceCover = async (workId: string, f: File) => {
    setBusyId(workId);
    try {
      const fd = new FormData();
      fd.set('file', f);
      const res = await fetch(
        `/api/works?nodeId=${encodeURIComponent(nodeId)}&workId=${encodeURIComponent(workId)}`,
        { method: 'PATCH', body: fd },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(errorText(json.error, t));
      } else {
        router.refresh();
      }
    } catch {
      alert(t.error.coverFailed);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mt-5">
      {/* 操作栏 */}
      <div className="flex items-center justify-between gap-3 px-1">
        <p className="text-[12px] text-text-light">
          {mode === 'admin' ? t.adminMode : t.ownerOnly}
        </p>
        {!open && (
          <button
            type="button"
            onClick={openCreate}
            className="text-[13px] font-medium px-4 py-2 rounded-full bg-forest-deep text-white hover:bg-forest-mid transition-colors"
          >
            {t.add}
          </button>
        )}
      </div>

      {/* 表单（创建或编辑） */}
      {open && (
        <div className="mt-4 rounded-2xl border border-black/[0.08] bg-white p-5 max-md:p-4 shadow-[0_2px_18px_rgba(0,0,0,0.04)]">
          <div className="text-[12px] text-text-light mb-3">
            {editingId ? t.editTitle : t.newTitle}
          </div>
          <div className="grid gap-3">
            <Field label={t.field.url}>
              <div className="flex items-center gap-2 max-sm:flex-col max-sm:items-stretch">
                <input
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    if (fetchHint) setFetchHint(null);
                  }}
                  onBlur={() => {
                    const norm = normalizePastedUrl(url);
                    if (norm !== url.trim()) setUrl(norm);
                  }}
                  placeholder="https://mp.weixin.qq.com/s/..."
                  className="min-w-0 flex-1 rounded-md border border-black/[0.1] bg-[#fafaf7] px-3 py-2 text-[14px] focus:outline-none focus:border-forest-mid"
                />
                <button
                  type="button"
                  onClick={fetchLinkMeta}
                  disabled={fetchingMeta || submitting || !/^https:\/\//i.test(normalizePastedUrl(url))}
                  className="shrink-0 rounded-md border border-forest-mid/30 bg-[#f2f6ef] px-3 py-2 text-[12.5px] font-medium text-forest-deep hover:bg-[#e5eee0] disabled:opacity-45 transition-colors"
                >
                  {fetchingMeta ? t.field.fetchingMeta : t.field.fetchMeta}
                </button>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-text-light">
                {fetchHint || t.field.importHint}
              </p>
            </Field>

            <Field label={t.field.title}>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t.field.titlePlaceholder}
                maxLength={80}
                className="w-full rounded-md border border-black/[0.1] bg-[#fafaf7] px-3 py-2 text-[14px] focus:outline-none focus:border-forest-mid"
              />
            </Field>

            <Field label={t.field.desc}>
              <textarea
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder={t.field.descPlaceholder}
                maxLength={240}
                rows={2}
                className="w-full rounded-md border border-black/[0.1] bg-[#fafaf7] px-3 py-2 text-[14px] resize-y focus:outline-none focus:border-forest-mid"
              />
            </Field>

            <Field label={editingId ? t.field.coverEdit : t.field.coverNew}>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="text-[13px] px-3 py-2 rounded-md border border-black/[0.1] bg-white hover:bg-[#fafaf7]"
                >
                  {file || importedCoverUrl ? t.field.replace : t.field.pick}
                </button>
                {(filePreview || importedCoverUrl) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={filePreview || importedCoverUrl!}
                    alt={t.field.previewAlt}
                    className="w-12 h-12 rounded object-cover ring-1 ring-black/[0.08]"
                  />
                )}
                {file && (
                  <span className="text-[12px] text-text-light truncate max-w-[200px]">
                    {file.name}
                  </span>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setFile(f);
                  if (f) setImportedCoverUrl(null);
                  if (filePreview) URL.revokeObjectURL(filePreview);
                  setFilePreview(f ? URL.createObjectURL(f) : null);
                  e.target.value = '';
                }}
              />
            </Field>

            {error && <p className="text-[12px] text-coral">{error}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  reset();
                  setOpen(false);
                }}
                disabled={submitting}
                className="text-[13px] px-4 py-2 rounded-full text-text-light hover:text-forest-deep"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={submitting}
                className="text-[13px] font-medium px-5 py-2 rounded-full bg-forest-deep text-white hover:bg-forest-mid disabled:opacity-50 transition-colors"
              >
                {submitting ? t.saving : editingId ? t.saveChanges : t.save}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 已发布作品 — 行式编辑器 */}
      {works.length > 0 && (
        <div className="mt-5 px-1">
          <div className="text-[11px] text-text-light mb-2.5 tracking-wide">
            {t.published(works.length)}
          </div>
          <ul className="divide-y divide-black/[0.05] border-y border-black/[0.05]">
            {works.map((w) => {
              const busy = busyId === w.id;
              return (
                <li key={w.id} className="flex items-center gap-3 py-3">
                  {/* 缩略图 */}
                  <div className="shrink-0 w-12 h-12 rounded-md overflow-hidden ring-1 ring-black/[0.06] bg-[#fafaf7]">
                    {w.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={w.image_url}
                        alt={w.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[10px] text-text-light/70">
                        {t.noImage}
                      </div>
                    )}
                  </div>

                  {/* 标题 + 链接预览 */}
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] text-forest-deep font-medium truncate">
                      {w.title}
                    </div>
                    <div className="text-[11.5px] text-text-light truncate">
                      {w.url || (w.desc ? w.desc : t.noLinkNoDesc)}
                    </div>
                  </div>

                  {/* 操作 */}
                  <div className="shrink-0 flex items-center gap-1">
                    <RowAction
                      onClick={() => {
                        rowFileTargetId.current = w.id;
                        rowFileRef.current?.click();
                      }}
                      disabled={busy}
                      label={t.action.cover}
                    >
                      📷
                    </RowAction>
                    <RowAction
                      onClick={() => openEdit(w)}
                      disabled={busy}
                      label={t.action.text}
                    >
                      ✎
                    </RowAction>
                    <RowAction
                      onClick={() => remove(w.id)}
                      disabled={busy}
                      label={t.action.remove}
                      danger
                    >
                      {busy ? '…' : '×'}
                    </RowAction>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* 隐藏的封面替换 input — 复用一个 ref，根据 rowFileTargetId 决定目标 */}
          <input
            ref={rowFileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] || null;
              const target = rowFileTargetId.current;
              e.target.value = '';
              rowFileTargetId.current = null;
              if (f && target) replaceCover(target, f);
            }}
          />
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="text-[11px] font-semibold tracking-[0.14em] uppercase text-text-light mb-1.5">
        {label}
      </div>
      {children}
    </label>
  );
}

function RowAction({
  onClick,
  disabled,
  label,
  children,
  danger,
}: {
  onClick: () => void;
  disabled?: boolean;
  label: string;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`w-7 h-7 inline-flex items-center justify-center rounded-md text-[13px] text-text-light hover:bg-[#f3f1ea] disabled:opacity-40 ${
        danger ? 'hover:text-coral hover:bg-coral/10' : 'hover:text-forest-deep'
      }`}
    >
      {children}
    </button>
  );
}
