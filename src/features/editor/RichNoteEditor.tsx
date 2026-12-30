import { useCallback, useEffect, useRef, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import Highlight from '@tiptap/extension-highlight';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import Underline from '@tiptap/extension-underline';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import {
  EditorContent,
  Extension,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type Editor,
  type JSONContent,
  type NodeViewProps,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  ArrowsOutSimple,
  Calculator,
  CheckCircle,
  CheckSquare,
  Code,
  Highlighter,
  ListBullets,
  TextB,
  TextItalic,
  TextUnderline,
  X,
} from '@phosphor-icons/react';

import { pinfoldApi } from '@/shared/api/pinfold';
import { detectInlineMath, type MathEvaluation } from '@/shared/utils/mathEval';
import { computeTextStats, type TextStats } from '@/shared/utils/wordCount';

export interface RichEditorPayload {
  contentJson: string;
  contentText: string;
  tasksCompleted: number;
  tasksTotal: number;
}

interface RichNoteEditorProps {
  noteId: string;
  initialJson: string;
  initialText: string;
  tasksCompleted: number;
  tasksTotal: number;
  findQuery?: string;
  findActiveIndex?: number;
  findNavNonce?: number;
  onFindMatchCountChange?: (count: number) => void;
  onChange: (payload: RichEditorPayload) => void;
}

interface FindMatchRange {
  from: number;
  to: number;
}

interface FindPluginState {
  query: string;
  activeIndex: number;
  matches: FindMatchRange[];
  decorations: DecorationSet;
}

const findPluginKey = new PluginKey<FindPluginState>('pinfoldFindHighlight');

function computeFindDecorations(
  doc: Parameters<typeof DecorationSet.create>[0],
  query: string,
  activeIndex: number,
): FindPluginState {
  const needle = query.trim().toLocaleLowerCase('tr-TR');
  if (!needle) {
    return { query, activeIndex: 0, matches: [], decorations: DecorationSet.empty };
  }
  const matches: FindMatchRange[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const hay = node.text.toLocaleLowerCase('tr-TR');
    let idx = hay.indexOf(needle);
    while (idx !== -1) {
      matches.push({ from: pos + idx, to: pos + idx + needle.length });
      idx = hay.indexOf(needle, idx + Math.max(1, needle.length));
    }
  });
  const clampedActive = matches.length > 0 ? ((activeIndex % matches.length) + matches.length) % matches.length : 0;
  const decos = matches.map((m, idx) =>
    Decoration.inline(m.from, m.to, {
      style:
        idx === clampedActive
          ? 'background-color: rgba(245, 158, 11, 0.55); border-radius: 2px; box-shadow: 0 0 0 1px rgba(245, 158, 11, 0.85);'
          : 'background-color: rgba(245, 158, 11, 0.22); border-radius: 2px;',
    }),
  );
  return {
    query,
    activeIndex: clampedActive,
    matches,
    decorations: DecorationSet.create(doc, decos),
  };
}

