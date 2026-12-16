// Analytic response of a damped spring to a unit step, starting from rest.
// These are our own motion parameters, inspired by the physical AdwSpringParams model.
export const navigationSpring = Object.freeze({mass:1, stiffness:600, dampingRatio:0.72, duration:460, samples:46});
export function springSamples({mass,stiffness,dampingRatio,duration,samples}=navigationSpring) {
    if(![mass,stiffness,dampingRatio,duration,samples].every(Number.isFinite)||mass<=0||stiffness<=0||dampingRatio<=0||dampingRatio>=1||duration<=0||!Number.isInteger(samples)||samples<2||samples>200)throw Error('Invalid underdamped spring parameters.');
    const omega=Math.sqrt(stiffness/mass), decay=dampingRatio*omega, frequency=omega*Math.sqrt(1-dampingRatio**2);
    return Array.from({length:samples+1},(_,i)=>{
        if(i===0)return 0;
        if(i===samples)return 1;
        const t=duration*i/samples/1000;
        return 1-Math.exp(-decay*t)*(Math.cos(frequency*t)+decay/frequency*Math.sin(frequency*t));
    });
}
export const springEasing=()=>`linear(${springSamples().map(v=>Number(v.toFixed(6))).join(', ')})`;
