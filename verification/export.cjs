// Exercise the actual button handlers and ZIP writer with a minimal DOM.
// This is a Node-based functional test. It does not draw the WebGL scene.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');
const site = path.resolve(__dirname, '../site');
const src = f => fs.readFileSync(path.join(site, f), 'utf8');
const dest = path.resolve(process.argv[2]);
fs.mkdirSync(dest, {recursive:true});
const ids = new Set(Array.from(src('uav/index.html').matchAll(/\bid="([^"]+)"/g), m=>m[1]));
const elements = {}, files = [];
function get(id) {
  assert(ids.has(id), 'Unknown id: '+id);
  return elements[id] ??= {
    value:'', disabled:false, options:[{},{}],
    addEventListener(k,f){this[k]=f}, querySelectorAll(){return []},
    querySelector(){return this.single??null},
    add(opt){this.single=opt;opt.remove=()=>{this.single=null}},
    setAttribute(k,v){this[k]=v}
  }
}
Object.entries({condition:'pitch30_v10', time:'2047', freq:'28', model:'etoile_bezier',density:'3'})
  .forEach(([k,v])=>get(k).value=v);
let data;
const ctx = {window:{},document:{getElementById:get, createElement:()=>({
  click(){files.push([this.download,data])}, remove(){} }),body:{append(){}}},
  atob,Uint8Array,Uint32Array,TextEncoder,Blob,DataView,console,location:{search:'?condition=level_v0'},
  URLSearchParams,URL:{createObjectURL(b){data=b;return 'local'},revokeObjectURL(){}},
  Option:class{},setTimeout:()=>{}};
vm.createContext(ctx);
for (const f of ['zip.js','uav/bundle.js','uav/builder.js']) vm.runInContext(src(f),ctx,{filename:f});
assert.equal(get('condition').value,'level_v0');
assert.equal(get('kit').disabled,false);
async function write(name,blob){ fs.writeFileSync(path.join(dest,name),Buffer.from(await blob.arrayBuffer())) }
async function test(){
  const names = new Set();
  for (const cid of ['pitch30_v10','pitch45_v10','level_v0','single_blade_v0'])
    for (const model of ['etoile_bezier','linear'])
      for (const freq of ['28','10','3.5'])
        for (const d of cid==='single_blade_v0'?['3']:['3','5']){
          get('condition').value=cid;get('model').value=model;
          get('freq').value=freq; get('density').value=d;
          get('options').change();
          assert.equal(get('count').textContent, cid==='single_blade_v0'?1:1+8*Number(d));
          assert.equal(get('density').disabled,cid==='single_blade_v0');
          assert(get('yaml').textContent.includes('body_trajectory_model: '+model));
          assert(fs.existsSync(path.join(site,'uav',get('example').src)));
          for(const [i,t] of [[0,'0.00 ms'],[2047,'102.35 ms']]) {
            get('time').value=String(i); get('time').input();
            assert.equal(get('clock').textContent,t);
            assert(!/NaN/.test(get('cursor').transform))
          }
          for (const control of ['kit','yaml-save','csv-save']){
            get(control).onclick();
            const [name,blob]=files.shift();
            assert(!names.has(name));names.add(name);
            await write(name,blob);
          }
        }
  assert.equal(names.size,126);
  get('condition').value='pitch30_v10';get('options').change();
  assert.equal(get('density').value,'3');
  console.log('UAV exports: 42 unique ZIP files and matching YAML and CSV downloads.');
  for (const [id,path] of [['pilotB','linear'],['pilotA','etoile_bezier']]){
    get(id).onclick();
    assert.equal(get(id)['aria-pressed'],'true');
    assert.equal(get('model').value,path);
    assert.equal(get('freq').value,'28');
    assert.equal(get('condition').value,'pitch30_v10');
    get('kit').onclick();const [,blob]=files.shift();await write(id+'.zip',blob);
  }
}
test().catch(e=>{console.error(e);process.exitCode=1});
