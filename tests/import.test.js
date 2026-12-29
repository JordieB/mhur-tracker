const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const source=readFileSync(require.resolve('../app/app.js'),'utf8');

// Run the renderer's real file buttons with in-memory files and no Electron startup.
function tracker(matches=[]){
  const elements={},noop=()=>{},writes=[];
  const get=id=>elements[id]??={addEventListener:noop};
  const document={getElementById:get,querySelector:get,querySelectorAll:()=>[],addEventListener:noop};
  let file;
  const mhur={shots:{onState:noop,onNew:noop},openFile:async()=>file,
    saveFile:async({name,data})=>{file={name,text:data}},
    save:async(k,v)=>{if(k==='matches')writes.push(v.length)}};
  const app=runInNewContext(source.replace('\nboot();','\nrender=toast=noop;({S,importBackup,importCsv,csvText})'),{
    document,window:{mhur,addEventListener:noop},noop,MutationObserver:class{observe(){}},
    HTMLElement:class{},customElements:{define:noop}
  },{filename:'app/app.js'});
  app.S.matches=matches;
  return {...app,writes,async send(button){file=null;await get(button).onclick();assert.ok(file);return file},
    async load(f){file=f;await get('#impBtn').onclick()}};
}

const first={id:'m1',char:'deku',mode:'Unranked',win:false,kos:0,dmg:0,rec:0,secs:45,est:false,at:Date.UTC(2026,5,1,12,0,0,678)};
const second={...first,id:'m2',at:first.at+60000};
const backup=matches=>({app:'mhur-tracker',v:1,matches});

for(const button of ['#bakBtn','#csvBtn']){
  test(button+' keeps both short losses and skips a repeat import',async()=>{
    const source=tracker([first,second]),dest=tracker(),file=await source.send(button);
    await dest.load(file);
    assert.equal(dest.S.matches.length,2);
    assert.equal(dest.S.matches[1].at-dest.S.matches[0].at,60000);
    await dest.load(file);
    await dest.load(await source.send(button==='#bakBtn'?'#csvBtn':'#bakBtn'));
    assert.deepEqual(dest.writes,[2]);
    assert.equal(dest.S.matches.length,2);
  });
}

test('backup IDs distinguish identical results and survive stat edits',()=>{
  const other={...first,id:'m3'},edit={...other,dmg:100};
  const r=tracker([first]).importBackup(backup([other,edit,{...first,kos:2}]));
  assert.deepEqual(Array.from(r.ms,m=>[m.id,m.dmg]),[['m3',0]]);
  assert.equal(r.skipped,2);
});

test('CSV distinguishes same-second stats and skips identical rows',()=>{
  const variants=[{rec:1},{secs:46},{mode:'Ranked'},{est:true},{noResult:true},{koAssists:2}];
  const csv=tracker([first,first,...variants.map(v=>({...first,...v}))]).csvText();
  const r=tracker().importCsv(csv);
  assert.equal(r.ms.length,1+variants.length);
  assert.equal(r.skipped,1);
  assert.equal(tracker(r.ms).importCsv(csv).ms.length,0);
});
