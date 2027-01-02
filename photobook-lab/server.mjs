import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const ready = import('./build.mjs');
const server = createServer(async (request, response) => {
  const url = request.url.split('?')[0];
  const page = url === '/' || url === '/index.html';
  if (!page && !/^\/images\/\d{1,3}-(64|224|640)\.webp$/.test(url)) {
    response.writeHead(404).end();
    return;
  }
  try {
    await ready;
    const data = await readFile(new URL('./preview' + (page ? '/index.html' : url), import.meta.url));
    response.writeHead(200, {'Content-Type':page?'text/html; charset=utf-8':'image/webp','Cache-Control':'no-store'});
    response.end(data);
  } catch {
    response.writeHead(500).end('Could not load the preview. Check the launcher log.');
  }
});
server.listen(4177,'127.0.0.1',()=>console.log('Metadata Lab at http://127.0.0.1:4177'));
ready.catch(error=>{console.error(error);server.close();process.exitCode=1;});
