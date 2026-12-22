// The chooser also works before the 3D scene finishes loading.
(() => {
  const chooser = document.getElementById('choose-generator');
  if (typeof chooser.showModal !== 'function') return;
  const links = document.querySelectorAll(
    '#menu a[href="#generate"], header .open[href="#generate"], .hero a[href="#generate"]'
  );
  for (const link of links) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || event.button) return;
      event.preventDefault();
      document.body.classList.remove('menu');
      document.getElementById('burger')?.setAttribute('aria-expanded', 'false');
      chooser.showModal();
    });
  }
  chooser.addEventListener('click', event => {
    if (event.target.closest('a,button')) chooser.close();
    else if (event.target === chooser) {
      const r = chooser.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right ||
          event.clientY < r.top || event.clientY > r.bottom) chooser.close();
    }
  });
})();
