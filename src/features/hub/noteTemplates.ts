import type { CreateNoteInput, NoteColor } from '@/shared/types/note';

export interface NoteTemplate {
  id: string;
  name: string;
  description: string;
  color: NoteColor;
  build: () => CreateNoteInput;
}

function todayFormatted(): string {
  return new Date().toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function heading(level: number, text: string) {
  return { type: 'heading', attrs: { level }, content: [{ type: 'text', text }] };
}

function paragraph(text?: string) {
  return text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' };
}

function taskList(items: string[]) {
  return {
    type: 'taskList',
    content: items.map((text) => ({
      type: 'taskItem',
      attrs: { checked: false },
      content: [paragraph(text)],
    })),
  };
}

export const BUILTIN_NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: 'daily',
    name: 'Günlük Plan',
    description: 'Öncelikler, görevler ve gün sonu notları',
    color: 'butter',
    build: () => {
      const doc = {
        type: 'doc',
        content: [
          heading(2, 'Öncelikler'),
          taskList(['En önemli görev', 'İkinci öncelik', 'Takip edilecekler']),
          heading(2, 'Notlar'),
          paragraph(),
        ],
      };
      return {
        title: `Günlük Plan — ${todayFormatted()}`,
        contentJson: JSON.stringify(doc),
        contentText: 'Öncelikler\nEn önemli görev\nİkinci öncelik\nTakip edilecekler\nNotlar',
        editorMode: 'rich',
        color: 'butter',
        openWindow: true,
      };
    },
  },
  {
    id: 'meeting',
    name: 'Toplantı Notu',
    description: 'Gündem, kararlar ve aksiyon maddeleri',
    color: 'sky',
    build: () => {
      const doc = {
        type: 'doc',
        content: [
          heading(2, 'Gündem & Katılımcılar'),
          paragraph(),
          heading(2, 'Alınan Kararlar'),
          paragraph(),
          heading(2, 'Aksiyon Maddeleri'),
          taskList(['İlk aksiyon maddesi', 'İkinci aksiyon maddesi']),
        ],
      };
      return {
        title: `Toplantı — ${todayFormatted()}`,
        contentJson: JSON.stringify(doc),
        contentText: 'Gündem & Katılımcılar\nAlınan Kararlar\nAksiyon Maddeleri',
        editorMode: 'rich',
        color: 'sky',
        openWindow: true,
      };
    },
  },
  {
    id: 'bug',
    name: 'Teknik / Bug Notu',
    description: 'Sorun, adımlar, çözüm ve kod bloğu',
    color: 'sage',
    build: () => {
      const doc = {
        type: 'doc',
        content: [
          heading(2, 'Sorun Özeti'),
          paragraph(),
          heading(2, 'Yeniden Üretme Adımları'),
          taskList(['Adım 1', 'Adım 2']),
          heading(2, 'Çözüm / Komut'),
          { type: 'codeBlock', content: [{ type: 'text', text: '// notlar veya komut' }] },
        ],
      };
      return {
        title: 'Teknik Not',
        contentJson: JSON.stringify(doc),
        contentText: 'Sorun Özeti\nYeniden Üretme Adımları\nÇözüm / Komut',
        editorMode: 'rich',
        color: 'sage',
        openWindow: true,
      };
    },
  },
  {
    id: 'checklist',
    name: 'Görev Listesi',
    description: 'Hızlı işaretlenebilir yapılacaklar',
    color: 'sand',
    build: () => {
      const doc = {
        type: 'doc',
        content: [taskList(['Madde 1', 'Madde 2', 'Madde 3'])],
      };
      return {
        title: 'Yapılacaklar',
        contentJson: JSON.stringify(doc),
        contentText: 'Madde 1\nMadde 2\nMadde 3',
        editorMode: 'rich',
        color: 'sand',
        openWindow: true,
      };
    },
  },
];
