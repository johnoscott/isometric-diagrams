// (0.50.0) The holder's part of <isometric-diagram> (src/iso-systems/holder.ts): its poser and marks, loaded the first time a
// drawing has a holder in it (a dynamic import: in the package a file beside isometric-diagram.js, isometric-holder.js), so a page
// with none never fetches it. It registers with the element's own registries, which the element gives it (provide).

export { installHolder as provide } from '../iso-systems/holder.ts';