const FindHighlightExtension = Extension.create({
  name: 'pinfoldFindHighlight',
  addProseMirrorPlugins() {
    return [
      new Plugin<FindPluginState>({
        key: findPluginKey,
        state: {
          init: () => ({
            query: '',
            activeIndex: 0,
            matches: [],
            decorations: DecorationSet.empty,
          }),
          apply(tr, prev) {
            const meta = tr.getMeta(findPluginKey) as
              | { query: string; activeIndex: number }
              | undefined;
            if (meta) {
              return computeFindDecorations(tr.doc, meta.query, meta.activeIndex);
            }
            if (tr.docChanged && prev.query.trim()) {
              return computeFindDecorations(tr.doc, prev.query, prev.activeIndex);
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return findPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});

function parseInitialContent(json: string, fallbackText: string): JSONContent | string {
  if (json.trim().length > 0) {
    try {
      return JSON.parse(json) as JSONContent;
    } catch {
      return fallbackText;
    }
  }
  return fallbackText;
}

function countTaskItems(doc: JSONContent): { completed: number; total: number } {
  let completed = 0;
  let total = 0;

  const visit = (node: JSONContent) => {
    if (node.type === 'taskItem') {
      total += 1;
      if (node.attrs?.checked === true) {
        completed += 1;
      }
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        visit(child);
      }
    }
  };

  visit(doc);
  return { completed, total };
}

async function uploadImageFile(noteId: string, file: File): Promise<string | null> {
  if (!file.type.startsWith('image/')) return null;
  const buffer = await file.arrayBuffer();
  const bytes = Array.from(new Uint8Array(buffer));
  const attachment = await pinfoldApi.saveAttachment(noteId, file.type, bytes);
  return convertFileSrc(attachment.fileName, 'pinfold-media');
}

function NoteImageView({ node, selected, deleteNode }: NodeViewProps) {
  const src = String(node.attrs.src ?? '');
  const alt = String(node.attrs.alt ?? '');

  return (
    <NodeViewWrapper className="group relative my-2 inline-block max-w-full">
      <img
        src={src}
        alt={alt}
        draggable={false}
        onDoubleClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void pinfoldApi.openImageViewer(src);
        }}
        className="block max-w-full cursor-zoom-in rounded-md border transition-all"
        style={{
          margin: 0,
          borderColor: selected ? 'var(--note-accent)' : 'var(--note-border)',
          boxShadow: selected ? '0 0 0 2px var(--note-accent)' : 'none',
        }}
      />
      <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        <button
          type="button"
          title="Tam Ekran Görüntüle"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void pinfoldApi.openImageViewer(src);
          }}
          className="flex h-6 w-6 items-center justify-center rounded-md bg-black/70 text-white hover:bg-black/90"
        >
          <ArrowsOutSimple size={13} weight="bold" />
        </button>
        <button
          type="button"
          title="Görseli Sil"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            deleteNode();
          }}
          className="flex h-6 w-6 items-center justify-center rounded-md bg-black/70 text-white hover:bg-red-600"
        >
          <X size={13} weight="bold" />
        </button>
      </div>
    </NodeViewWrapper>
  );
}

const RemovableImage = Image.extend({
  addNodeView() {
    return ReactNodeViewRenderer(NoteImageView);
  },
});

function NoteVideoView({ node, selected, deleteNode }: NodeViewProps) {
  const src = String(node.attrs.src ?? '');

  return (
    <NodeViewWrapper className="group relative my-2 block max-w-full">
      <video
        src={src}
        controls
        className="block max-h-72 w-full rounded-md border bg-black"
        style={{
          borderColor: selected ? 'var(--note-accent)' : 'var(--note-border)',
          boxShadow: selected ? '0 0 0 2px var(--note-accent)' : 'none',
        }}
      />
      <button
        type="button"
        title="Videoyu Sil"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          deleteNode();
        }}
        className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-red-600"
      >
        <X size={13} weight="bold" />
      </button>
    </NodeViewWrapper>
  );
}

