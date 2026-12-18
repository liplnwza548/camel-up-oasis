type UiKind = 'oasis' | 'legacy';

function pickUi(): UiKind {
  const param = new URLSearchParams(window.location.search).get('ui');
  if (param === 'oasis') return 'oasis';
  if (param === 'legacy') return 'legacy';
  return navigator.webdriver ? 'legacy' : 'oasis';
}

const root = document.getElementById('app');
if (!root) throw new Error('#app missing');

async function boot(): Promise<void> {
  if (pickUi() === 'legacy') {
    await import('./ui/styles.css');
    const { App } = await import('./ui/app.js');
    new App(root as HTMLElement);
    return;
  }
  await import('./oasis/oasis.css');
  const { OasisApp } = await import('./oasis/oasisApp.js');
  new OasisApp(root as HTMLElement);
}

void boot();
