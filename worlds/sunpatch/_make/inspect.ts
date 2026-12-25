import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
for (const id of process.argv.slice(2)) {
  const d = await io.read(`${import.meta.dirname}/../../../public/lib/models/${id}.glb`)
  console.log(id)
  for (const n of d.getRoot().listNodes()) {
    const m = n.getMesh()
    console.log('  ', n.getName(), n.getTranslation().map(x=>+x.toFixed(3)), m ? m.listPrimitives().map(p=>p.getMaterial()?.getName()+':'+p.getIndices()?.getCount()!/3+':'+JSON.stringify(p.getMaterial()?.getAlphaMode())) : '')
  }
}
