import {demoForecast} from './models/baseline.mjs';
import {generateSynthetic,summarize} from './lab-core.mjs';
const rows=generateSynthetic();
const recent=rows.filter(r=>r.date>='2026-10-06');
const select=document.getElementById('group');
const list=document.getElementById('records');
const format=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:1,minimumFractionDigits:1});
const labels={pesada:'Frota pesada',leve:'Frota leve',maquinas:'Máquinas'};
function render(){
  const filtered=select.value==='all'?recent:recent.filter(r=>r.group===select.value);
  const history=select.value==='all'?rows:rows.filter(r=>r.group===select.value);
  const data=summarize(filtered);
  document.getElementById('asset-count').textContent=String(data.length);
  document.getElementById('row-count').textContent=String(history.length);
  document.getElementById('below-count').textContent=String(data.filter(a=>a.efficiency<a.limit).length);
  list.replaceChildren();
  for(const a of data){
    const row=document.createElement('article');row.className='record';
    const left=document.createElement('div'),right=document.createElement('div');
    const id=document.createElement('strong'),sub=document.createElement('small'),value=document.createElement('strong'),detail=document.createElement('small');
    id.textContent=a.id;sub.textContent=labels[a.group]+' · '+a.operation;
    right.className='value';value.className=a.efficiency<a.limit?'low':'ok';
    value.textContent=format(a.efficiency)+'%';detail.textContent=format(a.actual)+' '+a.unit+' | limite '+a.limit+'%';
    left.append(id,sub);right.append(value,detail);row.append(left,right);list.append(row);
  }
}
select.addEventListener('change',render);render();

function renderForecast(){
  const demo=demoForecast(),out=document.getElementById('forecast'),ev=document.getElementById('evaluation');
  out.replaceChildren();ev.replaceChildren();
  for(const f of demo.rows.filter(r=>select.value==='all'||r.group===select.value)){
    const article=document.createElement('article');article.className='record';
    const left=document.createElement('div'),right=document.createElement('div');
    const id=document.createElement('strong'),detail=document.createElement('small'),pred=document.createElement('strong'),status=document.createElement('small');
    id.textContent=f.id;detail.textContent='Últimos 7 dias: '+format(f.efficiency7)+'% · limite '+f.limit+'%';
    pred.textContent=format(f.predicted)+'%';pred.className=f.alert?'low':'ok';status.textContent=f.alert?'Abaixo do limite previsto':'Dentro do limite previsto';
    right.className='value';left.append(id,detail);right.append(pred,status);article.append(left,right);out.append(article);
  }
  for(const [method,r] of Object.entries(demo.evaluation)){
    const m=r.metrics,el=document.createElement('p');
    const pct=x=>x===null?'N/D':format(x*100)+'%';
    el.textContent=(method==='trend'?'Tendência':'Persistência')+': erro médio '+format(m.mae)+' p.p. | precisão '+pct(m.precision)+' | recall '+pct(m.recall)+' | n='+m.n;
    ev.append(el);
  }
}
select.addEventListener('change',renderForecast);renderForecast();
