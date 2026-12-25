import {colliderMotionWindowCurrentKernel as windowKernel} from './ColliderMotionWindow.js';
import {reusableColliderWindowCurrentKernel as reusableKernel} from './ReusableColliderMotionWindow.js';
import {colliderUnionFieldCurrentKernel as fieldKernel} from './ColliderUnionField.js';
import {refittableColliderFieldCurrentKernel as refitKernel} from './RefittableColliderUnionField.js';
const lookupGetter=Object.prototype.__lookupGetter__;

// These functions identify original kernels; they do NOT check current source
// values or grant authority. Definition-owned pins survive late consumer loads.
function originalWindow(window){
  const p=Object.getPrototypeOf(window);
  return p===windowKernel.prototype&&window.isCurrent===windowKernel.isCurrent||p===reusableKernel.prototype&&window.isCurrent===reusableKernel.isCurrent&&Object.getPrototypeOf(reusableKernel.prototype)===windowKernel.prototype&&windowKernel.prototype.isCurrent===windowKernel.isCurrent;
}
function originalField(field){
  const p=Object.getPrototypeOf(field);
  return p===fieldKernel.prototype&&field.isCurrent===fieldKernel.isCurrent||p===refitKernel.prototype&&field.isCurrent===refitKernel.isCurrent&&Object.getPrototypeOf(refitKernel.prototype)===fieldKernel.prototype&&fieldKernel.prototype.isCurrent===fieldKernel.isCurrent;
}
export function hasOriginalWindowFieldGuards(window,field){
  try{return originalWindow(window)&&field===window.field&&originalField(field);}catch{return false;}
}
// An accessor returning an original method is still an unknown checker hook.
// The captured intrinsic checks this without allocating descriptor objects.
export function hasOriginalWindowFieldDataGuards(window,field){
  try{
    const wp=Object.getPrototypeOf(window),fp=Object.getPrototypeOf(field);
    return!lookupGetter.call(window,'isCurrent')&&!lookupGetter.call(field,'isCurrent')&&!lookupGetter.call(windowKernel.prototype,'isCurrent')&&!lookupGetter.call(fieldKernel.prototype,'isCurrent')&&!lookupGetter.call(window,'field')&&!lookupGetter.call(window,'_epoch')&&!lookupGetter.call(field,'_revision')&&lookupGetter.call(window,'revision')===(wp===reusableKernel.prototype?reusableKernel.revisionGetter:undefined)&&lookupGetter.call(field,'revision')===(fp===refitKernel.prototype?refitKernel.revisionGetter:undefined)&&hasOriginalWindowFieldGuards(window,field);
  }catch{return false;}
}
export function hasOriginalWindowCoverage(window){
  try{return originalWindow(window)&&window.covers===windowKernel.covers&&originalField(window.field);}catch{return false;}
}
export function hasOriginalFieldQueryKernel(field){
  try{
    const p=Object.getPrototypeOf(field);
    return!lookupGetter.call(field,'query')&&!lookupGetter.call(field,'_distance')&&!lookupGetter.call(field,'_preparePrism')&&!lookupGetter.call(field,'_preparedPrismDistance')&&!lookupGetter.call(field,'_excludeBox')&&!lookupGetter.call(field,'_boxLower')&&!lookupGetter.call(field,'_boxInterval')&&field._distance===fieldKernel.distance&&field._preparePrism===fieldKernel.preparePrism&&field._preparedPrismDistance===fieldKernel.preparedPrismDistance&&field._excludeBox===fieldKernel.excludeBox&&field._boxLower===fieldKernel.boxLower&&field._boxInterval===fieldKernel.boxInterval&&(p===fieldKernel.prototype&&field.query===fieldKernel.query||p===refitKernel.prototype&&field.query===refitKernel.query&&Object.getPrototypeOf(refitKernel.prototype)===fieldKernel.prototype&&!lookupGetter.call(fieldKernel.prototype,'query')&&fieldKernel.prototype.query===fieldKernel.query);
  }catch{return false;}
}
