/** Indexed Monte Carlo stream seed. Each path starts afresh so one extra
 * collision does not shift every later path's random sequence. Integer mixing
 * supplies reproducible decorrelation, not a cryptographic or independence proof. */
export function molecularPathSeed(seed,index){
 let x=(seed+Math.imul(index+1,0x9e3779b9))>>>0;
 x=Math.imul(x^(x>>>16),0x21f0aaad);x=Math.imul(x^(x>>>15),0x735a2d97);return(x^(x>>>15))>>>0;
}
