// UI de marcadores: botón de marcar página (cabecera) y lista de marcadores de la
// sidebar. Extraído de app.js (T8, ver CHANGELOG). La persistencia vive en
// bookmarks.js; aquí solo el DOM. Público: initBookmarkButton, updateBookmarkButton,
// renderBookmarks.
import { t } from './i18n.js';
import * as EpubReader from './epub-reader.js';
import * as PdfReader from './pdf-reader.js';
import * as Bookmarks from './bookmarks.js';
import { icon } from './ui/icons.js';
import { escapeHtml } from './ui/escape.js';
import { closeIfCovering } from './ui/sidebar.js';
import { chapterName } from './toc-marks.js';

// Identidad de un marcador de PDF: reutiliza la API cfi-keyed de bookmarks.js con un id
// sintético por página (`page:N`), sin tocar el modelo.
const pdfBookmarkId = (n) => 'page:' + n;
const isPdfBookmark = (id) => typeof id === 'string' && id.startsWith('page:');

export function initBookmarkButton() {
  document.getElementById('bookmark-toggle').addEventListener('click', () => {
    if (PdfReader.isLoaded()) {
      const n = PdfReader.getCurrentPage();
      if (!n) return;
      Bookmarks.toggle(pdfBookmarkId(n), t('Página {n}', { n }), '', { page: n, total: PdfReader.getTotalPages() });
      updateBookmarkButton();
      return;
    }
    if (!EpubReader.isLoaded()) return;

    const cfi = EpubReader.getCurrentCfi();
    if (!cfi) return;

    const chapter = EpubReader.getCurrentChapterLabel();
    const title = document.getElementById('reader-title').textContent;
    const page = EpubReader.getPageInfo(cfi);

    Bookmarks.toggle(cfi, title, chapter, page);
    updateBookmarkButton();
  });

  Bookmarks.setOnChange(() => renderBookmarks());
}

export function updateBookmarkButton() {
  const btn = document.getElementById('bookmark-toggle');
  let id = null;
  if (PdfReader.isLoaded()) id = pdfBookmarkId(PdfReader.getCurrentPage());
  else if (EpubReader.isLoaded()) id = EpubReader.getCurrentCfi();
  if (!id) return;

  const isBookmarked = Bookmarks.has(id);
  btn.innerHTML = icon('bookmark', { filled: isBookmarked });
  btn.classList.toggle('is-active', isBookmarked);
  btn.title = isBookmarked ? t('Quitar marcador') : t('Marcar página');
}

// Una línea por marcador, encima de los subrayados. Sin marcadores no se pinta nada: el vacío
// de la pestaña ya lo cuentan los subrayados.
export function renderBookmarks() {
  const list = document.getElementById('bookmarks-list');
  const bookmarks = Bookmarks.getAll().sort((a, b) => b.timestamp - a.timestamp);
  list.innerHTML = '';
  for (const bm of bookmarks) {
    const item = document.createElement('div');
    item.className = 'bookmark-item';
    // En EPUB la página se calcula ahora: la guardada es de cuando se marcó, y si el libro aún
    // se estaba paginando decía «1» para siempre.
    const page = (EpubReader.isLoaded() && EpubReader.getPageInfo(bm.cfi)?.page) || bm.page;
    // El título guardado en un EPUB es el del libro, que ya está en la cabecera: manda el capítulo.
    const pdf = isPdfBookmark(bm.cfi);
    const name = (pdf ? bm.title : chapterName(bm.chapter)) || t('Marcador');
    item.innerHTML = `
      <button class="bookmark-info">${icon('bookmark', { size: 'sm', filled: true })}
        <span class="bookmark-title">${escapeHtml(name)}</span>
        ${page && !pdf ? `<span class="bookmark-page">${page}</span>` : ''}</button>
      <button class="bookmark-delete note-act" title="${t('Eliminar')}" aria-label="${t('Eliminar')}">${icon('xmark', { size: 'sm' })}</button>`;
    item.querySelector('.bookmark-info').addEventListener('click', async () => {
      if (pdf) await PdfReader.goTo(bm.page || parseInt(bm.cfi.slice(5), 10));
      else await EpubReader.goTo(bm.cfi);
      closeIfCovering();
    });
    item.querySelector('.bookmark-delete').addEventListener('click', () => {
      Bookmarks.remove(bm.cfi);
      updateBookmarkButton();
    });
    list.appendChild(item);
  }
  window.dispatchEvent(new CustomEvent('notes:count'));
}
