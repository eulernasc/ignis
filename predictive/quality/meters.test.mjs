import test from 'node:test';
import assert from 'node:assert/strict';
import {audit,extract,dateInterval,number,findHeaderRow} from './meters.mjs';
const row=(data,value,extra={})=>({Placa:'MAQ001',Data:data,'Horímetro':value,Combustível:'DIESEL',Tipo:'Máquina',...extra});
const run=(rows,opts)=>audit(extract(rows).readings,opts);
test('salto impossível entre semanas e meses, independente de ordenação',()=>{
 const input=[row('02/12/2026',15000),row('25/11/2026',8700)];
 const before=JSON.stringify(input),result=run(input);
 assert.equal(result.issues[0].code,'IMPOSSIBLE_HOURS');
 assert.equal(result.issues[0].delta,6300);
 assert.ok(result.issues[0].max>=168&&result.issues[0].max<194);
 assert.equal(JSON.stringify(input),before);
});
test('regressão clara e leitura negativa; reset não confirmado',()=>{
 const r=run([row('2026-12-01',8700),row('2026-12-02',8500),row('2026-12-03',-1)]);
 assert.deepEqual(new Set(r.issues.map(x=>x.code)),new Set(['REGRESSION','NEGATIVE']));
});
test('horas plausíveis com data sem horário não geram falso positivo',()=>{
 assert.equal(run([row('2026-12-01',8700),row('2026-12-08',8850)]).issues.length,0);
 assert.equal(run([row('2026-12-01',8700),row('2026-12-02',8740)]).issues.length,0);
});
test('horários disponíveis: compara eventos no mesmo dia',()=>{
 assert.equal(run([row('2026-12-01 08:00',8700),row('2026-12-01 10:00',8710)]).issues[0].code,'IMPOSSIBLE_HOURS');
});
test('mesmo dia sem horário: ordem indeterminada, sem regressão falsa',()=>{
 const r=run([row('2026-12-01',9000),row('2026-12-01',8700)]);
 assert.equal(r.issues.length,1);assert.equal(r.issues[0].code,'AMBIGUOUS_ORDER');assert.equal(r.issues[0].severity,'review');
});
test('duplicata não é repetição; repetição em dias distintos é revisão',()=>{
 const r=run([row('2026-12-01',8700),row('2026-12-01',8700),row('2026-12-02',8700)]);
 assert.equal(r.stats.duplicates,1);assert.equal(r.issues.length,1);assert.equal(r.issues[0].code,'REPEATED');
});
test('não usa horas trabalhadas nem leitura inicial como acumulado atual',()=>{
 const r=extract([{Placa:'MAQ001',Data:'2026-12-01','Horas trabalhadas':8,'Horímetro inicial':8600}]);
 assert.equal(r.readings.length,0);assert.equal(r.stats.unsupportedSheet,1);
});
test('medidor misto depende de categoria; ARLA e empilhadeiras excluídos',()=>{
 const rows=[{Placa:'X',Data:'2026-12-01','Hodômetro/Horímetro':100},{Placa:'EMP01',Data:'2026-12-01','Hodômetro/Horímetro':100,Tipo:'Empilhadeira'},{Placa:'Y',Data:'2026-12-01','Hodômetro/Horímetro':100,Tipo:'Pesada',Combustível:'ARLA'}];
 assert.equal(extract(rows).readings.length,0);
 assert.equal(extract(rows,{categoryFor:()=> 'pesada'}).readings.length,1);
});
test('odômetro sem limite arbitrário de distância ou velocidade',()=>{
 const rows=[{Placa:'ABC1D23',Data:'2026-12-01 08:00',Odômetro:1000,Tipo:'Pesada'},{Placa:'ABC1D23',Data:'2026-12-01 09:00',Odômetro:1300,Tipo:'Pesada'}];
 assert.equal(run(rows).issues.length,0);
});
test('datas inválidas, serial Excel, formatação e números ausentes',()=>{
 assert.equal(dateInterval('31/02/2026'),null);assert.equal(dateInterval('2026-12-01 25:00'),null);
 assert.equal(dateInterval(46357).exact,false);assert.equal(dateInterval(46357.5).exact,true);
 assert.equal(number('8.700,5'),8700.5);assert.equal(number(''),null);assert.equal(number('8abc'),null);
});
test('placas ou unidades diferentes não são comparadas',()=>{
 const r=run([row('2026-12-01',8700),row('2026-12-02',15000,{Placa:'MAQ002'})]);assert.equal(r.stats.comparisons,0);
});

