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
    addEventListener(k,f){this[k]=f}, replaceChildren(...opts){this.options=opts}, querySelectorAll(){return []},
    querySelector(){return this.single??null},
    add(opt){this.single=opt;opt.remove=()=>{this.single=null}},
    setAttribute(k,v){this[k]=v}
  }
}
Object.entries({condition:'pitch30_v10', time:'2047', freq:'28', model:'etoile_bezier',density:'3'})
  .forEach(([k,v])=>get(k).value=v);
let data;
const ctx = {window:{},document:{getElementById:get, addEventListener(){}, createElement:()=>({
  click(){files.push([this.download,data])}, remove(){} }),body:{append(){}}},
  atob,Uint8Array,Uint32Array,TextEncoder,Blob,DataView,console,location:{search:'?condition=level_v0'},
  URLSearchParams,URL:{createObjectURL(b){data=b;return 'local'},revokeObjectURL(){}},
  Option:class{constructor(text,value){this.textContent=text;this.value=value}},setTimeout:()=>{}};
vm.createContext(ctx);
for (const f of ['zip.js','uav/bundle.js','uav/density.js','uav/stations.js','uav/builder.js']) vm.runInContext(src(f),ctx,{filename:f});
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
          get('freq').value=freq; if (cid!=='single_blade_v0') get('density').value=d;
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
  // The isolated-blade control restores the prior quadrotor setting.
  assert.equal(get('density').value,'5');
  assert.equal(get('density').options.length,20);
  for (let i=1;i<=20;i++) {
    get('density').value=String(i);get('options').change();
    assert.equal(get('count').textContent,1+8*i);
    get('freq').value='10';
    get('options').change();
    assert.equal(get('density').value,String(i));
    assert(get('yaml').textContent.includes('points_per_blade: '+i+'\n'));
  }
  get('condition').value='single_blade_v0'; get('options').change();
  assert.equal(get('density').disabled,true);
  assert.equal(get('density').value,'1');
  assert.equal(get('count').textContent,1);
  get('condition').value='level_v0'; get('options').change();
  assert.equal(get('density').value,'20');
  console.log('All 20 point counts, YAML, blade switching and parameter changes passed.');
  console.log('UAV exports: 42 unique ZIP files and matching YAML and CSV downloads.');
  // Nothing changes the number by itself: new paths keep the chosen value.
  get('density').value='9';get('options').change();
  get('pilotA').onclick();get('pilotB').onclick();get('pilotA').onclick();
  get('freq').value='3.5';get('options').change();
  assert.equal(get('density').value,'9');
  get('reference').onclick();
  assert.equal(get('density').value,'3');
  console.log('Paths keep the chosen points per blade; the reference flight resets it to 3.');
  for (const [id,path] of [['pilotB','linear'],['pilotA','etoile_bezier']]){
    get(id).onclick();
    assert.equal(get(id)['aria-pressed'],'true');
    assert.equal(get('model').value,path);
    assert.equal(get('freq').value,'28');
    assert.equal(get('density').value,'3');
    assert.equal(get('condition').value,'pitch30_v10');
    get('kit').onclick();const [,blob]=files.shift();await write(id+'.zip',blob);
  }
  // The standalone page uses the same editor, without any map or WebGL.
  get('u-bs-add').onclick();
  assert(get('kit').disabled && get('u-bs-move').hidden);
  [130,-25,33].forEach((v,i)=>get('u-bs-'+'xyz'[i]).valueAsNumber=v);
  get('u-bs-confirm').onclick();
  assert(!get('kit').disabled);
  assert(get('yaml').textContent.includes('bs_position_x: 130\n'));
  assert(get('yaml').textContent.includes('bs_position_z: 33\n'));
  get('kit').onclick();
  const [,multi]=files.shift();await write('uav-standalone.zip',multi);
  get('u-bs-remove').onclick();
  assert(get('yaml').textContent.includes('bs_position_x: 78.92926025390625'));
  console.log('Standalone station editor and two-station export passed.');

}
test().catch(e=>{console.error(e);process.exitCode=1});
