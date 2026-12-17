// Generate the classic-script copy of the shared cube physics.
// Usage: node build-compat.cjs /path/to/@babel/standalone/babel.js
const fs=require('node:fs');
const babel=require(process.argv[2]);
const input=fs.readFileSync('traversal.mjs','utf8').replace(/export function /g,'function ');
const api='root.SGPhysics={buildTraversalMap:buildTraversalMap,newCube:newCube,blocked:blocked,gripCandidate:gripCandidate,actCube:actCube,moveCube:moveCube};';
const out=babel.transform('(function(root){\n'+input+'\n'+api+'\n})(window);',{presets:[['env',{targets:{safari:'8'},modules:false,loose:true}]],comments:false,compact:true}).code;
fs.writeFileSync('compat-physics.js','/* Generated from traversal.mjs by build-compat.cjs. */\n'+out+'\n');
