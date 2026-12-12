import React, { useMemo, useState } from 'react';
import { Download, Eye, Edit3, Pin, Plus, Search, Trash2 } from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import { formatDateVi, getMondayOfWeek, getVietnamNow, parseIsoToVnLocal } from '@/domain/dateUtils';

/**
 * Pure React safe Markdown renderer (zero dangerouslySetInnerHTML, immune to XSS).
 */
function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded text-xs font-mono"
          style={{ backgroundColor: 'var(--wf-surface-muted)' }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SafeMarkdownPreview({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-2" />;
        if (trimmed.startsWith('### ')) {
          return (
            <h3 key={i} className="text-base font-bold mt-2">
              {renderInlineMarkdown(trimmed.slice(4))}
            </h3>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h2 key={i} className="text-lg font-bold mt-2">
              {renderInlineMarkdown(trimmed.slice(3))}
            </h2>
          );
        }
        if (trimmed.startsWith('# ')) {
          return (
            <h1 key={i} className="text-xl font-bold mt-2">
              {renderInlineMarkdown(trimmed.slice(2))}
            </h1>
          );
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={i} className="flex items-start gap-2 pl-2">
              <span style={{ color: 'var(--wf-primary)' }}>•</span>
              <span>{renderInlineMarkdown(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

export function NotesPage() {
  const notes = useAppStore((s) => s.notes);
  const tasks = useAppStore((s) => s.tasks);
  const addNote = useAppStore((s) => s.addNote);
  const updateNote = useAppStore((s) => s.updateNote);
  const deleteNote = useAppStore((s) => s.deleteNote);
  const togglePinNote = useAppStore((s) => s.togglePinNote);
  const showToast = useAppStore((s) => s.showToast);

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(notes[0]?.id ?? null);
  const [previewMode, setPreviewMode] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [saveNotice, setSaveNotice] = useState('');

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...notes]
      .filter((n) => {
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          n.body.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [notes, search]);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? null,
    [notes, selectedId],
  );

  const handleCreateNote = () => {
    const todayStr = getVietnamNow().dateStr;
    const created = addNote({
      title: 'Ghi chú mới',
      body: '## Ý chính\n- ',
      pinned: false,
      tags: [],
      date: todayStr,
      week: getMondayOfWeek(todayStr),
    });
    setSelectedId(created.id);
    setPreviewMode(false);
    showToast('Đã tạo ghi chú mới', { canUndo: true });
  };

  const handleAutoUpdate = (id: string, patch: Parameters<typeof updateNote>[1]) => {
    updateNote(id, patch);
    setSaveNotice('Đã tự động lưu');
  };

  const handleExportMarkdown = () => {
    if (!selectedNote) return;
    const md = `# ${selectedNote.title}\n\n${selectedNote.body}\n`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedNote.title.replace(/[^\w\u00C0-\u1EF9-]+/g, '_') || 'note'}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã xuất file Markdown (.md)', { type: 'success' });
  };

  return (
    <div className="space-y-6 wf-enter">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-medium leading-[1.15] tracking-[-0.02em]">
            Ghi chú
          </h1>
          <p className="text-xs sm:text-[13px] mt-1.5" style={{ color: 'var(--wf-muted)' }}>
            Lưu kế hoạch tuần, ý tưởng và ghi chép bằng Markdown
          </p>
        </div>
        <button
          type="button"
          onClick={handleCreateNote}
          className="wf-btn-primary h-9 px-4 text-sm inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" strokeWidth={1.5} />
          Ghi chú mới
        </button>
      </header>

      {/* Split Pane */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Note List */}
        <div className="wf-card p-4 lg:col-span-4 space-y-3">
          <div className="relative">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
              strokeWidth={1.5}
              style={{ color: 'var(--wf-muted)' }}
            />
            <input
              type="text"
              className="wf-input pl-9 h-9"
              placeholder="Tìm ghi chú hoặc thẻ"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {filteredNotes.length === 0 ? (
            <div className="py-8 text-center text-sm" style={{ color: 'var(--wf-muted)' }}>
              Chưa có ghi chú nào
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[540px] overflow-y-auto">
              {filteredNotes.map((n) => {
                const active = n.id === selectedId;
                const updatedDate = parseIsoToVnLocal(n.updatedAt).dateStr;
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(n.id);
                      setSaveNotice('');
                    }}
                    className="w-full text-left p-3 rounded-lg border cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--wf-surface-muted)' : 'transparent',
                      borderColor: 'var(--wf-border)',
                      borderLeftWidth: active ? '2.5px' : '1px',
                      borderLeftColor: active ? 'var(--wf-primary)' : 'var(--wf-border)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium truncate">{n.title || 'Không tiêu đề'}</span>
                      {n.pinned && (
                        <Pin
                          className="w-3.5 h-3.5 shrink-0"
                          strokeWidth={1.5}
                          style={{ color: 'var(--wf-primary)' }}
                        />
                      )}
                    </div>
                    <p className="text-xs mt-1 line-clamp-2" style={{ color: 'var(--wf-muted)' }}>
                      {n.body.replace(/[#*-]/g, '').trim() || 'Chưa có nội dung'}
                    </p>
                    <div
                      className="flex items-center justify-between mt-2 text-[11px] wf-mono"
                      style={{ color: 'var(--wf-muted)' }}
                    >
                      <span>{formatDateVi(updatedDate)}</span>
                      {n.tags.length > 0 && <span>#{n.tags[0]}</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Editor / Preview */}
        <div className="wf-card p-5 lg:col-span-8 min-h-[460px] flex flex-col">
          {!selectedNote ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-12">
              <p className="text-sm" style={{ color: 'var(--wf-muted)' }}>
                Chọn một ghi chú bên trái hoặc tạo ghi chú mới.
              </p>
              <button
                type="button"
                onClick={handleCreateNote}
                className="wf-btn-primary px-4 py-2 text-sm"
              >
                + Tạo ghi chú
              </button>
            </div>
          ) : (
            <div className="flex flex-col flex-1 gap-3.5">
              {/* Editor Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--wf-border)' }}>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewMode((v) => !v)}
                    className="wf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                  >
                    {previewMode ? <Edit3 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {previewMode ? 'Chỉnh sửa' : 'Xem trước'}
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePinNote(selectedNote.id)}
                    className="wf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                    style={selectedNote.pinned ? { color: 'var(--wf-primary)', borderColor: 'var(--wf-primary)' } : undefined}
                  >
                    <Pin className="w-3.5 h-3.5" />
                    {selectedNote.pinned ? 'Bỏ ghim' : 'Ghim'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportMarkdown}
                    className="wf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Xuất .md
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  {saveNotice && (
                    <span className="text-xs font-medium" style={{ color: 'var(--wf-success)' }}>
                      ✓ {saveNotice}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      deleteNote(selectedNote.id);
                      setSelectedId(null);
                      showToast('Đã xóa ghi chú', { canUndo: true });
                    }}
                    className="p-1.5 rounded-lg cursor-pointer"
                    style={{ color: 'var(--wf-danger)' }}
                    aria-label="Xóa ghi chú"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Title */}
              <input
                type="text"
                className="text-xl font-medium bg-transparent outline-none"
                placeholder="Tiêu đề ghi chú"
                value={selectedNote.title}
                onChange={(e) => handleAutoUpdate(selectedNote.id, { title: e.target.value })}
              />

              {/* Tags & Task Link */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {selectedNote.tags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 rounded-md wf-mono inline-flex items-center gap-1 border"
                    style={{
                      backgroundColor: 'var(--wf-surface-muted)',
                      borderColor: 'var(--wf-border)',
                    }}
                  >
                    #{tag}
                    <button
                      type="button"
                      onClick={() =>
                        handleAutoUpdate(selectedNote.id, {
                          tags: selectedNote.tags.filter((t) => t !== tag),
                        })
                      }
                      className="cursor-pointer opacity-70 hover:opacity-100"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const clean = tagInput.trim().replace(/^#/, '');
                    if (!clean || selectedNote.tags.includes(clean)) return;
                    handleAutoUpdate(selectedNote.id, { tags: [...selectedNote.tags, clean] });
                    setTagInput('');
                  }}
                  className="inline-flex items-center gap-1"
                >
                  <input
                    type="text"
                    className="wf-input py-1 px-2 text-xs w-28"
                    placeholder="+ Thẻ..."
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                  />
                </form>

                <select
                  className="wf-input py-1 px-2 text-xs w-48 ml-auto"
                  value={selectedNote.taskId ?? ''}
                  onChange={(e) =>
                    handleAutoUpdate(selectedNote.id, { taskId: e.target.value || undefined })
                  }
                  aria-label="Liên kết công việc"
                >
                  <option value="">Liên kết công việc (tùy chọn)</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Body */}
              {previewMode ? (
                <div
                  className="flex-1 p-4 rounded-xl border overflow-y-auto"
                  style={{
                    backgroundColor: 'var(--wf-bg)',
                    borderColor: 'var(--wf-border)',
                  }}
                >
                  <SafeMarkdownPreview content={selectedNote.body} />
                </div>
              ) : (
                <textarea
                  className="wf-input flex-1 min-h-[280px] resize-y font-mono text-sm leading-relaxed"
                  placeholder="Viết ghi chú của bạn... (Hỗ trợ #, ##, - danh sách, **in đậm**, *in nghiêng*, `code`)"
                  value={selectedNote.body}
                  onChange={(e) => handleAutoUpdate(selectedNote.id, { body: e.target.value })}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
