/**
 * A silent decorative loop over its poster image (the header banner and the
 * footer). The poster is all a visitor gets without JS, with reduced motion or
 * with data saver on.
 *
 * `scene` holds a <video data-large data-small> (file paths without extension,
 * wide screens then phones, each as .webm and .mp4) and a hidden pause
 * <button>. It gets `.is-playing` once the video runs.
 *
 * `afterLoad` keeps a video that is on screen at first paint from competing
 * with the rest of the page: nothing is fetched until the page has loaded.
 */
export function loopVideo(scene, { afterLoad = false } = {}) {
  const video = scene?.querySelector('video');
  const button = scene?.querySelector('button');
  if (!video || !button || navigator.connection?.saveData || !('IntersectionObserver' in window)) return;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let near = false;
  let paused = false;
  let loading = false;

  const update = () => {
    if (!near || paused || reduce.matches) { video.pause(); return; }
    if (video.src) { video.play().catch(() => {}); return; }
    if (loading) return;
    loading = true;
    // Fetch the whole file and play it from a blob: Cloudflare's static assets
    // answer a range request with a 200, and Safari won't play a video that way.
    const cut = matchMedia('(max-width: 767px)').matches ? video.dataset.small : video.dataset.large;
    load(cut, video.canPlayType('video/webm; codecs="vp9"') ? ['webm', 'mp4'] : ['mp4']);
  };

  // WebM is a third lighter; the MP4 is there for browsers that can't play it.
  const load = (cut, [type, ...rest]) => {
    fetch(`${cut}.${type}`)
      .then((res) => (res.ok ? res.blob() : Promise.reject(res.status)))
      .then((blob) => {
        video.muted = true;
        video.onerror = rest.length ? () => load(cut, rest) : null;
        video.src = URL.createObjectURL(blob);
        update();
      })
      .catch(() => {}); // the poster stays
  };

  const start = () => {
    new IntersectionObserver(([entry]) => { near = entry.isIntersecting; update(); }, { rootMargin: '300px' }).observe(scene);
    reduce.addEventListener('change', update);
  };

  video.addEventListener('playing', () => {
    scene.classList.add('is-playing');
    button.hidden = false;
  });
  button.addEventListener('click', () => {
    paused = !paused;
    button.setAttribute('aria-pressed', String(paused));
    update();
  });

  if (afterLoad && document.readyState !== 'complete') addEventListener('load', start, { once: true });
  else start();
}