test('O2P: cabeçalho na nona linha, tipo de veículo prevalece sobre Tipo de importação',()=>{
 const header=['Usuário','Data','Operação','Placa','Tipo','Posto','Combustível','Valor Litro','Litros Abast.','Valor Total','Motorista','Odometro','Segmento','Marca','Modelo','Tipo de Veículo','Ano de Fabricação','Km Ideal','Km Real','Variação Km','Média Ideal','Média Real'];
 const pre=[...Array.from({length:8},()=>['Gestão de Abastecimentos']),header];
 assert.equal(findHeaderRow(pre),8);
 const make=(p,t,v,d,fuel='Diesel')=>Object.fromEntries(header.map(k=>[k,({'Data':d,'Placa':p,'Tipo':'Importação','Combustível':fuel,'Odometro':v,'Tipo de Veículo':t,'Litros Abast.':10,'Km Ideal':5,'Km Real':4})[k]??'']));
 const rows=[make('SYN01','ESCAVADEIRA SOBRE ESTEIRA',8700,'30/11/2026 14:44:13'),make('SYN01','ESCAVADEIRA SOBRE ESTEIRA',15000,'07/12/2026 14:44:13'),make('SYN02','CAVALO 6X4',10000,'30/11/2026 14:44:13'),make('SYN03','UTILITARIO PEQUENO',2000,'30/11/2026 14:44:13'),make('SYN04','Não Informado',2000,'30/11/2026 14:44:13'),make('SYN05','EMPILHADEIRA',100,'30/11/2026 14:44:13'),make('SYN06','CAVALO 6X4',1000,'30/11/2026 14:44:13','ARLA')];
 const d=extract(rows,{headerRow:8});
 assert.deepEqual(d.readings.map(r=>r.unit),['h','h','km','km']);
 assert.equal(d.readings[0].row,10);
 assert.equal(d.stats.unknownUnit,1);
 assert.equal(d.stats.excluded,2);
 assert.equal(audit(d.readings).issues[0].code,'IMPOSSIBLE_HOURS');
});

const o2pRow=(data,valor,tipo='ESCAVADEIRA',extra={})=>({Placa:'SYN0001',Data:data,Odometro:valor,'Tipo de Veículo':tipo,'Km Real':10,'Km Ideal':12,'Litros Abast.':150,'Média Ideal':2,'Média Real':1.8,Combustível:'Diesel',...extra});
test('O2P: 14 horas em 11 minutos é revisão de horário, não erro crítico',()=>{
 const rows=[o2pRow('30/11/2026 09:21:36',18399),o2pRow('30/11/2026 09:32:35',18413)];
 const r=run(rows).issues[0];
 assert.equal(r.code,'CLOCK_MISMATCH');assert.equal(r.severity,'review');assert.equal(r.max,25);
 assert.equal(r.previousTime,'09:21:36');assert.equal(r.currentTime,'09:32:35');
 assert.equal(r.currentLiters,150);assert.equal(r.target,2);assert.equal(r.reportedMean,1.8);
 assert.ok(r.recordedLimit>1.18&&r.recordedLimit<1.19);
 assert.equal(run(rows,{trustO2pClock:true}).issues[0].code,'IMPOSSIBLE_HOURS');
});
test('O2P: 35 horas entre 07h e 22h do dia seguinte são plausíveis',()=>{
 assert.equal(run([o2pRow('01/12/2026 07:00',8700),o2pRow('02/12/2026 22:00',8735)]).issues.length,0);
});
test('O2P: salto extremo continua crítico mesmo com relógio não confirmado',()=>{
 const r=run([o2pRow('01/12/2026 07:00',8700),o2pRow('08/12/2026 22:00',15000)]).issues[0];
 assert.equal(r.code,'IMPOSSIBLE_HOURS');assert.equal(r.severity,'critical');assert.equal(r.max,193);
});
test('O2P: regressão no mesmo dia revisa ordem, em datas distintas é crítica',()=>{
 const a=o2pRow('01/12/2026 07:00',8700);
 assert.equal(run([a,o2pRow('01/12/2026 22:00',8690)]).issues[0].code,'CLOCK_ORDER');
 assert.equal(run([a,o2pRow('02/12/2026 22:00',8500)]).issues[0].code,'REGRESSION');
});
test('O2P: distância positiva isolada não confirma erro',()=>{
 const a=o2pRow('01/12/2026 07:00',10000,'CAVALO 6X4');
 assert.equal(run([a,o2pRow('03/12/2026 07:00',11200,'CAVALO 6X4')]).issues.length,0);
 assert.equal(run([a,o2pRow('02/12/2026 07:00',25000,'CAVALO 6X4')]).issues.length,0);
});

test('O2P: pico seguido de retorno identifica possível leitura anterior errada',()=>{
 const rows=[o2pRow('01/12/2026 07:00',100000,'CAVALO 6X4'),o2pRow('02/12/2026 07:00',900000,'CAVALO 6X4'),o2pRow('03/12/2026 07:00',101200,'CAVALO 6X4')];
 const result=run(rows);assert.equal(result.issues.length,1);
 assert.equal(result.issues[0].code,'REGRESSION');assert.match(result.issues[0].note,/Possível leitura anterior incorreta/);
});
test('odômetro regressivo e repetido continuam detectados',()=>{
 const a=o2pRow('01/12/2026 07:00',100000,'CAVALO 6X4');
 assert.equal(run([a,o2pRow('02/12/2026 07:00',99000,'CAVALO 6X4')]).issues[0].code,'REGRESSION');
 assert.equal(run([a,o2pRow('02/12/2026 07:00',100000,'CAVALO 6X4')]).issues[0].code,'REPEATED');
});
