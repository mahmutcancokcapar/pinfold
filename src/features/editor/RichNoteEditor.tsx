import { useEffect, useRef } from 'react';
import Highlight from '@tiptap/extension-highlight';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import Underline from '@tiptap/extension-underline';
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  Bold,
  CheckSquare,
  Code,
  Highlighter,
  Italic,
  List,
  Underline as UnderlineIcon,
} from 'lucide-react';

interface RichNoteEditorProps {
  initialJson: string;
  initialText: string;
  onChange: (payload: { contentJson: string; contentText: string }) => void;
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

export function RichNoteEditor({ initialJson, initialText, onChange }: RichNoteEditorProps) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Underline,
      Highlight,
      Link.configure({
        openOnClick: false,
        HTMLAttributes: { rel: 'noopener noreferrer' },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: 'Notunu buraya yaz… (# başlık, - liste, [] görev)',
      }),
    ],
    content: parseInitialContent(initialJson, initialText),
    editorProps: {
      attributes: {
        class: 'pinfold-editor min-h-full px-4 py-2',
      },
    },
    onUpdate: ({ editor: instance }) => {
      const contentJson = JSON.stringify(instance.getJSON());
      const contentText = instance.getText({ blockSeparator: '\n' });
      onChangeRef.current({ contentJson, contentText });
    },
  });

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
      icon: Bold,
      active: editor.isActive('bold'),
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      label: 'İtalik (Ctrl+I)',
      icon: Italic,
      active: editor.isActive('italic'),
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      label: 'Altı Çizili (Ctrl+U)',
      icon: UnderlineIcon,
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
      icon: List,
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

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <EditorContent editor={editor} className="h-full" />
      </div>
      <div
        className="flex items-center gap-0.5 border-t px-2.5 py-1.5"
        style={{ borderColor: 'var(--note-border)' }}
      >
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
              <Icon size={14} strokeWidth={2} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
