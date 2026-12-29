const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');

const source=readFileSync(require.resolve('../app/app.js'),'utf8');
const match={id:'before',char:'deku',mode:'Ranked',win:true,at:1000};
const noop=()=>{};

// Run the renderer and its normal load path without Electron, timers or live services.
async function tracker(disk={matches:[match]}){
  const elements={},messages=[];
  const element=id=>elements[id]??={hidden:true,addEventListener:noop};
  const api={
    shots:{onState:noop,onNew:noop},
    load:async()=>structuredClone(disk),
    save:async(key,value)=>{
      const copy=structuredClone(value);
      if(key===api.fail)throw new Error('disk full');
      disk[key]=copy;
    }
  };
  const window={mhur:api,addEventListener:noop,notify:(text,action)=>messages.push({text,action})};
  await runInNewContext(source.replace(/^boot\(\);/m,`
    render=close=route=updateDrop=renderAuto=labInit=detStart=setStatus=()=>{};
    toast=window.notify;
    Object.assign(window,{S,clearAll});
    boot();`),{
    window,location:{},MutationObserver:class{observe(){}},setInterval:noop,
    HTMLElement:class{},customElements:{define:noop},
    document:{querySelector:element,getElementById:element,addEventListener:noop}
  });
  return {api,disk,messages,state:window.S,clear:window.clearAll};
}

function failed(messages){
  assert.match(messages.at(-1).text,/disk full/);
  assert.doesNotMatch(messages.map(m=>m.text).join(' '),/Added|already here|cleared|are back/);
  return messages.pop().action;
}

test('clear preserves history and allows retry after a save error',async()=>{
  const app=await tracker();
  app.api.fail='matches';await app.clear();
  failed(app.messages);
  assert.equal(app.state.matches[0].id,match.id);
  assert.deepEqual(app.disk.matches,[match]);
  app.api.fail=null;await app.clear();
  assert.equal((await tracker(app.disk)).state.matches.length,0);
});

test('Undo can retry restoring matches after a save error',async()=>{
  const app=await tracker();await app.clear();
  const undo=app.messages.pop();
  assert.match(undo.text,/cleared/);
  app.api.fail='matches';await undo.action.fn();
  const retry=failed(app.messages);
  assert.equal((await tracker(app.disk)).state.matches.length,0);
  assert.equal(app.state.matches[0].id,match.id);
  app.state.matches=[...app.state.matches,{...match,id:'after'}];
  app.api.fail=null;await retry.fn();
  assert.match(app.messages.pop().text,/are back/);
  const {state}=await tracker(app.disk);
  assert.deepEqual(Array.from(state.matches,m=>m.id),['before','after']);
});
