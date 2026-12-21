const controls = document.querySelector('.view-switch');
if (controls) {
  const views = [...controls.querySelectorAll('button')];
  function show(active) {
    for (const button of views) {
      document.getElementById(button.getAttribute('aria-controls')).hidden = button !== active;
      button.setAttribute('aria-pressed', String(button === active));
    }
  }
  for (const button of views) button.addEventListener('click', () => show(button));
  show(views[0]);
  controls.hidden = false;
  const example = document.getElementById('run-example');
  example.onclick = () => document.querySelector('#scan [data-host="isitfree.webline.cloud"]').click();
  example.hidden = false;
}

const edition = document.getElementById('edition');
if (edition) {
  const platform = navigator.platform || '';
  const preferred = /^Win/.test(platform) ? 'Windows-x64-Standalone'
    : /^Linux x86_64/.test(platform) && !/Android/.test(navigator.userAgent) ? 'Linux-x64-Standalone'
    : /^Linux aarch64/.test(platform) && !/Android/.test(navigator.userAgent) ? 'Linux-arm64-Standalone' : '';
  if (preferred && !edition.value) edition.value = preferred;
  document.getElementById('email').oninvalid = () => { document.getElementById('registration').open = true; };
}
