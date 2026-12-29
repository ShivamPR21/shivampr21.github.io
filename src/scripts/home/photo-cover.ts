import { coverRatio, pickCover, placement, type Preview } from '../../lib/photo-stack';

const stack = document.querySelector<HTMLElement>('.photo-stack.compact');
if (stack?.dataset.previews) {
  const previews: Preview[] = JSON.parse(stack.dataset.previews);
  const prints = stack.querySelectorAll<HTMLElement>('.photo-print');
  const key = 'home.photoCover';
  let previous: string[] = [];

  function shuffle() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? '[]');
      if (Array.isArray(saved)) previous = saved;
    } catch { /* Storage can be disabled. */ }

    const cover = pickCover(previews, previous);
    cover.forEach(({ src, width, height }, index) => {
      const print = prints[index];
      const style = placement(index, width / height, coverRatio);
      Object.assign(print.style, { width: style.width, left: style.left, top: style.top });
      const img = new Image(width, height);
      img.alt = '';
      img.draggable = false;
      img.src = src;
      print.querySelector('.paper')!.replaceChildren(img);
    });

    previous = cover.map(photo => photo.src);
    try {
      sessionStorage.setItem(key, JSON.stringify(previous));
    } catch { /* The in-memory selection still works on history restores. */ }
  }

  shuffle();
  window.addEventListener('pageshow', event => {
    if (event.persisted) shuffle();
  });
}
