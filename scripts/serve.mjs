import { createServer } from 'node:http';
import { stat, readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
await import('./build.mjs');
const root = fileURLToPath(new URL('../dist/', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const port = Number(process.env.PORT || 4200);
const deploymentHeaders = (await readFile(resolve(root,'_headers'),'utf8')).split('\n');
const securityHeaders = Object.fromEntries(deploymentHeaders.slice(1, deploymentHeaders.indexOf('/assets/*')).filter(line=>line.trim()).map(line=>{const i=line.indexOf(':');return [line.slice(0,i).trim(),line.slice(i+1).trim()];}));
delete securityHeaders['Strict-Transport-Security'];
const localCsp = securityHeaders['Content-Security-Policy'];
const offlineCsp = localCsp.replace("connect-src 'self'", "connect-src 'none'");
const server = createServer(async (req, res) => { try {
    if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405,{...securityHeaders,'Content-Security-Policy':offlineCsp,Allow:'GET, HEAD','Cache-Control':'no-store'});res.end();return; }
    const u = new URL(req.url, 'http://localhost');
    if (/^\/(?:tr|de)(?:\/|$)/.test(u.pathname)) {
        const target=u.pathname.replace(/^\/(?:tr|de)(?=\/|$)/,'')||'/';
        if (!/^\/(?:projects\/?|tools(?:\/[a-z0-9-]+)?\/?)?$/.test(target))throw Error();
        if (!(await stat(resolve(root,'.'+target))).isDirectory())throw Error();
        res.writeHead(301,{Location:(target.endsWith('/')?target:target+'/')+u.search});
        res.end();return;
    }
    let path = resolve(root, '.' + decodeURIComponent(u.pathname));
    if (path !== resolve(root) && !path.startsWith(resolve(root) + sep))
        throw Error();
    const info = await stat(path);
    if (info.isDirectory()) {
        if (!u.pathname.endsWith('/')) {
            res.writeHead(301, { Location: u.pathname + '/' + u.search });
            res.end();
            return;
        }
        path = resolve(path, 'index.html');
    }
    const content = await readFile(path);
    const live = ['/', '/index.html', '/projects/', '/projects/index.html'].includes(u.pathname);
    const csp = live ? localCsp : offlineCsp;
    res.writeHead(200, { ...securityHeaders, 'Content-Security-Policy':csp, 'Content-Type': types[extname(path)] || 'application/octet-stream', 'Cache-Control':'no-store', ...(extname(path)==='.svg'?{'Content-Security-Policy':offlineCsp+", default-src 'none'; style-src 'unsafe-inline'; sandbox"}:{}) });
    res.end(content);
}
catch {
    res.writeHead(404, { ...securityHeaders, 'Content-Security-Policy':offlineCsp, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control':'no-store' });
    res.end(await readFile(resolve(root, '404.html')));
} });
server.listen(port, '127.0.0.1', () => console.log(`http://localhost:${server.address().port}`));