const RemovableVideo = Image.extend({
  name: 'video',
  group: 'block',
  inline: false,
  atom: true,
  draggable: true,
  parseHTML() {
    return [{ tag: 'video[src]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['video', { ...HTMLAttributes, controls: 'true' }];
  },
  addNodeView() {
    return ReactNodeViewRenderer(NoteVideoView);
  },
});

export function RichNoteEditor({
  noteId,
  initialJson,
  initialText,
  tasksCompleted,
  tasksTotal,
  findQuery = '',
  findActiveIndex = 0,
  findNavNonce = 0,
  onFindMatchCountChange,
  onChange,
}: RichNoteEditorProps) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onFindCountRef = useRef(onFindMatchCountChange);
  onFindCountRef.current = onFindMatchCountChange;
  const editorRef = useRef<Editor | null>(null);
  const [mathPreview, setMathPreview] = useState<MathEvaluation | null>(null);
  const [textStats, setTextStats] = useState<TextStats>(() =>
    computeTextStats(initialText, false),
  );

  const syncEditorHints = useCallback((instance: Editor) => {
    const { selection } = instance.state;
    const { $from } = selection;
    if (!$from.parent.isTextblock) {
      setMathPreview(null);
    } else {
      setMathPreview(detectInlineMath($from.parent.textContent));
    }

    if (!selection.empty) {
      const selected = instance.state.doc.textBetween(selection.from, selection.to, ' ');
      setTextStats(computeTextStats(selected, true));
    } else {
      setTextStats(computeTextStats(instance.getText({ blockSeparator: '\n' }), false));
    }
  }, []);

  const applyInlineMath = useCallback((instance: Editor): boolean => {
    const { $from } = instance.state.selection;
    if (!$from.parent.isTextblock) return false;
    const text = $from.parent.textContent;
    const result = detectInlineMath(text);
    if (!result) return false;
    const leadSpaces = text.match(/^\s*/)?.[0] ?? '';
    const start = $from.start();
    const end = $from.end();
    instance
      .chain()
      .focus()
      .insertContentAt({ from: start, to: end }, `${leadSpaces}${result.replacement}`)
      .run();
    setMathPreview(null);
    return true;
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Underline,
      Highlight,
      RemovableImage.configure({
        allowBase64: false,
      }),
      RemovableVideo,
      Link.configure({
        openOnClick: false,
        HTMLAttributes: { rel: 'noopener noreferrer' },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: 'Notunu buraya yaz… (# başlık, - liste, [] görev, görsel yapıştır)',
      }),
      FindHighlightExtension,
    ],
    content: parseInitialContent(initialJson, initialText),
    editorProps: {
      attributes: {
        class: 'pinfold-editor min-h-full px-3.5 pt-1 pb-2',
      },
      handleKeyDown: (_view, event) => {
        if (event.key === 'Tab' && !event.shiftKey && editorRef.current) {
          if (applyInlineMath(editorRef.current)) {
            event.preventDefault();
            return true;
          }
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const items = event.clipboardData?.items;
        if (!items) return false;
        const imageItem = Array.from(items).find((item) => item.type.startsWith('image/'));
        if (!imageItem) return false;
        const file = imageItem.getAsFile();
        if (!file) return false;

        event.preventDefault();
        void uploadImageFile(noteId, file).then((src) => {
          if (src) {
            editorRef.current?.chain().focus().setImage({ src }).run();
          }
        });
        return true;
      },
      handleDrop: (_view, event) => {
        const files = event.dataTransfer?.files;
        if (!files || files.length === 0) return false;
        const imageFile = Array.from(files).find((f) => f.type.startsWith('image/'));
        if (!imageFile) return false;

        event.preventDefault();
        void uploadImageFile(noteId, imageFile).then((src) => {
          if (src) {
            editorRef.current?.chain().focus().setImage({ src }).run();
          }
        });
        return true;
      },
    },
    onUpdate: ({ editor: instance }) => {
      const doc = instance.getJSON();
      const { completed, total } = countTaskItems(doc);
      syncEditorHints(instance);
      const findState = findPluginKey.getState(instance.state);
      if (findState && findState.query.trim()) {
        onFindCountRef.current?.(findState.matches.length);
      }
      onChangeRef.current({
        contentJson: JSON.stringify(doc),
        contentText: instance.getText({ blockSeparator: '\n' }),
        tasksCompleted: completed,
        tasksTotal: total,
      });
    },
    onSelectionUpdate: ({ editor: instance }) => {
      syncEditorHints(instance);
    },
  });

  editorRef.current = editor;

  useEffect(() => {
    if (!editor) return;
    const tr = editor.state.tr.setMeta(findPluginKey, {
      query: findQuery,
      activeIndex: findActiveIndex,
    });
    editor.view.dispatch(tr);
    const nextState = findPluginKey.getState(editor.state);
    const count = nextState?.matches.length ?? 0;
    onFindCountRef.current?.(count);

    if (nextState && count > 0) {
      const match = nextState.matches[nextState.activeIndex];
      if (match) {
        try {
          const domPos = editor.view.domAtPos(match.from);
          const el =
            domPos.node instanceof HTMLElement ? domPos.node : domPos.node.parentElement;
          el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch {
          // ignore invalid dom pos
        }
      }
    }
  }, [editor, findQuery, findActiveIndex, findNavNonce]);

  useEffect(() => {
    return () => {
      editor?.destroy();
    };
  }, [editor]);

  if (!editor) {
    return null;
  }

  const tools = [
    {
      label: 'Kalın (Ctrl+B)',
      icon: TextB,
      active: editor.isActive('bold'),
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      label: 'İtalik (Ctrl+I)',
      icon: TextItalic,
      active: editor.isActive('italic'),
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      label: 'Altı Çizili (Ctrl+U)',
      icon: TextUnderline,
      active: editor.isActive('underline'),
      run: () => editor.chain().focus().toggleUnderline().run(),
    },
    {
      label: 'Vurgula',
      icon: Highlighter,
      active: editor.isActive('highlight'),
      run: () => editor.chain().focus().toggleHighlight().run(),
    },
    {
      label: 'Madde İşaretli Liste',
      icon: ListBullets,
      active: editor.isActive('bulletList'),
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      label: 'Görev Listesi',
      icon: CheckSquare,
      active: editor.isActive('taskList'),
      run: () => editor.chain().focus().toggleTaskList().run(),
    },
    {
      label: 'Kod',
      icon: Code,
      active: editor.isActive('code'),
      run: () => editor.chain().focus().toggleCode().run(),
    },
  ];

  const allDone = tasksTotal > 0 && tasksCompleted === tasksTotal;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <EditorContent editor={editor} className="h-full" />
      </div>
      <div
        className="flex items-center justify-between gap-2 border-t px-2 py-1"
        style={{ borderColor: 'var(--note-border)' }}
      >
        <div className="flex items-center gap-0.5">
          {tools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.label}
                type="button"
                title={tool.label}
                onMouseDown={(e) => {
                  e.preventDefault();
                  tool.run();
                }}
                className="flex h-7 w-7 items-center justify-center rounded-md transition-colors"
                style={{
                  backgroundColor: tool.active ? 'rgba(128, 120, 108, 0.18)' : 'transparent',
                  color: tool.active ? 'var(--note-accent)' : 'var(--note-muted)',
                }}
              >
                <Icon size={15} weight={tool.active ? 'bold' : 'regular'} />
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {mathPreview && (
            <button
              type="button"
              title="Sonucu satıra yaz (Tab)"
              onMouseDown={(e) => {
                e.preventDefault();
                applyInlineMath(editor);
              }}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold transition-opacity hover:opacity-85"
              style={{
                backgroundColor: 'rgba(184, 116, 42, 0.16)',
                color: 'var(--note-accent)',
              }}
            >
              <Calculator size={12} />
              <span>= {mathPreview.formatted}</span>
              <span className="text-[9.5px] opacity-70">Tab</span>
            </button>
          )}

          {textStats.chars > 0 && !mathPreview && (
            <span
              title={textStats.isSelection ? 'Seçili metin (kelime · karakter)' : 'Toplam kelime ve karakter'}
              className="shrink-0 font-mono text-[10px] tabular-nums"
              style={{
                color: textStats.isSelection ? 'var(--note-accent)' : 'var(--note-muted)',
                opacity: textStats.isSelection ? 0.95 : 0.65,
              }}
            >
              {textStats.words} klm · {textStats.chars} krk
            </span>
          )}

          {tasksTotal > 0 && (
            <span
              title="Tamamlanan görevler"
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{
                backgroundColor: allDone ? 'rgba(54, 111, 69, 0.16)' : 'rgba(128, 120, 108, 0.14)',
                color: allDone ? '#366f45' : 'var(--note-muted)',
              }}
            >
              <CheckCircle size={12.5} weight="duotone" />
              <span>
                {tasksCompleted}/{tasksTotal}
              </span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
