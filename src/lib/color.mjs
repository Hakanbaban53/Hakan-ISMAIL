// sRGB, OKLab and OKLCH (D65). Only opaque sRGB colors are rendered here.
export function hexChannels(raw) {
    let hex=String(raw).trim().replace(/^#/,'');
    if(/^[\da-f]{3}$/i.test(hex))hex=[...hex].map(c=>c+c).join('');
    if(!/^[\da-f]{6}$/i.test(hex))throw Error('Enter a 3- or 6-digit HEX color.');
    return [0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));
}
export const channelsHex = rgb => '#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
export const srgbToLinear = c => c<=0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4;
const linearToSrgb = c => c<=0.0031308 ? 12.92*c : 1.055*c**(1/2.4)-0.055;
export function colorToOklab(raw) {
    const [r,g,b]=hexChannels(raw).map(c=>srgbToLinear(c/255));
    const l=Math.cbrt(0.4122214708*r+0.5363325363*g+0.0514459929*b);
    const m=Math.cbrt(0.2119034982*r+0.6806995451*g+0.1073969566*b);
    const s=Math.cbrt(0.0883024619*r+0.2817188376*g+0.6299787005*b);
    return [0.2104542553*l+0.7936177850*m-0.0040720468*s,1.9779984951*l-2.4285922050*m+0.4505937099*s,0.0259040371*l+0.7827717662*m-0.8086757660*s];
}
export function perceptualColor(raw) {
    const [L,a,b]=colorToOklab(raw), C=Math.hypot(a,b);
    const hue=C<0.000004?0:(Math.atan2(b,a)*180/Math.PI+360)%360;
    const fixed=n=>Number(n.toFixed(6));
    return `oklab(${fixed(L)} ${fixed(a)} ${fixed(b)})\noklch(${fixed(L)} ${fixed(C)} ${fixed(hue)})`;
}
export function perceptualToHex(raw,model) {
    const parts=String(raw).split(',');
    if(parts.length!==3||parts.some(p=>!p.trim()||!Number.isFinite(Number(p))))throw Error('Enter three comma-separated numbers.');
    let [L,a,b]=parts.map(Number);
    if(model==='oklch') {
        if(L<0||L>1||a<0||a>0.5||b<0||b>360)throw Error('OKLCH: lightness 0-1, chroma 0-0.5, hue 0-360.');
        const h=b*Math.PI/180;
        [a,b]=[a*Math.cos(h),a*Math.sin(h)];
    } else if(model!=='oklab'||L<0||L>1||Math.abs(a)>0.5||Math.abs(b)>0.5)throw Error('OKLab lightness must be 0-1; a and b must be between −0.5 and 0.5.');
    const l=(L+0.3963377774*a+0.2158037573*b)**3;
    const m=(L-0.1055613458*a-0.0638541728*b)**3;
    const s=(L-0.0894841775*a-1.2914855480*b)**3;
    const rgb=[4.0767416621*l-3.3077115913*m+0.2309699292*s,-1.2684380046*l+2.6097574011*m-0.3413193965*s,-0.0041960863*l-0.7034186147*m+1.7076147010*s];
    // A few millionths allow round trips of exported six-decimal coordinates.
    if(rgb.some(c=>c< -0.000005||c>1.000005))throw Error('Color is outside the sRGB gamut.');
    return channelsHex(rgb.map(c=>Math.round(255*linearToSrgb(Math.min(1,Math.max(0,c))))));
}
