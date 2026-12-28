// Preserve old gallery addresses and detailed homepage sections after the
// compact split. Static fallback links also exist without JavaScript.
const hashes=new Set(['#labs','#gravity','#games','#catalogue']);
const browse=['q','topic','saved','descriptions','sort','group','view','density'];
export function legacyShowcaseURL(input){
 const source=new URL(input);
 if(!hashes.has(source.hash)&&(source.hash||!browse.some(key=>source.searchParams.has(key))&&!['0','1'].includes(source.searchParams.get('motion'))))return null;
 const target=new URL('./showcase/',source);
 target.search=source.search;
 // A shared reading preference entering from a newer home URL is not the
 // older boolean gallery's animation flag. Only translate named values.
 const motion=target.searchParams.get('motion');
 if(['system','reduce','full'].includes(motion)){
  if(!target.searchParams.has('readingMotion'))target.searchParams.set('readingMotion',motion);
  target.searchParams.delete('motion');
 }
 target.hash=source.hash||'catalogue';
 return target;
}

const libraryHashes=new Set(['#library','#try','#does','#exact-time','#speed','#clips','#diagrams','#checked','#built-with','#use','#navigator-moved']);
export function legacyLibraryURL(input){
 const source=new URL(input);
 if(!libraryHashes.has(source.hash))return null;
 const target=new URL('./library/',source);
 target.search=source.search;
 target.hash=source.hash;
 return target;
}
