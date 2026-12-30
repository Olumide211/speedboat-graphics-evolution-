import fs from 'node:fs';
const files = ['speedboat','lighthouse','pine_tree','sailboat'];
for (const f of files) {
  const buf = fs.readFileSync('/workspace/public/assets/' + f + '.glb');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  console.log('=====', f, 'scenes:', json.scenes.map((s,i)=>i+':'+(s.name||'?')+' nodes='+s.nodes.length).join(' | '));
  console.log('  extensionsUsed:', JSON.stringify(json.extensionsUsed||[]), 'required:', JSON.stringify(json.extensionsRequired||[]));
  console.log('  materials:', (json.materials||[]).map(m=>m.name).join(', '));
  console.log('  images:', (json.images||[]).length, 'textures:', (json.textures||[]).length, 'meshes:', (json.meshes||[]).length);
  const scene = json.scenes[0];
  const walk = (ni, depth) => {
    const n = json.nodes[ni];
    const t = n.translation ? ' t=' + n.translation.map(v=>v.toFixed(3)).join(',') : '';
    const r = n.rotation ? ' r=' + n.rotation.map(v=>v.toFixed(3)).join(',') : '';
    const s = n.scale ? ' s=' + n.scale.map(v=>v.toFixed(3)).join(',') : '';
    const mesh = n.mesh !== undefined ? ' mesh=' + json.meshes[n.mesh].name + ' prims=' + json.meshes[n.mesh].primitives.length : '';
    const ud = n.extras ? ' extras=' + JSON.stringify(n.extras) : '';
    const mm = n.mesh !== undefined ? ' mat=' + json.meshes[n.mesh].primitives.map(p=>p.material!==undefined?json.materials[p.material].name:'-').join('/') : '';
    console.log('  ' + ' '.repeat(depth*2) + n.name + t + r + s + mesh + mm + ud);
    (n.children||[]).forEach(c => walk(c, depth+1));
  };
  scene.nodes.forEach(n => walk(n, 0));
  // material details for the speedboat
  if (f === 'speedboat') {
    for (const m of json.materials) {
      const pbr = m.pbrMetallicRoughness || {};
      console.log('   MAT', m.name, 'base=', JSON.stringify(pbr.baseColorFactor||null), 'tex=', pbr.baseColorTexture? 'yes':'no', 'metal=', pbr.metallicFactor, 'rough=', pbr.roughnessFactor, 'ext=', JSON.stringify(m.extensions||{}), 'alpha=', m.alphaMode||'OPAQUE', 'ds=', m.doubleSided||false);
    }
  }
}
