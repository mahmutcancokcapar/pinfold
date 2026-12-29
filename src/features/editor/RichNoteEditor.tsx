import { useEffect, useRef } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import Highlight from '@tiptap/extension-highlight';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import Underline from '@tiptap/extension-underline';
import {
  EditorContent,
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
  onChange: (payload: RichEditorPayload) => void;
}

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
  onChange,
}: RichNoteEditorProps) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const editorRef = useRef<Editor | null>(null);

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
    ],
    content: parseInitialContent(initialJson, initialText),
    editorProps: {
      attributes: {
        class: 'pinfold-editor min-h-full px-3.5 pt-1 pb-2',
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
      onChangeRef.current({
        contentJson: JSON.stringify(doc),
        contentText: instance.getText({ blockSeparator: '\n' }),
        tasksCompleted: completed,
        tasksTotal: total,
      });
    },
  });

  editorRef.current = editor;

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
  );
}
