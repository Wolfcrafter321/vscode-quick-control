const vscode = acquireVsCodeApi();
const target = document.querySelector('#target'), language = document.querySelector('#language'), items = document.querySelector('#items'), error = document.querySelector('#error');
let state;
function scope(){items.replaceChildren(); vscode.postMessage({type:'scope',target:target.value,language:language.value});}
target.onchange=language.onchange=scope;
function el(tag,text){const e=document.createElement(tag); if(text!==undefined)e.textContent=text; return e;}
function set(key,value){error.textContent=''; items.querySelectorAll('button,select').forEach(e=>e.disabled=true); target.disabled=language.disabled=true; vscode.postMessage({type:'set',key,value,target:state.target,language:state.language});}
window.addEventListener('message',({data:m})=>{
 if(m.type==='error'){error.textContent=m.message;return;}
 if(m.type!=='state')return;
 state=m; target.disabled=language.disabled=false; target.value=m.target; target.options[1].disabled=!m.workspace;
 language.replaceChildren(new Option('全言語',''),...m.languages.map(l=>new Option(l,l))); language.value=m.language;
 items.replaceChildren(); const groups=new Map();
 for(const s of m.items){
  if(!groups.has(s.category)){const g=el('section');g.append(el('h3',s.category));items.append(g);groups.set(s.category,g);}
  const row=el('article'), heading=el('div');heading.className='heading';heading.append(el('strong',s.label));
  const toggle=el('button');toggle.className='toggle';toggle.type='button';toggle.setAttribute('role','switch');const on=s.effective==='on'||s.effective==='onUnlessPressed'||s.effective===true;toggle.setAttribute('aria-checked',String(on));toggle.setAttribute('aria-label',s.label);toggle.textContent=on?'ON':'OFF';toggle.onclick=()=>set(s.key,s.values.includes(true)?!on:on?'off':'on');heading.append(toggle);
  const select=el('select');select.setAttribute('aria-label',s.label+' 保存値');select.append(new Option('継承（未設定）',''));for(const v of s.values)select.append(new Option(String(v),JSON.stringify(v)));select.value=s.own===null?'':JSON.stringify(s.own);select.onchange=()=>set(s.key,select.value===''?null:JSON.parse(select.value));
  const info=el('p','実効値: '+String(s.effective));info.className='muted';row.append(heading,el('p',s.key),select,info);groups.get(s.category).append(row);
 }
});
vscode.postMessage({type:'ready'});
