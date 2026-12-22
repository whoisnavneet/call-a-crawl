// Index only the handbook already on the page. Search terms never leave the browser.
(() => {
  const get = id => document.getElementById(id);
  const chapters = get('chapters');
  const query = get('doc-query');
  const results = get('doc-results');
  const menu = get('doc-menu');
  const narrow = matchMedia('(max-width:960px)');
  const resize = () => { menu.open = !narrow.matches; };
  resize();
  narrow.addEventListener('change', resize);
  const links = [...menu.querySelectorAll('a')];
  const index = [];
  for (const section of chapters.querySelectorAll('[data-system]')) {
    section.id = 'install-' + section.dataset.system.toLowerCase();
  }
  for (const heading of chapters.querySelectorAll('h2,h3,summary')) {
    const target = heading.closest('details') || heading;
    const title = heading.textContent.trim();
    const platform = heading.closest('[data-system]')?.dataset.system;
    let key = target.id || (heading.parentElement.querySelector('h2') === heading && heading.parentElement.id);
    if (!key) {
      const slug = ((platform || '')+' '+title).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
      key = slug;
      for (let i=2; get(key); i++) key = slug+'-'+i;
      target.id = key;
    }
    let text = target.textContent;
    if (heading.tagName !== 'SUMMARY') {
      for (let n=heading.nextElementSibling; n && !n.matches('h2,h3,section,details,.issues,.gallery'); n=n.nextElementSibling)
        text+=' '+n.textContent;
    }
    index.push({key, heading:title.toLowerCase(), title:platform && !title.includes(platform) ? platform+' · '+title : title,
      words:(title+' '+(platform || '')+' '+text).toLowerCase()});
  }
  function search() {
    const terms = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    results.replaceChildren();
    menu.hidden = !!terms.length;
    const found = terms.length ? index.filter(item=>terms.every(term=>item.words.includes(term))) : [];
    const phrase = terms.join(' ');
    const score = ({heading}) => heading === phrase ? 3 : heading.includes(phrase) ? 2 :
      terms.every(term=>heading.includes(term)) ? 1 : 0;
    found.sort((a,b)=>score(b)-score(a));
    get('doc-count').textContent = terms.length ? (found.length ? found.length+' results' : 'No matches. Try a shorter phrase.') : '';
    for (const item of found) {
      const link = document.createElement('a');
      link.href='#'+item.key;
      link.textContent=item.title;
      results.append(link);
    }
  }
  query.addEventListener('input', search);
  query.addEventListener('keydown', e=>{
    if(e.key==='Enter') results.querySelector('a')?.click();
  });
  query.parentElement.hidden=false;
  function reveal(hash) {
    const target = get(hash.slice(1));
    if (!target || !chapters.contains(target)) return;
    const os = target.closest('[data-system]');
    if (os?.hidden) [...get('systems').children].find(b=>b.textContent===os.dataset.system)?.click();
    if (target.closest('.issues') && get('filter').value) {
      get('filter').value='';
      get('filter').dispatchEvent(new Event('input'));
    }
    const details = target.closest('details');
    if (details) details.open=true;
    if (narrow.matches) menu.open=false;
    target.scrollIntoView({block:'start'});
  }
  document.querySelector('#handbook').addEventListener('click',e=>{
    const a=e.target.closest('a[href^="#"]');
    if(!a) return;
    if(results.contains(a)){
      e.preventDefault();
      const hash=a.hash;
      query.value='';
      search();
      if(location.hash===hash) reveal(hash);
      else location.hash=hash;
    } else if(location.hash===a.hash) reveal(a.hash);
  });
  window.addEventListener('hashchange',()=>reveal(location.hash));
  if(location.hash) reveal(location.hash);
  const nodes=links.map(a=>get(a.hash.slice(1)));
  let active;
  function highlight(){
    const current=nodes.filter(n=>n && n.getBoundingClientRect().top<=100).pop() || nodes[0];
    if(active===current) return;
    active=current;
    links.forEach((a,i)=>{
      if(nodes[i]===active) a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    });
  }
  window.addEventListener('scroll',highlight,{passive:true});
  highlight();
})();
