/* File pages request one trusted, generated image variant at a time. */
window.panoramaOfflineImage = function (url) {
  const src = new URL(url, location.href);
  const directory = new URL('panorama-images/', location.href);
  if (location.protocol !== 'file:' || src.protocol !== 'file:' ||
      !src.href.startsWith(directory.href) ||
      !/^[a-f0-9]{24}-(192|512|original)\.image\.js$/.test(src.href.slice(directory.href.length))) {
    return Promise.reject(new Error('无效离线首图'));
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.onload = () => {
      const image = script.panoramaImage;
      script.remove();
      if (image) resolve(image);
      else reject(new Error('空的离线首图'));
    };
    script.onerror = () => { script.remove(); reject(new Error('无法读取离线首图')); };
    script.src = src.href;
    document.head.append(script);
  });
};
