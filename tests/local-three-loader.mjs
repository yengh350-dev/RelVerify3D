// Node counterpart to the application's local browser import map; no external packages.
export async function resolve(specifier,context,nextResolve){
 if(specifier==='three')return {url:new URL('../dist/vendor/three/three.module.js',import.meta.url).href,shortCircuit:true};
 for(const prefix of ['three/addons/','three/examples/jsm/'])if(specifier.startsWith(prefix))return {url:new URL('../dist/vendor/three/addons/'+specifier.slice(prefix.length),import.meta.url).href,shortCircuit:true};
 return nextResolve(specifier,context);
}
