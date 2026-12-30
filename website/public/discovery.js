(()=>{
 const by=id=>document.getElementById(id);
 const terms=q=>q.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const matches=(text,words)=>words.every(w=>text.toLowerCase().includes(w));
 const dialog=by('lookup');
 let index;
 function search(){
   const words=terms(by('lookup-text').value);
   const hits=index.filter(([name,url,topic])=>matches(name+' '+topic,words))
     .sort((a,b)=>Number(b[0].toLowerCase().startsWith(words[0]))-Number(a[0].toLowerCase().startsWith(words[0])));
   by('match-count').textContent=hits.length?hits.length+' results · showing up to 30. Refine your search to narrow the list.':'No results. Try fewer words.';
   by('hits').replaceChildren(...hits.slice(0,30).map(([name,path,topic])=>{
     const link=document.createElement('a'),label=document.createElement('small');
     link.href=path;link.textContent=name;label.textContent=topic;link.append(label);
     link.onclick=()=>dialog.close();return link;
   }));
 }
 by('find-site').onclick=async()=>{
   dialog.showModal();by('lookup-text').focus();
   try{
     index??=await fetch('/find.json').then(r=>r.json());
     by('lookup-text').oninput=search;search();
   }catch{by('match-count').textContent='Search unavailable. Close and retry, or open Sitemap in the footer.'}
 };
 if(by('answers')){
   const groups=[...by('answers').children],items=groups.flatMap(g=>[...g.querySelectorAll('details')]);
   const owner=new Map(items.map(i=>[i,i.parentNode]));
   function filter(){
     const words=terms(by('question').value),topic=by('topic').value,sorted=by('order').selectedIndex===1;
     let n=0;
     for(const item of sorted?[...items].sort((a,b)=>a.firstChild.textContent.localeCompare(b.firstChild.textContent)):items){
       const g=owner.get(item);
       item.hidden=(topic!==''&&g.dataset.topic!==topic)||!matches(item.firstChild.textContent+' '+item.querySelector('p').textContent,words);
       if(!item.hidden)n++;
       (sorted?by('answers'):g).append(item);
     }
     groups.forEach(g=>g.hidden=sorted||!g.querySelector('details:not([hidden])'));
     by('found').textContent=n?n+' of '+items.length+' questions':'No matches. Reset the filters or try another term.';
   }
   function reset(){by('topic').value=by('question').value='';by('order').selectedIndex=0;filter()}
   by('reset-q').onclick=reset;
   for(const id of ['topic','order','question'])by(id).oninput=filter;
   function jump(){const target=by(location.hash.slice(1));if(!owner.has(target))return;reset();target.open=true;target.scrollIntoView()}
   filter();jump();window.addEventListener('hashchange',jump);
 }
 if(by('need')){
   function choose(){
     const options=[...document.querySelectorAll('[data-fit]')];
     options.forEach(el=>el.hidden=['need','budget'].some(k=>by(k).value!=='all'&&!el.dataset.fit.split(' ').includes(by(k).value)));
     const n=options.filter(el=>!el.hidden).length;
     by('fit').textContent=n?n+' matching options':'No matches for both choices. Try Any plan.';
   }
   by('need').onchange=by('budget').onchange=choose;choose();
 }
 if(by('planner'))by('planner').onsubmit=e=>{
   e.preventDefault();const f=new FormData(e.target),s=f.get('seconds')*f.get('pages')/f.get('sample');
   e.target.querySelector('output').textContent=Math.ceil(s)+' seconds per run · '+(s*f.get('runs')/3600).toFixed(2)+' hours per month at this pace.';
 };
 if(by('inquiry')){
   by('inquiry').querySelector('button').disabled=false;
   by('inquiry').oninput=()=>by('draft').replaceChildren();
   by('inquiry').onsubmit=e=>{
     e.preventDefault();const f=new FormData(e.target),message=f.get('message').trim();
     if(message.length<15){by('draft').textContent='Add at least 15 characters describing the issue.';return}
     const body=f.get('version').trim()+'\n'+message;
     const link=document.createElement('a');
     link.href='mailto:info@webline.cloud?subject='+encodeURIComponent('Call-a-Crawl '+f.get('topic'))+'&body='+encodeURIComponent(body);
     link.textContent='Open draft in email app →';
     by('draft').replaceChildren(link,'\nNothing sent yet. You can also copy this text into an email to info@webline.cloud.\n'+body);
   };
 }
})();
