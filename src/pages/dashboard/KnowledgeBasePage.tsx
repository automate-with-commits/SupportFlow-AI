import React, { useMemo, useState } from 'react';
import { FileText, FileUp, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import {
  deleteFirestoreKnowledgeEntry,
  saveFirestoreDocument,
  saveFirestoreKnowledgeEntry,
} from '../../lib/firestoreWorkspace';
import {
  KNOWLEDGE_CATEGORIES,
  type KnowledgeCategory,
  type KnowledgeDocument,
  type KnowledgeEntry,
} from '../../types/domain';

export function KnowledgeBasePage() {
  const { user, bundle, refreshActiveWorkspace } = useAuth();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [editing, setEditing] = useState<KnowledgeEntry | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<KnowledgeCategory>('FAQs');
  const [content, setContent] = useState('');
  const [status, setStatus] = useState<'published' | 'draft'>('published');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [uploadFeedback, setUploadFeedback] = useState('');

  const canEdit = bundle?.role === 'OWNER' || bundle?.role === 'ADMIN';

  const filteredEntries = useMemo(() => {
    if (!bundle) return [];
    return bundle.knowledgeEntries.filter((e) => {
      const matchesCat = categoryFilter === 'ALL' || e.category === categoryFilter;
      const q = search.trim().toLowerCase();
      const matchesQ =
        !q || e.title.toLowerCase().includes(q) || e.content.toLowerCase().includes(q);
      return matchesCat && matchesQ;
    });
  }, [bundle, categoryFilter, search]);

  if (!bundle || !user) return null;

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setCategory('FAQs');
    setContent('');
    setStatus('published');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (entry: KnowledgeEntry) => {
    setEditing(entry);
    setTitle(entry.title);
    setCategory(entry.category);
    setContent(entry.content);
    setStatus(entry.status);
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editing) {
        const updated = await apiFetch<KnowledgeEntry>(
          `/api/workspaces/${bundle.workspace.id}/kb/${editing.id}`,
          {
            method: 'PUT',
            body: JSON.stringify({ title, category, content, status }),
          },
        );
        if (user.authProvider === 'google') {
          await saveFirestoreKnowledgeEntry({ ...editing, ...updated }, false);
        }
      } else {
        const created = await apiFetch<KnowledgeEntry>(
          `/api/workspaces/${bundle.workspace.id}/kb`,
          {
            method: 'POST',
            body: JSON.stringify({ title, category, content, status }),
          },
        );
        if (user.authProvider === 'google') {
          await saveFirestoreKnowledgeEntry(created, true);
        }
      }
      setModalOpen(false);
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save knowledge entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (entryId: string) => {
    try {
      await apiFetch(`/api/workspaces/${bundle.workspace.id}/kb/${entryId}`, {
        method: 'DELETE',
      });
      if (user.authProvider === 'google') {
        await deleteFirestoreKnowledgeEntry(bundle.workspace.id, entryId);
      }
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete entry.');
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploadFeedback('');
    try {
      const textContent = await file.text();
      const res = await apiFetch<{ document: KnowledgeDocument }>(
        `/api/workspaces/${bundle.workspace.id}/kb/upload`,
        {
          method: 'POST',
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type || 'text/plain',
            sizeBytes: file.size,
            textContent,
          }),
        },
      );
      if (user.authProvider === 'google') {
        await saveFirestoreDocument(res.document);
      }
      setUploadFeedback(`Uploaded and indexed "${file.name}".`);
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed.');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Knowledge Base</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Approved entries and uploaded documents used exclusively by this workspace&apos;s AI assistant.
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
              <FileUp className="w-4 h-4" />
              Upload Document (.txt, .md, .csv, .json)
              <input type="file" accept=".txt,.md,.csv,.json" onChange={handleUpload} className="hidden" />
            </label>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Knowledge Entry
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {uploadFeedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-700 dark:text-emerald-300">
          {uploadFeedback}
        </div>
      )}

      {/* Search & Category Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search knowledge entries..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        >
          <option value="ALL">All Categories</option>
          {KNOWLEDGE_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {/* Knowledge Entries Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredEntries.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">No knowledge entries found</div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add FAQs, product specifications, catalog guides, or refund policies so your AI assistant can answer accurately.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredEntries.map((entry) => (
              <div key={entry.id} className="p-5 flex items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-blue-700 dark:text-blue-400">{entry.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className={entry.status === 'published' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}>
                      {entry.status === 'published' ? 'Published' : 'Draft'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Updated {new Date(entry.updatedAt).toLocaleDateString()}</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">{entry.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap line-clamp-3">
                    {entry.content}
                  </p>
                </div>
                {canEdit && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(entry)}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      aria-label="Edit entry"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(entry.id)}
                      className="p-2 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      aria-label="Delete entry"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Uploaded Documents */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Uploaded Documents</h2>
        {bundle.documents.length === 0 ? (
          <p className="text-xs text-slate-500">
            No documents uploaded yet. Upload `.txt`, `.md`, `.csv`, or `.json` files (up to 2 MB).
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {bundle.documents.map((d) => (
              <div key={d.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-medium truncate">{d.fileName}</div>
                    <div className="text-xs text-slate-500 font-mono">
                      {(d.sizeBytes / 1024).toFixed(1)} KB · {d.status}
                    </div>
                    {d.errorMessage && (
                      <div className="text-xs text-red-600">{d.errorMessage}</div>
                    )}
                  </div>
                </div>
                <span className="text-xs text-slate-400 font-mono">
                  {new Date(d.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                {editing ? 'Edit Knowledge Entry' : 'New Knowledge Entry'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium">Title *</span>
                <input required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium">Category</span>
                <select value={category} onChange={(e) => setCategory(e.target.value as KnowledgeCategory)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
                  {KNOWLEDGE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-medium">Content *</span>
              <textarea required rows={6} value={content} onChange={(e) => setContent(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium">Status</span>
              <select value={status} onChange={(e) => setStatus(e.target.value as 'published' | 'draft')} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
                <option value="published">Published (Used by AI)</option>
                <option value="draft">Draft (Hidden from AI)</option>
              </select>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer">
                {saving ? 'Saving...' : 'Save Entry'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
