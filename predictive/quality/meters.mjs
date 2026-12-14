// Auditoria de leituras acumuladas. Não altera a origem nem acessa rede.
const DAY=86400000,HOUR=3600000;
export const normalize=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function number(v){
 if(typeof v==='number')return Number.isFinite(v)?v:null;
 let s=String(v??'').trim();if(!s)return null;
 if(/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s))s=s.replace(/\./g,'').replace(',','.');
 else if(/^-?\d+(,\d+)?$/.test(s))s=s.replace(',','.');
 else if(!/^-?\d+(\.\d+)?$/.test(s))return null;
 const n=Number(s);return Number.isFinite(n)?n:null;
}
export function dateInterval(v,{date1904=false}={}){
 if(typeof v==='number'){
  if(!Number.isFinite(v)||v<1||v>100000)return null;
  // Excel 1900 includes the nonexistent 29/02/1900.
  if(!date1904&&Math.floor(v)<=60)return null;
  const t=(date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,30))+Math.round(v*DAY/1000)*1000;
  const day=Math.floor(t/DAY)*DAY, exact=v%1!==0;
  return {lo:exact?t:day,hi:exact?t:day+DAY-1,day,exact};
 }
 const s=String(v??'').trim();
 const a=/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
 const b=/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
 if(!a&&!b)return null;
 const [y,m,d]=a?[+a[1],+a[2],+a[3]]:[+b[3],+b[2],+b[1]],q=a||b;
 const h=+(q[4]||0),mi=+(q[5]||0),sec=+(q[6]||0);
 if(y<1900||h>23||mi>59||sec>59)return null;
 const day=Date.UTC(y,m-1,d),check=new Date(day);
 if(check.getUTCFullYear()!==y||check.getUTCMonth()!==m-1||check.getUTCDate()!==d)return null;
 const exact=q[4]!==undefined,t=day+(h*3600+mi*60+sec)*1000;
 // Precision of minute/second is bounded rather than assumed exact.
 return {lo:exact?t:day,hi:exact?t+(q[6]!==undefined?999:59999):day+DAY-1,day,exact};
}
const FIELDS={
 plate:['placa','placa veiculo','placa do veiculo','placa equipamento','placa do equipamento'],
 date:['data hora','datahora','data hora abastecimento','data hora inicial','data abastecimento','dataabastecimento','data do abastecimento','dt abastecimento','data transacao','datatransacao','data da transacao','data','data leitura'],
 type:['tipo ignis','tipoignis','tipo de veiculo','tipo veiculo','categoria','tipo'],
 operation:['operacao'],fuel:['combustivel','tipo de combustivel','produto','produto combustivel']
};
export function category(v){
 const s=normalize(v);
 if(/empilhadeira|moffett/.test(s))return 'empilhadeira';
 if(/maquina|trator|equipamento florestal|escavadeira|retroescavadeira|carregadeira|motoniveladora|\b185 cv\b/.test(s))return 'maquina';
 if(/pesad|caminhao|carreta|cavalo|truck|toco|microonibus|onibus|\b3 4\b/.test(s))return 'pesada';
 if(/leve|automovel|utilitario|\bvan\b/.test(s))return 'leve';
 return '';
}
export function meterField(key){
 const s=normalize(key);
 if(/\b(anterior|inicial|inicio|real|rodado|rodadas|trabalhadas|operadas|variacao|consumo|media|eficiencia|percorrido|produtivo|improdutivo|ideal)\b/.test(s))return '';
 const h=/horimetro|horometro|hourmeter|horas acumuladas/.test(s);
 const k=/odometro|hodometro|odometer|hodometer|km acumulado|quilometragem acumulada/.test(s);
 if(h&&k)return 'misto';
 if(h||/\bhoras? (atual|final|acumuladas)\b/.test(s))return 'h';
 if(k||/\b(km|quilometragem) (atual|final|acumulado|acumulada)\b/.test(s))return 'km';
 return '';
}
export function findHeaderRow(rows){
 return rows.findIndex(row=>{
  const h=(row||[]).map(normalize);
  return FIELDS.plate.some(k=>h.includes(k))&&FIELDS.date.some(k=>h.includes(k))&&row.some(k=>meterField(k));
 });
}
export function extract(rows,{source='',date1904=false,categoryFor=()=>'',headerRow=0}={}){
 const out=[],stats={rows:0,withoutPlate:0,invalidDate:0,withoutReading:0,unknownUnit:0,excluded:0,unsupportedSheet:0};
 if(!Array.isArray(rows)||!rows.length)return {readings:out,stats};
 const headers=[...new Set(rows.slice(0,30).flatMap(r=>Object.keys(r||{})))];
 const keys=Object.fromEntries(Object.entries(FIELDS).map(([k,names])=>[k,names.map(n=>headers.find(h=>normalize(h)===n)).find(Boolean)]));
 const normalized=headers.map(normalize);
 // O2P uses one accumulated Odometro column for both vehicles and machines.
 const o2p=['placa','data','odometro','tipo de veiculo','km real','km ideal','litros abast'].every(k=>normalized.includes(k));
 const meters=headers.map(k=>[k,o2p&&normalize(k)==='odometro'?'misto':meterField(k)]).filter(([,m])=>m);
 if(!keys.plate||!keys.date||!meters.length){stats.unsupportedSheet=1;return {readings:out,stats};}
 rows.forEach((r,i)=>{
  stats.rows++;
  const plate=String(r[keys.plate]??'').trim().toUpperCase().replace(/\s+/g,'');
  if(!plate){stats.withoutPlate++;return;}
  const type=category(r[keys.type])||category(categoryFor(plate));
  if(type==='empilhadeira'||/^EMP/.test(plate)||normalize(r[keys.fuel]).includes('arla')||(o2p&&!/diesel|gasolina|etanol|alcool/.test(normalize(r[keys.fuel])))){stats.excluded++;return;}
  const time=dateInterval(r[keys.date],{date1904});
  if(!time){stats.invalidDate++;return;}
  let count=0;
  for(const [field,m] of meters){
   const val=number(r[field]);if(val===null||val===0)continue;
   const unit=m==='misto'?(type==='maquina'?'h':type==='leve'||type==='pesada'?'km':''):m;
   if(!unit){stats.unknownUnit++;continue;}
   if((type==='maquina'&&unit==='km')||(['pesada','leve'].includes(type)&&unit==='h')){stats.unknownUnit++;continue;}
   out.push({plate,type,unit,value:val,...time,operation:String(r[keys.operation]??''),source,field,row:headerRow+i+2});
   count++;
  }
  if(!count)stats.withoutReading++;
 });
 return {readings:out,stats};
}
const date=t=>new Date(t).toISOString().slice(0,10);
export function audit(readings,{heavy=120,light=160,toleranceHours=1,toleranceKm=5}={}){
 if(![heavy,light,toleranceHours,toleranceKm].every(Number.isFinite)||heavy<=0||light<=0||toleranceHours<0||toleranceKm<0)throw Error('Limites inválidos');
 const groups=new Map(),seen=new Set(),issues=[];
 const stats={input:readings.length,duplicates:0,invalid:0,unique:0,equipment:0,comparisons:0,ambiguous:0,noCategory:0};
 const emit=(code,severity,prev,cur,delta,max,extra={})=>issues.push({code,severity,plate:cur.plate,unit:cur.unit,type:cur.type,operation:cur.operation,previous:prev?.value??null,current:cur.value,previousDate:prev?date(prev.day):null,currentDate:date(cur.day),delta,max,previousSource:prev?.source??'',currentSource:cur.source,...extra});
 for(const r of readings){
  if(!r?.plate||!['h','km'].includes(r.unit)||![r.lo,r.hi,r.day,r.value].every(Number.isFinite)||r.lo>r.hi||r.value===0){stats.invalid++;continue;}
  const sig=JSON.stringify([r.plate,r.unit,r.type,r.lo,r.hi,r.value]);
  if(seen.has(sig)){stats.duplicates++;continue;}seen.add(sig);stats.unique++;
  if(r.value<0){emit('NEGATIVE','critical',null,r,null,null);continue;}
  const key=JSON.stringify([r.plate,r.unit]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);
 }
 stats.equipment=new Set([...groups.values()].map(a=>a[0].plate)).size;
 for(const arr of groups.values()){
  arr.sort((a,b)=>a.lo-b.lo||a.hi-b.hi||a.value-b.value);
  // Merge overlapping possible times: never infer order from spreadsheet row order.
  const buckets=[];
  for(const r of arr){
   const p=buckets.at(-1);
   if(p&&r.lo<=p.hi){p.hi=Math.max(p.hi,r.hi);p.rows.push(r);}
   else buckets.push({lo:r.lo,hi:r.hi,rows:[r]});
  }
  const limits=b=>b.rows.reduce((a,r)=>({min:r.value<a.min.value?r:a.min,max:r.value>a.max.value?r:a.max}),{min:b.rows[0],max:b.rows[0]});
  for(let i=0;i<buckets.length;i++){
   const b=buckets[i],bl=limits(b);
   if(bl.min.value!==bl.max.value){
    stats.ambiguous++;
    const hours=(b.hi-b.lo)/HOUR,types=new Set(b.rows.map(r=>r.type).filter(Boolean));
    const speed=types.size===1&&types.has('pesada')?heavy:types.size===1&&types.has('leve')?light:null;
    const cap=bl.min.unit==='h'?hours+toleranceHours:speed===null?null:hours*speed+toleranceKm;
    if(cap!==null&&bl.max.value-bl.min.value>cap)
     emit('AMBIGUOUS_ORDER','review',bl.min,bl.max,bl.max.value-bl.min.value,cap,{hours,note:'Amplitude incompatível com o intervalo; ordem não confirmada.'});
   }
   if(!i)continue;
   const a=buckets[i-1],al=limits(a);stats.comparisons++;
   const hours=(b.hi-a.lo)/HOUR;
   const types=new Set([...a.rows,...b.rows].map(r=>r.type).filter(Boolean));
   const speed=types.size===1&&types.has('pesada')?heavy:types.size===1&&types.has('leve')?light:null;
   const cap=bl.min.unit==='h'?hours+toleranceHours:speed===null?null:hours*speed+toleranceKm;
   if(bl.min.unit==='km'&&cap===null)stats.noCategory++;
   const minIncrease=bl.min.value-al.max.value, maxIncrease=bl.max.value-al.min.value;
   if(maxIncrease<0)emit('REGRESSION','critical',al.min,bl.max,maxIncrease,null,{hours,note:'Conferir leitura ou eventual troca/reset de medidor.'});
   else if(cap!==null&&minIncrease>cap)emit(bl.min.unit==='h'?'IMPOSSIBLE_HOURS':'HIGH_DISTANCE',bl.min.unit==='h'?'critical':'review',al.max,bl.min,minIncrease,cap,{hours,note:bl.min.unit==='h'?'Excede o tempo máximo possível, incluindo margem.':'Excede o limite conservador configurado; verificar operação.'});
   else if(minIncrease===0&&maxIncrease===0&&bl.min.day>al.max.day)emit('REPEATED','review',al.max,bl.min,0,cap,{hours,note:'Leitura repetida em dias diferentes; pode ser equipamento parado.'});
   else if(minIncrease<0||(cap!==null&&maxIncrease>cap))emit('AMBIGUOUS_CHANGE','review',al.min,bl.max,maxIncrease,cap,{hours,note:'Há combinações de leituras suspeitas; ordem ou leitura precisa ser confirmada.'});
  }
 }
 return {stats,issues:issues.sort((a,b)=>(a.severity===b.severity?0:a.severity==='critical'?-1:1)||b.currentDate.localeCompare(a.currentDate)||a.plate.localeCompare(b.plate))};
}
